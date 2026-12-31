import { combine, latest, pctChangeOver, shiftDate, valueAt, weekly, type Point } from "@/lib/macro/series";

/** Price, volume and flow maths for a basket of stocks or one ETF. Pure functions over daily bars. */

export interface Bar {
  d: string;
  /** Adjusted close, for returns. */
  c: number;
  /** Raw high, low, close and volume, for where in the day's range it closed. */
  h: number;
  l: number;
  rc: number;
  v: number;
}
export const closesOf = (b: Bar[]): Point[] => b.map((x) => ({ d: x.d, v: x.c }));

const D = { m1: 30, m3: 91, m6: 182, m12: 365 } as const;
export interface Returns {
  r1m: number | null;
  r3m: number | null;
  r6m: number | null;
  r12m: number | null;
}
export const returnsOf = (s: Point[]): Returns => ({
  r1m: pctChangeOver(s, D.m1),
  r3m: pctChangeOver(s, D.m3),
  r6m: pctChangeOver(s, D.m6),
  r12m: pctChangeOver(s, D.m12),
});
export function relativeReturns(s: Point[], bench: Point[]): Returns {
  const a = returnsOf(s);
  const b = returnsOf(bench);
  const sub = (x: number | null, y: number | null) => (x == null || y == null ? null : x - y);
  return { r1m: sub(a.r1m, b.r1m), r3m: sub(a.r3m, b.r3m), r6m: sub(a.r6m, b.r6m), r12m: sub(a.r12m, b.r12m) };
}

const moneyFlow = (b: Bar) => (b.h > b.l ? ((b.rc - b.l - (b.h - b.rc)) / (b.h - b.l)) * b.v * b.rc : 0);

/**
 * Chaikin-style money flow over the last n sessions, pooled across the basket in dollars: +1 means every
 * dollar traded in days that closed at the high, −1 at the low. An estimate of buying pressure, not fund flows.
 */
export function flowRatio(baskets: Bar[][], n: number, skip = 0): number | null {
  let f = 0;
  let v = 0;
  for (const bars of baskets)
    for (const b of bars.slice(-n - skip, skip ? -skip : undefined)) {
      f += moneyFlow(b);
      v += b.v * b.rc;
    }
  return v ? f / v : null;
}

/** Average daily dollars traded over the last 21 sessions against the last 252. */
export function volumeSurge(baskets: Bar[][]): number | null {
  const avg = (n: number) => baskets.reduce((s, b) => s + b.slice(-n).reduce((a, x) => a + x.v * x.rc, 0) / Math.max(1, Math.min(n, b.length)), 0);
  const long = avg(252);
  return long ? avg(21) / long - 1 : null;
}

/** An index of a basket: daily returns weighted by today's market value, base 100. */
export function basketIndex(baskets: { closes: Point[]; weight: number }[]): Point[] {
  const dates = [...new Set(baskets.flatMap((b) => b.closes.map((p) => p.d)))].sort();
  const maps = baskets.map((b) => ({ m: new Map(b.closes.map((p) => [p.d, p.v])), w: b.weight }));
  // Hold each weight's starting value so the last day's weights equal today's market values.
  const last = maps.map((x, i) => latest(baskets[i].closes)?.v ?? 0);
  const units = maps.map((x, i) => (last[i] ? x.w / last[i] : 0));
  const prev: (number | null)[] = maps.map(() => null);
  let level = 100;
  const out: Point[] = [];
  for (const d of dates) {
    let a = 0;
    let b = 0;
    maps.forEach((x, i) => {
      const p = x.m.get(d);
      if (p == null) return;
      if (prev[i] != null) {
        a += units[i] * p;
        b += units[i] * prev[i]!;
      }
      prev[i] = p;
    });
    if (b > 0) level *= a / b;
    out.push({ d, v: level });
  }
  return out;
}

const ema = (xs: number[], n: number) => {
  const k = 2 / (n + 1);
  const out: number[] = [];
  xs.forEach((x, i) => out.push(i ? x * k + out[i - 1] * (1 - k) : x));
  return out;
};

export type RotationQuadrant = "Leading" | "Weakening" | "Lagging" | "Improving";
export interface Rotation {
  /** Relative strength against its own six-month trend, in percent. */
  strength: number;
  /** Four-week change in that strength. */
  momentum: number;
  quadrant: RotationQuadrant;
  /** Weekly trail, oldest first. */
  tail: { x: number; y: number }[];
}
/**
 * A rotation map in the style of Relative Rotation Graphs. The JdK formulas are proprietary, so this uses
 * a simple stand-in: the 10-week average of price relative to the S&P 500 over its 30-week average.
 */
