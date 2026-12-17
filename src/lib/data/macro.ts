import "server-only";
import YahooFinance from "yahoo-finance2";
import { parseFredCsv, type Point } from "@/lib/macro/series";
import { BENCHMARK, COMMODITIES, FRED_SERIES, SECTOR_ETFS, buildSnapshot, type MacroSnapshot } from "@/lib/macro/regime";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
const SIX_HOURS = 6 * 3600;

/** One FRED series through the public CSV download, which needs no API key. */
export async function fetchFred(id: string, years = 4): Promise<Point[]> {
  const start = new Date(Date.now() - years * 365 * 86400_000).toISOString().slice(0, 10);
  const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(id)}&cosd=${start}`, {
    next: { revalidate: SIX_HOURS },
    signal: AbortSignal.timeout(12_000),
    headers: { Accept: "text/csv" },
  });
  if (!r.ok) throw new Error(`FRED ${id}: HTTP ${r.status}`);
  const s = parseFredCsv(await r.text());
  if (!s.length) throw new Error(`FRED ${id}: empty`);
  return s;
}

/** Daily closes (adjusted where Yahoo gives them) for about the last 13 months, oldest first. */
export async function fetchDailyCloses(symbol: string, days = 400): Promise<Point[]> {
  const r = await yf.chart(symbol, { period1: new Date(Date.now() - days * 86400_000), interval: "1d", return: "array" });
  return (r.quotes ?? [])
    .map((q) => ({ d: new Date(q.date).toISOString().slice(0, 10), v: (q.adjclose ?? q.close) as number }))
    .filter((p) => typeof p.v === "number" && p.v > 0);
}

let cached: { at: number; snap: MacroSnapshot } | null = null;

/** The whole market panel. Same for every ticker, so it's kept per server instance for an hour. */
export async function fetchMacroSnapshot(): Promise<MacroSnapshot> {
  if (cached && Date.now() - cached.at < 3600_000) return cached.snap;
  const missing: string[] = [];
  const fredIds = [...FRED_SERIES];
  const yahooIds = [BENCHMARK, ...SECTOR_ETFS.map((s) => s.symbol), ...COMMODITIES];
  const [fredRes, yahooRes] = await Promise.all([
    Promise.allSettled(fredIds.map((id) => fetchFred(id))),
    Promise.allSettled(yahooIds.map((s) => fetchDailyCloses(s))),
  ]);
  const fred: Record<string, Point[]> = {};
  fredRes.forEach((r, i) => (r.status === "fulfilled" ? (fred[fredIds[i]] = r.value) : missing.push(fredIds[i])));
  const yahoo: Record<string, Point[]> = {};
  yahooRes.forEach((r, i) => (r.status === "fulfilled" && r.value.length ? (yahoo[yahooIds[i]] = r.value) : missing.push(yahooIds[i])));
  const snap = buildSnapshot(fred, yahoo, missing);
  // Don't pin a mostly failed fetch for an hour.
  if (missing.length < (fredIds.length + yahooIds.length) / 2) cached = { at: Date.now(), snap };
  return snap;
}
