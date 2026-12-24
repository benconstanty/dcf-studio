import "server-only";
import type { DilutiveSecurities, HistoricalYear, TtmData } from "@/lib/dcf/types";
import {
  allPoints,
  annualFacts,
  annualSeries,
  BANK_REVENUE,
  cashAndInvestmentsAt,
  financingLeasesAt,
  instantAt,
  latestQuarterEnd,
  operatingLeasesAt,
  pick,
  totalDebtAt,
  ttmFlow,
  unitPoints,
  withBankRevenue,
  type Facts,
  type Reader,
} from "./xbrl";

/**
 * SEC EDGAR XBRL "company facts" API. Free, no key. SEC asks every client to send a
 * descriptive User-Agent with a contact address: set SEC_USER_AGENT in your environment,
 * e.g. "DCF Studio you@example.com".
 */
const UA = process.env.SEC_USER_AGENT || "DCF Studio personal-research";

export const secHeaders = { "User-Agent": UA, Accept: "application/json" };
const headers = secHeaders;

interface TickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

let tickerCache: { at: number; map: Map<string, TickerEntry> } | null = null;

export async function loadTickerMap(): Promise<Map<string, TickerEntry>> {
  if (tickerCache && Date.now() - tickerCache.at < 24 * 3600_000) return tickerCache.map;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`SEC ticker list returned ${res.status}`);
  const json = (await res.json()) as Record<string, TickerEntry>;
  const map = new Map<string, TickerEntry>();
  for (const e of Object.values(json)) map.set(e.ticker.toUpperCase(), e);
  tickerCache = { at: Date.now(), map };
  return map;
}

export async function searchTickers(q: string, limit = 8) {
  const map = await loadTickerMap();
  const query = q.trim().toUpperCase();
  if (!query) return [];
  const out: { ticker: string; name: string }[] = [];
  const exact = map.get(query);
  if (exact) out.push({ ticker: exact.ticker, name: exact.title });
  for (const e of map.values()) {
    if (out.length >= limit) break;
    if (e === exact) continue;
    if (e.ticker.startsWith(query) || e.title.toUpperCase().includes(query)) out.push({ ticker: e.ticker, name: e.title });
  }
  return out;
}

const TAGS = {
  // Totals first: contract revenue leaves out leasing, interest, insurance and trading income.
  revenue: [
    "Revenues",
    "RevenuesNetOfInterestExpense",
    BANK_REVENUE,
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueGoodsNet",
    "ifrs-full:Revenue",
  ],
  operatingIncome: ["OperatingIncomeLoss", "ifrs-full:ProfitLossFromOperatingActivities"],
  pretaxIncome: [
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic",
    "ifrs-full:ProfitLossBeforeTax",
  ],
  incomeTax: ["IncomeTaxExpenseBenefit", "ifrs-full:IncomeTaxExpenseContinuingOperations"],
  netIncome: ["NetIncomeLoss", "ifrs-full:ProfitLossAttributableToOwnersOfParent", "ifrs-full:ProfitLoss"],
  depreciation: [
    "DepreciationDepletionAndAmortization",
    "DepreciationAmortizationAndAccretionNet",
    "DepreciationAndAmortization",
    "Depreciation",
    "ifrs-full:DepreciationAndAmortisationExpense",
  ],
  capex: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
    "ifrs-full:PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities",
  ],
  sbc: ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
  // For the leverage ratios. Total debt, leases and cash combine several tags: see xbrl.ts.
  // Some issuers (Coca-Cola, for one) tag debt only with the "...AndCapitalLeaseObligations" concepts.
  longTermDebt: [
    "LongTermDebtNoncurrent",
    "LongTermDebt",
    "LongTermDebtAndCapitalLeaseObligations",
    "ifrs-full:NoncurrentPortionOfNoncurrentBorrowings",
  ],
  preferredStock: [
    "PreferredStockValue",
    "PreferredStockValueOutstanding",
    "PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount",
    "PreferredStockIncludingAdditionalPaidInCapital",
  ],
  equity: [
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
    "ifrs-full:EquityAttributableToOwnersOfParent",
  ],
  minority: ["MinorityInterest", "ifrs-full:NoncontrollingInterests"],
  // Quality, credit and capital allocation
  operatingCashFlow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
    "ifrs-full:CashFlowsFromUsedInOperatingActivities",
  ],
  grossProfit: ["GrossProfit", "ifrs-full:GrossProfit"],
  costOfRevenue: ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "ifrs-full:CostOfSales"],
  sga: ["SellingGeneralAndAdministrativeExpense", "GeneralAndAdministrativeExpense", "ifrs-full:SellingGeneralAndAdministrativeExpense"],
  rnd: ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost", "ifrs-full:ResearchAndDevelopmentExpense"],
  interestExpense: ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense", "ifrs-full:InterestExpense", "ifrs-full:FinanceCosts"],
  receivables: ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent", "ifrs-full:TradeAndOtherCurrentReceivables"],
  currentAssets: ["AssetsCurrent", "ifrs-full:CurrentAssets"],
  currentLiabilities: ["LiabilitiesCurrent", "ifrs-full:CurrentLiabilities"],
  totalAssets: ["Assets", "ifrs-full:Assets"],
  totalLiabilities: ["Liabilities", "ifrs-full:Liabilities"],
  retainedEarnings: ["RetainedEarningsAccumulatedDeficit", "ifrs-full:RetainedEarnings"],
  ppe: ["PropertyPlantAndEquipmentNet", "ifrs-full:PropertyPlantAndEquipment"],
  dividendsPaid: ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock", "ifrs-full:DividendsPaidClassifiedAsFinancingActivities"],
  buybacks: ["PaymentsForRepurchaseOfCommonStock", "PaymentsForRepurchaseOfEquity", "ifrs-full:PaymentsToAcquireOrRedeemEntitysShares"],
  stockIssued: ["ProceedsFromIssuanceOfCommonStock", "ProceedsFromStockOptionsExercised", "ifrs-full:ProceedsFromIssuingShares"],
  acquisitions: ["PaymentsToAcquireBusinessesNetOfCashAcquired", "ifrs-full:CashFlowsUsedInObtainingControlOfSubsidiariesOrOtherBusinessesClassifiedAsInvestingActivities"],
  nol: ["OperatingLossCarryforwards"],
  rsus: ["ShareBasedCompensationArrangementByShareBasedPaymentAwardEquityInstrumentsOtherThanOptionsNonvestedNumber"],
  options: ["ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingNumber"],
  optionStrike: ["ShareBasedCompensationArrangementByShareBasedPaymentAwardOptionsOutstandingWeightedAverageExercisePrice"],
};

