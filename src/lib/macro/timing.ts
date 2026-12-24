import { sma, type Point } from "./series";
import { trailingReturn } from "./regime";
import { annualVol } from "./trade";

/** This stock's timing read: trend, relative strength, estimate revisions and catalysts. */

export interface Trend {
  price: number;
  asOf: string;
  sma50: number | null;
  sma200: number | null;
  /** Price over the average, minus one. */
  vs50: number | null;
  vs200: number | null;
  high52: number;
  low52: number;
  /** Price over the 52-week high, minus one (zero or negative). */
  fromHigh: number;
  r3m: number | null;
  r6m: number | null;
  r12m: number | null;
  verdict: "Uptrend" | "Downtrend" | "Mixed";
  /** Annualised volatility of daily returns over about six months. */
  vol: number | null;
  /** Weekly closes over the last year, for the chart, with the 200-day average where known. */
  chart: { d: string; price: number; sma200: number | null }[];
}

export interface Relative {
  against: string;
  rel3m: number | null;
  rel6m: number | null;
  rel12m: number | null;
  verdict: "Leading" | "Lagging" | "In line" | null;
}

export interface RevisionPeriod {
  period: string; // 0q, +1q, 0y, +1y
  label: string;
  current: number | null;
  ago7: number | null;
  ago30: number | null;
  ago60: number | null;
  ago90: number | null;
  /** Change in the consensus EPS estimate over 30 and 90 days, as a fraction of the old estimate. */
  chg30: number | null;
  chg90: number | null;
  up30: number | null;
  down30: number | null;
}

export interface Revisions {
  periods: RevisionPeriod[];
  /** "Mixed" when periods, or the analysts behind them, disagree on the direction. */
  verdict: "Rising" | "Falling" | "Flat" | "Mixed" | null;
}

export interface Catalyst {
  date: string;
  label: string;
  estimate?: boolean;
}

export interface TimingData {
  ticker: string;
  trend: Trend | null;
  vsMarket: Relative | null;
  vsSector: Relative | null;
  sectorEtf: string | null;
  revisions: Revisions | null;
  catalysts: Catalyst[];
}

/** FOMC decision days (second day of each meeting), from the Fed's published calendar. */
export const FOMC_DECISIONS = [
  "2026-12-09",
  "2027-01-27",
  "2027-03-17",
  "2027-04-28",
  "2027-06-09",
  "2027-07-28",
  "2027-09-15",
  "2027-10-27",
  "2027-11-17",
  "2028-01-26",
];

export function nextFomc(today: string): string | null {
  return FOMC_DECISIONS.find((d) => d >= today) ?? null;
}

export function trendFrom(closes: Point[]): Trend | null {
  if (closes.length < 20) return null;
  const vals = closes.map((p) => p.v);
  const last = closes[closes.length - 1];
  const year = closes.slice(-252);
  const high52 = Math.max(...year.map((p) => p.v));
  const low52 = Math.min(...year.map((p) => p.v));
  const s50 = sma(vals, 50);
  const s200 = sma(vals, 200);
  const price = last.v;
  const verdict: Trend["verdict"] =
    s50 != null && s200 != null && price > s50 && s50 > s200 ? "Uptrend" : s50 != null && s200 != null && price < s50 && s50 < s200 ? "Downtrend" : "Mixed";
  const chart: Trend["chart"] = [];
  let week = "";
  for (let i = Math.max(0, closes.length - 252); i < closes.length; i++) {
    const p = closes[i];
    const k = String(Math.floor((Date.parse(`${p.d}T00:00:00Z`) / 86400_000 + 3) / 7));
    const row = { d: p.d, price: p.v, sma200: sma(vals.slice(0, i + 1), 200) };
    if (k === week) chart[chart.length - 1] = row;
    else {
      chart.push(row);
      week = k;
    }
  }
  return {
    price,
    asOf: last.d,
    sma50: s50,
    sma200: s200,
    vs50: s50 ? price / s50 - 1 : null,
    vs200: s200 ? price / s200 - 1 : null,
    high52,
    low52,
    fromHigh: price / high52 - 1,
    r3m: trailingReturn(closes, 63),
    r6m: trailingReturn(closes, 126),
    r12m: trailingReturn(closes, 252),
    verdict,
    vol: annualVol(vals),
    chart,
  };
}

export function relativeTo(closes: Point[], bench: Point[], against: string): Relative | null {
  if (!closes.length || !bench.length) return null;
  const rel = (n: number) => {
    const a = trailingReturn(closes, n);
    const b = trailingReturn(bench, n);
    return a == null || b == null ? null : a - b;
  };
  const [rel3m, rel6m, rel12m] = [63, 126, 252].map(rel);
  const have = [rel3m, rel6m].filter((x): x is number => x != null);
  const avg = have.length ? have.reduce((a, x) => a + x, 0) / have.length : null;
  return { against, rel3m, rel6m, rel12m, verdict: avg == null ? null : avg > 0.02 ? "Leading" : avg < -0.02 ? "Lagging" : "In line" };
}

type RawTrend = {
  period?: string | null;
  epsTrend?: Record<string, number | null | undefined> | null;
  epsRevisions?: Record<string, number | null | undefined> | null;
};

const LABELS: Record<string, string> = { "0q": "This quarter", "+1q": "Next quarter", "0y": "This fiscal year", "+1y": "Next fiscal year" };
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const change = (now: number | null, then: number | null) => (now == null || then == null || then === 0 ? null : (now - then) / Math.abs(then));

/**
 * Parse Yahoo's earningsTrend into revision rows and judge the direction. Every period votes, so
 * one large percentage change on a small number can't outvote the others.
 */
export function revisionsFrom(trend: RawTrend[]): Revisions | null {
  const periods = trend
    .filter((t) => t.period && LABELS[t.period])
    .map((t): RevisionPeriod => {
      const e = t.epsTrend ?? {};
      const r = t.epsRevisions ?? {};
      const current = num(e.current);
      const ago30 = num(e["30daysAgo"]);
      const ago90 = num(e["90daysAgo"]);
      return {
        period: t.period!,
        label: LABELS[t.period!],
        current,
        ago7: num(e["7daysAgo"]),
        ago30,
        ago60: num(e["60daysAgo"]),
        ago90,
        chg30: change(current, ago30),
        chg90: change(current, ago90),
        up30: num(r.upLast30days),
        down30: num(r.downLast30days),
      };
    })
    .filter((p) => p.current != null);
  if (!periods.length) return null;
  const votes = periods.filter((p) => p.chg90 != null).map((p) => (p.chg90! > 0.01 ? 1 : p.chg90! < -0.01 ? -1 : 0));
  if (!votes.length) return { periods, verdict: null };
  // Analysts raising or cutting their fiscal-year numbers in the last month, as one more vote.
  const years = periods.filter((p) => p.period.endsWith("y"));
  const ups = years.reduce((s, p) => s + (p.up30 ?? 0), 0);
  const downs = years.reduce((s, p) => s + (p.down30 ?? 0), 0);
  if (ups !== downs) votes.push(ups > downs ? 1 : -1);
  const up = votes.includes(1);
  const down = votes.includes(-1);
  return { periods, verdict: up && down ? "Mixed" : up ? "Rising" : down ? "Falling" : "Flat" };
}
