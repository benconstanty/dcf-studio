import "server-only";
import YahooFinance from "yahoo-finance2";
import type { QuoteSummaryResult } from "yahoo-finance2/modules/quoteSummary-iface";
import type { HistoricalYear, StreetData } from "@/lib/dcf/types";
import { allClassShares, type Split } from "./shares";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
/** quoteSummary without schema validation (Yahoo often adds or nulls fields), typed as the validated result. */
type Summary = QuoteSummaryResult;

export interface MarketData {
  name?: string;
  exchange?: string;
  currency?: string;
  price: number | null;
  sharesOutstanding: number | null;
  marketCap: number | null;
  beta: number | null;
  sector?: string;
  industry?: string;
  description?: string;
}

export async function fetchMarket(ticker: string): Promise<MarketData> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  const q = await yf.quoteSummary(symbol, {
    modules: ["price", "summaryDetail", "defaultKeyStatistics", "assetProfile"],
  });
  return {
    name: q.price?.longName ?? q.price?.shortName ?? undefined,
    exchange: q.price?.exchangeName ?? undefined,
    currency: q.price?.currency ?? undefined,
    price: q.price?.regularMarketPrice ?? null,
    sharesOutstanding: allClassShares(
      q.defaultKeyStatistics?.sharesOutstanding ?? null,
      q.defaultKeyStatistics?.impliedSharesOutstanding ?? null,
    ),
    marketCap: q.price?.marketCap ?? q.summaryDetail?.marketCap ?? null,
    beta: q.summaryDetail?.beta ?? q.defaultKeyStatistics?.beta ?? null,
    sector: q.assetProfile?.sector ?? undefined,
    industry: q.assetProfile?.industry ?? undefined,
    description: q.assetProfile?.longBusinessSummary ?? undefined,
  };
}

/** Analyst consensus: price targets and revenue/EPS estimates for this and next fiscal year. */
export async function fetchStreet(ticker: string): Promise<StreetData | null> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  try {
    const q = (await yf.quoteSummary(symbol, { modules: ["financialData", "earningsTrend"] }, { validateResult: false })) as Summary;
    const f = q.financialData;
    const trend = q.earningsTrend?.trend ?? [];
    const years = trend
      .filter((t) => t.period === "0y" || t.period === "+1y")
      .map((t) => ({
        label: t.period === "0y" ? "Current fiscal year" : "Next fiscal year",
        endDate: t.endDate ? new Date(t.endDate).toISOString().slice(0, 10) : null,
        revenue: t.revenueEstimate?.avg ?? null,
        eps: t.earningsEstimate?.avg ?? null,
        revenueGrowth: t.revenueEstimate?.growth ?? null,
        analysts: t.revenueEstimate?.numberOfAnalysts ?? t.earningsEstimate?.numberOfAnalysts ?? null,
      }));
    if (!f && !years.length) return null;
    return {
      targetMean: f?.targetMeanPrice ?? null,
      targetHigh: f?.targetHighPrice ?? null,
      targetLow: f?.targetLowPrice ?? null,
      analysts: f?.numberOfAnalystOpinions ?? null,
      recommendation: f?.recommendationKey && f.recommendationKey !== "none" ? f.recommendationKey : null,
      years,
    };
  } catch {
    return null;
  }
}

/** Yahoo's "people also watch" list, a free first cut at peers. */
export async function fetchPeers(ticker: string): Promise<string[]> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  try {
    const r = await yf.recommendationsBySymbol(symbol);
    return (r.recommendedSymbols ?? []).map((x) => x.symbol).filter((x) => x && x !== symbol).slice(0, 6);
  } catch {
    return [];
  }
}

/** Month-end closes (split-adjusted) for roughly the last 11 years, oldest first. */
export async function fetchMonthlyCloses(ticker: string, years = 11): Promise<{ date: string; close: number }[]> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  try {
    const r = await yf.chart(symbol, {
      period1: new Date(Date.now() - years * 365 * 86400_000),
      interval: "1mo",
      return: "array",
    });
    return (r.quotes ?? [])
      .filter((q) => typeof q.close === "number" && q.close > 0)
      .map((q) => ({ date: new Date(q.date).toISOString().slice(0, 10), close: q.close as number }));
  } catch {
    return [];
  }
}

export interface PeerQuote {
  ticker: string;
  name: string | null;
  currency: string | null;
  price: number | null;
  marketCap: number | null;
  enterpriseValue: number | null;
  evToSales: number | null;
  evToEbitda: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  priceToBook: number | null;
  revenueGrowth: number | null;
  operatingMargin: number | null;
  fcfYield: number | null;
}

