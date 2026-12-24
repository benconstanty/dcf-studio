import { describe, expect, it } from "vitest";
import { changeOver, parseFredCsv, shiftDate, valueAt, weekly, yoy, type Point } from "./series";
import { buildIndicators, regimeFrom, sectorEtf, sectorStrength, trailingReturn } from "./regime";

/** Daily points from start for n days, value f(i). */
const daily = (start: string, n: number, f: (i: number) => number): Point[] => Array.from({ length: n }, (_, i) => ({ d: shiftDate(start, i), v: f(i) }));
const monthly = (start: string, n: number, f: (i: number) => number): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + i);
    return { d: d.toISOString().slice(0, 10), v: f(i) };
  });

describe("series helpers", () => {
  it("parses FRED CSV and skips missing values", () => {
    const s = parseFredCsv("observation_date,DGS10\n2026-01-02,4.10\n2026-01-01,.\n2026-01-05,\n2025-12-31,4.05\n");
    expect(s).toEqual([
      { d: "2025-12-31", v: 4.05 },
      { d: "2026-01-02", v: 4.1 },
    ]);
  });
  it("reads the last value on or before a date", () => {
    const s = daily("2026-01-01", 10, (i) => i);
    expect(valueAt(s, "2025-12-31")).toBeNull();
    expect(valueAt(s, "2026-01-05")).toBe(4);
    expect(valueAt(s, "2027-01-01")).toBe(9);
  });
  it("measures change and year-on-year growth", () => {
    const s = daily("2025-01-01", 400, (i) => i);
    expect(changeOver(s, 91)).toBe(91);
    const m = monthly("2024-01-01", 25, (i) => 100 * 1.01 ** i);
    const g = yoy(m);
    expect(g[g.length - 1].v).toBeCloseTo(1.01 ** 12 - 1, 6);
  });
  it("keeps one point a week", () => {
    expect(weekly(daily("2026-01-05", 14, (i) => i)).map((p) => p.v)).toEqual([6, 13]);
  });
});

describe("regime", () => {
  // Two years of data ending 2026-12-01: liquidity rising, rates falling, spreads tightening, growth firming.
  const start = "2024-12-01";
  const n = 731;
  const fred: Record<string, Point[]> = {
    WALCL: daily(start, n, (i) => 7_000_000 - i * 100),
    WTREGEN: daily(start, n, (i) => 900_000 - i * 1000),
    RRPONTSYD: daily(start, n, () => 100),
    M2SL: monthly(start, 24, (i) => 21_000 * 1.002 ** (i * i)),
    DFF: daily(start, n, (i) => 5 - i * 0.002),
    DGS2: daily(start, n, (i) => 4.5 - i * 0.002),
    DGS10: daily(start, n, () => 4.2),
    DGS3MO: daily(start, n, () => 4.0),
    DFII10: daily(start, n, (i) => 2 - i * 0.001),
    T10YIE: daily(start, n, () => 2.3),
    BAMLH0A0HYM2: daily(start, n, (i) => 4 - i * 0.002),
    BAMLC0A0CM: daily(start, n, () => 1),
    NFCI: daily(start, n, (i) => -0.2 - i * 0.001),
    ICSA: daily(start, n, (i) => 240_000 - i * 50),
    SAHMREALTIME: monthly(start, 24, (i) => 0.4 - i * 0.01),
    INDPRO: monthly(start, 24, (i) => 100 * 1.001 ** (i * i)),
    DTWEXBGS: daily(start, n, (i) => 125 - i * 0.02),
  };
  const yahoo: Record<string, Point[]> = {
    "HG=F": daily(start, n, (i) => 4 + i * 0.003),
    "GC=F": daily(start, n, () => 2000),
    "CL=F": daily(start, n, () => 70),
  };
  const ind = buildIndicators(fred, yahoo);
  const byId = Object.fromEntries(ind.map((i) => [i.id, i]));

  it("computes net liquidity in trillions", () => {
    // 7.0T − 0.9T − 0.1T at the start; Fed −0.1M/day, TGA −$1B/day ⇒ +$900M/day net.
    expect(byId.netLiquidity.series[0].v).toBeGreaterThan(5.9);
    expect(byId.netLiquidity.latest).toBeCloseTo(6 + (n - 1) * 0.0009, 6);
    expect(byId.netLiquidity.vote).toBe(1);
  });
  it("reads the policy path from the 2-year against fed funds", () => {
    expect(byId.policyPath.latest).toBeCloseTo(-0.005, 6);
    expect(byId.policyPath.vote).toBe(1);
    expect(byId.policyPath.reading).toMatch(/cuts/);
  });
  it("lands in easing with rising growth", () => {
    const r = regimeFrom(ind);
    expect(r.liquidity.label).toBe("Easing");
    expect(r.growth.label).toBe("Rising");
    expect(r.quadrant).toBe("easing-rising");
    expect(r.favoured).toContain("XLF");
  });
  it("calls it mixed when votes cancel", () => {
    const r = regimeFrom([
      { ...byId.netLiquidity, vote: 1 },
      { ...byId.hy, vote: -1 },
      { ...byId.claims, vote: 1 },
    ]);
    expect(r.liquidity.label).toBe("Mixed");
    expect(r.quadrant).toBeNull();
  });
  it("leaves out indicators with no data", () => {
    const ind2 = buildIndicators({}, {});
    expect(ind2).toEqual([]);
    expect(regimeFrom(ind2).quadrant).toBeNull();
  });
});

