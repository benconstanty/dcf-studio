import { describe, expect, it } from "vitest";
import { defaultScenarios, monteCarlo, restoreScenarios, scenarioValues, tornado } from "./analysis";
import { burnView } from "./burn";
import { deriveAssumptions } from "./defaults";
import { runDcf } from "./engine";
import { assess, comparablePrice } from "./meaning";
import { consensusGrowth, isBurning, isCyclical, marginOutlook } from "./profile";
import { realCompany, REAL_TICKERS } from "./realworld.fixtures";
import type { CompanyData } from "./types";

const model = (t: string) => {
  const c = realCompany(t);
  const a = deriveAssumptions(c);
  const v = runDcf(a);
  return { c, a, v, verdict: assess(c, a, c.price, v), scenarios: scenarioValues(a, defaultScenarios(a.uncertainty)) };
};

const PROFITABLE = ["WMT", "MU", "MSFT", "CMG", "KO"];

describe("default models of real companies", () => {
  it.each(PROFITABLE)("%s gets a value within reach of its price, with bear < base < bull", (t) => {
    const { c, verdict, scenarios } = model(t);
    expect(verdict.source).toBe("dcf");
    // Wide on purpose: a default may disagree with the market, but not by a factor of four.
    expect(verdict.value! / c.price!).toBeGreaterThan(0.25);
    expect(verdict.value! / c.price!).toBeLessThan(4);
    const [bear, base, bull] = scenarios.rows.map((r) => r.value);
    expect(bear).toBeGreaterThan(0);
    expect(bear).toBeLessThan(base);
    expect(bull).toBeGreaterThan(base);
  });

  it("moves a grocer's margin by tenths of a point and a chip maker's by several", () => {
    const wmt = model("WMT");
    const mu = model("MU");
    expect(wmt.a.uncertainty!.margin).toBeLessThan(0.01);
    expect(mu.a.uncertainty!.margin).toBeGreaterThan(0.05);
    expect(tornado(wmt.a).every((d) => d.low > 0 && d.high > 0)).toBe(true);
    expect(monteCarlo(wmt.a).samples[0]).toBeGreaterThan(0);
  });

  it("doesn't carry Micron's peak margin into the future", () => {
    const { c, a } = model("MU");
    expect(marginOutlook(c, "firm").cyclical).toBe(true);
    expect(a.currentMargin).toBeGreaterThan(0.75);
    expect(a.targetMargin).toBeLessThan(0.35);
  });

  it("takes growth from the Street, and shortens it for fast growers", () => {
    const { c, a } = model("MSFT");
    expect(a.revenueGrowth).toBeCloseTo(consensusGrowth(c)!.growth, 10);
    expect(a.highGrowthYears).toBeLessThan(5);
    expect(model("WMT").a.highGrowthYears).toBe(5);
  });

  it("adds no value from growth after the forecast by default", () => {
    for (const t of REAL_TICKERS) {
      const { a, v } = model(t);
      expect(a.terminalRoic).toBeCloseTo(v.wacc.wacc, 10);
      expect(v.warnings.some((w) => w.includes("destroys value"))).toBe(false);
    }
  });
});

describe("no meaningful value", () => {
  it("shows none for a company that never reaches a profit, until you set a target margin", () => {
    const { c, a, verdict } = model("SNOW");
    expect(isBurning(c)).toBe(false); // loses money on paper but generates cash
    expect(verdict.value).toBeNull();
    expect(verdict.reason).toContain("target margin");
    expect(assess(c, { ...a, targetMargin: 0.25 }, c.price).value).toBeGreaterThan(0);
  });

  it("ignores NuScale's one-off gain and shows cash and burn instead", () => {
    const { a, verdict } = model("SMR");
    expect(a.currentMargin).toBeLessThan(-1); // not +9,000%
    expect(verdict.value).toBeNull();
    const b = verdict.burn!;
    expect(b.netCashPerShare).toBeCloseTo((933.39 - 6.63) / 429.9, 2);
    expect(b.inputs.annualBurn).toBeCloseTo(607.53e6, -4);
    expect(b.runwayMonths).toBeGreaterThan(12);
    expect(b.toRaise).toBeGreaterThan(0);
    expect(b.dilution).toBeGreaterThan(0.2);
  });

  it("values the shares at today's price when revenue reaches what the price needs", () => {
    const { c, a, verdict } = model("SMR");
    const at = (matureRevenue: number) => burnView(c, { ...a, burn: { matureRevenue } }, c.price)!.valuePerShare!;
    const need = verdict.burn!.requiredRevenue;
    expect(at(need)).toBeCloseTo(c.price!, 6);
    expect(at(need * 2)).toBeGreaterThan(c.price!);
    expect(at(0)).toBeGreaterThanOrEqual(0);
    expect(assess(c, { ...a, burn: { matureRevenue: need } }, c.price)).toMatchObject({ source: "burn", reason: null });
  });

  it("leaves out the price when it is in another currency, unless you typed it", () => {
    const c: CompanyData = { ...realCompany("KO"), currency: "TWD", priceCurrency: "USD" };
    expect(comparablePrice(c, 100)).toBeNull();
    expect(comparablePrice(c, 100, true)).toBe(100);
    expect(comparablePrice({ ...c, currency: "USD" }, 100)).toBe(100);
  });

  it("flags a debt weight that contradicts the balance sheet", () => {
    const { a } = model("CMG");
    expect(runDcf(a).warnings.some((w) => w.includes("the company has none"))).toBe(false);
    expect(runDcf({ ...a, debtToCapital: 0.21 }).warnings.some((w) => w.includes("the company has none"))).toBe(true);
  });
});

describe("company profile", () => {
  it("tells a cycle from a decline and a steady climb", () => {
    expect(isCyclical([0.3, 0.1, 0.25, 0.32])).toBe(true);
    expect(isCyclical([0.25, 0.2, 0.05, -0.1])).toBe(false);
    expect(isCyclical([0.04, 0.08, 0.12, 0.19])).toBe(false);
  });

  it("uses the Street's growth rates when its revenue is on another basis", () => {
    const c = realCompany("KO");
    const years = c.street!.years.map((y) => ({ ...y, revenue: y.revenue! * 30, revenueGrowth: 0.05 }));
    expect(consensusGrowth({ ...c, street: { ...c.street!, years } })!.growth).toBeCloseTo(0.05, 10);
  });

  it("ignores estimates from fewer than three analysts", () => {
    const c = realCompany("KO");
    const years = c.street!.years.map((y) => ({ ...y, analysts: 2 }));
    expect(consensusGrowth({ ...c, street: { ...c.street!, years } })).toBeNull();
  });
});

describe("restoreScenarios", () => {
  const u = { growth: 0.01, margin: 0.004 };
  const none = { revenueGrowth: 0, targetMargin: 0, salesToCapital: 1, wacc: 0, terminalGrowth: 0 };
  const old = [
    { id: "bear" as const, label: "Bear", probability: 0.3, shifts: { ...none, revenueGrowth: -0.04, targetMargin: -0.04, salesToCapital: 0.85 } },
    { id: "bull" as const, label: "Bull", probability: 0.2, shifts: { ...none, revenueGrowth: 0.1, targetMargin: 0.03, salesToCapital: 1.15 } },
  ];
  it("resizes the old fixed shifts and keeps the ones you edited", () => {
    const [bear, bull] = restoreScenarios(old, u);
    expect(bear.shifts.targetMargin).toBe(-0.004);
    expect(bear.probability).toBe(0.3);
    expect(bull.shifts.revenueGrowth).toBe(0.1);
  });
});
