import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveAssumptions } from "@/lib/dcf/defaults";
import { runDcf } from "@/lib/dcf/engine";
import { dilutionHistory } from "@/lib/dcf/quality";
import type { CompanyData } from "@/lib/dcf/types";
import { fetchEdgar } from "./edgar";
import { attachYearEndPrices } from "./enrich";
import { allClassShares } from "./shares";
import { cashAndInvestmentsAt, financingLeasesAt, totalDebtAt } from "./xbrl";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());

type Row = [end: string, val: number, start?: string, form?: string, filed?: string];
const concept = (rows: Row[]) => ({
  units: { USD: rows.map(([end, val, start, form = "10-K", filed = "2026-02-20"]) => ({ end, val, start, form, filed })) },
});
const FY25 = "2025-12-31";
const Q3 = "2026-09-30";
const year = (v: number): Row => [FY25, v, "2025-01-01"];
const ytd = (now: number, prior: number): Row[] => [
  [Q3, now, "2026-01-01", "10-Q", "2026-11-05"],
  ["2025-09-30", prior, "2025-01-01", "10-Q", "2026-11-05"],
];
const atQ3 = (v: number): Row => [Q3, v, undefined, "10-Q", "2026-11-05"];

async function edgar(gaap: Record<string, Row[]>) {
  const facts = { "us-gaap": Object.fromEntries(Object.entries(gaap).map(([k, r]) => [k, concept(r)])) };
  vi.stubGlobal("fetch", async (u: string) => ({
    ok: true,
    json: async () => (String(u).includes("company_tickers") ? { 0: { cik_str: 1, ticker: "TEST", title: "Test" } } : { entityName: "Test", facts }),
  }));
  return (await fetchEdgar("TEST"))!;
}

describe("latest quarter", () => {
  it("keeps the new balance sheet when revenue collapses (NuScale)", async () => {
    const e = await edgar({
      Revenues: [year(31.5), ...ytd(0.9, 29.7)],
      OperatingIncomeLoss: [year(-690), ...ytd(-186, -600)],
      CashAndCashEquivalentsAtCarryingValue: [[FY25, 1254], atQ3(1860)],
      MinorityInterest: [[FY25, -55.3], atQ3(-60)],
    });
    expect(e.ttm!.revenue).toBeCloseTo(2.7, 6);
    expect(e.ttm!.operatingIncome).toBe(-276);
    expect(e.ttm!.cash).toBe(1860);
    const c = { ...e, ticker: "TEST", price: 3, sharesOutstanding: 430, marketCap: 1290, beta: 1, riskFreeRate: 0.05, sources: [], warnings: [], fetchedAt: "" };
    expect(deriveAssumptions(c as unknown as CompanyData).minorityInterest).toBe(0);
  });
  it("leaves results annual but updates cash when profit can't be rolled forward", async () => {
    const e = await edgar({
      Revenues: [year(100), ...ytd(90, 70)],
      OperatingIncomeLoss: [year(20)],
      CashAndCashEquivalentsAtCarryingValue: [[FY25, 10], atQ3(15)],
    });
    expect(e.ttm).toMatchObject({ revenue: 100, operatingIncome: 20, cash: 15, flowsEnd: FY25, periodEnd: Q3 });
  });
  it("replaces year-end debt that has been repaid", async () => {
    const e = await edgar({
      Revenues: [year(100), ...ytd(90, 70)],
      CashAndCashEquivalentsAtCarryingValue: [[FY25, 10], atQ3(15)],
      LongTermDebtNoncurrent: [[FY25, 80], atQ3(30)],
      LongTermDebt: [[FY25, 80]],
    });
    expect(e.historicals[0].totalDebt).toBe(80);
    expect(e.ttm!.totalDebt).toBe(30);
  });
});

describe("revenue", () => {
  it("takes the total over contract revenue (GM)", async () => {
    const e = await edgar({ Revenues: [year(185.0)], RevenueFromContractWithCustomerExcludingAssessedTax: [year(168.0)] });
    expect(e.historicals[0].revenue).toBe(185);
  });
  it("adds net interest and noninterest income for a bank with no total, in the annual and trailing figures", async () => {
    const e = await edgar({
      InterestIncomeExpenseNet: [year(60), ...ytd(48, 45)],
      NoninterestIncome: [year(40), ...ytd(33, 30)],
      RevenueFromContractWithCustomerExcludingAssessedTax: [year(12)],
    });
    expect(e.historicals[0].revenue).toBe(100);
    expect(e.ttm!.revenue).toBe(106);
  });
});

