import { describe, expect, it } from "vitest";
import { driverImpacts, investmentRates, rappaport, withInvestmentRates } from "./rappaport";
import { deriveFixedCapitalShare } from "./defaults";
import { runDcf } from "./engine";
import type { Assumptions, HistoricalYear } from "./types";

const base: Assumptions = {
  approach: "firm",
  forecastYears: 5,
  baseRevenue: 1000,
  revenueGrowth: 0.1,
  highGrowthYears: 5,
  currentMargin: 0.2,
  targetMargin: 0.2,
  marginConvergenceYear: 5,
  effectiveTaxRate: 0.25,
  marginalTaxRate: 0.25,
  salesToCapital: 2,
  fixedCapitalShare: 0.6,
  riskFreeRate: 0.04,
  equityRiskPremium: 0.05,
  beta: 1,
  preTaxCostOfDebt: 0.05,
  debtToCapital: 0,
  waccOverride: null,
  terminalMethod: "perpetuity",
  terminalGrowth: 0.02,
  terminalRoic: 0.12,
  exitMultiple: 12,
  cash: 100,
  debt: 300,
  minorityInterest: 0,
  otherAdjustments: 0,
  sharesOutstanding: 100,
  midYear: false,
};

describe("rappaport", () => {
  it("pre-strategy value plus SVA equals PV of cash flows plus the no-growth residual", () => {
    const r = rappaport(base);
    expect(r.corporateValue).toBeCloseTo(r.pvCashFlows + r.pvResidual, 6);
  });

  it("SVA is positive exactly when the margin beats the threshold margin", () => {
    for (const targetMargin of [0.02, 0.05, 0.2]) {
      const r = rappaport({ ...base, targetMargin, currentMargin: targetMargin });
      for (const y of r.years) expect(y.sva > 0).toBe(y.margin > y.thresholdMargin);
    }
  });

  it("growth at the incremental threshold margin adds no value", () => {
    // Flat margin m on all sales: SVA = 0 when m equals the incremental threshold margin.
    const k = runDcf(base).wacc.wacc;
    const itm = (k * 0.5) / ((1 + k) * 0.75);
    const r = rappaport({ ...base, currentMargin: itm, targetMargin: itm });
    expect(r.years[0].incrementalThresholdMargin).toBeCloseTo(itm, 9);
    expect(r.years[0].sva).toBeCloseTo(0, 6);
  });

  it("splits reinvestment into fixed and working capital", () => {
    const r = rappaport(base);
    const v = runDcf(base);
    expect(r.years[0].fixedInvestment + r.years[0].workingCapitalInvestment).toBeCloseTo(v.years[0].reinvestment, 9);
    expect(r.years[0].fixedInvestment / v.years[0].reinvestment).toBeCloseTo(0.6, 9);
  });

  it("round-trips the investment rates", () => {
    const patch = withInvestmentRates(base, 0.3, 0.1);
    const rates = investmentRates({ ...base, ...patch });
    expect(rates.fixed).toBeCloseTo(0.3, 9);
    expect(rates.working).toBeCloseTo(0.1, 9);
    expect(patch.salesToCapital).toBeCloseTo(2.5, 9);
  });

  it("nudging each driver the favourable way raises value", () => {
    const v0 = runDcf(base).valuePerShare;
    for (const d of driverImpacts(base)) expect(d.value).toBeGreaterThan(v0);
  });
});

describe("deriveFixedCapitalShare", () => {
  const year = (fiscalYear: number, revenue: number, capex: number | null, depreciation: number | null) =>
    ({ fiscalYear, revenue, capex, depreciation }) as HistoricalYear;

  it("takes net capex per $ of new revenue as a share of total reinvestment", () => {
    const h = [year(1, 1000, 50, 40), year(2, 1100, 60, 40), year(3, 1200, 60, 40), year(4, 1300, 60, 40)];
    // Net capex 60 over 300 of new revenue = 0.2 per $; total at sales/capital 2 is 0.5 per $.
    expect(deriveFixedCapitalShare(h, 2)).toBeCloseTo(0.4, 9);
  });

  it("falls back when capex or depreciation is missing", () => {
    const h = [year(1, 1000, null, null), year(2, 1100, null, 40)];
    expect(deriveFixedCapitalShare(h, 2)).toBe(0.6);
  });
});