export function rotationOf(s: Point[], bench: Point[], tailWeeks = 8): Rotation | null {
  const rs = weekly(combine(s, bench, (a, b) => a / b)).map((p) => p.v);
  if (rs.length < 40) return null;
  const fast = ema(rs, 10);
  const slow = ema(rs, 30);
  const x = fast.map((f, i) => (f / slow[i] - 1) * 100);
  const pts = x.map((v, i) => ({ x: v, y: i >= 4 ? v - x[i - 4] : 0 }));
  const end = pts[pts.length - 1];
  return {
    strength: end.x,
    momentum: end.y,
    quadrant: end.x >= 0 ? (end.y >= 0 ? "Leading" : "Weakening") : end.y >= 0 ? "Improving" : "Lagging",
    tail: pts.slice(-tailWeeks),
  };
}

export interface Sensitivity {
  id: string;
  label: string;
  /** What one step of the factor is, e.g. "+25bp". */
  step: string;
  /** Industry return beyond the S&P 500 for one step of the factor. */
  beta: number;
  t: number;
  weeks: number;
  /** The factor's own move over the last 3 months, in steps. */
  move3m: number | null;
}
export interface Factor {
  id: string;
  label: string;
  step: string;
  /** Weekly factor change, already in steps. */
  change: (now: number, was: number) => number;
  series: Point[];
}

/** Univariate regression of weekly returns beyond the market on each factor's weekly change. */
export function sensitivities(index: Point[], bench: Point[], factors: Factor[], weeks = 104): Sensitivity[] {
  const w = weekly(index).slice(-weeks - 1);
  const rows = w.slice(1).flatMap((p, i) => {
    const b0 = valueAt(bench, w[i].d);
    const b1 = valueAt(bench, p.d);
    return b0 && b1 ? [{ d0: w[i].d, d1: p.d, y: p.v / w[i].v - 1 - (b1 / b0 - 1) }] : [];
  });
  return factors.flatMap((f) => {
    const xy = rows.flatMap((r) => {
      const a = valueAt(f.series, r.d0);
      const b = valueAt(f.series, r.d1);
      return a && b ? [[f.change(b, a), r.y]] : [];
    });
    const n = xy.length;
    if (n < 40) return [];
    const mx = xy.reduce((s, p) => s + p[0], 0) / n;
    const my = xy.reduce((s, p) => s + p[1], 0) / n;
    const sxx = xy.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    if (sxx < 1e-9) return [];
    const beta = xy.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx;
    const sse = xy.reduce((s, p) => s + (p[1] - my - beta * (p[0] - mx)) ** 2, 0);
    const se = Math.sqrt(sse / (n - 2) / sxx);
    const last = latest(f.series);
    const then = last ? valueAt(f.series, shiftDate(last.d, -91)) : null;
    return [{ id: f.id, label: f.label, step: f.step, beta, t: se ? beta / se : 0, weeks: n, move3m: last && then ? f.change(last.v, then) : null }];
  });
}
/** |t| above this counts as a real link. Stricter than 2 because several factors are tested at once. */
export const T_CUTOFF = 2.5;

export interface CompanyRow {
  ticker: string;
  name: string;
  cik: number | null;
  marketCap: number;
  price: number | null;
  change1d: number | null;
  r3m: number | null;
  r12m: number | null;
  above50: boolean | null;
  above200: boolean | null;
  fromHigh: number | null;
  pe: number | null;
  forwardPE: number | null;
  priceToBook: number | null;
  /** The fields below need a call per company, so only the largest names have them. */
  detail: boolean;
  netDebt: number | null;
  ev: number | null;
  /** Trailing revenue in US dollars. */
  revenue: number | null;
  revenueGrowth: number | null;
  grossMargin: number | null;
  opMargin: number | null;
  fcf: number | null;
  fcfMargin: number | null;
  ntmRevenue: number | null;
  /** Consensus revenue growth, this fiscal year and next. */
  growthThis: number | null;
  growthNext: number | null;
  epsChange90: number | null;
  epsUp30: number | null;
  epsDown30: number | null;
  targetUpside: number | null;
  insiderNet: number | null;
  roe: number | null;
}

/** Next-twelve-month revenue, blending this and next fiscal year's estimates by the time left in this one. */
export function ntmFrom(thisYear: number | null, nextYear: number | null, endThis: string | null, today: string): number | null {
  if (thisYear == null || nextYear == null || !endThis) return null;
  const left = Math.min(1, Math.max(0, (Date.parse(endThis) - Date.parse(today)) / 86400_000 / 365));
  return thisYear * left + nextYear * (1 - left);
}

