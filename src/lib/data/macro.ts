import "server-only";
import YahooFinance from "yahoo-finance2";
import { combine, parseFredCsv, type Point } from "@/lib/macro/series";
import { parseDatedCsv, parseEffr, parseReverseRepo, parseTga } from "@/lib/macro/fallback-parse";
import { BENCHMARK, COMMODITIES, FRED_SERIES, SECTOR_ETFS, buildSnapshot, type MacroSnapshot } from "@/lib/macro/regime";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
const SIX_HOURS = 6 * 3600;

/**
 * One FRED series. With FRED_API_KEY set (free from fred.stlouisfed.org) it uses the official API;
 * otherwise the public CSV download, which needs no key.
 */
export async function fetchFred(id: string, years = 4): Promise<Point[]> {
  const start = new Date(Date.now() - years * 365 * 86400_000).toISOString().slice(0, 10);
  const key = process.env.FRED_API_KEY;
  const init: RequestInit & { next?: { revalidate: number } } = {
    next: { revalidate: SIX_HOURS },
    signal: AbortSignal.timeout(12_000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; DCF-Studio/1.0)", Accept: key ? "application/json" : "text/csv,*/*" },
  };
  if (key) {
    const r = await fetch(
      `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(id)}&observation_start=${start}&file_type=json&api_key=${encodeURIComponent(key)}`,
      init,
    );
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { observations?: { date: string; value: string }[] };
    const s = (j.observations ?? []).flatMap((o) => (o.value === "." || !Number.isFinite(Number(o.value)) ? [] : [{ d: o.date, v: Number(o.value) }]));
    if (!s.length) throw new Error("empty");
    return s;
  }
  const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(id)}&cosd=${start}`, init);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const s = parseFredCsv(await r.text());
  if (!s.length) throw new Error("empty");
  return s;
}

/** Daily closes (adjusted where Yahoo gives them) for about the last 13 months, oldest first. */
export async function fetchDailyCloses(symbol: string, days = 400): Promise<Point[]> {
  const r = await yf.chart(symbol, { period1: new Date(Date.now() - days * 86400_000), interval: "1d", return: "array" });
  return (r.quotes ?? [])
    .map((q) => ({ d: new Date(q.date).toISOString().slice(0, 10), v: (q.adjclose ?? q.close) as number }))
    .filter((p) => typeof p.v === "number" && p.v > 0);
}

const UA = { "User-Agent": "Mozilla/5.0 (compatible; DCF-Studio/1.0)" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const yearsAgo = (n: number) => new Date(Date.now() - n * 365 * 86400_000);
async function getText(url: string): Promise<string> {
  const r = await fetch(url, { next: { revalidate: SIX_HOURS }, signal: AbortSignal.timeout(12_000), headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
const getJson = async (url: string) => JSON.parse(await getText(url)) as unknown;
const nonEmpty = (p: Point[]) => {
  if (!p.length) throw new Error("empty");
  return p;
};

/** Treasury daily par (nominal) or real yield curve, one CSV per year, joined. */
async function treasuryCurve(kind: "nominal" | "real", column: string, years = 3): Promise<Point[]> {
  const type = kind === "nominal" ? "daily_treasury_yield_curve" : "daily_treasury_real_yield_curve";
  const now = new Date().getUTCFullYear();
  const parts = await Promise.all(
    Array.from({ length: years + 1 }, (_, i) => now - years + i).map((y) =>
      getText(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=${type}&field_tdr_date_value=${y}`)
        .then((t) => parseDatedCsv(t, column))
        .catch(() => [] as Point[]),
    ),
  );
  return nonEmpty(parts.flat().sort((a, b) => (a.d < b.d ? -1 : 1)));
}

/** Keyless official sources standing in for FRED series, with the name to show as the source. */
const FALLBACKS: Record<string, { name: string; get: () => Promise<Point[]> }> = {
  DGS3MO: { name: "Treasury 3-month", get: () => treasuryCurve("nominal", "3 Mo") },
  DGS2: { name: "Treasury 2-year", get: () => treasuryCurve("nominal", "2 Yr") },
  DGS10: { name: "Treasury 10-year", get: () => treasuryCurve("nominal", "10 Yr") },
  DFII10: { name: "Treasury real 10-year", get: () => treasuryCurve("real", "10 YR") },
  T10YIE: {
    name: "Treasury 10-year nominal − real",
    get: async () => {
      const [n, r] = await Promise.all([treasuryCurve("nominal", "10 Yr"), treasuryCurve("real", "10 YR")]);
      return nonEmpty(combine(n, r, (a, b) => a - b));
    },
  },
  DFF: {
    name: "NY Fed EFFR",
    get: async () => nonEmpty(parseEffr(await getJson(`https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=${iso(yearsAgo(3))}&endDate=${iso(new Date())}`))),
  },
  RRPONTSYD: {
    name: "NY Fed reverse repo",
    get: async () =>
      nonEmpty(parseReverseRepo(await getJson(`https://markets.newyorkfed.org/api/rp/reverserepo/propositions/search.json?startDate=${iso(yearsAgo(3))}&endDate=${iso(new Date())}`))),
  },
  WTREGEN: {
    name: "Treasury Daily Statement TGA",
    get: async () =>
      nonEmpty(
        parseTga(
          await getJson(
            `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?filter=record_date:gte:${iso(yearsAgo(3))}&sort=record_date&page[size]=10000`,
          ),
        ),
      ),
  },
  NFCI: {
    name: "Chicago Fed NFCI",
    get: async () => nonEmpty(parseDatedCsv(await getText("https://www.chicagofed.org/-/media/publications/nfci/nfci-data-series-csv.csv"), "NFCI")),
  },
};

/** FRED first; the keyless stand-in when FRED fails. */
async function fredOrFallback(id: string, via: Record<string, string>): Promise<Point[]> {
  try {
    return await fetchFred(id);
  } catch (e) {
    const fb = FALLBACKS[id];
    if (!fb) throw e;
    const p = await fb.get();
    via[id] = fb.name;
    return p;
  }
}

const reason = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "timeout" : e.message) : String(e)).slice(0, 60);

let cached: { at: number; snap: MacroSnapshot } | null = null;

/** The whole market panel. Same for every ticker, so it's kept per server instance for an hour. */
export async function fetchMacroSnapshot(): Promise<MacroSnapshot> {
  if (cached && Date.now() - cached.at < 3600_000) return cached.snap;
  const missing: string[] = [];
  const via: Record<string, string> = {};
  const fredIds = [...FRED_SERIES];
  const yahooIds = [BENCHMARK, ...SECTOR_ETFS.map((s) => s.symbol), ...COMMODITIES];
  const [fredRes, yahooRes] = await Promise.all([
    Promise.allSettled(fredIds.map((id) => fredOrFallback(id, via))),
    Promise.allSettled(yahooIds.map((s) => fetchDailyCloses(s))),
  ]);
  const fred: Record<string, Point[]> = {};
  fredRes.forEach((r, i) => (r.status === "fulfilled" ? (fred[fredIds[i]] = r.value) : missing.push(`${fredIds[i]} (${reason(r.reason)})`)));
  const yahoo: Record<string, Point[]> = {};
  yahooRes.forEach((r, i) => (r.status === "fulfilled" && r.value.length ? (yahoo[yahooIds[i]] = r.value) : missing.push(yahooIds[i])));
  const snap = buildSnapshot(fred, yahoo, missing);
  // Name the stand-in source on any card built from one.
  for (const i of snap.indicators) {
    const used = Object.keys(via).filter((id) => i.source.includes(id));
    if (!used.length) continue;
    let src = i.source;
    for (const id of used) src = src.replace(id, via[id]);
    i.source = src.replace(/^FRED /, "");
  }
  // Don't pin a mostly failed fetch for an hour.
  if (missing.length < (fredIds.length + yahooIds.length) / 2) cached = { at: Date.now(), snap };
  return snap;
}