/** Valuation multiples for a list of tickers, for the peer table. */
export async function fetchPeerQuotes(tickers: string[]): Promise<PeerQuote[]> {
  const rows = await Promise.allSettled(
    tickers.map(async (t): Promise<PeerQuote> => {
      const symbol = t.toUpperCase().replace(".", "-");
      const q = (await yf.quoteSummary(
        symbol,
        { modules: ["price", "summaryDetail", "defaultKeyStatistics", "financialData"] },
        { validateResult: false },
      )) as Summary;
      const mcap = q.price?.marketCap ?? q.summaryDetail?.marketCap ?? null;
      const fcf = q.financialData?.freeCashflow ?? null;
      return {
        ticker: t.toUpperCase(),
        name: q.price?.shortName ?? q.price?.longName ?? null,
        currency: q.price?.currency ?? null,
        price: q.price?.regularMarketPrice ?? null,
        marketCap: mcap,
        enterpriseValue: q.defaultKeyStatistics?.enterpriseValue ?? null,
        evToSales: q.defaultKeyStatistics?.enterpriseToRevenue ?? null,
        evToEbitda: q.defaultKeyStatistics?.enterpriseToEbitda ?? null,
        trailingPE: q.summaryDetail?.trailingPE ?? null,
        forwardPE: q.summaryDetail?.forwardPE ?? q.defaultKeyStatistics?.forwardPE ?? null,
        priceToBook: q.defaultKeyStatistics?.priceToBook ?? null,
        revenueGrowth: q.financialData?.revenueGrowth ?? null,
        operatingMargin: q.financialData?.operatingMargins ?? null,
        fcfYield: fcf != null && mcap ? fcf / mcap : null,
      };
    }),
  );
  return rows.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
}

/** Stock splits over the years the history covers, oldest first. Empty when Yahoo has none or is unreachable. */
export async function fetchSplits(ticker: string, years = 12): Promise<Split[]> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  try {
    const r = await yf.chart(symbol, {
      period1: new Date(Date.now() - years * 365 * 86400_000),
      interval: "1mo",
      events: "split",
      return: "array",
    });
    return (r.events?.splits ?? [])
      .filter((s) => s.numerator > 0 && s.denominator > 0)
      .map((s) => ({ date: new Date(s.date).toISOString().slice(0, 10), ratio: s.numerator / s.denominator }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  } catch {
    return [];
  }
}

/** US 10-year Treasury yield as a decimal, from the ^TNX index (quoted in percent). */
export async function fetchRiskFree(): Promise<number | null> {
  try {
    const q = await yf.quote("^TNX");
    const v = q?.regularMarketPrice;
    return typeof v === "number" && v > 0 ? v / 100 : null;
  } catch {
    return null;
  }
}

type Row = Record<string, unknown>;
const pickNum = (r: Row, key: string): number | null => {
  const cap = key[0].toUpperCase() + key.slice(1);
  for (const k of [key, `annual${cap}`]) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
};

/**
 * Annual financials from Yahoo Finance (usually the last 4–5 fiscal years). Used as a backup
 * when SEC EDGAR is unavailable, and for non-US tickers.
 */
export async function fetchYahooFundamentals(ticker: string): Promise<HistoricalYear[]> {
  const symbol = ticker.toUpperCase().replace(".", "-");
  const rows = (await yf.fundamentalsTimeSeries(
    symbol,
    { period1: "2010-01-01", type: "annual", module: "all" },
    { validateResult: false },
  )) as unknown as Row[];
  return rows
    .map((r) => {
      const d = r.date instanceof Date ? r.date : new Date(String(r.date));
      const capex = pickNum(r, "capitalExpenditure");
      return {
        fiscalYear: d.getUTCFullYear(),
        periodEnd: d.toISOString().slice(0, 10),
        revenue: pickNum(r, "totalRevenue"),
        operatingIncome: pickNum(r, "operatingIncome") ?? pickNum(r, "totalOperatingIncomeAsReported"),
        pretaxIncome: pickNum(r, "pretaxIncome"),
        incomeTax: pickNum(r, "taxProvision"),
        netIncome: pickNum(r, "netIncome") ?? pickNum(r, "netIncomeFromContinuingOperationNetMinorityInterest"),
        depreciation: pickNum(r, "reconciledDepreciation"),
        capex: capex == null ? null : Math.abs(capex),
        sbc: pickNum(r, "stockBasedCompensation"),
        cash: pickNum(r, "cashCashEquivalentsAndShortTermInvestments") ?? pickNum(r, "cashAndCashEquivalents"),
        totalDebt: pickNum(r, "totalDebt"), // Yahoo's total debt already includes lease obligations
        leaseLiabilities: null,
        equity: pickNum(r, "stockholdersEquity"),
        minorityInterest: pickNum(r, "minorityInterest"),
      };
    })
    .filter((y) => y.revenue != null && y.revenue > 0)
    .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1));
}