describe("balance-sheet tags", () => {
  const read = (o: Record<string, number>) => (t: string) => o[t] ?? null;
  it("counts each dollar of debt once", () => {
    expect(totalDebtAt(read({ LongTermDebtNoncurrent: 80, LongTermDebtCurrent: 20, CommercialPaper: 10 }))).toBe(110);
    expect(totalDebtAt(read({ LongTermDebtNoncurrent: 80, LongTermDebtCurrent: 20, CommercialPaper: 10, DebtCurrent: 30 }))).toBe(110);
    expect(totalDebtAt(read({ LongTermDebt: 100, LongTermDebtCurrent: 20, CommercialPaper: 10 }))).toBe(110);
    expect(totalDebtAt(read({ LongTermDebt: 100, LongTermDebtCurrent: 20, DebtCurrent: 30 }))).toBe(110);
    expect(totalDebtAt(read({}))).toBeNull();
  });
  it("reads convertible notes, without repeating those already in long-term debt", () => {
    expect(totalDebtAt(read({ ConvertibleNotesPayableNoncurrent: 500 }))).toBe(500);
    expect(totalDebtAt(read({ LongTermDebtNoncurrent: 500, ConvertibleNotesPayableNoncurrent: 500 }))).toBe(500);
  });
  it("treats US operating leases as rent, and IFRS and finance leases as debt", () => {
    expect(financingLeasesAt(read({ OperatingLeaseLiability: 50 }))).toBeNull();
    expect(financingLeasesAt(read({ OperatingLeaseLiability: 50, FinanceLeaseLiabilityNoncurrent: 6, FinanceLeaseLiabilityCurrent: 1 }))).toBe(7);
    expect(financingLeasesAt(read({ "ifrs-full:LeaseLiabilities": 50 }))).toBe(50);
    expect(financingLeasesAt(read({ LongTermDebtAndCapitalLeaseObligations: 90, FinanceLeaseLiability: 7 }))).toBeNull();
  });
  it("includes long-term investments in cash (Apple, Alphabet)", () => {
    expect(cashAndInvestmentsAt(read({ CashAndCashEquivalentsAtCarryingValue: 36, MarketableSecuritiesCurrent: 20, MarketableSecuritiesNoncurrent: 80 }))).toBe(136);
    expect(cashAndInvestmentsAt(read({ CashAndCashEquivalentsAtCarryingValue: 56, MarketableSecuritiesCurrent: 209, OtherLongTermInvestments: 135 }))).toBe(400);
  });
});

describe("shares", () => {
  it("counts every class (Alphabet)", () => {
    expect(allClassShares(5.87e9, 12.23e9)).toBe(12.23e9);
    expect(allClassShares(5e9, null)).toBe(5e9);
    expect(allClassShares(null, 7e9)).toBe(7e9);
  });
  it("adjusts each year only for splits after it was filed (Nvidia, 10-for-1 in June 2024)", async () => {
    const e = await edgar({ Revenues: [2021, 2022, 2023, 2024, 2025].map((y) => [`${y}-12-31`, 100, `${y}-01-01`]) });
    const filed = ["2024-02-21", "2024-02-21", "2025-02-26", "2026-02-25", "2026-02-25"];
    const counts = [2510, 2535, 25070, 24940, 24804];
    const h = attachYearEndPrices(
      e.historicals.map((y, i) => ({ ...y, dilutedShares: counts[i], dilutedSharesFiled: filed[i] })),
      [],
      [{ date: "2024-06-10", ratio: 10 }],
    );
    expect(h.map((y) => y.dilutedShares)).toEqual([25100, 25350, 25070, 24940, 24804]);
    expect(dilutionHistory(h).cagr3!).toBeCloseTo(-0.0072, 3);
  });
  it("never measures dilution across an unexplained jump", async () => {
    const e = await edgar({ Revenues: [2021, 2022, 2023, 2024, 2025].map((y) => [`${y}-12-31`, 100, `${y}-01-01`]) });
    const h = e.historicals.map((y, i) => ({ ...y, dilutedShares: [100, 100, 1000, 1010, 1020][i] }));
    expect(dilutionHistory(h).cagr3!).toBeCloseTo(0.01, 3);
  });
});

it("subtracts preferred stock from equity value", async () => {
  const e = await edgar({ Revenues: [year(100)], OperatingIncomeLoss: [year(20)], PreferredStockValue: [[FY25, 25]] });
  const c = { ...e, ticker: "TEST", price: 3, sharesOutstanding: 10, marketCap: 30, beta: 1, riskFreeRate: 0.05, sources: [], warnings: [], fetchedAt: "" };
  const a = deriveAssumptions(c as unknown as CompanyData);
  expect(runDcf({ ...a, preferredStock: 0 }).equityValue - runDcf(a).equityValue).toBeCloseTo(25, 8);
});
