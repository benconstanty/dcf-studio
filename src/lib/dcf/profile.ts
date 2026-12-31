import type { Approach, CompanyData, HistoricalYear } from "./types";

/**
 * What a company's own record says about it: is it cyclical, how fast is it expected to grow,
 * how much do its growth and margins move, and is it living off its cash. The default
 * assumptions are built from these answers, so they fit a grocer and a chip maker alike.
 */

const ok = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const median = (xs: number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function stdev(xs: number[]) {
  if (xs.length < 2) return NaN;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length - 1));
}

const cagr = (first: number, last: number, years: number) =>
  first > 0 && last > 0 && years > 0 ? Math.pow(last / first, 1 / years) - 1 : NaN;

/**
 * Banks, brokers, insurers and similar lenders. Their debt and cash are raw material, not
 * financing, so an enterprise-value (FCFF) model gives nonsense; they get the equity approach.
 * Card networks and payment companies (Yahoo files them under "Credit Services") are left on
 * FCFF because they look like ordinary businesses. Matches Yahoo Finance industry names.
 */
export function isFinancial(c: Pick<CompanyData, "sector" | "industry">): boolean {
  const ind = (c.industry ?? "").toLowerCase();
  if (!ind) return false;
  if (/insurance.?brokers|financial data|stock exchanges/.test(ind)) return false;
  return /^banks|capital markets|^insurance|mortgage finance|financial conglomerates|savings|thrift|reinsurance|broker.?dealer/.test(ind);
}

/** Years with revenue, oldest first. */
export const withRevenue = (h: HistoricalYear[]) => h.filter((y) => y.revenue != null && y.revenue > 0);

/**
 * Growth on the year before, as restated in the same filing when we have it: after a spin-off the
 * old total and the new one aren't the same company. Null when the years aren't consecutive.
 */
export function yearGrowth(y: HistoricalYear, prev: HistoricalYear | undefined): number | null {
  if (!prev || !(Math.abs(Date.parse(y.periodEnd) - Date.parse(prev.periodEnd)) <= 400 * 86400_000)) return null;
  if (ok(y.revenueGrowth)) return y.revenueGrowth;
  return y.revenue && prev.revenue ? y.revenue / prev.revenue - 1 : null;
}

/** Past revenue on today's basis: the latest year, walked back by each year's like-for-like growth. */
export function likeForLikeRevenue(h: HistoricalYear[]): number[] {
  const out = h.map((y) => y.revenue!);
  for (let i = h.length - 1; i > 0; i--) {
    const g = yearGrowth(h[i], h[i - 1]);
    if (g == null || g <= -1) break;
    out[i - 1] = out[i] / (1 + g);
  }
  return out;
}

/** The latest reported period with revenue: trailing twelve months when the 10-Qs give one. */
export function basePeriod(c: CompanyData): HistoricalYear | undefined {
  return c.ttm?.revenue && c.ttm.revenue > 0 ? c.ttm : withRevenue(c.historicals).at(-1);
}

/**
 * Pre-tax margin in the equity approach; operating margin otherwise, or pre-tax margin when
 * operating income is missing. A profit larger than revenue is a one-off gain, not a margin.
 */
export function marginOf(y: HistoricalYear, approach: Approach): number | null {
  if (!ok(y.revenue) || y.revenue <= 0) return null;
  const op = ok(y.operatingIncome) ? y.operatingIncome / y.revenue : null;
  const pre = ok(y.pretaxIncome) ? y.pretaxIncome / y.revenue : null;
  return (approach === "equity" ? [pre] : [op, pre]).find((m) => m != null && m <= 1) ?? null;
}

/**
 * Cyclical: within the history, margins lost at least half of an earlier peak and then won back
 * at least half of that loss. A business that fell and stayed down is in decline, not in a cycle.
 */
