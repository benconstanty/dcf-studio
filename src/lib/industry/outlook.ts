import type { AnnualAgg, CompanyFin } from "./frames";
import type { CompanyRow } from "./market";

/** Where the industry could go: a stated fade from today's growth, and the growth today's prices need. */

/** Long-run nominal growth: no industry outgrows the economy forever. */
export const LONG_RUN = 0.04;
const FADE = 0.8;
const TAX = 0.24;

export const fadePath = (start: number, years: number, longRun = LONG_RUN) => Array.from({ length: years }, (_, i) => longRun + (start - longRun) * FADE ** i);
export const cagrOf = (g: number[]) => g.reduce((a, x) => a * (1 + x), 1) ** (1 / g.length) - 1;

export interface Outlook {
  start: number;
  startSource: string;
  /** Five-year compound growth. */
  bear: number;
  base: number;
  bull: number;
  base10: number;
  sd: number;
  path: { year: number; base: number; bear: number; bull: number }[];
}

export function outlookFrom(input: { consensus: number | null; latest: number | null; history: (number | null)[]; revenue: number; fromYear: number }): Outlook | null {
  const h = input.history.filter((x): x is number => x != null);
  const [start, startSource] =
    input.consensus != null
      ? [input.consensus, "analyst consensus for next year"]
      : input.latest != null
        ? [input.latest, "the latest quarter's growth"]
        : h.length >= 3
          ? [h.slice(-3).reduce((a, x) => a + x, 0) / 3, "the last three years' growth"]
          : [null, ""];
  if (start == null) return null;
  const g0 = Math.min(0.6, Math.max(-0.2, start));
  const mean = h.reduce((a, x) => a + x, 0) / (h.length || 1);
  // Half of yearly swings persist, so a 5-year average is less volatile than one year but more than sd/√5.
  const sd = h.length >= 4 ? Math.sqrt(h.reduce((a, x) => a + (x - mean) ** 2, 0) / (h.length - 1)) : 0.08;
  const band = Math.max(0.015, (1.28 * Math.min(0.2, sd) * Math.sqrt(2)) / Math.sqrt(5));
  const base = cagrOf(fadePath(g0, 5));
  const at = (c: number, y: number) => input.revenue * (1 + c) ** y;
  const path = [{ year: input.fromYear, base: input.revenue, bear: input.revenue, bull: input.revenue }];
  let level = input.revenue;
  fadePath(g0, 5).forEach((g, i) => {
    level *= 1 + g;
    const k = at(base, i + 1);
    path.push({ year: input.fromYear + i + 1, base: level, bear: (level * at(base - band, i + 1)) / k, bull: (level * at(base + band, i + 1)) / k });
  });
  return { start: g0, startSource, bear: base - band, base, bull: base + band, base10: cagrOf(fadePath(g0, 10)), sd, path };
}

export interface ProfitRow {
  ticker: string;
  name: string;
  revenue: number;
  /** Operating profit after a 24% tax. */
  nopat: number;
  capital: number;
  roic: number | null;
  /** Dollars earned above the cost of capital. */
  economicProfit: number;
}

/** Economic profit = after-tax operating profit − cost of capital × capital invested (Mauboussin's profit pool). */
export function profitPool(rows: CompanyRow[], fins: Map<number, CompanyFin>, wacc: number): ProfitRow[] {
  return rows.flatMap((r) => {
    const f = r.cik != null ? fins.get(r.cik) : undefined;
    if (!f?.ttmRevenue || f.ttmProfit == null || f.equity == null || r.netDebt == null) return [];
    const capital = Math.max(0, f.equity + r.netDebt);
    const nopat = f.ttmProfit > 0 ? f.ttmProfit * (1 - TAX) : f.ttmProfit;
    return [{ ticker: r.ticker, name: r.name, revenue: f.ttmRevenue, nopat, capital, roic: capital > 0.05 * f.ttmRevenue ? nopat / capital : null, economicProfit: nopat - wacc * capital }];
  });
}

export interface Implied {
  /** Yearly revenue growth for ten years that justifies today's enterprise value. */
  growth: number;
  margin: number;
  marginNow: number;
  wacc: number;
  ev: number;
  revenue: number;
  salesToCapital: number;
  companies: number;
  /** True when no growth in the searched range reaches the price. */
  capped: boolean;
}

