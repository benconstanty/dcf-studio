import { describe, expect, it } from "vitest";
import { marginOutlook, trendGrowth, yearGrowth } from "@/lib/dcf/profile";
import type { CompanyData, HistoricalYear } from "@/lib/dcf/types";
import { parseFacts } from "./edgar-parse";
import { attachYearEndPrices } from "./enrich";
import { depositaryRatio, realSplits, reconcileShares } from "./shares";
import { cashAndInvestmentsAt, fiscalYearOf, mergeFacts, totalDebtAt, type Facts } from "./xbrl";
import { fillFromYahoo, rowDate } from "./yahoo-fill";

type Row = [end: string, val: number, start?: string, form?: string, filed?: string];
const facts = (o: Record<string, Row[]>, unit = "USD", tax = "us-gaap"): Facts => ({
  [tax]: Object.fromEntries(
    Object.entries(o).map(([k, rows]) => [k, { units: { [unit]: rows.map(([end, val, start, form = "10-K", filed = "2026-02-20"]) => ({ end, val, start, form, filed })) } }]),
  ),
});
const fy = (y: number, val: number, filed = `${y + 1}-02-20`): Row => [`${y}-12-31`, val, `${y}-01-01`, "10-K", filed];
const ytd = (now: number, prior: number): Row[] => [
  ["2026-09-30", now, "2026-01-01", "10-Q", "2026-11-05"],
  ["2025-09-30", prior, "2025-01-01", "10-Q", "2026-11-05"],
];
const read = (o: Record<string, number>) => (t: string) => o[t] ?? null;

describe("one definition of revenue", () => {
  it("doesn't fill a year with a label that measures something else (M&T Bank)", () => {
    const h = parseFacts(facts({ RevenuesNetOfInterestExpense: [fy(2024, 9.3), fy(2025, 9.7)], Revenues: [fy(2022, 1.4), fy(2023, 1.5), fy(2024, 1.5)] })).historicals;
    expect(h.map((y) => y.revenue)).toEqual([9.3, 9.7]);
  });
  it("fills older years from a renamed label that agrees", () => {
    const h = parseFacts(facts({ RevenueFromContractWithCustomerExcludingAssessedTax: [fy(2024, 100), fy(2025, 110)], SalesRevenueNet: [fy(2022, 80), fy(2023, 90)] })).historicals;
    expect(h.map((y) => y.revenue)).toEqual([80, 90, 100, 110]);
  });
  it("prefers net revenue to a contract figure before eliminations (Williams)", () => {
    const h = parseFacts(facts({ Revenues: [fy(2025, 11.95)], RevenueFromContractWithCustomerExcludingAssessedTax: [fy(2025, 14.9)] })).historicals;
    expect(h[0].revenue).toBe(11.95);
  });
  it("drops years before a gap", () => {
    expect(parseFacts(facts({ Revenues: [fy(2020, 1), fy(2022, 3), fy(2023, 4)] })).historicals.map((y) => y.fiscalYear)).toEqual([2022, 2023]);
  });
  it("measures growth like for like across a spin-off (GE)", () => {
    // 2022 was 77 as first filed, against 74 the year before, then restated to 29 without the spun-off units.
    const p = parseFacts(facts({ Revenues: [fy(2021, 74), fy(2021, 74, "2023-02-20"), fy(2022, 77), fy(2022, 29, "2025-02-20"), fy(2023, 35, "2025-02-20"), fy(2023, 35)] })).historicals;
    expect(p.map((y) => y.revenue)).toEqual([74, 29, 35]);
    expect(yearGrowth(p[1], p[0])!).toBeCloseTo(77 / 74 - 1, 10);
    expect(yearGrowth(p[2], p[1])!).toBeCloseTo(35 / 29 - 1, 10);
  });
});

it("puts an early-January year end in the year it covers (J&J)", () => {
  expect([fiscalYearOf("2023-01-01"), fiscalYearOf("2023-12-31"), fiscalYearOf("2026-01-31")]).toEqual([2022, 2023, 2026]);
});

describe("trailing year", () => {
  const base = { Revenues: [fy(2025, 37), ...ytd(60, 14)], OperatingIncomeLoss: [fy(2025, 10), ...ytd(50, 4)] };
  it("never mixes last year's pre-tax profit with this year's (Micron)", () => {
    const { ttm } = parseFacts(facts({ ...base, NetIncomeLoss: [fy(2025, 8), ...ytd(43, 3)], IncomeTaxExpenseBenefit: [fy(2025, 1), ...ytd(8, 1)], IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: [fy(2025, 9)] }));
    expect(ttm).toMatchObject({ operatingIncome: 56, netIncome: 48, incomeTax: 8, pretaxIncome: 56 });
  });
  it("uses a synonym in the 10-Q (Salesforce's interest), and leaves out what it can't roll", () => {
    const { ttm } = parseFacts(facts({ ...base, InterestExpenseDebt: [fy(2025, 3)], InterestExpenseNonoperating: ytd(12, 2), NetCashProvidedByUsedInOperatingActivities: [fy(2025, 17)] }));
    expect(ttm!.interestExpense).toBe(13);
    expect(ttm!.operatingCashFlow).toBeNull();
  });
});

