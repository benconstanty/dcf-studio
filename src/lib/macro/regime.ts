import { changeOver, combine, latest, pctChangeOver, tail, weekly, yoy, type Point } from "./series";

/**
 * The market regime panel: liquidity, rates, credit, growth and the dollar, read the way
 * Druckenmiller reads them (direction over the last three months matters more than the level),
 * plus sector leadership. Pure functions over raw series so they can be tested offline.
 */

export type Unit = "pct" | "usdTn" | "index" | "thousands" | "usd" | "ratio" | "pp";
export type Group = "liquidity" | "rates" | "credit" | "growth" | "dollar";
/** +1 easing liquidity or rising growth, −1 tightening or slowing, 0 flat, null unknown. */
export type Vote = 1 | 0 | -1 | null;

export interface Indicator {
  id: string;
  label: string;
  group: Group;
  unit: Unit;
  latest: number | null;
  asOf: string | null;
  /** Level change over ~3 and ~12 months, in the indicator's own unit (decimal for pct). */
  change3m: number | null;
  change12m: number | null;
  /** Weekly points over the last two years, for the sparkline. */
  series: Point[];
  /** Which regime axis this indicator votes on, if any, and its vote. */
  axis: "liquidity" | "growth" | null;
  vote: Vote;
  /** One line: what the current reading says. */
  reading: string;
  source: string;
}

export interface SectorStrength {
  symbol: string;
  label: string;
  r3m: number | null;
  r6m: number | null;
  r12m: number | null;
  /** Return minus the S&P 500's (SPY) over the same window. */
  rel3m: number | null;
  rel6m: number | null;
  rel12m: number | null;
  /** Mean of the available relative returns; the ranking key. */
  score: number | null;
}

export type Quadrant = "easing-rising" | "easing-slowing" | "tightening-rising" | "tightening-slowing";

export interface Regime {
  liquidity: { score: number; votes: number; label: "Easing" | "Tightening" | "Mixed" };
  growth: { score: number; votes: number; label: "Rising" | "Slowing" | "Mixed" };
  quadrant: Quadrant | null;
  name: string;
  summary: string;
  /** ETF symbols that have tended to lead in this quadrant. */
  favoured: string[];
}

export interface MacroSnapshot {
  asOf: string;
  indicators: Indicator[];
  sectors: SectorStrength[];
  regime: Regime;
  /** Series that couldn't be fetched, so the UI can say what's missing. */
  missing: string[];
}

export const FRED_SERIES = [
  "WALCL", // Fed total assets, $ millions, weekly
  "WTREGEN", // Treasury General Account, $ millions, weekly
  "RRPONTSYD", // Overnight reverse repo, $ billions, daily
  "M2SL", // M2, $ billions, monthly
  "DFF", // Effective fed funds, %
  "DGS3MO",
  "DGS2",
  "DGS10",
  "DFII10", // 10-year TIPS real yield
  "T10YIE", // 10-year breakeven inflation
  "BAMLH0A0HYM2", // ICE BofA US high-yield OAS, %
  "BAMLC0A0CM", // ICE BofA US corporate (IG) OAS, %
  "NFCI", // Chicago Fed National Financial Conditions Index
  "ICSA", // Initial jobless claims
  "SAHMREALTIME", // Sahm rule recession indicator, pp
  "INDPRO", // Industrial production index
  "DTWEXBGS", // Nominal broad US dollar index
] as const;