/** Balance-sheet (point in time) concepts; everything else is a flow over the year. */
const INSTANT = new Set<string>([
  "longTermDebt", "preferredStock",
  "equity", "minority", "receivables", "currentAssets", "currentLiabilities", "totalAssets", "totalLiabilities",
  "retainedEarnings", "ppe", "nol", "rsus", "options", "optionStrike",
]);

/** Units for concepts that aren't money. */
const UNIT: Record<string, string> = { rsus: "shares", options: "shares", dilutedShares: "shares", optionStrike: "USD/shares" };

export interface EdgarResult {
  cik: string;
  name: string;
  currency: string;
  historicals: HistoricalYear[];
  sharesOutstanding: number | null;
  /** Date the cover-page share count was taken (it predates any later split). */
  sharesAsOf: string | null;
  ttm: TtmData | null;
  dilutive: DilutiveSecurities | null;
  nolCarryforward: number | null;
}

export async function fetchEdgar(ticker: string, years = 10): Promise<EdgarResult | null> {
  const map = await loadTickerMap();
  const entry = map.get(ticker.toUpperCase()) ?? map.get(ticker.toUpperCase().replace(".", "-"));
  if (!entry) return null;
  const cik = String(entry.cik_str).padStart(10, "0");
  const res = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`SEC company facts returned ${res.status}`);
  const json = (await res.json()) as { entityName: string; facts: Facts };

  // Reporting currency: whichever unit the revenue concept uses.
  const raw = json.facts;
  const revConcept = [...TAGS.revenue, "InterestIncomeExpenseNet"]
    .map((t) => (t.includes(":") ? raw[t.split(":")[0]]?.[t.split(":")[1]] : raw["us-gaap"]?.[t]))
    .find(Boolean);
  const currency = revConcept ? (Object.keys(revConcept.units).find((u) => /^[A-Z]{3}$/.test(u)) ?? "USD") : "USD";
  const facts = withBankRevenue(raw, currency);

  const unitOf = (k: string) => UNIT[k]?.replace("USD", currency) ?? currency;
  const s = Object.fromEntries(
    Object.entries(TAGS).map(([k, tags]) => [k, pick(facts, tags, INSTANT.has(k) ? "instant" : "duration", unitOf(k))]),
  ) as Record<keyof typeof TAGS, Map<string, number>>;
  const dilutedFacts = annualFacts(
    unitPoints(facts, "us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding", "shares") ??
      unitPoints(facts, "ifrs-full", "AdjustedWeightedAverageShares", "shares") ??
      [],
    "duration",
  );
  const dilutedSeries = new Map([...dilutedFacts].map(([k, p]) => [k, p.val]));
  /** Reads any tag in the annual reports, by balance-sheet date. */
  const annual = new Map<string, Map<string, number>>();
  const annualAt =
    (end: string): Reader =>
    (tag) => {
      if (!annual.has(tag)) annual.set(tag, pick(facts, [tag], "instant", currency));
      return annual.get(tag)!.get(end) ?? null;
    };

  const ends = [...s.revenue.keys()].sort().slice(-years);
  const g = (m: Map<string, number>, e: string) => (m.has(e) ? m.get(e)! : null);
  const balance = (read: Reader) => ({
    cash: cashAndInvestmentsAt(read),
    totalDebt: totalDebtAt(read),
    leaseLiabilities: financingLeasesAt(read),
    operatingLeases: operatingLeasesAt(read),
  });

  const extras = (end: string, val: (k: keyof typeof TAGS) => number | null = (k) => g(s[k], end)) => {
    const gp = val("grossProfit");
    const cogs = val("costOfRevenue");
    const rev = val("revenue");
    const interest = val("interestExpense");
    return {
      operatingCashFlow: val("operatingCashFlow"),
      grossProfit: gp ?? (rev != null && cogs != null ? rev - cogs : null),
      sga: val("sga"),
      rnd: val("rnd"),
      interestExpense: interest == null ? null : Math.abs(interest),
      receivables: val("receivables"),
      currentAssets: val("currentAssets"),
      currentLiabilities: val("currentLiabilities"),
      totalAssets: val("totalAssets"),
      totalLiabilities: val("totalLiabilities"),
      retainedEarnings: val("retainedEarnings"),
      ppe: val("ppe"),
      longTermDebt: val("longTermDebt"),
      dividendsPaid: val("dividendsPaid"),
      buybacks: val("buybacks"),
      stockIssued: val("stockIssued"),
      acquisitions: val("acquisitions"),
      dilutedShares: dilutedSeries.get(end) ?? null,
      dilutedSharesFiled: dilutedFacts.get(end)?.filed ?? null,
      preferredStock: val("preferredStock"),
    };
  };

  const historicals: HistoricalYear[] = ends.map((end) => ({
    fiscalYear: Number(end.slice(0, 4)),
    periodEnd: end,
    revenue: g(s.revenue, end),
    operatingIncome: g(s.operatingIncome, end),
    pretaxIncome: g(s.pretaxIncome, end),
    incomeTax: g(s.incomeTax, end),
    netIncome: g(s.netIncome, end),
    depreciation: g(s.depreciation, end),
    capex: g(s.capex, end),
    sbc: g(s.sbc, end),
    ...balance(annualAt(end)),
    equity: g(s.equity, end),
    minorityInterest: g(s.minority, end),
    ...extras(end),
  }));

  const sharesPts = facts.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? [];
  const latestShares = [...sharesPts].sort((a, b) => (a.end < b.end ? 1 : -1));
  // Multi-class companies report one fact per class on the same date: sum them.
  let sharesOutstanding: number | null = null;
  let sharesAsOf: string | null = null;
  if (latestShares.length) {
    const d = latestShares[0].end;
    sharesAsOf = d;
    const sameDay = latestShares.filter((p) => p.end === d && p.filed === latestShares[0].filed);
    sharesOutstanding = sameDay.reduce((a, p) => a + p.val, 0);
  }

  // Trailing twelve months from the 10-Qs filed since the last annual report.
  let ttm: TtmData | null = null;
  const lastFy = historicals.at(-1);
  if (lastFy) {
    const pts = (k: keyof typeof TAGS) => allPoints(facts, TAGS[k], unitOf(k));
    const asOf = latestQuarterEnd([...pts("revenue"), ...pts("netIncome")], lastFy.periodEnd);
    if (asOf) {
      // Roll a line forward only with the tag its annual figure came from, so two definitions never mix.
      const rolled = (k: keyof typeof TAGS, fy: number | null) => {
        for (const p of pts(k)) {
          if (annualSeries(p, "duration").get(lastFy.periodEnd) !== fy) continue;
          const v = ttmFlow(p, lastFy.periodEnd, fy, asOf);
          if (v != null) return v;
        }
        return null;
      };
      // Revenue and profit must both roll forward, or margins would mix two periods. When they
      // can't, the income statement stays annual and only the balance sheet moves to the quarter.
      const revenue = rolled("revenue", lastFy.revenue);
      const profitKey = lastFy.operatingIncome != null ? "operatingIncome" : "pretaxIncome";
      const useTtm = revenue != null && revenue > 0 && (lastFy[profitKey] == null || rolled(profitKey, lastFy[profitKey]) != null);
      const flow = (k: keyof typeof TAGS, fy: number | null) => (useTtm ? rolled(k, fy) : null) ?? fy;
      const inst = (k: keyof typeof TAGS, fy: number | null) => instantAt(pts(k), asOf) ?? fy;
      const q = extras(asOf, (k) => (INSTANT.has(k) ? inst : flow)(k, g(s[k], lastFy.periodEnd)));
      // A tag missing from the 10-Q keeps its annual value, so a partial tag set doesn't make debt
      // or cash look tiny. `LongTermDebt` is a year-end note figure: never carry it past a newer one.
      const atQuarter: Reader = (tag) => instantAt(allPoints(facts, [tag], currency), asOf);
      const atYearEnd = annualAt(lastFy.periodEnd);
      const newDebt = atQuarter("LongTermDebtNoncurrent") ?? atQuarter("LongTermDebtAndCapitalLeaseObligations");
      const bal = balance((tag) => atQuarter(tag) ?? (tag === "LongTermDebt" && newDebt != null ? null : atYearEnd(tag)));
      const hasBalance = atQuarter("Assets") != null || atQuarter("CashAndCashEquivalentsAtCarryingValue") != null;
      if (useTtm || hasBalance) {
        ttm = {
          ...lastFy,
          ...q,
          ...bal,
          dilutedShares: lastFy.dilutedShares,
          dilutedSharesFiled: lastFy.dilutedSharesFiled,
          label: useTtm ? `TTM to ${asOf}` : `FY${lastFy.fiscalYear} results, ${asOf} balance sheet`,
          asOf,
          flowsEnd: useTtm ? asOf : lastFy.periodEnd,
          periodEnd: asOf,
          revenue: flow("revenue", lastFy.revenue),
          operatingIncome: flow("operatingIncome", lastFy.operatingIncome),
          pretaxIncome: flow("pretaxIncome", lastFy.pretaxIncome),
          incomeTax: flow("incomeTax", lastFy.incomeTax),
          netIncome: flow("netIncome", lastFy.netIncome),
          depreciation: flow("depreciation", lastFy.depreciation),
          capex: flow("capex", lastFy.capex),
          sbc: flow("sbc", lastFy.sbc),
          equity: inst("equity", lastFy.equity),
          minorityInterest: inst("minority", lastFy.minorityInterest),
        };
      }
    }
  }

  // Only figures from the latest annual report or close to it: an option count from 2012 is no help.
  const recent = lastFy ? new Date(Date.parse(lastFy.periodEnd) - 400 * 86400_000).toISOString().slice(0, 10) : "";
  const latest = (m: Map<string, number>) => {
    const k = [...m.keys()].sort().at(-1);
    return k && k >= recent ? m.get(k)! : null;
  };
  // The company's own treasury-stock dilution: diluted minus basic weighted shares in the latest year.
  const basicSeries = annualSeries(unitPoints(facts, "us-gaap", "WeightedAverageNumberOfSharesOutstandingBasic", "shares") ?? [], "duration");
  const fyEnd = lastFy?.periodEnd;
  const dil = fyEnd ? dilutedSeries.get(fyEnd) : undefined;
  const basic = fyEnd ? basicSeries.get(fyEnd) : undefined;
  const dilutive: DilutiveSecurities = {
    rsus: latest(s.rsus),
    options: latest(s.options),
    optionStrike: latest(s.optionStrike),
    reportedDilution: dil != null && basic != null && dil >= basic && dil - basic < basic * 0.2 ? dil - basic : null,
  };
  const nolCarryforward = latest(s.nol);

  return {
    cik,
    name: json.entityName,
    currency,
    historicals,
    sharesOutstanding,
    sharesAsOf,
    ttm,
    dilutive: dilutive.rsus != null || dilutive.options != null || dilutive.reportedDilution != null ? dilutive : null,
    nolCarryforward,
  };
}