export function isCyclical(margins: number[]): boolean {
  for (let i = 0; i < margins.length; i++) {
    const peak = margins[i];
    if (peak < 0.05) continue;
    for (let j = i + 1; j < margins.length; j++) {
      const drop = peak - margins[j];
      if (margins[j] > peak * 0.5 || drop < 0.05) continue;
      if (margins.slice(j + 1).some((m) => m - margins[j] >= drop * 0.5)) return true;
    }
  }
  return false;
}

/** Growth a year to the end of the next fiscal year in the Street's estimates, from the base period. */
export function consensusGrowth(c: CompanyData): { growth: number; endDate: string; analysts: number | null } | null {
  const base = basePeriod(c);
  const last = withRevenue(c.historicals).at(-1);
  const years = c.street?.years ?? [];
  const far = years.at(-1);
  if (!base?.revenue || !last?.revenue || !far?.endDate || !ok(far.revenue) || far.revenue <= 0) return null;
  if (far.analysts != null && far.analysts < 3) return null;
  const from = c.ttm && base === c.ttm ? (c.ttm.flowsEnd ?? c.ttm.periodEnd) : base.periodEnd;
  const t = (Date.parse(far.endDate) - Date.parse(from)) / (365.25 * 86400_000);
  if (!(t >= 0.75 && t <= 3)) return null;
  // Yahoo's own growth rates should walk its estimate back to the last reported year. When they
  // don't, it counts revenue differently (banks) or in another currency: use its rates instead.
  const rates = years.map((y) => y.revenueGrowth);
  const known = rates.every((g): g is number => ok(g) && g > -1);
  const compounded = known ? rates.reduce((s, g) => s * (1 + g), 1) : NaN;
  const consistent = !known || Math.abs(far.revenue / compounded / last.revenue - 1) < 0.1;
  const growth = consistent ? cagr(base.revenue, far.revenue, t) : Math.pow(compounded, 1 / rates.length) - 1;
  return Number.isFinite(growth) ? { growth, endDate: far.endDate, analysts: far.analysts } : null;
}

/** Growth a year that takes revenue from the base period back to its own long-run trend line in five years. */
export function trendGrowth(c: CompanyData): number | null {
  const h = withRevenue(c.historicals);
  const base = basePeriod(c);
  if (h.length < 5 || !base?.revenue) return null;
  const y = likeForLikeRevenue(h).map((x) => Math.log(x));
  const mid = (h.length - 1) / 2;
  const mean = y.reduce((s, v) => s + v, 0) / y.length;
  const slope = y.reduce((s, v, i) => s + (i - mid) * (v - mean), 0) / y.reduce((s, _, i) => s + (i - mid) ** 2, 0);
  const inFiveYears = mean + slope * (h.length - 1 - mid + 5);
  return Math.exp((inFiveYears - Math.log(base.revenue)) / 5) - 1;
}

export interface GrowthOutlook {
  growth: number;
  years: number;
  basis: string;
}

/** The starting growth rate, how long it lasts, and where it came from. */
export function growthOutlook(c: CompanyData, cyclical: boolean): GrowthOutlook {
  const h = withRevenue(c.historicals);
  const n = h.length;
  const rev = likeForLikeRevenue(h);
  const street = consensusGrowth(c);
  const trend = cyclical ? trendGrowth(c) : null;
  const past = n >= 4 ? cagr(rev[n - 4], rev[n - 1], 3) : n >= 2 ? cagr(rev[0], rev[n - 1], n - 1) : NaN;

  let raw = 0.05;
  let basis = "No revenue history or estimates: a 5% placeholder.";
  if (trend != null) {
    raw = street ? (trend + street.growth) / 2 : trend;
    basis = street
      ? "Cyclical: halfway between analysts' estimates and a return to its long-run sales trend."
      : "Cyclical: the rate that returns sales to their long-run trend in five years.";
  } else if (street) {
    raw = street.growth;
    basis = `Analysts' consensus to ${street.endDate.slice(0, 7)}${street.analysts ? ` (${street.analysts} analysts)` : ""}.`;
  } else if (Number.isFinite(past)) {
    raw = past;
    basis = `Its own growth over the last ${Math.min(3, n - 1)} fiscal years.`;
  }
  const growth = clamp(raw, -0.1, 0.4);
  if (growth !== raw) basis += ` Limited to ${Math.round(growth * 100)}%.`;
  // Fast growth fades sooner: few companies hold 25% for five years.
  const years = growth > 0.25 ? 3 : growth > 0.15 ? 4 : 5;
  return { growth, years, basis };
}