describe("pieced-together lines", () => {
  it("reads average share counts filed in millions (McDonald's)", () => {
    const money = facts({ Revenues: [fy(2025, 27e9)] });
    const shares = facts({ WeightedAverageNumberOfDilutedSharesOutstanding: [fy(2025, 717.2)], WeightedAverageNumberOfSharesOutstandingBasic: [fy(2025, 714.2)] }, "shares");
    const cover = facts({ EntityCommonStockSharesOutstanding: [["2026-01-31", 710398642]] }, "shares", "dei");
    const p = parseFacts({ ...cover, "us-gaap": { ...money["us-gaap"], ...shares["us-gaap"] } });
    expect(p.historicals[0].dilutedShares).toBeCloseTo(717.2e6, 0);
    expect(p.dilutive!.reportedDilution).toBeCloseTo(3e6, 0);
  });
  it("uses the basic share count when it is the only one filed (Exxon)", () => {
    const f = { "us-gaap": { ...facts({ Revenues: [fy(2025, 324)] })["us-gaap"], ...facts({ WeightedAverageNumberOfDilutedSharesOutstanding: [fy(2013, 4419e6)], WeightedAverageNumberOfSharesOutstandingBasic: [fy(2025, 4305e6)] }, "shares")["us-gaap"] } };
    expect(parseFacts(f).historicals[0].dilutedShares).toBe(4305e6);
  });
  it("finds equity filed only as a total (Novo Nordisk)", () => {
    const f = facts({ Revenue: [fy(2025, 309)], Equity: [["2025-12-31", 194]] }, "DKK", "ifrs-full");
    expect(parseFacts(f).historicals[0].equity).toBe(194);
  });
  it("adds US and foreign pre-tax profit (McDonald's)", () => {
    const f = facts({ Revenues: [fy(2025, 27)], IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic: [fy(2025, 3)], IncomeLossFromContinuingOperationsBeforeIncomeTaxesForeign: [fy(2025, 8)] });
    expect(parseFacts(f).historicals[0].pretaxIncome).toBe(11);
  });
  it("takes partners' equity out of a combined total (AT&T)", () => {
    const at = (v: number): Row[] => [["2025-12-31", v]];
    const f = facts({ Revenues: [fy(2025, 126)], StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest: at(126.5), MinorityInterest: at(16) });
    expect(parseFacts(f).historicals[0].equity).toBe(110.5);
  });
  it("counts debt that is tagged twice once, and debt listed by kind", () => {
    expect(totalDebtAt(read({ LongTermDebtNoncurrent: 20345, LongTermDebtCurrent: 2959, ShortTermBorrowings: 2959 }))).toBe(23304);
    // Walmart: the combined figure leaves out short-term borrowings.
    expect(totalDebtAt(read({ DebtLongtermAndShorttermCombinedAmount: 45183, LongTermDebtNoncurrent: 41962, LongTermDebtCurrent: 3221, ShortTermBorrowings: 12277 }))).toBe(57460);
    expect(totalDebtAt(read({ DebtCurrent: 7199, DebtLongtermAndShorttermCombinedAmount: 129541 }))).toBe(129541);
    expect(totalDebtAt(read({ LongTermDebtNoncurrent: 10972, LongTermDebtCurrent: 1250, DebtCurrent: 1250, CommercialPaper: 2000 }))).toBe(12222);
    expect(totalDebtAt(read({ NotesPayable: 26450, LoansPayable: 2770, SecuredDebt: 37, CommercialPaper: 1500 }))).toBe(30757);
  });
  it("reads Nvidia's separate bonds and shares, and sets aside GE's policy reserves", () => {
    expect(cashAndInvestmentsAt(read({ CashAndCashEquivalentsAtCarryingValue: 10.6, DebtSecuritiesCurrent: 39.1, EquitySecuritiesFvNi: 12.9 }))).toBeCloseTo(62.6, 6);
    expect(cashAndInvestmentsAt(read({ CashAndCashEquivalentsAtCarryingValue: 12, LongTermInvestments: 39, LiabilityForFuturePolicyBenefitsAndUnpaidClaimsAndClaimsAdjustmentExpense: 37 }))).toBe(14);
  });
});

it("joins the reports a company filed under its old number (Exxon)", () => {
  const p = parseFacts(mergeFacts(facts({ Revenues: ytd(314, 250) }), facts({ Revenues: [fy(2024, 350), fy(2025, 332)] })));
  expect(p.historicals.map((y) => y.revenue)).toEqual([350, 332]);
  expect(p.ttm!.revenue).toBe(396);
});

it("converts ordinary shares into the shares that trade", () => {
  expect(depositaryRatio(true, 19.2e9, 2.49e9)).toBe(8);
  expect(depositaryRatio(true, 25.9e9, 5.19e9)).toBe(5);
  expect(depositaryRatio(true, 389e6, 386e6)).toBe(1);
  expect(depositaryRatio(false, 3e9, 1e9)).toBe(1);
});

