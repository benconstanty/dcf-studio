import type { HistoricalYear, TtmData } from "@/lib/dcf/types";

/**
 * Fills holes in the SEC data from Yahoo's statements (pure, no network). The SEC's data feed
 * sometimes misses a filing or a line: TSMC's 2025 report, Duke's last two quarters, J&J's
 * operating income. SEC figures always win where they exist.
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
}

export function fillFromYahoo(sec: HistoricalYear[], secTtm: TtmData | null, y: YahooStatements, financial: boolean): Filled {
  const annual = y.annual.map(yahooYear).filter((x) => x != null);
  const last = sec.at(-1);
  const match = last && annual.find((x) => samePeriod(x.periodEnd, last.periodEnd));
  const none: Filled = { historicals: sec, ttm: secTtm, lines: [], years: [], ttmFromYahoo: false };
  // Both sources must describe the same company, in the same currency and units.
  if (!last || !match || ![near(match.netIncome, last.netIncome, 0.02), near(match.equity, last.equity, 0.02), near(match.pretaxIncome, last.pretaxIncome, 0.02)].some(Boolean)) return none;

  const lines = new Set<string>();
  // A bank has no operating income, and its debt is part of its business.
  const keys = (Object.keys(LABEL) as Fillable[]).filter((k) => !financial || !["operatingIncome", "totalDebt", "interestExpense", "capex", "rnd"].includes(k));
  const fill = <T extends HistoricalYear>(s: T, from: HistoricalYear | undefined, note: boolean): T => {
    if (!from) return s;
    const out = { ...s };
    for (const k of keys) {
      const v = from[k];
      if (v == null) continue;
      const have = s[k];
      // Debt tags can cover only part of the borrowings, which makes a company look safer than it is.
      const partial = k === "totalDebt" && have != null && have < v * 0.5 && v - have > 0.02 * (s.totalAssets ?? s.revenue ?? Infinity);
      if (have != null && !partial) continue;
      out[k] = v;
      if (note && v !== 0) lines.add(LABEL[k]);
    }
    return out;
  };
  const historicals = sec.map((h) => fill(h, annual.find((x) => samePeriod(x.periodEnd, h.periodEnd)), h === last));

  // Years the SEC feed doesn't have yet, when both sources define revenue the same way.
  const sameRevenue = near(match.revenue, last.revenue, 0.03);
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
    if (flows || sheet) ttm = fill(at, { ...(flows ?? blank(at)), totalDebt: sheet?.totalDebt ?? null }, true);
  }
  return { historicals, ttm, lines: [...lines], years, ttmFromYahoo };
}

const blank = (y: HistoricalYear): HistoricalYear => ({
  fiscalYear: y.fiscalYear, periodEnd: y.periodEnd, revenue: null, operatingIncome: null, pretaxIncome: null, incomeTax: null, netIncome: null,
  depreciation: null, capex: null, sbc: null, cash: null, totalDebt: null, leaseLiabilities: null, equity: null, minorityInterest: null,
});