export interface MarginOutlook {
  current: number;
  target: number;
  cyclical: boolean;
  basis: string;
}

export function marginOutlook(c: CompanyData, approach: Approach): MarginOutlook {
  const h = withRevenue(c.historicals);
  const base = basePeriod(c);
  // Operating and pre-tax margins aren't comparable: when today's is an operating margin, use only years that have one.
  const operating = approach === "firm" && ok(base?.operatingIncome) && h.filter((y) => ok(y.operatingIncome)).length >= 3;
  const annual = h.filter((y) => !operating || ok(y.operatingIncome)).map((y) => marginOf(y, approach)).filter(ok);
  const latest = base ? marginOf(base, approach) : null;
  const all = c.ttm && base === c.ttm && latest != null ? [...annual, latest] : annual;
  if (!all.length) return { current: 0.1, target: 0.1, cyclical: false, basis: "No margin history: a 10% placeholder." };
  const current = clamp(latest ?? all.at(-1)!, -10, 0.85);
  const cyclical = isCyclical(all);
  if (cyclical) {
    return { current, target: clamp(median(annual), -10, 0.7), cyclical, basis: `Cyclical: the median of its last ${annual.length} fiscal years, not today's level.` };
  }
  const recent = median(all.slice(-3));
  return { current, target: clamp((current + recent) / 2, -10, 0.7), cyclical, basis: "Midway between today's margin and its three-year median." };
}

/** One standard deviation for the two inputs that matter most, from the company's own record. */
export interface Uncertainty {
  growth: number; // of the average growth rate over the next five years
  margin: number; // of the long-run margin
}

export const DEFAULT_UNCERTAINTY: Uncertainty = { growth: 0.03, margin: 0.025 };

export function uncertaintyOf(c: CompanyData, approach: Approach, targetMargin: number): Uncertainty {
  const h = withRevenue(c.historicals);
  const growth = h.slice(1).map((y, i) => yearGrowth(y, h[i])).filter(ok);
  const margins = h.map((y) => marginOf(y, approach)).filter(ok);
  const moves = margins.slice(1).map((m, i) => m - margins[i]);
  // Good and bad years partly cancel, so a five-year average moves by the yearly swing ÷ √5.
  const g = growth.length >= 3 ? stdev(growth) / Math.sqrt(5) : DEFAULT_UNCERTAINTY.growth;
  // A margin swing is kept in proportion to the margin: 4 points is noise for a software
  // company and the whole profit of a grocer.
  const size = Math.abs(targetMargin);
  const m = moves.length >= 3 ? stdev(moves) : size * 0.2;
  const round = (x: number) => Math.round(x * 1000) / 1000;
  return {
    growth: round(clamp(g, 0.01, 0.08)),
    margin: round(Math.max(0.002, Math.min(0.12, clamp(m, size * 0.1, size * 0.35)))),
  };
}

/** Cash used in a year after investment (operating cash flow less capex), or null when it generates cash. */
export function annualBurn(c: CompanyData): number | null {
  const y = basePeriod(c) ?? c.historicals.at(-1);
  if (!y) return null;
  const fcf = ok(y.operatingCashFlow) ? y.operatingCashFlow - (y.capex ?? 0) : ok(y.operatingIncome) ? y.operatingIncome : null;
  return fcf != null && fcf < 0 ? -fcf : null;
}

/** Living off its cash: running the business uses cash equal to more than half its revenue, so its margins say nothing. */
export function isBurning(c: CompanyData): boolean {
  const y = basePeriod(c);
  const fromOperations = y?.operatingCashFlow ?? y?.operatingIncome;
  return y?.revenue != null && fromOperations != null && -fromOperations > y.revenue * 0.5;
}