export const SECTOR_ETFS: { symbol: string; label: string; sector?: string }[] = [
  { symbol: "XLK", label: "Technology", sector: "Technology" },
  { symbol: "XLC", label: "Communication", sector: "Communication Services" },
  { symbol: "XLY", label: "Discretionary", sector: "Consumer Cyclical" },
  { symbol: "XLP", label: "Staples", sector: "Consumer Defensive" },
  { symbol: "XLV", label: "Health care", sector: "Healthcare" },
  { symbol: "XLF", label: "Financials", sector: "Financial Services" },
  { symbol: "XLI", label: "Industrials", sector: "Industrials" },
  { symbol: "XLE", label: "Energy", sector: "Energy" },
  { symbol: "XLB", label: "Materials", sector: "Basic Materials" },
  { symbol: "XLRE", label: "Real estate", sector: "Real Estate" },
  { symbol: "XLU", label: "Utilities", sector: "Utilities" },
  { symbol: "IWM", label: "Small caps" },
  { symbol: "SMH", label: "Semiconductors" },
  { symbol: "KRE", label: "Regional banks" },
  { symbol: "XHB", label: "Homebuilders" },
  { symbol: "XRT", label: "Retail" },
];

export const BENCHMARK = "SPY";
export const COMMODITIES = ["CL=F", "HG=F", "GC=F", "DX-Y.NYB"] as const;

/** The sector SPDR for a Yahoo sector name, e.g. "Technology" → XLK. */
export const sectorEtf = (sector?: string | null) => SECTOR_ETFS.find((s) => s.sector && s.sector === sector)?.symbol ?? null;

const QUADRANTS: Record<Quadrant, { name: string; summary: string; favoured: string[] }> = {
  "easing-rising": {
    name: "Liquidity easing, growth rising",
    summary: "The early-cycle mix he likes most: money is getting easier while the economy turns up. Cyclicals, small caps and financials have tended to lead.",
    favoured: ["XLF", "XLY", "XLI", "IWM", "XHB", "SMH"],
  },
  "easing-slowing": {
    name: "Liquidity easing, growth slowing",
    summary: "Rate relief into a slowdown. Long-duration growth and rate-sensitive groups tend to do best while the market waits for the turn.",
    favoured: ["XLK", "XLC", "XLRE", "XLU", "XHB"],
  },
  "tightening-rising": {
    name: "Liquidity tightening, growth rising",
    summary: "Late cycle: growth is strong but the Fed and markets are draining liquidity. Real assets and pricing power have tended to lead; long-duration stocks struggle.",
    favoured: ["XLE", "XLB", "XLI", "XLF"],
  },
  "tightening-slowing": {
    name: "Liquidity tightening, growth slowing",
    summary: "The hardest mix for stocks. Defensives with steady earnings tend to hold up; this is when he cuts gross exposure.",
    favoured: ["XLP", "XLV", "XLU"],
  },
};

const sign = (x: number | null, eps: number): Vote => (x == null ? null : x > eps ? 1 : x < -eps ? -1 : 0);
const neg = (v: Vote): Vote => (v == null ? null : ((-v || 0) as Vote));
const scale = (s: Point[], k: number) => s.map((p) => ({ d: p.d, v: p.v * k }));
const D3M = 91;
const D12M = 365;

function indicator(
  base: Omit<Indicator, "latest" | "asOf" | "change3m" | "change12m" | "series">,
  s: Point[],
): Indicator {
  const last = latest(s);
  return {
    ...base,
    latest: last?.v ?? null,
    asOf: last?.d ?? null,
    change3m: changeOver(s, D3M),
    change12m: changeOver(s, D12M),
    series: weekly(tail(s, 2 * D12M)),
  };
}

const bp = (x: number | null) => (x == null ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 10000))}bp`);
const pctTxt = (x: number | null, d = 1) => (x == null ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%`);