/** Enterprise value of ten years at growth g, then the long-run rate, with margins moving to their target over five years. */
export function valueAtGrowth(g: number, p: { revenue: number; marginNow: number; margin: number; wacc: number; salesToCapital: number }): number {
  let rev = p.revenue;
  let pv = 0;
  let nopat = 0;
  for (let y = 1; y <= 10; y++) {
    const next = rev * (1 + g);
    const m = p.marginNow + (p.margin - p.marginNow) * Math.min(1, y / 5);
    nopat = next * m * (m > 0 ? 1 - TAX : 1);
    pv += (nopat - (next - rev) / p.salesToCapital) / (1 + p.wacc) ** (y - 0.5);
    rev = next;
  }
  const lr = Math.min(LONG_RUN, p.wacc - 0.015);
  const terminal = (nopat * (1 + lr) * (1 - lr / Math.max(p.wacc, 0.12))) / (p.wacc - lr);
  return pv + terminal / (1 + p.wacc) ** 9.5;
}

export function impliedGrowth(rows: CompanyRow[], fins: Map<number, CompanyFin>, wacc: number, matureMargin?: number, tenYearMargin?: number | null): Implied | null {
  let ev = 0;
  let revenue = 0;
  let profit = 0;
  let capital = 0;
  let companies = 0;
  for (const r of rows) {
    const f = r.cik != null ? fins.get(r.cik) : undefined;
    if (r.ev == null || r.ev <= 0 || !f?.ttmRevenue || f.ttmProfit == null) continue;
    ev += r.ev;
    revenue += f.ttmRevenue;
    profit += f.ttmProfit;
    capital += Math.max(0, (f.equity ?? 0) + (r.netDebt ?? 0));
    companies++;
  }
  if (companies < 4 || revenue <= 0) return null;
  const marginNow = profit / revenue;
  // Boom margins rarely last: ease halfway back toward the ten-year average unless a mature level is set.
  const margin = matureMargin != null ? Math.max(matureMargin, marginNow) : tenYearMargin != null ? (marginNow + tenYearMargin) / 2 : marginNow;
  if (margin < 0.03) return null;
  const salesToCapital = Math.min(3, Math.max(0.5, capital > 0 ? revenue / capital : 1.5));
  const p = { revenue, marginNow, margin, wacc, salesToCapital };
  let lo = -0.1;
  let hi = 0.6;
  // Where new sales earn less than the cost of capital, growth lowers value and no growth rate explains the price.
  if (valueAtGrowth(hi, p) <= valueAtGrowth(lo, p)) return null;
  const capped = valueAtGrowth(hi, p) < ev || valueAtGrowth(lo, p) > ev;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (valueAtGrowth(mid, p) < ev) lo = mid;
    else hi = mid;
  }
  return { growth: (lo + hi) / 2, margin, marginNow, wacc, ev, revenue, salesToCapital, companies, capped };
}

export type CycleStage = "Capital flooding in" | "Overbuilt" | "Capital leaving" | "Disciplined" | "Balanced";
export interface CapitalCycle {
  stage: CycleStage;
  summary: string;
  /** Capex over sales now, against the average of the earlier years. */
  capexNow: number;
  capexAvg: number;
  marginNow: number;
  marginAvg: number;
}
const CYCLE: Record<CycleStage, string> = {
  "Capital flooding in": "Profits and capital spending are both above their long-run average. High returns attract new supply, which usually lowers returns a few years later.",
  Overbuilt: "Companies are spending more than usual while earning less than usual. New supply is arriving into weaker returns, the hardest part of the cycle.",
  "Capital leaving": "Spending and profits are both below average. Supply is shrinking, which is what usually sets up the next recovery.",
  Disciplined: "Profits are above average and spending isn't. Returns tend to last longest when companies hold back like this.",
  Balanced: "Spending and margins are both close to their long-run average, so the capital cycle isn't giving a strong signal.",
};

/** Marathon's capital cycle, read from capex intensity and margins against the industry's own history. */
export function capitalCycle(years: AnnualAgg[]): CapitalCycle | null {
  const ok = years.filter((y) => y.capexToSales != null && y.opMargin != null);
  if (ok.length < 5) return null;
  const now = ok[ok.length - 1];
  const past = ok.slice(0, -1);
  const avg = (f: (y: AnnualAgg) => number) => past.reduce((s, y) => s + f(y), 0) / past.length;
  const capexAvg = avg((y) => y.capexToSales!);
  const marginAvg = avg((y) => y.opMargin!);
  const c = capexAvg ? now.capexToSales! / capexAvg - 1 : 0;
  const m = now.opMargin! - marginAvg;
  const hiC = c > 0.1;
  const loC = c < -0.1;
  const stage: CycleStage =
    Math.abs(c) <= 0.1 && Math.abs(m) <= 0.01 ? "Balanced" : hiC && m > 0 ? "Capital flooding in" : hiC ? "Overbuilt" : m > 0 ? "Disciplined" : loC ? "Capital leaving" : "Balanced";
  return { stage, summary: CYCLE[stage], capexNow: now.capexToSales!, capexAvg, marginNow: now.opMargin!, marginAvg };
}
