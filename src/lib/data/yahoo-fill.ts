import type { HistoricalYear, TtmData } from "@/lib/dcf/types";

/**
 * Fills holes in the SEC data from Yahoo's statements (pure, no network). The SEC's data feed
 * sometimes misses a filing or a line: TSMC's 2025 report, Duke's last two quarters, J&J's
 * operating income. A figure the company files as such always wins. Debt, cash, depreciation and
 * the like are pieced together from several labels, so where the pieces are clearly incomplete
 * against Yahoo's total, the total is used. The margins come from a check of 212 companies.
 */
export type YahooRow = Record<string, unknown>;
export interface YahooStatements {
  annual: YahooRow[];
  trailing: YahooRow[];
  quarterly: YahooRow[];
}

const num = (r: YahooRow, key: string): number | null => {
  const v = r[key] ?? r[`annual${key[0].toUpperCase()}${key.slice(1)}`];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const abs = (x: number | null) => (x == null ? null : Math.abs(x));
const DAY = 86400_000;

/** Yahoo dates come as a Date, an ISO string or a Unix time in seconds, depending on validation. */
export function rowDate(r: YahooRow): string | null {
  const d = r.date;
  const t = d instanceof Date ? d.getTime() : typeof d === "number" ? d * (d < 1e11 ? 1000 : 1) : Date.parse(String(d));
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}

/** One statement in our shape. Yahoo's debt includes leases, so they are taken out and listed apart. */
export function yahooYear(r: YahooRow): (HistoricalYear & { periodEnd: string }) | null {
  const end = rowDate(r);
  if (!end) return null;
  const allDebt = num(r, "totalDebt");
  const leases = num(r, "capitalLeaseObligations");
  return {
    fiscalYear: Number(end.slice(0, 4)),
    periodEnd: end,
    revenue: num(r, "totalRevenue") ?? num(r, "operatingRevenue"),
    operatingIncome: num(r, "operatingIncome") ?? num(r, "totalOperatingIncomeAsReported"),
    pretaxIncome: num(r, "pretaxIncome"),
    incomeTax: num(r, "taxProvision"),
    netIncome: num(r, "netIncome") ?? num(r, "netIncomeFromContinuingOperationNetMinorityInterest"),
    depreciation: num(r, "reconciledDepreciation"),
    capex: abs(num(r, "capitalExpenditure")),
    sbc: num(r, "stockBasedCompensation"),
    cash: num(r, "cashCashEquivalentsAndShortTermInvestments") ?? num(r, "cashAndCashEquivalents"),
    totalDebt: allDebt == null ? null : Math.max(0, allDebt - (leases ?? 0)),
    leaseLiabilities: leases,
    equity: num(r, "stockholdersEquity"),
    minorityInterest: num(r, "minorityInterest"),
    operatingCashFlow: num(r, "operatingCashFlow"),
    grossProfit: num(r, "grossProfit"),
    sga: num(r, "sellingGeneralAndAdministration"),
    rnd: num(r, "researchAndDevelopment"),
    interestExpense: abs(num(r, "interestExpense")),
    receivables: num(r, "accountsReceivable"),
    currentAssets: num(r, "currentAssets"),
    currentLiabilities: num(r, "currentLiabilities"),
    totalAssets: num(r, "totalAssets"),
    totalLiabilities: num(r, "totalLiabilitiesNetMinorityInterest"),
    retainedEarnings: num(r, "retainedEarnings"),
    ppe: num(r, "netPPE"),
    longTermDebt: num(r, "longTermDebt"),
    dividendsPaid: abs(num(r, "cashDividendsPaid")),
    buybacks: abs(num(r, "repurchaseOfCapitalStock")),
    acquisitions: abs(num(r, "purchaseOfBusiness")),
    preferredStock: num(r, "preferredStock"),
  };
}

/** Yahoo rounds period ends to the month end; a 52/53-week year can end up to ten days away. */
const samePeriod = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= 10 * DAY;
const near = (a: number | null | undefined, b: number | null | undefined, tol: number) =>
  a != null && b != null && b !== 0 && Math.abs(a / b - 1) <= tol;

const LABEL = {
  operatingIncome: "operating income",
  pretaxIncome: "pre-tax income",
  incomeTax: "income tax",
  netIncome: "net income",
  depreciation: "depreciation",
  capex: "capital expenditure",
  operatingCashFlow: "operating cash flow",
  interestExpense: "interest expense",
  rnd: "research and development",
  dividendsPaid: "dividends",
  totalDebt: "debt",
  cash: "cash and investments",
  minorityInterest: "minority interest",
} as const;
type Fillable = keyof typeof LABEL;

export interface Filled {
  historicals: HistoricalYear[];
  ttm: TtmData | null;
  /** Lines of the latest period taken from Yahoo, in plain words. */
  lines: string[];
  /** Fiscal years added from Yahoo. */
  years: number[];
  ttmFromYahoo: boolean;
  /** Date of an older Yahoo quarter used for lines it doesn't have for the latest period yet. */
  behind: string | null;
}

/** Whether our figure is clearly not the whole line, judged against Yahoo's total for it. */
function incomplete(k: Fillable, have: number, v: number, s: HistoricalYear, y: HistoricalYear, industry: string): boolean {
  const small = 0.01 * (s.totalAssets ?? s.revenue ?? 0);
  if (Math.abs(v - have) <= small) return false;
  const revenue = s.revenue ?? Infinity;
  switch (k) {
    case "totalDebt": // `v` is without leases; ours may include some of them
      return have < v * 0.85 || have > (v + (y.leaseLiabilities ?? 0)) * 1.08;
    case "cash": // a health insurer's long-term investments back its claims
      return /healthcare plans/i.test(industry) ? have > v : have < v * 0.95;
    case "minorityInterest": // redeemable stakes sit outside equity, under other labels
      return have >= 0 && v > have * 1.25;
    case "depreciation": // but not a film library's or a rental fleet's cost
      return have < v * 0.8 && v < revenue * 0.3;
    case "capex": // car makers' figure includes cars they lease out
      return have < v * 0.5 && !/auto manufacturers/i.test(industry);
    case "operatingIncome": {
      // Some companies tag the sum of their segments, before head-office costs (Disney).
      if (s.pretaxIncome == null) return false;
      const implied = s.pretaxIncome + Math.abs(s.interestExpense ?? y.interestExpense ?? 0);
      return have > v * 1.1 && v > 0 && have > implied * 1.1 && Math.abs(v - implied) < 0.05 * Math.abs(implied);
    }
    default:
      return false;
  }
}

export function fillFromYahoo(sec: HistoricalYear[], secTtm: TtmData | null, y: YahooStatements, financial: boolean, industry = ""): Filled {
  const annual = y.annual.map(yahooYear).filter((x) => x != null);
  const last = sec.at(-1);
  // For some weeks after a 10-K, Yahoo only has the year before (Deere): check against that one.
  const known = sec.slice(-2).findLast((h) => annual.some((x) => samePeriod(x.periodEnd, h.periodEnd)));
  const match = known && annual.find((x) => samePeriod(x.periodEnd, known.periodEnd));
  const none: Filled = { historicals: sec, ttm: secTtm, lines: [], years: [], ttmFromYahoo: false, behind: null };
  // Both sources must describe the same company, in the same currency and units.
  if (!last || !known || !match || ![near(match.netIncome, known.netIncome, 0.02), near(match.equity, known.equity, 0.02), near(match.pretaxIncome, known.pretaxIncome, 0.02)].some(Boolean)) return none;

  // Lines filled in the latest year and in the trailing one: only the period in use is reported.
  const lines = new Set<string>();
  const ttmLines = new Set<string>();
  // A bank has no operating income, and its debt is part of its business.
  const keys = (Object.keys(LABEL) as Fillable[]).filter((k) => !financial || !["operatingIncome", "totalDebt", "interestExpense", "capex", "rnd", "cash"].includes(k));
  const fill = <T extends HistoricalYear>(s: T, from: HistoricalYear | undefined, note: Set<string> | null): T => {
    if (!from) return s;
    const out = { ...s };
    for (const k of keys) {
      const v = from[k];
      if (v == null) continue;
      const have = s[k];
      if (have != null && !incomplete(k, have, v, s, from, industry)) continue;
      out[k] = v;
      if (note && v !== 0) note.add(LABEL[k]);
    }
    return out;
  };
  const historicals = sec.map((h) => fill(h, annual.find((x) => samePeriod(x.periodEnd, h.periodEnd)), h === last ? lines : null));

  // Years the SEC feed doesn't have yet, when both sources define revenue the same way.
  const sameRevenue = known === last && near(match.revenue, last.revenue, 0.03);
  const tail = (from: HistoricalYear, base: HistoricalYear, baseY: HistoricalYear): HistoricalYear => ({
    ...from,
    // Yahoo's cash leaves out long-term investments: keep the last known amount of them.
    cash: from.cash == null ? base.cash : from.cash + Math.max(0, (base.cash ?? 0) - (baseY.cash ?? base.cash ?? 0)),
    // Its leases include operating ones: use them only where the SEC figure counts the same thing.
    leaseLiabilities: near(baseY.leaseLiabilities, base.leaseLiabilities, 0.2) ? from.leaseLiabilities : base.leaseLiabilities,
    preferredStock: from.preferredStock ?? base.preferredStock,
    minorityInterest: from.minorityInterest ?? base.minorityInterest,
  });
  const years: number[] = [];
  let base = historicals.at(-1)!;
  let baseY: HistoricalYear = match;
  if (sameRevenue)
    for (const x of annual.filter((a) => a.revenue && Date.parse(a.periodEnd) - Date.parse(last.periodEnd) > 300 * DAY).sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1))) {
      if (Date.parse(x.periodEnd) - Date.parse(base.periodEnd) > 400 * DAY) break;
      base = tail(x, base, baseY);
      baseY = x;
      historicals.push(base);
      years.push(x.fiscalYear);
    }

  // Trailing twelve months: complete the SEC one, or build it when Yahoo is a quarter or more ahead.
  const trailing = y.trailing.map(yahooYear).filter((x) => x != null).sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1));
  const quarters = y.quarterly.map(yahooYear).filter((x) => x != null);
  let ttm = secTtm && secTtm.periodEnd > base.periodEnd ? secTtm : null;
  let ttmFromYahoo = false;
  const newest = trailing.at(-1);
  const secEnd = ttm ? (ttm.flowsEnd ?? ttm.periodEnd) : base.periodEnd;
  if (newest?.revenue && sameRevenue && Date.parse(newest.periodEnd) - Date.parse(secEnd) > 45 * DAY) {
    const sheet = quarters.find((q) => samePeriod(q.periodEnd, newest.periodEnd));
    if (sheet?.equity != null && newest.netIncome != null) {
      const b = tail(sheet, base, baseY);
      const flows = Object.fromEntries(
        (["revenue", "operatingIncome", "pretaxIncome", "incomeTax", "netIncome", "depreciation", "capex", "sbc", "operatingCashFlow", "grossProfit", "sga", "rnd", "interestExpense", "dividendsPaid", "buybacks", "acquisitions"] as const).map((k) => [k, newest[k] ?? null]),
      );
      const own = ttm && samePeriod(ttm.periodEnd, newest.periodEnd) ? ttm : null;
      ttm = {
        ...b,
        ...(own && Object.fromEntries(Object.entries(own).filter(([k, v]) => v != null && !(k in flows)))),
        ...flows,
        revenueGrowth: null,
        dilutedShares: base.dilutedShares ?? last.dilutedShares,
        dilutedSharesFiled: base.dilutedSharesFiled ?? last.dilutedSharesFiled,
        fiscalYear: base.fiscalYear,
        periodEnd: newest.periodEnd,
        asOf: newest.periodEnd,
        flowsEnd: newest.periodEnd,
        label: `TTM to ${newest.periodEnd}`,
      } as TtmData;
      ttmFromYahoo = true;
    }
  } else if (ttm) {
    const at = ttm;
    const flows = trailing.find((x) => samePeriod(x.periodEnd, at.flowsEnd ?? at.periodEnd));
    const sheet = quarters.find((x) => samePeriod(x.periodEnd, at.periodEnd));
    if (flows || sheet) ttm = fill(at, { ...(flows ?? blank(at)), totalDebt: sheet?.totalDebt ?? null, leaseLiabilities: sheet?.leaseLiabilities ?? null, cash: sheet?.cash ?? null, minorityInterest: sheet?.minorityInterest ?? null }, ttmLines);
  }
  // Lines the SEC data gave only in part last year are still partial in a period Yahoo doesn't have
  // yet, so its newest quarter stands in: three months old beats three quarters missing.
  let behind: string | null = null;
  const at = historicals[sec.indexOf(known)];
  const partial = (["totalDebt", "cash", "minorityInterest", "depreciation", "capex"] as const).filter((k) => at[k] !== known[k]);
  const catchUp = <T extends HistoricalYear>(s: T, note: Set<string>): T => {
    const recent = (x: HistoricalYear) => Date.parse(s.periodEnd) - Date.parse(x.periodEnd) <= 200 * DAY && !samePeriod(x.periodEnd, s.periodEnd) && x.periodEnd < s.periodEnd;
    const sheet = quarters.filter((q) => recent(q) && q.equity != null).sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : 1)).at(-1);
    const flows = trailing.filter(recent).at(-1);
    const out = { ...s };
    for (const k of partial) {
      const flow = k === "depreciation" || k === "capex";
      if ((flow ? trailing : quarters).some((x) => samePeriod(x.periodEnd, s.periodEnd))) continue;
      const from = flow ? flows : sheet;
      const v = from?.[k];
      if (!from || v == null || (s[k] != null && !incomplete(k, s[k], v, s, from, industry))) continue;
      out[k] = v;
      note.add(LABEL[k]);
      behind = from.periodEnd;
    }
    return out;
  };
  if (ttm && !ttmFromYahoo) ttm = catchUp(ttm, ttmLines);
  else if (!ttm && known !== last) historicals[sec.length - 1] = catchUp(historicals[sec.length - 1], lines);
  return { historicals, ttm, behind, lines: [...(ttm ? ttmLines : lines)], years, ttmFromYahoo };
}

const blank = (y: HistoricalYear): HistoricalYear => ({
  fiscalYear: y.fiscalYear, periodEnd: y.periodEnd, revenue: null, operatingIncome: null, pretaxIncome: null, incomeTax: null, netIncome: null,
  depreciation: null, capex: null, sbc: null, cash: null, totalDebt: null, leaseLiabilities: null, equity: null, minorityInterest: null,
});