/** Build every indicator from raw FRED series (keyed by ID) and Yahoo closes (keyed by symbol). */
export function buildIndicators(fred: Record<string, Point[]>, yahoo: Record<string, Point[]>): Indicator[] {
  const f = (id: string) => fred[id] ?? [];
  const pc = (id: string) => scale(f(id), 0.01); // FRED quotes rates in percent
  const out: Indicator[] = [];
  const push = (i: Indicator | null) => i && i.latest != null && out.push(i);

  // Liquidity. Net liquidity = Fed assets − Treasury cash − reverse repo, in $ trillions.
  const walcl = scale(f("WALCL"), 1e-6);
  const tga = scale(f("WTREGEN"), 1e-6);
  const rrp = scale(f("RRPONTSYD"), 1e-3);
  const net = walcl.length && tga.length ? combine(combine(walcl, tga, (a, b) => a - b), rrp.length ? rrp : [{ d: "1900-01-01", v: 0 }], (a, b) => a - b) : [];
  {
    const c = changeOver(net, D3M);
    const v = sign(c, 0.05);
    push(
      indicator(
        {
          id: "netLiquidity",
          label: "Net liquidity",
          group: "liquidity",
          unit: "usdTn",
          axis: "liquidity",
          vote: v,
          reading: c == null ? "" : `${c >= 0 ? "Up" : "Down"} $${Math.abs(c * 1000).toFixed(0)}B in 3 months: ${v === 1 ? "adding" : v === -1 ? "draining" : "roughly flat for"} market liquidity.`,
          source: "FRED WALCL − WTREGEN − RRPONTSYD",
        },
        net,
      ),
    );
  }
  {
    const c = changeOver(walcl, D3M);
    push(
      indicator(
        {
          id: "fedAssets",
          label: "Fed balance sheet",
          group: "liquidity",
          unit: "usdTn",
          axis: null,
          vote: null,
          reading: c == null ? "" : Math.abs(c) < 0.02 ? "Flat over 3 months." : c < 0 ? "Shrinking: quantitative tightening is still running." : "Growing: the Fed is adding reserves.",
          source: "FRED WALCL",
        },
        walcl,
      ),
    );
  }
  {
    const m2 = yoy(f("M2SL"));
    const c = changeOver(m2, D3M);
    const last = latest(m2)?.v ?? null;
    push(
      indicator(
        {
          id: "m2",
          label: "M2 growth, year on year",
          group: "liquidity",
          unit: "pct",
          axis: "liquidity",
          vote: sign(c, 0.002),
          reading: last == null ? "" : `${last < 0 ? "Money supply is shrinking" : "Money supply growing"} ${pctTxt(last)} a year, ${c == null ? "" : c > 0.002 ? "and accelerating." : c < -0.002 ? "and slowing." : "steady."}`,
          source: "FRED M2SL",
        },
        m2,
      ),
    );
  }

  // Rates.
  const dff = pc("DFF");
  const dgs2 = pc("DGS2");
  const dgs10 = pc("DGS10");
  const dgs3m = pc("DGS3MO");
  {
    const c = changeOver(dff, D3M);
    push(
      indicator(
        {
          id: "fedFunds",
          label: "Fed funds rate",
          group: "rates",
          unit: "pct",
          axis: "liquidity",
          vote: neg(sign(c, 0.001)),
          reading: c == null ? "" : Math.abs(c) < 0.001 ? "On hold over the last 3 months." : c < 0 ? `Cut ${bp(c).slice(1)} in 3 months.` : `Raised ${bp(c).slice(1)} in 3 months.`,
          source: "FRED DFF",
        },
        dff,
      ),
    );
  }
  {
    const gap = combine(dgs2, dff, (a, b) => a - b);
    const last = latest(gap)?.v ?? null;
    push(
      indicator(
        {
          id: "policyPath",
          label: "2-year minus fed funds",
          group: "rates",
          unit: "pct",
          axis: "liquidity",
          vote: neg(sign(last, 0.0025)),
          reading:
            last == null
              ? ""
              : last < -0.0025
                ? `The market prices cuts: the 2-year sits ${bp(last).slice(1)} below fed funds.`
                : last > 0.0025
                  ? `The market prices hikes: the 2-year sits ${bp(last).slice(1)} above fed funds.`
                  : "The market expects the Fed to stay roughly where it is.",
          source: "FRED DGS2 − DFF",
        },
        gap,
      ),
    );
  }
  push(indicator({ id: "y2", label: "2-year Treasury", group: "rates", unit: "pct", axis: null, vote: null, reading: "", source: "FRED DGS2" }, dgs2));
  push(indicator({ id: "y10", label: "10-year Treasury", group: "rates", unit: "pct", axis: null, vote: null, reading: "", source: "FRED DGS10" }, dgs10));
  {
    const real = pc("DFII10");
    const c = changeOver(real, D3M);
    push(
      indicator(
        {
          id: "real10",
          label: "10-year real yield",
          group: "rates",
          unit: "pct",
          axis: "liquidity",
          vote: neg(sign(c, 0.001)),
          reading: c == null ? "" : `${bp(c)} in 3 months: ${c > 0.001 ? "a headwind for long-duration stocks" : c < -0.001 ? "a tailwind for long-duration stocks" : "little change"}.`,
          source: "FRED DFII10",
        },
        real,
      ),
    );
  }
  push(indicator({ id: "breakeven", label: "10-year breakeven inflation", group: "rates", unit: "pct", axis: null, vote: null, reading: "", source: "FRED T10YIE" }, pc("T10YIE")));
  {
    const curve = combine(dgs10, dgs2, (a, b) => a - b);
    const last = latest(curve)?.v ?? null;
    push(
      indicator(
        {
          id: "curve2s10s",
          label: "Curve: 10-year minus 2-year",
          group: "rates",
          unit: "pct",
          axis: null,
          vote: null,
          reading: last == null ? "" : last < 0 ? "Inverted: the bond market expects slower growth and cuts." : `Positive by ${bp(last).slice(1)}.`,
          source: "FRED DGS10 − DGS2",
        },
        curve,
      ),
    );
  }
  {
    const curve = combine(dgs10, dgs3m, (a, b) => a - b);
    const last = latest(curve)?.v ?? null;
    push(
      indicator(
        {
          id: "curve3m10y",
          label: "Curve: 10-year minus 3-month",
          group: "rates",
          unit: "pct",
          axis: null,
          vote: null,
          reading: last == null ? "" : last < 0 ? "Inverted. This spread has preceded past US recessions." : `Positive by ${bp(last).slice(1)}.`,
          source: "FRED DGS10 − DGS3MO",
        },
        curve,
      ),
    );
  }

  // Credit and financial conditions.
  {
    const hy = pc("BAMLH0A0HYM2");
    const c = changeOver(hy, D3M);
    push(
      indicator(
        {
          id: "hy",
          label: "High-yield spread",
          group: "credit",
          unit: "pct",
          axis: "liquidity",
          vote: neg(sign(c, 0.0015)),
          reading: c == null ? "" : `${bp(c)} in 3 months: credit is ${c > 0.0015 ? "tightening, often an early warning for stocks" : c < -0.0015 ? "easing" : "calm"}.`,
          source: "FRED BAMLH0A0HYM2 (ICE BofA)",
        },
        hy,
      ),
    );
  }
  push(indicator({ id: "ig", label: "Investment-grade spread", group: "credit", unit: "pct", axis: null, vote: null, reading: "", source: "FRED BAMLC0A0CM (ICE BofA)" }, pc("BAMLC0A0CM")));
  {
    const nfci = f("NFCI");
    const c = changeOver(nfci, D3M);
    const last = latest(nfci)?.v ?? null;
    push(
      indicator(
        {
          id: "nfci",
          label: "Financial conditions (NFCI)",
          group: "credit",
          unit: "index",
          axis: "liquidity",
          vote: neg(sign(c, 0.03)),
          reading: last == null ? "" : `${last < 0 ? "Looser" : "Tighter"} than average${c == null ? "." : c > 0.03 ? ", and tightening." : c < -0.03 ? ", and loosening." : ", little changed."}`,
          source: "FRED NFCI",
        },
        nfci,
      ),
    );
  }

  // Growth.
  {
    const raw = f("ICSA");
    // 4-week average, in thousands, to strip out holiday noise.
    const avg = raw.map((p, i) => {
      const w = raw.slice(Math.max(0, i - 3), i + 1);
      return { d: p.d, v: w.reduce((a, x) => a + x.v, 0) / w.length / 1000 };
    });
    const c = pctChangeOver(avg, D3M);
    push(
      indicator(
        {
          id: "claims",
          label: "Jobless claims, 4-week average",
          group: "growth",
          unit: "thousands",
          axis: "growth",
          vote: neg(sign(c, 0.05)),
          reading: c == null ? "" : `${pctTxt(c, 0)} in 3 months: the labour market is ${c > 0.05 ? "softening" : c < -0.05 ? "firming" : "steady"}.`,
          source: "FRED ICSA",
        },
        avg,
      ),
    );
  }
  {
    const sahm = scale(f("SAHMREALTIME"), 0.01);
    const c = changeOver(sahm, D3M);
    const last = latest(sahm)?.v ?? null;
    push(
      indicator(
        {
          id: "sahm",
          label: "Sahm rule",
          group: "growth",
          unit: "pp",
          axis: "growth",
          vote: neg(sign(c, 0.0005)),
          reading: last == null ? "" : last >= 0.005 ? "At or above 0.50: the rule's recession signal is on." : `${(last * 100).toFixed(2)} against a 0.50 recession trigger${c != null && c > 0.0005 ? ", and rising." : "."}`,
          source: "FRED SAHMREALTIME",
        },
        sahm,
      ),
    );
  }
  {
    const ip = yoy(f("INDPRO"));
    const c = changeOver(ip, D3M);
    push(
      indicator(
        {
          id: "indpro",
          label: "Industrial production, year on year",
          group: "growth",
          unit: "pct",
          axis: "growth",
          vote: sign(c, 0.003),
          reading: c == null ? "" : `Growth ${c > 0.003 ? "accelerating" : c < -0.003 ? "decelerating" : "steady"} over 3 months.`,
          source: "FRED INDPRO",
        },
        ip,
      ),
    );
  }
  {
    const cu = yahoo["HG=F"] ?? [];
    const au = yahoo["GC=F"] ?? [];
    const ratio = cu.length && au.length ? combine(cu, au, (a, b) => (a / b) * 1000) : [];
    const c = pctChangeOver(ratio, D3M);
    push(
      indicator(
        {
          id: "copperGold",
          label: "Copper/gold ratio (×1000)",
          group: "growth",
          unit: "ratio",
          axis: "growth",
          vote: sign(c, 0.03),
          reading: c == null ? "" : `${pctTxt(c, 0)} in 3 months: markets are pricing ${c > 0.03 ? "stronger" : c < -0.03 ? "weaker" : "steady"} global growth.`,
          source: "Yahoo HG=F / GC=F",
        },
        ratio,
      ),
    );
  }

  // Dollar and commodities.
  {
    // FRED's broad dollar, or the ICE dollar index (DXY) from Yahoo when FRED is out of reach.
    const broad = f("DTWEXBGS");
    const usd = broad.length ? broad : (yahoo["DX-Y.NYB"] ?? []);
    const c = pctChangeOver(usd, D3M);
    push(
      indicator(
        {
          id: "dollar",
          label: broad.length ? "Broad dollar index" : "Dollar index (DXY)",
          group: "dollar",
          unit: "index",
          axis: "liquidity",
          vote: neg(sign(c, 0.01)),
          reading: c == null ? "" : `${pctTxt(c)} in 3 months: ${c > 0.01 ? "a stronger dollar tightens global liquidity" : c < -0.01 ? "a weaker dollar eases global liquidity" : "little change"}.`,
          source: broad.length ? "FRED DTWEXBGS" : "Yahoo DX-Y.NYB",
        },
        usd,
      ),
    );
  }
  push(indicator({ id: "oil", label: "WTI crude", group: "dollar", unit: "usd", axis: null, vote: null, reading: "", source: "Yahoo CL=F" }, yahoo["CL=F"] ?? []));
  push(indicator({ id: "gold", label: "Gold", group: "dollar", unit: "usd", axis: null, vote: null, reading: "", source: "Yahoo GC=F" }, yahoo["GC=F"] ?? []));
  return out;
}

