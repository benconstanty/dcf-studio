/**
 * Turns SEC XBRL "frames" (one concept, one period, every filer) into industry totals.
 * Pure functions: the network lives in lib/data/frames.ts.
 */
/**
 * [cik, value, start day, end day, concept]; days since 1970. Balance-sheet facts have start = end.
 * The concept is the rank of the XBRL tag the value came from, so two periods are only compared like for like.
 */
export type Fact = [number, number, number, number, number?];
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

/** A sales tag retired in 2018. It is the only concept allowed to pair with a different one across periods. */
export const LEGACY_TAG = 99;
/** Every concept a company reported for the period, best first. The frame itself holds only the best. */
const ALTS = new WeakMap<Frame, Map<number, Fact[]>>();
export const versions = (f: Frame | undefined, cik: number): Fact[] => {
  if (!f) return [];
  const one = f.get(cik);
  return ALTS.get(f)?.get(cik) ?? (one ? [one] : []);
};
const withTag = (f: Frame | undefined, cik: number, tag: number | undefined) => versions(f, cik).find((x) => x[4] === tag);

/**
 * First tag in the list wins per company, so a renamed concept still fills the gap. `ids` ranks the tags
 * when the list isn't the same for every period.
 */
export function mergeTags(frames: Fact[][], only?: Set<number>, ids?: number[]): Frame {
  const out: Frame = new Map();
  const alts = new Map<number, Fact[]>();
  frames.forEach((f, i) => {
    const id = ids?.[i] ?? i;
    for (const x of f) {
      if (only && !only.has(x[0])) continue;
      const t: Fact = [x[0], x[1], x[2], x[3], id];
      const seen = alts.get(x[0]);
      if (!seen) {
        alts.set(x[0], [t]);
        out.set(x[0], t);
      } else if (!seen.some((y) => y[4] === id)) seen.push(t);
    }
  });
  ALTS.set(out, alts);
  return out;
}

/**
 * The same concept in both periods. Companies tag "revenue" in several ways (total, contracts only, net of
 * interest), and which tags a filing carries changes from one period to the next.
 */
export function samePair(now: Frame | undefined, was: Frame | undefined, cik: number): [Fact, Fact] | null {
  const a = versions(now, cik);
  const b = versions(was, cik);
  for (const x of a) {
    const y = b.find((f) => f[4] === x[4]);
    if (y) return [x, y];
  }
  const legacy = b.find((f) => f[4] === LEGACY_TAG);
  return legacy && a[0] ? [a[0], legacy] : null;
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
  const out: Record<string, Frame> = {};
  for (const [k, v] of Object.entries(quarters)) {
    const copy: Frame = new Map(v);
    ALTS.set(copy, new Map([...v.keys()].map((cik) => [cik, [...versions(v, cik)]])));
    out[k] = copy;
  }
  const byCik = new Map<number, Fact[]>();
  for (const f of Object.values(quarters)) for (const cik of f.keys()) byCik.set(cik, [...(byCik.get(cik) ?? []), ...versions(f, cik)]);
  for (const year of Object.values(annual))
    for (const cik of year.keys())
      for (const a of versions(year, cik)) {
        // The year and its quarters must be the same concept, or the difference is meaningless.
        const inside = (byCik.get(cik) ?? []).filter((q) => q[4] === a[4] && q[2] >= a[2] - 10 && q[3] <= a[3] + 10).sort((x, y) => x[2] - y[2]);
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
        const frame = out[quarterOfDay(Math.round((gap[0] + gap[1]) / 2))];
        if (!frame) continue;
        const alts = ALTS.get(frame)!;
        const have = alts.get(cik) ?? [];
        if (have.some((x) => x[4] === a[4])) continue;
        const all = [...have, [cik, a[1] - inside.reduce((t, q) => t + q[1], 0), gap[0], gap[1], a[4]] as Fact].sort((x, y) => (x[4] ?? 0) - (y[4] ?? 0));
        alts.set(cik, all);
        frame.set(cik, all[0]);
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
  let covered = 0;
  for (const [cik, f] of was) {
    if (f[1] <= 0) continue;
    all += f[1];
    const pair = samePair(now, was, cik);
    if (!pair) continue;
    const [x, y] = pair;
    if (x[1] <= 0 || y[1] <= 0 || broken(x[1], y[1])) continue;
    a += x[1];
    b += y[1];
    covered += f[1];
    n++;
    if (x[1] > y[1]) up++;
  }
  return { growth: b ? a / b - 1 : null, n, growing: n ? up / n : null, coverage: all ? covered / all : 0 };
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
  const rev = set.revenue ?? {};
  return ciks.flatMap((cik) => {
    // One concept for the whole history: the one the recent years report most, so shares compare like with like.
    const count = new Map<number | undefined, number>();
    years.forEach((y, i) => {
      for (const f of versions(rev[y], cik)) if (f[4] !== LEGACY_TAG) count.set(f[4], (count.get(f[4]) ?? 0) + (i >= years.length - 7 ? 100 : 1));
    });
    const tag = [...count].sort((a, b) => b[1] - a[1] || (a[0] ?? 0) - (b[0] ?? 0))[0]?.[0];
    const revenue: Record<string, number> = {};
    for (const y of years) {
      const v = (count.size ? withTag(rev[y], cik, tag) : undefined) ?? withTag(rev[y], cik, LEGACY_TAG);
      if (v) revenue[y] = v[1];
    }
    const lastQ = newestFirst.find((q) => rev[q]?.has(cik));
    const lastY = [...years].reverse().find((y) => revenue[y] != null);
    if (!lastQ && !lastY) return [];
    const four = lastQ ? [0, 1, 2, 3].map((k) => shiftQuarter(lastQ, -k)) : [];
    // Four quarters of the same concept, trying the best first.
    const ttm = lastQ
      ? versions(rev[lastQ], cik).reduce<number | null>((got, f) => {
          if (got != null) return got;
          const xs = four.map((q) => withTag(rev[q], cik, f[4]));
          return xs.every((x) => x) ? xs.reduce((a, x) => a + x![1], 0) : null;
        }, null)
      : null;
    const add = (m: string) => {
      const xs = four.map((q) => val(set, m, q, cik));
      return four.length && xs.every((x) => x != null) ? xs.reduce<number>((a, x) => a + x!, 0) : null;
    };
    const yoy = (q: string) => {
      const pair = samePair(rev[q], rev[shiftQuarter(q, -4)], cik);
      return pair && pair[1][1] > 0 ? pair[0][1] / pair[1][1] - 1 : null;
    };
    const g0 = lastQ ? yoy(lastQ) : null;
    const g1 = lastQ ? yoy(shiftQuarter(lastQ, -1)) : null;
    const end = lastQ ? rev[lastQ].get(cik)![3] : null;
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
