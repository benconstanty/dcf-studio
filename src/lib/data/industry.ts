import "server-only";
import YahooFinance from "yahoo-finance2";
import { unstable_cache } from "next/cache";
import { changeOver, latest, shiftDate, valueAt, yoy, weekly, tail, type Point } from "@/lib/macro/series";
import { BENCHMARK, STALE_DAYS } from "@/lib/macro/regime";
import {
  basketIndex, closesOf, consensusGrowth, flowRatio, ntmFrom, relativeReturns, returnsOf, rotationOf, saneBook, sensitivities, volumeSurge,
  type Bar, type CompanyRow, type Factor, type MarketData, type Returns, type Rotation,
} from "@/lib/industry/market";
import type { DriverReading, MacroDrivers } from "@/lib/industry/insights";
import { INDUSTRIES, type IndustryDef } from "@/lib/industry/universe";
import { loadTickerMap } from "./edgar";
import { fetchFred } from "./macro";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"], queue: { concurrency: 8 } });
type Row = Record<string, unknown>;
/** Yahoo sends numbers either bare or as {raw, fmt}. */
const num = (x: unknown): number | null => {
  const v = x && typeof x === "object" && "raw" in x ? (x as { raw: unknown }).raw : x;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const str = (x: unknown) => (typeof x === "string" && x ? x : null);
const iso = (x: unknown) => {
  const v = x && typeof x === "object" && "raw" in x ? Number((x as { raw: unknown }).raw) * 1000 : x;
  const t = v instanceof Date ? v : typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : null;
};

export const MAX_COMPANIES = 100;
/** The largest names get per-company calls (price history, estimates). They hold nearly all the value. */
const DETAILED = 40;
const MIN_CAP = 300e6;

export interface Universe {
  rows: Row[];
  listed: number;
  source: "screener" | "list";
}

/** Yahoo's stock screener: every US-listed company in the industries, largest first. */
async function screen(industries: string[]): Promise<{ rows: Row[]; total: number }> {
  const or = (field: string, xs: string[]) => ({ operator: "OR", operands: xs.map((x) => ({ operator: "EQ", operands: [field, x] })) });
  const body = JSON.stringify({
    size: MAX_COMPANIES + 50,
    offset: 0,
    sortField: "intradaymarketcap",
    sortType: "DESC",
    quoteType: "EQUITY",
    query: { operator: "AND", operands: [{ operator: "EQ", operands: ["region", "us"] }, or("exchange", ["NMS", "NYQ", "NGM", "NCM", "ASE"]), or("industry", industries), { operator: "GT", operands: ["intradaymarketcap", MIN_CAP] }] },
    userId: "",
    userIdType: "guid",
  });
  // The library fetches Yahoo's session token with the same options, so only the screener call becomes a POST.
  const send = ((url: string, init?: RequestInit) =>
    fetch(url, String(url).includes("/v1/finance/screener") ? { ...init, method: "POST", body, headers: { ...(init?.headers as Record<string, string>), "content-type": "application/json" } } : init)) as typeof fetch;
  const j = (await yf._fetch("https://${YF_QUERY_HOST}/v1/finance/screener", { lang: "en-US", region: "US", formatted: "false", corsDomain: "finance.yahoo.com" }, { fetch: send }, "json", true)) as {
    finance?: { result?: { total?: number; quotes?: Row[] }[] };
  };
  const r = j.finance?.result?.[0];
  if (!r?.quotes?.length) throw new Error("Yahoo's screener returned no companies");
  return { rows: r.quotes, total: r.total ?? r.quotes.length };
}

const isPreferred = (s: string) => /-P[A-Z]?$/.test(s) || /-(WT|WS|UN|RI)$/.test(s);

/** One row per company: Alphabet's two share classes each carry the whole company's value. */
function dedupe(rows: Row[]): Row[] {
  const seen = new Set<string>();
  return rows
    .filter((r) => str(r.symbol) && !isPreferred(String(r.symbol)) && (num(r.marketCap) ?? 0) > 0)
    .sort((a, b) => num(b.marketCap)! - num(a.marketCap)!)
    .filter((r) => {
      const k = (str(r.longName) ?? str(r.shortName) ?? String(r.symbol)).toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

async function loadUniverse(def: IndustryDef): Promise<Universe> {
  if (def.yahoo.length)
    try {
      const { rows, total } = await screen(def.yahoo);
      const r = dedupe(rows).slice(0, MAX_COMPANIES);
      if (r.length >= 5) return { rows: r, listed: Math.max(total, r.length), source: "screener" };
    } catch (e) {
      console.error("screener", def.id, e instanceof Error ? e.message : e);
      if (!def.core.length) throw e;
    }
  if (!def.core.length) throw new Error("Yahoo lists no companies of this size here");
  const quotes = (await yf.quote(def.core, { return: "array" }, { validateResult: false })) as unknown as Row[];
  const rows = dedupe(quotes);
  if (!rows.length) throw new Error("Yahoo returned no quotes for these companies");
  return { rows, listed: rows.length, source: "list" };
}
const KEEP = ["symbol", "shortName", "longName", "marketCap", "regularMarketPrice", "regularMarketChangePercent", "fiftyDayAverage", "twoHundredDayAverage", "fiftyTwoWeekHigh", "fiftyTwoWeekChangePercent", "forwardPE", "trailingPE", "priceToBook"];
/** Members change slowly, prices don't need to be to the minute: keep the list for six hours. */
export const getUniverse = (def: IndustryDef): Promise<Universe> =>
  unstable_cache(
    async () => {
      const u = await loadUniverse(def);
      return { ...u, rows: u.rows.map((r) => Object.fromEntries(KEEP.flatMap((k) => (r[k] == null ? [] : [[k, r[k]]])))) };
    },
    ["industry-universe-v1", def.id, def.id === "custom" ? def.core.join(",") : ""],
    { revalidate: 6 * 3600 },
  )();

export async function cikOf(symbols: string[]): Promise<Map<string, number>> {
  const map = await loadTickerMap().catch(() => null);
  return new Map(symbols.flatMap((s) => { const c = map?.get(s.toUpperCase())?.cik_str; return c ? [[s, c] as const] : []; }));
}

export async function fetchBars(symbol: string, days: number): Promise<Bar[]> {
  const r = await yf.chart(symbol, { period1: new Date(Date.now() - days * 86400_000), interval: "1d", return: "array" });
  return (r.quotes ?? []).flatMap((q) =>
    q.close && q.close > 0 ? [{ d: new Date(q.date).toISOString().slice(0, 10), c: q.adjclose ?? q.close, h: q.high ?? q.close, l: q.low ?? q.close, rc: q.close, v: q.volume ?? 0 }] : [],
  );
}

interface Detail {
  fields: Partial<CompanyRow>;
  bars: Bar[];
}

async function detail(symbol: string, cap: number, price: number | null, fx: (ccy: string | null) => Promise<number | null>): Promise<Detail> {
  const [bars, sum] = await Promise.allSettled([
    fetchBars(symbol, 760),
    yf.quoteSummary(symbol, { modules: ["financialData", "earningsTrend", "netSharePurchaseActivity"] }, { validateResult: false }),
  ]);
  const b = bars.status === "fulfilled" ? bars.value : [];
  if (sum.status !== "fulfilled") return { bars: b, fields: {} };
  const q = sum.value as unknown as Record<string, Row | undefined>;
  const f = q.financialData ?? {};
  const rate = await fx(str(f.financialCurrency));
  const usd = (x: unknown) => { const v = num(x); return v == null || rate == null ? null : v * rate; };
  const trend = ((q.earningsTrend?.trend as Row[] | undefined) ?? []);
  const at = (p: string) => trend.find((t) => t.period === p);
  const rev = (p: string) => (at(p)?.revenueEstimate as Row | undefined) ?? {};
  const eps = (at("+1y")?.epsTrend as Row | undefined) ?? {};
  const revs = [at("0y"), at("+1y")].map((t) => (t?.epsRevisions as Row | undefined) ?? {});
  const now = num(eps.current);
  const ago = num(eps["90daysAgo"]);
  const debt = usd(f.totalDebt);
  const cash = usd(f.totalCash);
  const netDebt = debt == null && cash == null ? null : (debt ?? 0) - (cash ?? 0);
  const revenue = usd(f.totalRevenue);
  const fcf = usd(f.freeCashflow);
  const count = (k: string) => { const xs = revs.map((r) => num(r[k])).filter((x): x is number => x != null); return xs.length ? xs.reduce((s, x) => s + x, 0) : null; };
  const r0 = num(rev("0y").avg);
  const r1 = num(rev("+1y").avg);
  const target = num(f.targetMeanPrice);
  const ntm = ntmFrom(r0, r1, iso(at("0y")?.endDate), new Date().toISOString().slice(0, 10));
  return {
    bars: b,
    fields: {
      detail: true,
      netDebt,
      ev: netDebt == null ? null : cap + netDebt,
      revenue,
      revenueGrowth: num(f.revenueGrowth),
      grossMargin: num(f.grossMargins),
      opMargin: num(f.operatingMargins),
      fcf,
      fcfMargin: fcf != null && revenue ? fcf / revenue : null,
      ntmRevenue: ntm != null && rate != null ? ntm * rate : null,
      ...consensusGrowth({ r0, r1, this: num(rev("0y").growth), next: num(rev("+1y").growth), reported: num(f.revenueGrowth) }),
      // A percentage change is meaningless around zero or below it.
      epsChange90: now != null && ago != null && Math.abs(ago) > 0.05 ? Math.max(-1, Math.min(1, (now - ago) / Math.abs(ago))) : null,
      epsUp30: count("upLast30days"),
      epsDown30: count("downLast30days"),
      targetUpside: target && price ? target / price - 1 : null,
      insiderNet: num(q.netSharePurchaseActivity?.netInfoShares),
      roe: num(f.returnOnEquity),
    },
  };
}

const FACTORS: Omit<Factor, "series">[] = [
  { id: "^TNX", label: "10-year Treasury yield", step: "+25bp", change: (a, b) => (a - b) / 0.25 },
  { id: "DX-Y.NYB", label: "US dollar", step: "+1%", change: (a, b) => (a / b - 1) * 100 },
  { id: "CL=F", label: "Oil", step: "+10%", change: (a, b) => (a / b - 1) * 10 },
  { id: "HG=F", label: "Copper", step: "+10%", change: (a, b) => (a / b - 1) * 10 },
  { id: "HYG", label: "High-yield credit", step: "+1%", change: (a, b) => (a / b - 1) * 100 },
  { id: "^VIX", label: "Market volatility (VIX)", step: "+5 points", change: (a, b) => (a - b) / 5 },
];
const TWO_YEARS = 760;

/** Six factors and the S&P 500, the same for every industry. */
let shared: { at: number; p: Promise<Record<string, Bar[]>> } | null = null;
function sharedBars() {
  if (shared && Date.now() - shared.at < 3600_000) return shared.p;
  const ids = [BENCHMARK, ...FACTORS.map((f) => f.id)];
  const p = Promise.allSettled(ids.map((s) => fetchBars(s, TWO_YEARS))).then((r) => {
    if (r[0].status !== "fulfilled" || !r[0].value.length) throw new Error("Yahoo price history is unavailable");
    return Object.fromEntries(r.flatMap((x, i) => (x.status === "fulfilled" ? [[ids[i], x.value]] : [])));
  });
  shared = { at: Date.now(), p };
  p.catch(() => (shared = null));
  return p;
}

export async function fetchMarketData(def: IndustryDef): Promise<MarketData> {
  const [u, bars] = await Promise.all([getUniverse(def), sharedBars()]);
  const symbols = u.rows.map((r) => String(r.symbol));
  const ciks = await cikOf(symbols);
  const rates = new Map<string, Promise<number | null>>([["USD", Promise.resolve(1)]]);
  const fx = (ccy: string | null) => {
    const k = ccy ?? "USD";
    if (!rates.has(k)) rates.set(k, yf.quote(`${k}USD=X`, {}, { validateResult: false }).then((q) => num((q as unknown as Row | undefined)?.regularMarketPrice)).catch(() => null));
    return rates.get(k)!;
  };
  const top = u.rows.slice(0, DETAILED);
  const details = await Promise.all(top.map((r) => detail(String(r.symbol), num(r.marketCap)!, num(r.regularMarketPrice), fx)));
  const companies: CompanyRow[] = u.rows.map((r, i) => {
    const price = num(r.regularMarketPrice);
    const over = (x: unknown) => { const v = num(x); return v && price ? price > v : null; };
    const high = num(r.fiftyTwoWeekHigh);
    const d = details[i];
    const ret = d?.bars.length ? returnsOf(closesOf(d.bars)) : null;
    const yearPct = num(r.fiftyTwoWeekChangePercent);
    return {
      ticker: symbols[i],
      name: str(r.shortName) ?? str(r.longName) ?? symbols[i],
      cik: ciks.get(symbols[i]) ?? null,
      marketCap: num(r.marketCap)!,
      price,
      change1d: num(r.regularMarketChangePercent) != null ? num(r.regularMarketChangePercent)! / 100 : null,
      r3m: ret?.r3m ?? null,
      r12m: ret?.r12m ?? (yearPct != null ? yearPct / 100 : null),
      above50: over(r.fiftyDayAverage),
      above200: over(r.twoHundredDayAverage),
      fromHigh: high && price ? price / high - 1 : null,
      pe: num(r.trailingPE),
      forwardPE: num(r.forwardPE),
      priceToBook: saneBook(num(r.priceToBook), num(r.trailingPE), d?.fields.roe ?? null),
      detail: false, netDebt: null, ev: null, revenue: null, revenueGrowth: null, grossMargin: null, opMargin: null, fcf: null, fcfMargin: null, ntmRevenue: null,
      growthThis: null, growthNext: null, epsChange90: null, epsUp30: null, epsDown30: null, targetUpside: null, insiderNet: null, roe: null,
      ...d?.fields,
    };
  });
  const spy = closesOf(bars[BENCHMARK]);
  const priced = details.map((d, i) => ({ closes: closesOf(d.bars), bars: d.bars, weight: companies[i].marketCap })).filter((x) => x.closes.length > 60);
  const index = basketIndex(priced);
  const equal = basketIndex(priced.map((p) => ({ ...p, weight: 1 })));
  const baskets = priced.map((p) => p.bars);
  // Equal weights drift with prices, so this compares a basket that started equal rather than one rebalanced daily.
  const e3 = returnsOf(equal).r3m;
  const c3 = returnsOf(index).r3m;
  const from = index[0]?.d ?? "";
  const spy0 = valueAt(spy, from) ?? spy[0]?.v;
  const notes: string[] = [];
  const noDetail = details.filter((d) => !d.fields.detail).length;
  if (noDetail) notes.push(`Yahoo returned no estimates for ${noDetail} of the ${top.length} largest companies.`);
  if (u.source === "list" && def.yahoo.length) notes.push("Yahoo's screener was unavailable, so this uses a stand-in list of the largest companies.");
  return {
    id: def.id,
    asOf: new Date().toISOString(),
    listed: u.listed,
    source: u.source,
    companies,
    chart: weekly(index).map((p) => ({ d: p.d, industry: p.v, market: spy0 ? ((valueAt(spy, p.d) ?? spy0) / spy0) * 100 : 100 })),
    returns: returnsOf(index),
    relative: relativeReturns(index, spy),
    equalMinusCap3m: e3 != null && c3 != null ? e3 - c3 : null,
    flow: flowRatio(baskets, 63),
    flowPrior: flowRatio(baskets, 63, 63),
    volumeSurge: volumeSurge(baskets),
    rotation: rotationOf(index, spy),
    sensitivities: sensitivities(index, spy, FACTORS.flatMap((f) => (bars[f.id]?.length ? [{ ...f, series: closesOf(bars[f.id]) }] : []))),
    riskFree: latest(closesOf(bars["^TNX"] ?? []))?.v ?? null,
    notes,
  };
}

/** A FRED series read the way the driver asks, with a vote on its three-month direction. */
export function readDriver(def: IndustryDef["drivers"][number], raw: Point[], now = new Date()): DriverReading | null {
  const s = def.as === "yoy" ? yoy(raw) : def.as === "pct" ? raw.map((p) => ({ d: p.d, v: p.v / 100 })) : raw;
  const last = latest(s);
  if (!last) return null;
  const c = changeOver(s, 95);
  const eps = def.as === "yoy" ? 0.01 : def.as === "pct" ? 0.0015 : Math.abs(last.v) * 0.03;
  // Quarterly series are dated at the start of the quarter and arrive a month after it ends.
  const stale = last.d < shiftDate(now.toISOString().slice(0, 10), -(STALE_DAYS + 125));
  const dir = c == null || stale ? 0 : c > eps ? 1 : c < -eps ? -1 : 0;
  return { id: def.id, label: def.label, as: def.as, good: def.good, latest: last.v, asOf: last.d, change3m: c, vote: (dir * def.good || 0) as 1 | 0 | -1, series: weekly(tail(s, 1100)) };
}

export async function fetchDrivers(def: IndustryDef): Promise<MacroDrivers> {
  const r = await Promise.allSettled(def.drivers.map((d) => fetchFred(d.id, 5)));
  const drivers: DriverReading[] = [];
  const missing: string[] = [];
  r.forEach((x, i) => {
    const d = x.status === "fulfilled" ? readDriver(def.drivers[i], x.value) : null;
    if (d) drivers.push(d);
    else missing.push(def.drivers[i].label);
  });
  return { id: def.id, drivers, missing };
}

export interface OverviewRow {
  id: string;
  name: string;
  group: string;
  etf: string;
  returns: Returns;
  relative: Returns;
  flow: number | null;
  flowPrior: number | null;
  volumeSurge: number | null;
  above200: boolean | null;
  rotation: Rotation | null;
  /** What the row is measured on: the ETF's ticker, or "10 largest" for a basket of the industry's own companies. */
  basis: string;
  /** Relative to the S&P 500, weekly, for the sparkline. */
  spark: Point[];
}
export interface Overview {
  asOf: string;
  rows: OverviewRow[];
  missing: string[];
}

const BASKET = 10;
/** Where no ETF matches the industry, its largest companies stand in, weighted by market value. */
async function basketOf(def: IndustryDef): Promise<{ bars: Bar[][]; index: Point[] } | null> {
  try {
    const top = (await getUniverse(def)).rows.slice(0, BASKET);
    const r = await Promise.allSettled(top.map((x) => fetchBars(String(x.symbol), 500)));
    const got = r.flatMap((x, i) => (x.status === "fulfilled" && x.value.length >= 130 ? [{ bars: x.value, closes: closesOf(x.value), weight: num(top[i].marketCap) ?? 0 }] : []));
    return got.length >= 5 ? { bars: got.map((g) => g.bars), index: basketIndex(got) } : null;
  } catch {
    return null;
  }
}

/** Every industry side by side, each read through its ETF or, where none fits, its ten largest companies. */
export async function fetchOverview(): Promise<Overview> {
  const etfs = [...new Set(INDUSTRIES.map((i) => i.etf))];
  const own = INDUSTRIES.filter((i) => i.basket);
  const [spyBars, r, sets] = await Promise.all([fetchBars(BENCHMARK, 500), Promise.allSettled(etfs.map((e) => fetchBars(e, 500))), Promise.all(own.map(basketOf))]);
  const baskets = new Map(own.map((i, k) => [i.id, sets[k]]));
  const spy = closesOf(spyBars);
  if (!spy.length) throw new Error("Yahoo price history is unavailable");
  const by = new Map(etfs.map((e, i) => { const x = r[i]; return [e, x.status === "fulfilled" ? x.value : []]; }));
  const missing: string[] = [];
  const rows = INDUSTRIES.flatMap((i): OverviewRow[] => {
    const k = baskets.get(i.id) ?? null;
    const b = by.get(i.etf) ?? [];
    if (!k && b.length < 130) {
      missing.push(i.name);
      return [];
    }
    const bars = k ? k.bars : [b];
    const c = k ? k.index : closesOf(b);
    const avg = c.length >= 200 ? c.slice(-200).reduce((s, p) => s + p.v, 0) / 200 : null;
    const rel = relativeReturns(c, spy);
    return [
      {
        id: i.id, name: i.name, group: i.group,
        // Rows that share an ETF are drawn as one point, so a basket needs a key of its own.
        etf: k ? `basket:${i.id}` : i.etf,
        basis: k ? `${k.bars.length} largest` : i.etf,
        returns: returnsOf(c),
        relative: rel,
        flow: flowRatio(bars, 63),
        flowPrior: flowRatio(bars, 63, 63),
        volumeSurge: volumeSurge(bars),
        above200: avg == null ? null : c[c.length - 1].v > avg,
        rotation: rotationOf(c, spy),
        spark: weekly(tail(c, 365)).flatMap((p) => { const m = valueAt(spy, p.d); return m ? [{ d: p.d, v: p.v / m }] : []; }),
      },
    ];
  });
  return { asOf: new Date().toISOString(), rows, missing };
}
