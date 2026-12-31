/**
 * Turns SEC XBRL "frames" (one concept, one period, every filer) into industry totals.
 * Pure functions: the network lives in lib/data/frames.ts.
 */
/** [cik, value, start day, end day]; days since 1970. Balance-sheet facts have start = end. */
export type Fact = [number, number, number, number];
export type Frame = Map<number, Fact>;
/** metric → period ("2025" or "2025Q3") → facts by company. */
export type FrameSet = Record<string, Record<string, Frame>>;

export const dayNum = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400_000);

export interface RawFrame {
  data?: { cik: number; val: number; start?: string; end: string }[];
}
export function compactFrame(j: RawFrame): Fact[] {
  return (j.data ?? []).flatMap((x): Fact[] => {
    if (!Number.isFinite(x.val) || !x.cik) return [];
    const end = dayNum(x.end);
    return [[x.cik, x.val, x.start ? dayNum(x.start) : end, end]];
  });
}

/** First tag in the list wins per company, so a renamed concept still fills the gap. */
export function mergeTags(frames: Fact[][], only?: Set<number>): Frame {
  const out: Frame = new Map();
  for (const f of frames) for (const x of f) if ((!only || only.has(x[0])) && !out.has(x[0])) out.set(x[0], x);
  return out;
}

/** "2026Q1" shifted by n quarters. */
export function shiftQuarter(q: string, n: number): string {
  const i = Number(q.slice(0, 4)) * 4 + Number(q[5]) - 1 + n;
  return `${Math.floor(i / 4)}Q${(((i % 4) + 4) % 4) + 1}`;
}
export function quarterOfDay(day: number): string {
  const t = new Date(day * 86400_000);
  return `${t.getUTCFullYear()}Q${Math.floor(t.getUTCMonth() / 3) + 1}`;
}

/**
 * Companies don't file a fourth-quarter report, only the full year. Rebuild the missing quarter as the
 * year minus the three reported quarters, when exactly three sit inside that year.
 */
export function fillFourthQuarters(quarters: Record<string, Frame>, annual: Record<string, Frame>): Record<string, Frame> {
  const out: Record<string, Frame> = Object.fromEntries(Object.entries(quarters).map(([k, v]) => [k, new Map(v)]));
  const byCik = new Map<number, Fact[]>();
  for (const f of Object.values(quarters)) for (const x of f.values()) byCik.set(x[0], [...(byCik.get(x[0]) ?? []), x]);
  for (const year of Object.values(annual))
    for (const [cik, a] of year) {
      const inside = (byCik.get(cik) ?? []).filter((q) => q[2] >= a[2] - 10 && q[3] <= a[3] + 10).sort((x, y) => x[2] - y[2]);
      if (inside.length !== 3) continue;
      // Walk the year to find the uncovered stretch.
      let from = a[2];
      let gap: [number, number] | null = null;
      for (const q of inside) {
        if (q[2] - from > 45) gap = [from, q[2] - 1];
        from = q[3] + 1;
      }
      if (a[3] - from > 45) gap = [from, a[3]];
      if (!gap || gap[1] - gap[0] > 125) continue;
      const key = quarterOfDay(Math.round((gap[0] + gap[1]) / 2));
      if (!out[key]) continue;
      if (!out[key].has(cik)) out[key].set(cik, [cik, a[1] - inside.reduce((s, q) => s + q[1], 0), gap[0], gap[1]]);
    }
  return out;
}

const val = (set: FrameSet, metric: string, period: string, cik: number) => set[metric]?.[period]?.get(cik)?.[1] ?? null;
const ratio = (a: number, b: number) => (b ? a / b : null);

/** Year-on-year change a filing error could explain but a business rarely does. */
const broken = (now: number, was: number) => was > 50e6 && (now / was > 20 || now / was < 0.03);

interface Matched {
  growth: number | null;
  n: number;
  growing: number | null;
  /** Prior-period revenue of the matched companies over that of every company in the prior period. */
  coverage: number;
}
/** Growth measured only on companies present in both periods, so listings and gaps don't distort it. */
export function matchedGrowth(now: Frame | undefined, was: Frame | undefined): Matched {
  if (!now || !was) return { growth: null, n: 0, growing: null, coverage: 0 };
  let a = 0;
  let b = 0;
  let n = 0;
  let up = 0;
  let all = 0;
  for (const [cik, f] of was) {
    if (f[1] <= 0) continue;
    all += f[1];
    const x = now.get(cik);
    if (!x || x[1] <= 0 || broken(x[1], f[1])) continue;
    a += x[1];
    b += f[1];
    n++;
    if (x[1] > f[1]) up++;
  }
  return { growth: b ? a / b - 1 : null, n, growing: n ? up / n : null, coverage: all ? b / all : 0 };
}

