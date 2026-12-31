import type { DilutiveSecurities, HistoricalYear, TtmData } from "@/lib/dcf/types";
import type { ShareCount } from "./shares";
import {
  allPoints,
  annualFacts,
  annualSeries,
  BANK_REVENUE,
  cashAndInvestmentsAt,
  consistentRevenue,
  DA_SUM,
  financingLeasesAt,
  fiscalYearOf,
  instantAt,
  isForeignFiler,
  latestQuarterEnd,
  operatingLeasesAt,
  pick,
  PRETAX_SUM,
  reportingCurrency,
  SGA_SUM,
  totalDebtAt,
  ttmFlow,
  unitPoints,
  withDerived,
  type Facts,
  type Reader,
} from "./xbrl";

/** Turns SEC company facts into yearly and trailing financials. Pure: the network lives in edgar.ts. */
const TAGS = {
  // Totals first: contract revenue leaves out leasing, interest, insurance and trading income.
  revenue: [
    "RevenuesNetOfInterestExpense",
    BANK_REVENUE,
    "Revenues",
    "RegulatedAndUnregulatedOperatingRevenue",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueGoodsNet",
    "ifrs-full:Revenue",
    "ifrs-full:RevenueFromContractsWithCustomers",
  ],
  operatingIncome: ["OperatingIncomeLoss", "ifrs-full:ProfitLossFromOperatingActivities"],
  pretaxIncome: [
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    PRETAX_SUM,
    "ifrs-full:ProfitLossBeforeTax",
  ],
  incomeTax: ["IncomeTaxExpenseBenefit", "ifrs-full:IncomeTaxExpenseContinuingOperations"],
  netIncome: ["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss", "ifrs-full:ProfitLossAttributableToOwnersOfParent", "ifrs-full:ProfitLoss"],
  depreciation: [
    "DepreciationDepletionAndAmortization",
    "DepreciationAmortizationAndAccretionNet",
    "DepreciationAndAmortization",
    DA_SUM,
    "Depreciation",
    "ifrs-full:DepreciationAndAmortisationExpense",
  ],
  capex: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
    "PaymentsToAcquireOtherPropertyPlantAndEquipment",
    "PaymentsForCapitalImprovements",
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
    "ifrs-full:Equity",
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
  sga: ["SellingGeneralAndAdministrativeExpense", SGA_SUM, "ifrs-full:SellingGeneralAndAdministrativeExpense"],
  // The total without acquired projects first: some issuers (J&J) use the plain tag only for those projects.
  rnd: ["ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost", "ResearchAndDevelopmentExpense", "ifrs-full:ResearchAndDevelopmentExpense"],
  interestExpense: ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense", "ifrs-full:InterestExpense", "ifrs-full:FinanceCosts"],
  receivables: ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent", "ifrs-full:TradeAndOtherCurrentReceivables"],
  currentAssets: ["AssetsCurrent", "ifrs-full:CurrentAssets"],
  currentLiabilities: ["LiabilitiesCurrent", "ifrs-full:CurrentLiabilities"],
  totalAssets: ["Assets", "ifrs-full:Assets"],
  totalLiabilities: ["Liabilities", "ifrs-full:Liabilities"],
  retainedEarnings: ["RetainedEarningsAccumulatedDeficit", "ifrs-full:RetainedEarnings"],
  ppe: ["PropertyPlantAndEquipmentNet", "ifrs-full:PropertyPlantAndEquipment"],
  dividendsPaid: ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock", "PaymentsOfOrdinaryDividends", "ifrs-full:DividendsPaidClassifiedAsFinancingActivities"],
  buybacks: ["PaymentsForRepurchaseOfCommonStock", "PaymentsForRepurchaseOfEquity", "ifrs-full:PaymentsToAcquireOrRedeemEntitysShares"],
  stockIssued: ["ProceedsFromIssuanceOfCommonStock", "ProceedsFromStockOptionsExercised", "ifrs-full:ProceedsFromIssuingShares"],
  acquisitions: ["PaymentsToAcquireBusinessesNetOfCashAcquired", "PaymentsToAcquireBusinessesNetOfCashAcquiredAndPurchasesOfIntangibleAndOtherAssets", "PaymentsToAcquireBusinessesGross", "ifrs-full:CashFlowsUsedInObtainingControlOfSubsidiariesOrOtherBusinessesClassifiedAsInvestingActivities"],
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

/** Shareholders' equity without the partners' share. */
const PARENT_EQUITY = ["StockholdersEquity", "ifrs-full:EquityAttributableToOwnersOfParent"];

/** Units for concepts that aren't money. */
const UNIT: Record<string, string> = { rsus: "shares", options: "shares", dilutedShares: "shares", optionStrike: "USD/shares" };

export interface ParsedFacts {
  currency: string;
  historicals: HistoricalYear[];
  sharesOutstanding: number | null;
  /** Date the cover-page share count was taken (it predates any later split). */
  sharesAsOf: string | null;
  /** Every dated cover-page share count, to tell splits from spin-offs. */
  coverCounts: ShareCount[];
  ttm: TtmData | null;
  dilutive: DilutiveSecurities | null;
  nolCarryforward: number | null;
  /** Files annual reports as a foreign company, so the shares that trade may be depositary shares. */
  foreign: boolean;
}

/** Tags in these lists mean the same line, so the 10-Q may use a different one from the 10-K. */
const SYNONYMS = new Set<string>(["pretaxIncome", "netIncome", "interestExpense", "dividendsPaid"]);
/** Lines never mixed with trailing revenue when they can't be rolled forward themselves. */
const HEADLINE = new Set<string>(["revenue", "operatingIncome", "pretaxIncome", "incomeTax", "netIncome", "grossProfit", "costOfRevenue", "operatingCashFlow", "capex"]);

export function parseFacts(raw: Facts, years = 10): ParsedFacts {
  const currency = reportingCurrency(raw, [...TAGS.revenue, "InterestIncomeExpenseNet"]);
  const facts = withDerived(raw, currency);

  const unitOf = (k: string) => UNIT[k]?.replace("USD", currency) ?? currency;
  const s = Object.fromEntries(
    Object.entries(TAGS).map(([k, tags]) => [k, pick(facts, tags, INSTANT.has(k) ? "instant" : "duration", unitOf(k))]),
  ) as Record<keyof typeof TAGS, Map<string, number>>;
  const { values: revenueByYear, growth: revenueGrowth } = consistentRevenue(facts, TAGS.revenue, currency);
  s.revenue = revenueByYear;
  for (const [end, tax] of s.incomeTax) if (!s.pretaxIncome.has(end) && s.netIncome.has(end)) s.pretaxIncome.set(end, s.netIncome.get(end)! + tax);
  // Shareholders' equity without the partners' share, when only the combined total is tagged (AT&T, Novo Nordisk).
  const parentEquity = pick(facts, PARENT_EQUITY, "instant", currency);
  const parentOnly = (end: string, equity: number | null, minority: number | null, own: number | null) =>
    own ?? (equity != null && !parentEquity.has(end) ? equity - (minority ?? 0) : equity);
  // McDonald's tags its average share counts in millions: "711" for 711 million shares.
  const cover = Math.max(0, ...(facts.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []).map((p) => p.val));
  const inShares = (n: number) => (n > 0 && n < 100_000 && cover / n > 300 ? n * 1000 ** Math.round(Math.log10(cover / n) / 3) : n);
  // Exxon has no dilution to speak of and has filed the basic count alone since 2014.
  const shareSeries = [
    ["us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding"],
    ["ifrs-full", "AdjustedWeightedAverageShares"],
    ["us-gaap", "WeightedAverageNumberOfSharesOutstandingBasic"],
  ].map(([taxonomy, tag]) => annualFacts(unitPoints(facts, taxonomy, tag, "shares") ?? [], "duration"));
  const lastEnd = [...s.revenue.keys()].sort().at(-1) ?? "";
  const dilutedFacts = shareSeries.find((m) => m.has(lastEnd)) ?? shareSeries.find((m) => m.size) ?? shareSeries[0];
  const dilutedSeries = new Map([...dilutedFacts].map(([k, p]) => [k, inShares(p.val)]));
  /** Reads any tag in the annual reports, by balance-sheet date. */
  const annual = new Map<string, Map<string, number>>();
  const annualAt =
    (end: string): Reader =>
    (tag) => {
      if (!annual.has(tag)) annual.set(tag, pick(facts, [tag], "instant", currency));
      // Some year-end balances are tagged only in the next 10-Q, as the comparison (Nvidia's bonds).
      return annual.get(tag)!.get(end) ?? instantAt(allPoints(facts, [tag], currency), end);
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
    fiscalYear: fiscalYearOf(end),
    periodEnd: end,
    revenue: g(s.revenue, end),
    revenueGrowth: revenueGrowth.get(end) ?? null,
    operatingIncome: g(s.operatingIncome, end),
    pretaxIncome: g(s.pretaxIncome, end),
    incomeTax: g(s.incomeTax, end),
    netIncome: g(s.netIncome, end),
    depreciation: g(s.depreciation, end),
    capex: g(s.capex, end),
    sbc: g(s.sbc, end),
    ...balance(annualAt(end)),
    equity: parentOnly(end, g(s.equity, end), g(s.minority, end), g(parentEquity, end)),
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
      const fyEnd = lastFy.periodEnd;
      const rolled = (k: keyof typeof TAGS, fy: number | null) => {
        if (fy == null) return null;
        // First with the tag its annual figure came from, so two definitions never mix.
        for (const p of pts(k)) {
          if (annualSeries(p, "duration").get(fyEnd) !== fy) continue;
          const v = ttmFlow(p, fyEnd, fy, asOf);
          if (v != null) return v;
        }
        // Some issuers use one tag in the 10-K and its synonym in the 10-Q.
        if (SYNONYMS.has(k))
          for (const p of pts(k)) {
            const v = ttmFlow(p, fyEnd, fy, asOf);
            if (v != null) return v;
          }
        return null;
      };
      // Revenue and profit must both roll forward, or margins would mix two periods. When they
      // can't, the income statement stays annual and only the balance sheet moves to the quarter.
      const revenue = rolled("revenue", lastFy.revenue);
      const profitKey = lastFy.operatingIncome != null ? "operatingIncome" : "pretaxIncome";
      const useTtm = revenue != null && revenue > 0 && (lastFy[profitKey] == null || rolled(profitKey, lastFy[profitKey]) != null);
      // A headline line that can't roll forward is left empty: last year's figure beside this
      // year's revenue would look like a trailing one. Smaller lines keep the annual figure.
      const flow = (k: keyof typeof TAGS, fy: number | null) => (useTtm ? (rolled(k, fy) ?? (HEADLINE.has(k) ? null : fy)) : fy);
      const inst = (k: keyof typeof TAGS, fy: number | null) => instantAt(pts(k), asOf) ?? fy;
      const q = extras(asOf, (k) => (INSTANT.has(k) ? inst : flow)(k, g(s[k], lastFy.periodEnd)));
      // A tag missing from the 10-Q keeps its annual value, so a partial tag set doesn't make debt
      // or cash look tiny. `LongTermDebt` is a year-end note figure: never carry it past a newer one.
      const atQuarter: Reader = (tag) => instantAt(allPoints(facts, [tag], currency), asOf);
      const atYearEnd = annualAt(lastFy.periodEnd);
      const newDebt = atQuarter("LongTermDebtNoncurrent") ?? atQuarter("LongTermDebtAndCapitalLeaseObligations");
      const bal = balance((tag) => atQuarter(tag) ?? (tag === "LongTermDebt" && newDebt != null ? null : atYearEnd(tag)));
      const hasBalance = atQuarter("Assets") != null || atQuarter("CashAndCashEquivalentsAtCarryingValue") != null;
      // Last year's interest is no guide once the debt has changed a lot.
      const debtMoved = Math.abs((bal.totalDebt ?? 0) - (lastFy.totalDebt ?? 0)) > 0.25 * (lastFy.totalDebt ?? 0);
      if (useTtm && debtMoved && rolled("interestExpense", g(s.interestExpense, lastFy.periodEnd)) == null) q.interestExpense = null;
      const tax = flow("incomeTax", lastFy.incomeTax);
      const net = flow("netIncome", lastFy.netIncome);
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
          revenue: useTtm ? revenue : lastFy.revenue,
          revenueGrowth: null,
          operatingIncome: flow("operatingIncome", lastFy.operatingIncome),
          pretaxIncome: flow("pretaxIncome", lastFy.pretaxIncome) ?? (net != null && tax != null ? net + tax : null),
          incomeTax: tax,
          netIncome: net,
          depreciation: flow("depreciation", lastFy.depreciation),
          capex: flow("capex", lastFy.capex),
          sbc: flow("sbc", lastFy.sbc),
          equity: parentOnly(asOf, instantAt(pts("equity"), asOf), instantAt(pts("minority"), asOf), instantAt(allPoints(facts, PARENT_EQUITY, currency), asOf)) ?? lastFy.equity,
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
  const basicFiled = fyEnd ? basicSeries.get(fyEnd) : undefined;
  const basic = basicFiled != null ? inShares(basicFiled) : undefined;
  const dilutive: DilutiveSecurities = {
    rsus: latest(s.rsus),
    options: latest(s.options),
    optionStrike: latest(s.optionStrike),
    reportedDilution: dil != null && basic != null && dil >= basic && dil - basic < basic * 0.2 ? dil - basic : null,
  };
  const nolCarryforward = latest(s.nol);

  return {
    currency,
    historicals,
    sharesOutstanding,
    sharesAsOf,
    coverCounts: [...new Map(sharesPts.map((p) => [p.end, { date: p.end, shares: p.val }])).values()],
    ttm,
    dilutive: dilutive.rsus != null || dilutive.options != null || dilutive.reportedDilution != null ? dilutive : null,
    nolCarryforward,
    foreign: isForeignFiler(facts),
  };
}
