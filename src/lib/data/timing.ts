import "server-only";
import YahooFinance from "yahoo-finance2";
import { fetchDailyCloses } from "./macro";
import { BENCHMARK, sectorEtf } from "@/lib/macro/regime";
import { nextFomc, relativeTo, revisionsFrom, trendFrom, type Catalyst, type TimingData } from "@/lib/macro/timing";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

/** Trend, relative strength, estimate revisions and the next catalysts for one stock. */
export async function fetchTiming(ticker: string, sector?: string | null): Promise<TimingData> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  const etf = sectorEtf(sector);
  const [own, spy, sec, summary] = await Promise.allSettled([
    fetchDailyCloses(symbol),
    fetchDailyCloses(BENCHMARK),
    etf ? fetchDailyCloses(etf) : Promise.resolve([]),
    yf.quoteSummary(symbol, { modules: ["earningsTrend", "calendarEvents"] }, { validateResult: false }),
  ]);
  const closes = own.status === "fulfilled" ? own.value : [];
  const bench = spy.status === "fulfilled" ? spy.value : [];
  const sectorCloses = sec.status === "fulfilled" ? sec.value : [];
  const q = summary.status === "fulfilled" ? (summary.value as unknown as Record<string, unknown>) : {};

  const trend = (q.earningsTrend as { trend?: unknown[] } | undefined)?.trend ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const catalysts: Catalyst[] = [];
  const cal = q.calendarEvents as { earnings?: { earningsDate?: (string | Date)[]; isEarningsDateEstimate?: boolean } } | undefined;
  const ed = cal?.earnings?.earningsDate?.[0];
  if (ed) {
    const d = new Date(ed).toISOString().slice(0, 10);
    if (d >= today) catalysts.push({ date: d, label: "Earnings report", estimate: cal?.earnings?.isEarningsDateEstimate ?? undefined });
  }
  const fomc = nextFomc(today);
  if (fomc) catalysts.push({ date: fomc, label: "FOMC rate decision" });
  catalysts.sort((a, b) => (a.date < b.date ? -1 : 1));

  return {
    ticker: ticker.toUpperCase(),
    trend: trendFrom(closes),
    vsMarket: relativeTo(closes, bench, "S&P 500 (SPY)"),
    vsSector: etf ? relativeTo(closes, sectorCloses, `its sector (${etf})`) : null,
    sectorEtf: etf,
    revisions: revisionsFrom(trend as Parameters<typeof revisionsFrom>[0]),
    catalysts,
  };
}
