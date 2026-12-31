import "server-only";
import type { CompanyData, HistoricalYear } from "@/lib/dcf/types";
import { isFinancial } from "@/lib/dcf/defaults";
import { fetchEdgar } from "./edgar";
import { fetchMarket, fetchMonthlyCloses, fetchPeers, fetchRiskFree, fetchSplits, fetchStreet, fetchYahooStatements } from "./market";
import { attachYearEndPrices, splitFactorSince } from "./enrich";
import { depositaryRatio, realSplits, reconcileShares, splitLabel } from "./shares";
import { fillFromYahoo, yahooYear } from "./yahoo-fill";

const VALUE_LINES = new Set(["operating income", "pre-tax income", "net income", "debt", "cash and investments", "minority interest"]);

export async function getCompany(ticker: string): Promise<CompanyData> {
  const t = ticker.trim().toUpperCase();
  const warnings: string[] = [];
  const sources: string[] = [];

  const [edgar, market, rf, splitList, street, peers, closes, yahoo] = await Promise.allSettled([
    fetchEdgar(t),
    fetchMarket(t),
    fetchRiskFree(),
    fetchSplits(t),
    fetchStreet(t),
    fetchPeers(t),
    fetchMonthlyCloses(t),
    fetchYahooStatements(t),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);

  const e = edgar.status === "fulfilled" ? edgar.value : null;
  const secError = edgar.status === "rejected" ? String(edgar.reason?.message ?? edgar.reason) : null;
  if (e?.historicals.length) sources.push("SEC EDGAR (10-K / 20-F XBRL)");

  // Backup: Yahoo annual financials when SEC is unavailable or has no filings for this ticker.
  let historicals = e?.historicals ?? [];
  if (!historicals.length) {
    const usd = (ok(market)?.currency ?? "USD") === "USD";
    historicals = (ok(yahoo)?.annual ?? [])
      .map(yahooYear)
      .filter((y): y is HistoricalYear => y != null && y.revenue != null && y.revenue > 0)
      // US operating leases aren't debt here, and Yahoo doesn't tell them apart from finance leases.
      .map((y) => (usd ? { ...y, leaseLiabilities: null } : y))
      .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1));
    if (historicals.length) {
      sources.push("Yahoo Finance (annual financials)");
      warnings.push(
        secError
          ? `SEC filings unavailable (${secError}${/403/.test(secError) ? "; set SEC_USER_AGENT with a contact email in Vercel" : ""}), so history comes from Yahoo and covers fewer years.`
          : "The SEC has no financial statements for this ticker in its data, so history comes from Yahoo Finance and covers fewer years.",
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
    warnings.push(`Financials are reported in ${e.currency} but the stock trades in ${m.currency}. The app shows the value in ${e.currency} and leaves out the comparison with the price. Type the price in ${e.currency} per share as it trades to compare.`);
  }

  // Put the share count on a post-split basis: data feeds trail splits by days (Yahoo) or a
  // whole quarter (SEC cover page).
  const priceEvents = splitList.status === "fulfilled" ? splitList.value : [];
  const splits = realSplits(priceEvents, ok(edgar)?.coverCounts ?? []);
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

  const financial = isFinancial({ sector: m?.sector, industry: m?.industry });
  let ttm = e?.ttm ?? null;
  const statements = ok(yahoo);
  if (e?.historicals.length && statements) {
    const f = fillFromYahoo(historicals, ttm, statements, financial, m?.industry);
    ({ historicals, ttm } = f);
    const filled = [...f.lines, ...(f.years.length || f.ttmFromYahoo ? ["periods the SEC data lacks"] : [])];
    if (filled.length) sources.push(`Yahoo Finance (${filled.join(", ")})`);
    // Only the lines that move the valuation deserve a warning.
    const key = f.lines.filter((l) => VALUE_LINES.has(l));
    if (key.length) warnings.push(`The SEC data has no complete figure for ${new Intl.ListFormat("en").format(key)}, so Yahoo Finance's is used${f.behind ? ` (from its ${f.behind} quarter, the latest it has)` : ""}.`);
    if (f.years.length || f.ttmFromYahoo)
      warnings.push(`The SEC's data feed is behind for this company, so ${[...f.years.map((y) => `fiscal ${y}`), ...(f.ttmFromYahoo ? ["the trailing twelve months"] : [])].join(" and ")} ${f.years.length + Number(f.ttmFromYahoo) > 1 ? "come" : "comes"} from Yahoo Finance.`);
    // Southern's last two quarters are missing from the feed, and Yahoo counts its revenue differently.
    const newest = ttm?.periodEnd ?? historicals.at(-1)?.periodEnd;
    if (!e.foreign && newest && Date.now() - Date.parse(newest) > 200 * 86400_000)
      warnings.push(`The newest figures the SEC's data feed has for this company are to ${newest}. Later filings aren't in it yet.`);
    // Ford's or Deere's debt is most of a year's revenue; Tesla's is not.
    const latest = ttm ?? historicals.at(-1);
    if (!financial && (latest?.totalDebt ?? 0) > 0.35 * (latest?.revenue ?? Infinity) && /auto manufacturers|farm & heavy/i.test(m?.industry ?? ""))
      warnings.push("The debt includes the company's lending arm, whose loans to customers cover most of it. Set debt to the industrial business alone before relying on the value.");
  }
  // Depositary shares can stand for several ordinary shares, or a part of one: count in the shares that trade.
  const perAds = depositaryRatio(e?.foreign ?? false, historicals.findLast((y) => y.dilutedShares)?.dilutedShares ?? e?.sharesOutstanding ?? null, sh.shares);
  if (perAds !== 1) historicals = historicals.map((y) => ({ ...y, dilutedShares: y.dilutedShares != null ? y.dilutedShares / perAds : y.dilutedShares }));
  const sameCurrency = !e || !m?.currency || e.currency === m.currency;

  // Year-end prices and diluted share counts on today's split basis, for historical multiples.
  historicals = attachYearEndPrices(historicals, sameCurrency ? (ok(closes) ?? []) : [], splits, priceEvents);
  // The trailing year reuses the last annual share count, so it needs the same adjustments.
  if (ttm) ttm = { ...ttm, dilutedShares: historicals.at(-1)?.dilutedShares ?? null };
  if (ttm) sources.push(`${ttm === e?.ttm || e?.ttm?.label === ttm.label ? "SEC 10-Q" : "Yahoo Finance"} (${ttm.label})`);

  const lastYear = historicals.at(-1);
  // Financials get an approach note in the workbench instead, since it depends on the toggle.
  if (!financial && lastYear && lastYear.operatingIncome == null && lastYear.pretaxIncome != null) {
    warnings.push("The filings don't report operating income, so margins start from pre-tax income. Check them against the income statement.");
  }

  const latest = ttm ?? lastYear;
  if ((latest?.minorityInterest ?? 0) < 0) warnings.push("Minority interest is negative in the filings, so it is counted as zero rather than added to value.");

  // Yahoo's market cap can cover one share class; price × all shares can't.
  const marketCap = sameCurrency && m?.price && sh.shares ? m.price * sh.shares : sameCurrency ? (m?.marketCap ?? null) : null;

  return {
    ticker: t,
    name: m?.name ?? e?.name ?? t,
    exchange: m?.exchange,
    currency: e?.currency ?? m?.currency ?? "USD",
    sector: m?.sector,
    industry: m?.industry,
    description: m?.description,
    price: m?.price ?? null,
    priceCurrency: m?.currency,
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
      ? { ...e.dilutive, reportedDilution: e.dilutive.reportedDilution != null ? (e.dilutive.reportedDilution / perAds) * splitFactorSince(splits, e.historicals.at(-1)?.dilutedSharesFiled ?? e.historicals.at(-1)?.periodEnd) : null,
          rsus: e.dilutive.rsus != null ? e.dilutive.rsus / perAds : null,
          options: e.dilutive.options != null ? e.dilutive.options / perAds : null,
          optionStrike: sameCurrency && e.dilutive.optionStrike != null ? e.dilutive.optionStrike * perAds : null,
        }
      : null,
    nolCarryforward: e?.nolCarryforward ?? null,
    peers: ok(peers) ?? [],
    lastSplit: lastSplit && lastSplit.date > new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10) ? lastSplit : undefined,
    fetchedAt: new Date().toISOString(),
  };
}