describe("sector strength", () => {
  const up = daily("2025-01-01", 300, (i) => 100 * 1.002 ** i);
  const flat = daily("2025-01-01", 300, () => 100);
  it("ranks against SPY", () => {
    const s = sectorStrength({ SPY: flat, XLK: up, XLU: flat });
    expect(s.map((x) => x.symbol)).toEqual(["XLK", "XLU"]);
    expect(s[0].rel3m).toBeCloseTo(1.002 ** 63 - 1, 6);
    expect(s[1].score).toBe(0);
  });
  it("needs enough history", () => {
    expect(trailingReturn(flat.slice(0, 50), 63)).toBeNull();
  });
  it("maps Yahoo sectors to SPDRs", () => {
    expect(sectorEtf("Technology")).toBe("XLK");
    expect(sectorEtf("Consumer Cyclical")).toBe("XLY");
    expect(sectorEtf(undefined)).toBeNull();
  });
});

import { nextFomc, relativeTo, revisionsFrom, trendFrom } from "./timing";

describe("stock timing", () => {
  const up = daily("2025-01-01", 300, (i) => 100 * 1.002 ** i);
  const down = daily("2025-01-01", 300, (i) => 100 * 0.998 ** i);
  it("calls an uptrend and a downtrend", () => {
    const t = trendFrom(up)!;
    expect(t.verdict).toBe("Uptrend");
    expect(t.fromHigh).toBeCloseTo(0, 10);
    expect(t.vs200).toBeGreaterThan(0);
    expect(trendFrom(down)!.verdict).toBe("Downtrend");
    expect(t.chart.length).toBeGreaterThan(30);
    expect(t.chart.length).toBeLessThan(60);
  });
  it("measures relative strength", () => {
    expect(relativeTo(up, down, "SPY")!.verdict).toBe("Leading");
    expect(relativeTo(down, up, "SPY")!.verdict).toBe("Lagging");
  });
  it("reads estimate revisions", () => {
    const r = revisionsFrom([
      { period: "0q", epsTrend: { current: 1.1, "30daysAgo": 1.0, "90daysAgo": 1.0 } },
      { period: "0y", epsTrend: { current: 5.5, "7daysAgo": 5.5, "30daysAgo": 5.3, "60daysAgo": 5.2, "90daysAgo": 5.0 }, epsRevisions: { upLast30days: 12, downLast30days: 1 } },
      { period: "+1y", epsTrend: { current: 6.0, "90daysAgo": 6.0 } },
      { period: "+5y", epsTrend: { current: 0.1 } },
    ])!;
    expect(r.periods.map((p) => p.period)).toEqual(["0q", "0y", "+1y"]);
    expect(r.periods[1].chg90).toBeCloseTo(0.1, 10);
    expect(r.periods[1].up30).toBe(12);
    expect(r.verdict).toBe("Rising");
    expect(revisionsFrom([])).toBeNull();
  });
  it("calls conflicting revisions mixed, not rising", () => {
    const row = (period: string, now: number, then: number, up = 0, down = 0) => ({
      period,
      epsTrend: { current: now, "90daysAgo": then },
      epsRevisions: { upLast30days: up, downLast30days: down },
    });
    // One year up 13% used to outvote the other, down 10%.
    expect(revisionsFrom([row("0y", 1.13, 1), row("+1y", 0.9, 1)])!.verdict).toBe("Mixed");
    expect(revisionsFrom([row("0y", 1.05, 1, 1, 6)])!.verdict).toBe("Mixed");
    expect(revisionsFrom([row("0y", 0.95, 1), row("+1y", 0.9, 1)])!.verdict).toBe("Falling");
  });
  it("finds the next FOMC decision", () => {
    expect(nextFomc("2026-12-17")).toBe("2027-01-27");
    expect(nextFomc("2027-01-27")).toBe("2027-01-27");
  });
});

import { rateSensitivity, shiftRates } from "./rates";
import { DEMO_COMPANY } from "@/lib/demo";
import { deriveAssumptions } from "@/lib/dcf/defaults";

describe("rate sensitivity", () => {
  const a = deriveAssumptions(DEMO_COMPANY);
  it("loses value when rates rise", () => {
    const r = rateSensitivity(a);
    expect(r.rows.map((x) => x.shift)).toEqual([-0.01, -0.005, 0, 0.005, 0.01]);
    expect(r.rows[0].value).toBeGreaterThan(r.rows[2].value);
    expect(r.rows[4].value).toBeLessThan(r.rows[2].value);
    expect(r.duration).toBeGreaterThan(0);
  });
  it("moves a typed-in WACC too", () => {
    expect(shiftRates({ ...a, waccOverride: 0.09 }, 0.01).waccOverride).toBeCloseTo(0.1, 10);
    expect(shiftRates(a, 0.01).waccOverride).toBeNull();
  });
});

