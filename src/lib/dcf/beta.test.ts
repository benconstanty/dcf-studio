import { describe, expect, it } from "vitest";
import { DEMO_COMPANY } from "../demo";
import { restoreAssumptions, dataBase } from "../restore";
import { YAHOO_INDUSTRIES } from "../industry/universe";
import { betaEstimate, regressBeta } from "./beta";
import { deriveAssumptions } from "./defaults";
import { computeWacc } from "./engine";
import { realCompany } from "./realworld.fixtures";
import type { CompanyData } from "./types";

const company = (x: Partial<CompanyData>, debt = 0, revenue = 100e9): CompanyData => ({
  ...DEMO_COMPANY,
  historicals: [{ ...DEMO_COMPANY.historicals.at(-1)!, revenue, totalDebt: debt, leaseLiabilities: null }],
  ttm: null,
  ...x,
});
// Measured on Yahoo prices, December 2026.
const exxon = company({ industry: "Oil & Gas Integrated", marketCap: 500e9, beta: 0.19, betaHistory: { beta: 0.75, se: 0.159, months: 120 } }, 40e9, 330e9);

describe("betaEstimate", () => {
  it("gives Exxon a believable beta instead of 0.19", () => {
    const b = betaEstimate(exxon);
    expect(b.raw).toBe(0.19);
    expect(b.industry.row).toBe("Oil/Gas (Integrated)");
    expect(b.industry.beta).toBeCloseTo(0.715 * (1 + 0.75 * 0.08), 5);
    expect(b.own!.weight).toBeCloseTo(0.65, 2);
    expect(b.beta).toBeCloseTo(0.81, 2);
  });

  it("trusts a stock's own beta less when it is measured badly", () => {
    const at = (se: number) => betaEstimate({ ...exxon, betaHistory: { beta: 2, se, months: 120 } }).beta;
    expect(at(0.1)).toBeGreaterThan(at(0.3));
    // A volatile stock keeps some weight: it can really differ from its industry.
    expect(betaEstimate({ ...exxon, betaHistory: { beta: 2, se: 0.6, months: 60 } }).own!.weight).toBeCloseTo(0.27, 2);
  });

  it("uses the industry alone for a new listing", () => {
    const b = betaEstimate({ ...exxon, beta: null, betaHistory: null });
    expect(b.own).toBeNull();
    expect(b.beta).toBeCloseTo(0.75 * b.industry.beta + 0.25, 2);
  });

  it("raises beta with the company's own debt, but not for banks and lending arms", () => {
    const shop = { industry: "Discount Stores", marketCap: 100e9 };
    expect(betaEstimate(company(shop, 100e9)).industry.beta).toBeCloseTo(betaEstimate(company(shop)).industry.beta * 1.75, 5);
    for (const industry of ["Banks - Diversified", "Auto Manufacturers", "Credit Services"]) {
      const b = betaEstimate(company({ industry, marketCap: 50e9 }, 150e9)).industry;
      expect(b.ownDebt, industry).toBe(false);
      expect(b.beta, industry).toBeLessThan(1.6);
    }
  });

  it("compares the largest regional banks with the big banks", () => {
    const at = (marketCap: number) => betaEstimate(company({ industry: "Banks - Regional", marketCap })).industry.row;
    expect(at(80e9)).toBe("Bank (Money Center)");
    expect(at(5e9)).toBe("Banks (Regional)");
  });

  it("falls back to the average company when the industry is unknown", () => {
    const b = betaEstimate(company({ industry: undefined, beta: 1, marketCap: null }));
    expect(b.industry.row).toBeNull();
    expect(Math.abs(b.beta - 1)).toBeLessThan(0.1);
  });

  it("has a row for every Yahoo industry", () => {
    for (const i of YAHOO_INDUSTRIES) {
      const b = betaEstimate(company({ industry: i.yahoo[0] })).industry;
      expect(b.row, i.yahoo[0]).not.toBeNull();
      expect(b.firms, i.yahoo[0]).toBeGreaterThan(0);
    }
  });

  it("works from Yahoo's figure alone on older cached data", () => {
    const b = betaEstimate(realCompany("KO"));
    expect(b.own!.months).toBeNull();
    expect(b.beta).toBeGreaterThan(0.55);
  });
});

describe("regressBeta", () => {
  const month = (i: number) => new Date(Date.UTC(2016, i, 1)).toISOString().slice(0, 10);
  const today = new Date("2026-12-31T12:00:00Z");
  const index = Array.from({ length: 132 }, (_, i) => 100 * Math.exp(0.006 * i + 0.05 * Math.sin(i * 2.1)));
  const series = (xs: number[]) => xs.map((close, i) => ({ date: month(i), close }));
  const levered = (beta: number) => {
    const out = [50];
    for (let i = 1; i < index.length; i++) out.push(out[i - 1] * (1 + beta * (index[i] / index[i - 1] - 1) + 0.01 * (i % 2 ? 1 : -1)));
    return out;
  };

  it("recovers a known beta over ten years", () => {
    const r = regressBeta(series(levered(1.4)), series(index), 120, today)!;
    expect(r.months).toBe(120);
    expect(r.beta).toBeCloseTo(1.4, 1);
    expect(r.se).toBeGreaterThan(0);
  });

  it("ignores the unfinished month and gaps, and needs two years", () => {
    const stock = levered(1.4);
    const base = regressBeta(series(stock), series(index), 120, today)!;
    const jump = [...stock.slice(0, 131), 9999];
    expect(regressBeta(series(jump), series(index), 120, today)).toEqual(base);
    const gap = series(stock).filter((_, i) => i !== 80);
    expect(regressBeta(gap, series(index), 120, today)!.months).toBe(118);
    expect(regressBeta(series(stock).slice(-20), series(index), 120, today)).toBeNull();
  });
});

describe("saved models", () => {
  const old = { ...deriveAssumptions(exxon), beta: 0.4 };
  old.terminalRoic = computeWacc(old).wacc;
  const save = (x: object) => ({ assumptions: { ...old, ...x }, base: dataBase(old), savedAt: "2026-12-01T00:00:00Z" });

  it("moves an untouched beta, and the terminal return that follows it", () => {
    const { assumptions, defaults } = restoreAssumptions(exxon, save({}));
    expect(assumptions.beta).toBe(0.81);
    expect(assumptions.terminalRoic).toBe(defaults.terminalRoic);
  });

  it("keeps a beta and a terminal return you typed", () => {
    const { assumptions } = restoreAssumptions(exxon, save({ beta: 1.3, terminalRoic: 0.12 }));
    expect(assumptions.beta).toBe(1.3);
    expect(assumptions.terminalRoic).toBe(0.12);
  });
});
