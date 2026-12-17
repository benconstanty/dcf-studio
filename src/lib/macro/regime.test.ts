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