import { parseDatedCsv, parseEffr, parseReverseRepo, parseTga } from "./fallback-parse";

describe("keyless fallbacks", () => {
  it("parses Treasury and Chicago Fed CSVs", () => {
    const t = parseDatedCsv('Date,"1 Mo","3 Mo","2 Yr","10 Yr"\n12/16/2026,4.1,4.0,3.5,4.2\n12/15/2026,4.1,4.0,3.6,4.3\n', "2 Yr");
    expect(t).toEqual([
      { d: "2026-12-15", v: 3.6 },
      { d: "2026-12-16", v: 3.5 },
    ]);
    expect(parseDatedCsv("Friday_of_Week,NFCI,ANFCI\r\n01/08/1971,0.594,0.588\r\n", "NFCI")).toEqual([{ d: "1971-01-08", v: 0.594 }]);
    expect(parseDatedCsv("Date,X\n", "Y")).toEqual([]);
  });
  it("parses NY Fed and Fiscal Data JSON", () => {
    expect(parseEffr({ refRates: [{ effectiveDate: "2026-12-16", percentRate: 4.14 }] })).toEqual([{ d: "2026-12-16", v: 4.14 }]);
    expect(parseReverseRepo({ repo: { operations: [{ operationDate: "2026-12-16", totalAmtAccepted: 5_000_000_000, term: "Overnight" }] } })).toEqual([{ d: "2026-12-16", v: 5 }]);
    expect(
      parseTga({
        data: [
          { record_date: "2026-12-15", account_type: "Treasury General Account (TGA) Opening Balance", open_today_bal: "1", close_today_bal: "null" },
          { record_date: "2026-12-15", account_type: "Treasury General Account (TGA) Closing Balance", open_today_bal: "850000", close_today_bal: "null" },
        ],
      }),
    ).toEqual([{ d: "2026-12-15", v: 850000 }]);
  });
});

import { annualVol, forwardView, setupChecks, suggestSize } from "./trade";

describe("the trade", () => {
  it("values 18 months out", () => {
    const f = forwardView(10, 20, 150, 0.1)!;
    expect(f.target).toBe(200);
    expect(f.presentValue).toBeCloseTo(200 / 1.1 ** 1.5, 8);
    expect(f.annualReturn).toBeCloseTo((200 / 150) ** (1 / 1.5) - 1, 8);
    expect(forwardView(-1, 20, 100, 0.1)).toBeNull();
  });
  it("sizes by conviction, volatility and setup", () => {
    const allOk = [1, 2, 3, 4, 5].map((i) => ({ id: String(i), label: "", ok: true, detail: "" }));
    const noneOk = allOk.map((k) => ({ ...k, ok: false }));
    expect(suggestSize(4, 0.3, allOk).size).toBeCloseTo(0.125, 10); // 10% × 1 × 1.25
    expect(suggestSize(4, 0.6, noneOk).size).toBeCloseTo(0.04, 10); // 10% × 0.5 × 0.75 = 3.75% → 4%
    expect(suggestSize(1, null, []).size).toBe(0.01);
  });
  it("checks the setup and copes with no data", () => {
    const c = setupChecks(null, null, "Technology");
    expect(c).toHaveLength(5);
    expect(c.every((k) => k.ok === null)).toBe(true);
  });
  it("annualises volatility", () => {
    const alt = Array.from({ length: 200 }, (_, i) => 100 * (i % 2 ? 1.01 : 1));
    expect(annualVol(alt)).toBeGreaterThan(0.1);
    expect(annualVol([1, 2, 3])).toBeNull();
  });
});

import { buildSnapshot } from "./regime";

describe("stale data", () => {
  it("drops the vote of a series that stopped updating", () => {
    const old = daily("2025-01-01", 200, (i) => -0.5 + i * 0.01);
    const s = buildSnapshot({ NFCI: old }, {}, [], new Date("2026-12-17T00:00:00Z"));
    const n = s.indicators.find((i) => i.id === "nfci")!;
    expect(n.vote).toBeNull();
    expect(n.reading).toMatch(/Stale/);
    const fresh = buildSnapshot({ NFCI: old }, {}, [], new Date("2025-07-25T00:00:00Z"));
    expect(fresh.indicators.find((i) => i.id === "nfci")!.vote).toBe(-1);
  });
});

import { defaultForwardPe } from "./trade";

describe("forward P/E default", () => {
  const h = DEMO_COMPANY.historicals;
  it("uses the stock's own median, so the 18-month view can disagree with today's price", () => {
    const d = defaultForwardPe(h, 2.71, DEMO_COMPANY.price);
    expect(d.basis).toBe("history");
    expect(d.pe).not.toBeCloseTo(DEMO_COMPANY.price! / 2.71, 1);
  });
  it("falls back to today's multiple without a profitable history", () => {
    expect(defaultForwardPe(h.slice(-2), 2, 50)).toEqual({ pe: 25, basis: "today" });
  });
});
