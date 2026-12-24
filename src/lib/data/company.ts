import "server-only";
import type { CompanyData } from "@/lib/dcf/types";
import { isFinancial } from "@/lib/dcf/defaults";
import { fetchEdgar } from "./edgar";
import { fetchMarket, fetchMonthlyCloses, fetchPeers, fetchRiskFree, fetchSplits, fetchStreet, fetchYahooFundamentals } from "./market";
import { attachYearEndPrices, splitFactorSince } from "./enrich";
import { reconcileShares, splitLabel } from "./shares";

export async function getCompany(ticker: string): Promise<CompanyData> {
  const t = ticker.trim().toUpperCase();
  const warnings: string[] = [];
  const sources: string[] = [];

  const [edgar, market, rf, splitList, street, peers, closes] = await Promise.allSettled([
    fetchEdgar(t),
    fetchMarket(t),
    fetchRiskFree(),
    fetchSplits(t),
    fetchStreet(t),
    fetchPeers(t),
    fetchMonthlyCloses(t),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);

  const e = edgar.status === "fulfilled" ? edgar.value : null;
  const secError = edgar.status === "rejected" ? String(edgar.reason?.message ?? edgar.reason) : null;
  if (e?.historicals.length) sources.push("SEC EDGAR (10-K / 20-F XBRL)");

  // Backup: Yahoo annual financials when SEC is unavailable or has no filings for this ticker.
  let historicals = e?.historicals ?? [];
  if (!historicals.length) {
    try {
      historicals = await fetchYahooFundamentals(t);
    } catch {
      historicals = [];
    }
    if (historicals.length) {
      sources.push("Yahoo Finance (annual financials)");
      warnings.push(
        secError
          ? `SEC filings unavailable (${secError}${/403/.test(secError) ? "; set SEC_USER_AGENT with a contact email in Vercel" : ""}), so history comes from Yahoo and covers fewer years.`
          : "No SEC filings for this ticker, so history comes from Yahoo Finance and covers fewer years.",
      );
    } else {
      warnings.push(
        secError
          ? `SEC filings unavailable: ${secError}. Enter financials by hand.`
          : "No financial history found for this ticker. Enter financials by hand.",
      );
    }
  }

  const m = market.status === "fulfilled" ? market.value : null;
  if (market.status === "rejected") warnings.push("Live price unavailable from Yahoo Finance. Enter the price by hand.");
  else sources.push("Yahoo Finance (price, beta, shares)");

  const r = rf.status === "fulfilled" ? rf.value : null;
  if (r) sources.push("US 10Y Treasury (^TNX)");

  if (!e && !m) throw new Error(`Could not find ${t}. Check the ticker, or start a blank model.`);

  if (e && m?.currency && e.currency !== m.currency) {
    warnings.push(`Financials are reported in ${e.currency} but the stock trades in ${m.currency}. Convert before comparing value to price.`);
  }

  // Put the share count on a post-split basis: data feeds trail splits by days (Yahoo) or a
  // whole quarter (SEC cover page).
  const splits = splitList.status === "fulfilled" ? splitList.value : [];
  const today = new Date().toISOString().slice(0, 10);
  const sh = reconcileShares({
    yahooShares: m?.sharesOutstanding ?? null,
    secShares: e?.sharesOutstanding ?? null,
    secAsOf: e?.sharesAsOf ?? null,
    marketCap: m?.marketCap ?? null,
    price: m?.price ?? null,
    splits,
    today,
  });
  if (sh.adjustedFrom != null && sh.shares != null && sh.split) {
    const fmt = (n: number) => `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`;
    warnings.push(
      `${t} had a ${splitLabel(sh.split)} stock split on ${sh.split.date}. The reported share count (${fmt(sh.adjustedFrom)}) predates it, so it was adjusted to ${fmt(sh.shares)}.`,
    );
  }
  const lastSplit = splits.at(-1);

  // Year-end prices and diluted share counts on today's split basis, for historical multiples.
  historicals = attachYearEndPrices(historicals, ok(closes) ?? [], splits);
  const ttm = e?.ttm ?? null;
  if (ttm) sources.push(`SEC 10-Q (${ttm.label})`);

  const lastYear = historicals.at(-1);
  const financial = isFinancial({ sector: m?.sector, industry: m?.industry });
  // Financials get an approach note in the workbench instead, since it depends on the toggle.
  if (!financial && lastYear && lastYear.operatingIncome == null && lastYear.pretaxIncome != null) {
    warnings.push("The filings don't report operating income, so margins start from pre-tax income. Check them against the income statement.");
  }

  const latest = ttm ?? lastYear;
  if (!financial && latest?.revenue && latest.operatingIncome != null && latest.operatingIncome / latest.revenue < -0.5) {
    warnings.push(
      `The latest operating loss is ${Math.round(-latest.operatingIncome / latest.revenue * 100).toLocaleString("en-US")}% of revenue. The model starts from −50%, so it understates the cash burn: don't rely on the value.`,
    );
  }
  if ((latest?.minorityInterest ?? 0) < 0) warnings.push("Minority interest is negative in the filings, so it is counted as zero rather than added to value.");

  // Yahoo's market cap can cover one share class; price × all shares can't.
  const sameCurrency = !e || !m?.currency || e.currency === m.currency;
  const marketCap = sameCurrency && m?.price && sh.shares ? m.price * sh.shares : (m?.marketCap ?? null);

  return {
    ticker: t,
    name: m?.name ?? e?.name ?? t,
    exchange: m?.exchange,
    currency: e?.currency ?? m?.currency ?? "USD",
    sector: m?.sector,
    industry: m?.industry,
    description: m?.description,
    price: m?.price ?? null,
    sharesOutstanding: sh.shares,
    marketCap,
    beta: m?.beta ?? null,
    historicals,
    riskFreeRate: r,
    sources,
    warnings,
    ttm,
    street: ok(street),
    dilutive: e?.dilutive
      ? { ...e.dilutive, reportedDilution: e.dilutive.reportedDilution != null ? e.dilutive.reportedDilution * splitFactorSince(splits, historicals.at(-1)?.dilutedSharesFiled ?? historicals.at(-1)?.periodEnd) : null }
      : null,
    nolCarryforward: e?.nolCarryforward ?? null,
    peers: ok(peers) ?? [],
    lastSplit: lastSplit && lastSplit.date > new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10) ? lastSplit : undefined,
    fetchedAt: new Date().toISOString(),
  };
}