/** Sum of a metric over companies that also report revenue, divided by that revenue. */
function toSales(set: FrameSet, metric: string, period: string, only?: (cik: number) => boolean) {
  let a = 0;
  let b = 0;
  for (const [cik, r] of set.revenue?.[period] ?? []) {
    const m = val(set, metric, period, cik);
    if (m == null || r[1] <= 0 || (only && !only(cik))) continue;
    a += m;
    b += r[1];
  }
  return ratio(a, b);
}
const sum = (f?: Frame) => (f ? [...f.values()].reduce((s, x) => s + x[1], 0) : 0);

export interface AnnualAgg {
  year: string;
  companies: number;
  revenue: number;
  growth: number | null;
  growing: number | null;
  grossMargin: number | null;
  opMargin: number | null;
  netMargin: number | null;
  fcfMargin: number | null;
  capexToSales: number | null;
  rdToSales: number | null;
  sbcToSales: number | null;
  capexGrowth: number | null;
  assetGrowth: number | null;
  /** Share of companies with positive operating (or net) income. */
  profitable: number | null;
  /** Dollars deployed. Null where the year has no data for that line. */
  alloc: { capex: number; rd: number; acquisitions: number; buybacks: number; dividends: number } | null;
  issued: number | null;
  top4: number | null;
  hhi: number | null;
}

export const MIN_COVERAGE = 0.7;

export function annualAggregates(set: FrameSet, years: string[]): AnnualAgg[] {
  const out: AnnualAgg[] = [];
  for (const [i, y] of years.entries()) {
    const rev = set.revenue?.[y];
    if (!rev?.size) continue;
    const prior = years[i - 1] ?? "";
    const g = matchedGrowth(rev, set.revenue?.[prior]);
    // The newest year fills up as companies file. Until most have, totals would show a false drop.
    if (set.revenue?.[prior]?.size && g.coverage < MIN_COVERAGE) continue;
    const revenue = [...rev.values()].filter((x) => x[1] > 0);
    const total = revenue.reduce((s, x) => s + x[1], 0);
    const shares = revenue.map((x) => x[1] / total).sort((a, b) => b - a);
    const profitTag = set.operatingIncome?.[y]?.size ? "operatingIncome" : "netIncome";
    const profits = [...(set[profitTag]?.[y] ?? new Map()).values()] as Fact[];
    const cfo = toSales(set, "cfo", y, (c) => val(set, "capex", y, c) != null);
    const capexOfThose = toSales(set, "capex", y, (c) => val(set, "cfo", y, c) != null);
    const hasAlloc = !!set.buybacks?.[y]?.size && !!set.capex?.[y]?.size;
    out.push({
      year: y,
      companies: revenue.length,
      revenue: total,
      growth: g.growth,
      growing: g.growing,
      grossMargin: toSales(set, "grossProfit", y),
      opMargin: toSales(set, "operatingIncome", y),
      netMargin: toSales(set, "netIncome", y),
      fcfMargin: cfo != null && capexOfThose != null ? cfo - capexOfThose : null,
      capexToSales: toSales(set, "capex", y),
      rdToSales: toSales(set, "rd", y),
      sbcToSales: toSales(set, "sbc", y),
      capexGrowth: matchedGrowth(set.capex?.[y], set.capex?.[prior]).growth,
      assetGrowth: matchedGrowth(set.assets?.[y], set.assets?.[prior]).growth,
      profitable: profits.length ? profits.filter((x) => x[1] > 0).length / profits.length : null,
      alloc: hasAlloc
        ? { capex: sum(set.capex?.[y]), rd: sum(set.rd?.[y]), acquisitions: sum(set.acquisitions?.[y]), buybacks: sum(set.buybacks?.[y]), dividends: sum(set.dividends?.[y]) }
        : null,
      issued: set.issued?.[y]?.size ? sum(set.issued[y]) : null,
      top4: shares.length >= 4 ? shares.slice(0, 4).reduce((a, b) => a + b, 0) : null,
      hhi: shares.length ? shares.reduce((a, s) => a + s * s, 0) * 10000 : null,
    });
  }
  return out;
}

/** Compound growth over the last n years, chained from matched yearly growth. */
export function chainCagr(years: { growth: number | null }[], n: number): number | null {
  const g = years.slice(-n).map((y) => y.growth);
  if (g.length < n || g.some((x) => x == null)) return null;
  return g.reduce<number>((a, x) => a * (1 + x!), 1) ** (1 / n) - 1;
}

export interface QuarterAgg {
  quarter: string;
  growth: number | null;
  growing: number | null;
  companies: number;
  opMargin: number | null;
  /** Same companies, same quarter a year earlier. */
  opMarginYearAgo: number | null;
  grossMargin: number | null;
  /** Inventory as days of that quarter's revenue. */
  inventoryDays: number | null;
  rpoGrowth: number | null;
  deferredGrowth: number | null;
}