/** Tally the votes into the two axes and the quadrant. */
export function regimeFrom(indicators: Indicator[]): Regime {
  const tally = (axis: "liquidity" | "growth") => {
    const vs = indicators.filter((i) => i.axis === axis && i.vote != null);
    return { score: vs.reduce((a, i) => a + (i.vote ?? 0), 0), votes: vs.length };
  };
  const l = tally("liquidity");
  const g = tally("growth");
  const lLabel = l.score > 0 ? "Easing" : l.score < 0 ? "Tightening" : "Mixed";
  const gLabel = g.score > 0 ? "Rising" : g.score < 0 ? "Slowing" : "Mixed";
  const quadrant: Quadrant | null =
    lLabel === "Mixed" || gLabel === "Mixed" ? null : (`${lLabel === "Easing" ? "easing" : "tightening"}-${gLabel === "Rising" ? "rising" : "slowing"}` as Quadrant);
  const q = quadrant ? QUADRANTS[quadrant] : null;
  return {
    liquidity: { ...l, label: lLabel },
    growth: { ...g, label: gLabel },
    quadrant,
    name: q?.name ?? `Liquidity ${lLabel.toLowerCase()}, growth ${gLabel.toLowerCase()}`,
    summary: q?.summary ?? "The signals disagree, so there's no clear regime. In mixed tape he tends to keep size small and wait for confirmation.",
    favoured: q?.favoured ?? [],
  };
}

