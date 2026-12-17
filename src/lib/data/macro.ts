import "server-only";
import YahooFinance from "yahoo-finance2";
import { parseFredCsv, type Point } from "@/lib/macro/series";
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

const reason = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "timeout" : e.message) : String(e)).slice(0, 60);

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
  fredRes.forEach((r, i) => (r.status === "fulfilled" ? (fred[fredIds[i]] = r.value) : missing.push(`${fredIds[i]} (${reason(r.reason)})`)));
  const yahoo: Record<string, Point[]> = {};
  yahooRes.forEach((r, i) => (r.status === "fulfilled" && r.value.length ? (yahoo[yahooIds[i]] = r.value) : missing.push(yahooIds[i])));
  const snap = buildSnapshot(fred, yahoo, missing);
  // Don't pin a mostly failed fetch for an hour.
  if (missing.length < (fredIds.length + yahooIds.length) / 2) cached = { at: Date.now(), snap };
  return snap;
}