describe("spin-offs that Yahoo lists as splits", () => {
  const comcast = [{ date: "2017-02-21", ratio: 2 }, { date: "2026-01-05", ratio: 1.067 }];
  it("tells them from splits", () => {
    expect(realSplits(comcast, [])).toEqual([comcast[0]]);
    expect(realSplits([{ date: "2019-02-26", ratio: 1.04 }, { date: "2021-08-02", ratio: 1 / 8 }], [{ date: "2019-01-31", shares: 8707 }, { date: "2019-03-31", shares: 8720 }])).toEqual([{ date: "2021-08-02", ratio: 1 / 8 }]);
    expect(realSplits([{ date: "2026-06-29", ratio: 0.9535 }], [{ date: "2026-03-31", shares: 634 }, { date: "2026-06-30", shares: 317 }])).toEqual([{ date: "2026-06-29", ratio: 0.5 }]);
    expect(realSplits([{ date: "2026-06-29", ratio: 1.5 }], [])).toHaveLength(1);
  });
  it("leaves the share count alone and ignores a cover page from 2009 (Comcast)", () => {
    const i = { yahooShares: 3551, secShares: 2063, secAsOf: "2009-12-31", marketCap: 96391, price: 27.145, today: "2026-12-31" };
    expect(reconcileShares({ ...i, splits: realSplits(comcast, []) }).shares).toBe(3551);
    expect(reconcileShares({ ...i, yahooShares: null, splits: [] }).shares).toBeNull();
  });
  it("prices past years at what the company was worth then", () => {
    const h = [{ periodEnd: "2025-12-31", dilutedShares: 3700, dilutedSharesFiled: "2026-01-30" }] as HistoricalYear[];
    const [y] = attachYearEndPrices(h, [{ date: "2025-12-01", close: 28.013 }], realSplits(comcast, []), comcast);
    expect(y.priceAtEnd).toBeCloseTo(29.89, 2);
    expect(y.dilutedShares).toBe(3700);
  });
});

describe("gaps filled from Yahoo", () => {
  const h = parseFacts(facts({ Revenues: [fy(2024, 1000), fy(2025, 1100)], NetIncomeLoss: [fy(2024, 90), fy(2025, 100)], IncomeTaxExpenseBenefit: [fy(2025, 20)], Assets: [["2025-12-31", 5000]], LongTermDebtNoncurrent: [["2025-12-31", 50]] })).historicals;
  const row = { date: "2025-12-31", operatingRevenue: 1100, netIncome: 100, pretaxIncome: 120, operatingIncome: 150, totalDebt: 1300, capitalLeaseObligations: 100, capitalExpenditure: -80 };
  const none = { annual: [row], trailing: [], quarterly: [] };
  it("fills missing lines and replaces debt that is mostly missing", () => {
    const f = fillFromYahoo(h, null, none, false);
    expect(f.historicals.at(-1)).toMatchObject({ operatingIncome: 150, totalDebt: 1200, capex: 80, netIncome: 100 });
    expect(f.lines).toContain("debt");
  });
  it("ignores statements that don't match the company", () => {
    expect(fillFromYahoo(h, null, { ...none, annual: [{ ...row, netIncome: 700, pretaxIncome: 800 }] }, false).historicals).toBe(h);
  });
  it("adds the periods the SEC data lacks (TSMC, Duke)", () => {
    const f = fillFromYahoo(h, null, { annual: [row], trailing: [{ date: "2026-09-30", operatingRevenue: 1200, netIncome: 130 }], quarterly: [{ date: "2026-09-30", stockholdersEquity: 900, totalDebt: 1400, capitalLeaseObligations: 100 }] }, false);
    expect(f.ttmFromYahoo).toBe(true);
    expect(f.ttm).toMatchObject({ revenue: 1200, netIncome: 130, equity: 900, totalDebt: 1300, periodEnd: "2026-09-30" });
  });
  it("completes a new annual report from Yahoo's last quarter (Deere)", () => {
    const next = { ...h[1], fiscalYear: h[1].fiscalYear + 1, periodEnd: "2026-12-31" };
    const f = fillFromYahoo([...h, next], null, { ...none, quarterly: [{ date: "2026-09-30", stockholdersEquity: 900, totalDebt: 1400, capitalLeaseObligations: 100 }] }, false);
    expect(f.historicals.at(-1)!.totalDebt).toBe(1300);
    expect(f.behind).toBe("2026-09-30");
    expect(f.lines).toContain("debt");
  });
  it("reads dates in seconds", () => {
    expect(rowDate({ date: 1767139200 })).toBe("2025-12-31");
  });
});

it("compares operating margins only with operating margins", () => {
  const y = (i: number, op: number | null): HistoricalYear => ({ fiscalYear: 2020 + i, periodEnd: `${2020 + i}-12-31`, revenue: 100, operatingIncome: op, pretaxIncome: 5 }) as HistoricalYear;
  const c = { historicals: [y(0, null), y(1, null), y(2, 20), y(3, 20), y(4, 20)] } as CompanyData;
  expect(marginOutlook(c, "firm")).toMatchObject({ current: 0.2, target: 0.2, cyclical: false });
  expect(trendGrowth(c)!).toBeCloseTo(0, 10);
});