/** Return over the last n trading days, from daily closes. */
export function trailingReturn(closes: Point[], n: number): number | null {
  if (closes.length <= n) return null;
  const a = closes[closes.length - 1 - n].v;
  const b = closes[closes.length - 1].v;
  return a > 0 ? b / a - 1 : null;
}

/** Relative strength of each sector ETF against SPY over 3, 6 and 12 months, strongest first. */
export function sectorStrength(closes: Record<string, Point[]>): SectorStrength[] {
  const spy = closes[BENCHMARK] ?? [];
  const bench = [63, 126, 252].map((n) => trailingReturn(spy, n));
  const rel = (r: number | null, b: number | null) => (r == null || b == null ? null : r - b);
  return SECTOR_ETFS.flatMap(({ symbol, label }) => {
    const c = closes[symbol];
    if (!c?.length) return [];
    const [r3m, r6m, r12m] = [63, 126, 252].map((n) => trailingReturn(c, n));
    const rels = [rel(r3m, bench[0]), rel(r6m, bench[1]), rel(r12m, bench[2])];
    const have = rels.filter((x): x is number => x != null);
    return [
      {
        symbol,
        label,
        r3m,
        r6m,
        r12m,
        rel3m: rels[0],
        rel6m: rels[1],
        rel12m: rels[2],
        score: have.length ? have.reduce((a, x) => a + x, 0) / have.length : null,
      },
    ];
  }).sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
}

/** Readings older than this don't vote: a source that stopped updating shouldn't steer the regime. */
export const STALE_DAYS = 75;

export function buildSnapshot(fred: Record<string, Point[]>, yahoo: Record<string, Point[]>, missing: string[], now = new Date()): MacroSnapshot {
  const cutoff = new Date(now.getTime() - STALE_DAYS * 86400_000).toISOString().slice(0, 10);
  const indicators = buildIndicators(fred, yahoo).map((i) =>
    i.asOf && i.asOf < cutoff ? { ...i, vote: null, reading: `Stale: the latest reading is from ${i.asOf}, so it doesn't vote.` } : i,
  );
  return {
    asOf: now.toISOString(),
    indicators,
    sectors: sectorStrength(yahoo),
    regime: regimeFrom(indicators),
    missing,
  };
}