export const median = (xs: (number | null | undefined)[]): number | null => {
  const s = xs.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const shareOf = <T,>(xs: T[], f: (x: T) => boolean | null): number | null => {
  const r = xs.map(f).filter((x): x is boolean => x != null);
  return r.length ? r.filter(Boolean).length / r.length : null;
};
/** Σa ÷ Σb over rows where both exist. */
export function pooled<T>(xs: T[], a: (x: T) => number | null, b: (x: T) => number | null): number | null {
  let p = 0;
  let q = 0;
  for (const x of xs) {
    const m = a(x);
    const n = b(x);
    if (m == null || n == null || !Number.isFinite(m) || !Number.isFinite(n)) continue;
    p += m;
    q += n;
  }
  return q > 0 ? p / q : null;
}

export interface MarketData {
  id: string;
  asOf: string;
  /** How many companies the source lists for the industry, before the size cut. */
  listed: number;
  source: "screener" | "list";
  companies: CompanyRow[];
  /** Weekly levels of the industry and the S&P 500, both starting at 100. */
  chart: { d: string; industry: number; market: number }[];
  returns: Returns;
  relative: Returns;
  /** Equal-weight 3-month return minus market-weight: positive means the average stock beats the giants. */
  equalMinusCap3m: number | null;
  flow: number | null;
  flowPrior: number | null;
  volumeSurge: number | null;
  rotation: Rotation | null;
  sensitivities: Sensitivity[];
  riskFree: number | null;
  notes: string[];
}

export function marketTotals(rows: CompanyRow[]) {
  const d = rows.filter((r) => r.detail);
  const cap = rows.reduce((s, r) => s + r.marketCap, 0);
  const up = d.reduce((s, r) => s + (r.epsUp30 ?? 0), 0);
  const down = d.reduce((s, r) => s + (r.epsDown30 ?? 0), 0);
  // Total earnings over total value handles loss-makers, which an average of P/Es can't.
  const fwdEarnings = pooled(rows.filter((r) => r.forwardPE != null && r.forwardPE !== 0), (r) => r.marketCap / r.forwardPE!, (r) => r.marketCap);
  return {
    cap,
    detailed: d.length,
    detailedCap: cap ? d.reduce((s, r) => s + r.marketCap, 0) / cap : 0,
    above50: shareOf(rows, (r) => r.above50),
    above200: shareOf(rows, (r) => r.above200),
    evSalesNtm: median(d.map((r) => (r.ev != null && r.ntmRevenue ? r.ev / r.ntmRevenue : null))),
    forwardPE: fwdEarnings && fwdEarnings > 0 ? 1 / fwdEarnings : null,
    medianPE: median(rows.map((r) => (r.forwardPE != null && r.forwardPE > 0 ? r.forwardPE : null))),
    priceToBook: median(rows.map((r) => (r.priceToBook != null && r.priceToBook > 0 ? r.priceToBook : null))),
    roe: median(d.map((r) => r.roe)),
    growthThis: pooled(d.filter((r) => r.growthThis != null && r.revenue), (r) => r.revenue! * r.growthThis!, (r) => r.revenue),
    growthNext: pooled(d.filter((r) => r.growthNext != null && r.revenue), (r) => r.revenue! * r.growthNext!, (r) => r.revenue),
    fcfYield: pooled(d.filter((r) => r.fcf != null), (r) => r.fcf, (r) => r.marketCap),
    fcfMargin: pooled(d.filter((r) => r.fcf != null), (r) => r.fcf, (r) => r.revenue),
    epsChange90: median(d.map((r) => r.epsChange90)),
    revisionBreadth: up + down >= 10 ? (up - down) / (up + down) : null,
    revisionCount: up + down,
    raised: shareOf(d, (r) => (r.epsChange90 == null ? null : r.epsChange90 > 0)),
    targetUpside: median(d.map((r) => r.targetUpside)),
    insiderBuying: shareOf(d, (r) => (r.insiderNet == null || r.insiderNet === 0 ? null : r.insiderNet > 0)),
    ruleOf40: shareOf(d, (r) => (r.revenueGrowth == null || r.fcfMargin == null ? null : r.revenueGrowth + r.fcfMargin >= 0.4)),
    top5: cap ? [...rows].sort((a, b) => b.marketCap - a.marketCap).slice(0, 5).reduce((s, r) => s + r.marketCap, 0) / cap : null,
  };
}
export type MarketTotals = ReturnType<typeof marketTotals>;

/**
 * Consensus growth for this fiscal year and next. Yahoo sometimes compares an estimate with a year-ago figure in
 * another currency or accounting basis (Mitsubishi UFJ showed +120% and +102%), so next year comes from the two
 * estimates themselves, and a jump or fall the reported growth contradicts is dropped.
 */
export function consensusGrowth(x: { r0: number | null; r1: number | null; this: number | null; next: number | null; reported: number | null }) {
  const growthNext = x.r0 && x.r1 && x.r0 > 0 ? x.r1 / x.r0 - 1 : x.next;
  const jump = x.this != null && x.reported != null && ((x.this > 0.8 && x.reported < x.this / 3) || (x.this < -0.2 && x.reported > 0.2));
  return { growthThis: jump ? null : x.this, growthNext };
}

/** Yahoo divides some foreign listings' price by the book value of a different share. P/E times ROE should be close to P/B. */
export function saneBook(pb: number | null, pe: number | null, roe: number | null): number | null {
  if (pb == null || pe == null || roe == null || pe <= 0 || roe <= 0) return pb;
  const ratio = pb / (pe * roe);
  return ratio > 3 || ratio < 1 / 3 ? null : pb;
}