export function quarterAggregates(set: FrameSet, quarters: string[], profit: "operatingIncome" | "netIncome" = "operatingIncome"): QuarterAgg[] {
  const rows = quarters.flatMap((q): QuarterAgg[] => {
    const back = shiftQuarter(q, -4);
    const g = matchedGrowth(set.revenue?.[q], set.revenue?.[back]);
    if (g.growth == null || g.coverage < MIN_COVERAGE) return [];
    const both = (c: number) => [q, back].every((p) => val(set, "revenue", p, c) != null && val(set, profit, p, c) != null);
    const inv = toSales(set, "inventory", q);
    const lead = (m: string) => {
      const x = matchedGrowth(set[m]?.[q], set[m]?.[back]);
      return x.n >= 5 && x.coverage >= 0.5 ? x.growth : null;
    };
    return [
      {
        quarter: q,
        growth: g.growth,
        growing: g.growing,
        companies: g.n,
        opMargin: toSales(set, profit, q, both),
        opMarginYearAgo: toSales(set, profit, back, both),
        grossMargin: toSales(set, "grossProfit", q),
        inventoryDays: inv == null ? null : inv * 91,
        rpoGrowth: lead("rpo"),
        deferredGrowth: lead("deferred"),
      },
    ];
  });
  // A fourth quarter whose year-ago quarters weren't loaded holds only the few companies that report one directly.
  const most = Math.max(0, ...rows.map((r) => r.companies));
  return rows.filter((r) => r.companies >= most / 2);
}

export interface CompanyFin {
  cik: number;
  /** Revenue by calendar year. */
  revenue: Record<string, number>;
  ttmRevenue: number | null;
  /** Operating income over the same twelve months as ttmRevenue (net income for financials). */
  ttmProfit: number | null;
  /** Last quarter's revenue against a year earlier. */
  growth: number | null;
  /** Change in that growth rate against the quarter before. */
  accel: number | null;
  ttmEnd: string | null;
  equity: number | null;
  rdToSales: number | null;
  capexToSales: number | null;
}

export function companyFinancials(set: FrameSet, ciks: number[], years: string[], quarters: string[], profit: "operatingIncome" | "netIncome" = "operatingIncome"): CompanyFin[] {
  const newestFirst = [...quarters].reverse();
  return ciks.flatMap((cik) => {
    const revenue: Record<string, number> = {};
    for (const y of years) {
      const v = val(set, "revenue", y, cik);
      if (v != null) revenue[y] = v;
    }
    const lastQ = newestFirst.find((q) => val(set, "revenue", q, cik) != null);
    const lastY = [...years].reverse().find((y) => revenue[y] != null);
    if (!lastQ && !lastY) return [];
    const four = lastQ ? [0, 1, 2, 3].map((k) => shiftQuarter(lastQ, -k)) : [];
    const add = (m: string) => {
      const xs = four.map((q) => val(set, m, q, cik));
      return four.length && xs.every((x) => x != null) ? xs.reduce<number>((a, x) => a + x!, 0) : null;
    };
    const ttm = add("revenue");
    const yoy = (q: string) => {
      const a = val(set, "revenue", q, cik);
      const b = val(set, "revenue", shiftQuarter(q, -4), cik);
      return a != null && b != null && b > 0 ? a / b - 1 : null;
    };
    const g0 = lastQ ? yoy(lastQ) : null;
    const g1 = lastQ ? yoy(shiftQuarter(lastQ, -1)) : null;
    const end = lastQ ? set.revenue[lastQ].get(cik)![3] : null;
    const eqQ = newestFirst.find((q) => val(set, "equity", q, cik) != null);
    const ratioY = (m: string) => {
      const y = [...years].reverse().find((k) => val(set, m, k, cik) != null && revenue[k] > 0);
      return y ? val(set, m, y, cik)! / revenue[y] : null;
    };
    return [
      {
        cik,
        revenue,
        ttmRevenue: ttm ?? (lastY ? revenue[lastY] : null),
        ttmProfit: ttm != null ? add(profit) : lastY ? val(set, profit, lastY, cik) : null,
        growth: g0,
        accel: g0 != null && g1 != null ? g0 - g1 : null,
        ttmEnd: ttm != null && end != null ? new Date(end * 86400_000).toISOString().slice(0, 10) : null,
        equity: eqQ ? val(set, "equity", eqQ, cik) : null,
        rdToSales: ratioY("rd"),
        capexToSales: ratioY("capex"),
      },
    ];
  });
}

/** Share of industry revenue gained or lost between two years, among companies reporting in both. */
export function shareShifts(companies: Pick<CompanyFin, "cik" | "revenue">[], from: string, to: string) {
  const both = companies.filter((c) => c.revenue[from] > 0 && c.revenue[to] > 0);
  const a = both.reduce((s, c) => s + c.revenue[from], 0);
  const b = both.reduce((s, c) => s + c.revenue[to], 0);
  const rows = both.map((c) => ({ cik: c.cik, from: c.revenue[from] / a, to: c.revenue[to] / b, change: c.revenue[to] / b - c.revenue[from] / a }));
  // Mauboussin's stability test: the mean absolute change among the companies that matter.
  const big = rows.filter((r) => r.from >= 0.01 || r.to >= 0.01);
  return { rows: rows.sort((x, y) => y.to - x.to), instability: big.length ? big.reduce((s, r) => s + Math.abs(r.change), 0) / big.length : null };
}
