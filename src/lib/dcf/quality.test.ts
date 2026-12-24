import { describe, expect, it } from "vitest";
import { runDcf } from "./engine";
import {
  altmanZ,
  baseRate,
  beneishM,
  dilutionHistory,
  economicProfit,
  historicalMultiples,
  impliedReturn,
  piotroski,
  rndCapitalised,
  syntheticRating,
  treasuryStockShares,
} from "./quality";
import type { Assumptions, HistoricalYear } from "./types";

const year = (fy: number, k = 1, extra: Partial<HistoricalYear> = {}): HistoricalYear => ({
  fiscalYear: fy,
  periodEnd: `${fy}-12-31`,
  revenue: 1000 * k,
  operatingIncome: 200 * k,
  pretaxIncome: 190 * k,
  incomeTax: 40 * k,
  netIncome: 150 * k,
  depreciation: 40 * k,
  capex: 60 * k,
  sbc: 20 * k,
  cash: 100,
  totalDebt: 300,
  leaseLiabilities: 0,
  equity: 800 * k,
  minorityInterest: 0,
  operatingCashFlow: 210 * k,
  grossProfit: 500 * k,
  sga: 200 * k,
  rnd: 50 * k,
  interestExpense: 20,
  receivables: 120 * k,
  currentAssets: 500 * k,
  currentLiabilities: 250,
  totalAssets: 1500 * k,
  totalLiabilities: 700,
  retainedEarnings: 400 * k,
  ppe: 300 * k,
  longTermDebt: 300,
  dilutedShares: 100,
  priceAtEnd: 30,
  ...extra,
});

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

describe("Piotroski", () => {
  it("scores an improving company 9/9", () => {
    const h = [
      year(2022, 1),
      year(2023, 1.1, { totalAssets: 1500, grossProfit: 560, longTermDebt: 280, currentAssets: 560, dilutedShares: 99 }),
      year(2024, 1.2, { totalAssets: 1500, grossProfit: 640, longTermDebt: 250, currentAssets: 640, dilutedShares: 98 }),
    ];
    const f = piotroski(h)!;
    expect(f.tested).toBe(9);
    expect(f.score).toBe(9);
  });
  it("fails the dilution and accrual tests", () => {
    const h = [year(2023), year(2024, 1, { dilutedShares: 110, operatingCashFlow: 100 })];
    const f = piotroski(h)!;
    expect(f.tests.find((t) => t.id === "shares")!.pass).toBe(false);
    expect(f.tests.find((t) => t.id === "accrual")!.pass).toBe(false);
  });
});

describe("Altman Z", () => {
  it("computes the textbook formula", () => {
    const y = year(2024);
    const z = altmanZ(y, 3000)!;
    const expected = 1.2 * (250 / 1500) + 1.4 * (400 / 1500) + 3.3 * (200 / 1500) + 0.6 * (3000 / 700) + 1.0 * (1000 / 1500);
    expect(z.z).toBeCloseTo(expected, 10);
    expect(z.zone).toBe("safe");
  });
});

describe("Beneish M", () => {
  it("is about −2.48 for a company whose ratios didn't change", () => {
    const h = [year(2023), year(2024)];
    const m = beneishM(h)!;
    // All indices 1, TATA = (150 − 210) / 1500 = −0.04
    const expected = -4.84 + 0.92 + 0.528 + 0.404 + 0.892 + 0.115 - 0.172 + 4.679 * -0.04 - 0.327;
    expect(m.m).toBeCloseTo(expected, 10);
    expect(m.flag).toBe(false);
  });
  it("flags receivables racing ahead of sales with accruals", () => {
    const h = [year(2023), year(2024, 1.3, { receivables: 400, operatingCashFlow: 50 })];
    expect(beneishM(h)!.flag).toBe(true);
  });
});

describe("synthetic rating", () => {
  it("maps coverage to Damodaran's large-firm table", () => {
    expect(syntheticRating(200, 20, 300, 50e9)!.rating).toBe("AAA"); // 10x
    expect(syntheticRating(60, 20, 300, 50e9)!.rating).toBe("A−"); // 3x
    expect(syntheticRating(20, 20, 300, 50e9)!.rating).toBe("CCC"); // 1x
  });
  it("uses the stricter small-firm table under $5B", () => {
    expect(syntheticRating(200, 20, 300, 1e9)!.rating).toBe("AA"); // 10x
  });
  it("treats a company with no debt as AAA", () => {
    expect(syntheticRating(100, 0, 0, 1e9)!.rating).toBe("AAA");
    expect(syntheticRating(-100, 0, 0, 1e9)).toBeNull(); // no debt, but losing money
  });
});

describe("treasury stock method", () => {
  it("counts RSUs in full and options net of strike", () => {
    expect(treasuryStockShares({ rsus: 10, options: 20, optionStrike: 50 }, 100)).toBeCloseTo(20, 10);
    expect(treasuryStockShares({ rsus: 10, options: 20, optionStrike: 150 }, 100)).toBe(10);
  });
  it("prefers the company's own diluted-minus-basic count", () => {
    expect(treasuryStockShares({ rsus: null, options: 20, optionStrike: 50, reportedDilution: 7 }, 100)).toBe(7);
  });
});

describe("implied return", () => {
  it("equals the discount rate when the price equals value", () => {
    const v = runDcf(base);
    expect(impliedReturn(base, v.valuePerShare)).toBeCloseTo(0.09, 4);
  });
  it("is higher when the price is lower", () => {
    const v = runDcf(base);
    expect(impliedReturn(base, v.valuePerShare * 0.7)).toBeGreaterThan(0.09);
  });
});

describe("NOL schedule", () => {
  it("shelters early profits from tax", () => {
    const withNol = runDcf({ ...base, nolBalance: 300 });
    const without = runDcf(base);
    // Year 1 EBIT 220 fully sheltered, year 2 partly (80 of 242).
    expect(withNol.years[0].nopat).toBeCloseTo(220, 6);
    expect(withNol.years[1].nopat).toBeCloseTo(242 - (242 - 80) * 0.25, 6);
    expect(withNol.valuePerShare).toBeGreaterThan(without.valuePerShare);
  });
  it("carries new losses forward", () => {
    const v = runDcf({ ...base, currentMargin: -0.1, targetMargin: 0.2, marginConvergenceYear: 4 });
    expect(v.years[0].ebit).toBeLessThan(0);
    // Year-2 profit is sheltered by the year-1 loss, so it is taxed less than 25%.
    const y2 = v.years[1];
    expect(y2.ebit).toBeGreaterThan(0);
    expect(y2.nopat).toBeGreaterThan(y2.ebit * 0.75);
  });
});

describe("dilutive shares", () => {
  it("divide equity value by the larger count", () => {
    const v = runDcf({ ...base, dilutiveShares: 25 });
    expect(v.shareCount).toBe(125);
    expect(v.valuePerShare).toBeCloseTo(v.equityValue / 125, 10);
  });
});

describe("history views", () => {
  const h = [2019, 2020, 2021, 2022, 2023, 2024].map((fy, i) => year(fy, 1 + i * 0.1, { dilutedShares: 100 * Math.pow(1.02, i) }));
  it("measures net dilution", () => {
    expect(dilutionHistory(h).cagr3!).toBeCloseTo(0.02, 6);
  });
  it("computes economic profit against WACC", () => {
    const ep = economicProfit(h, 0.08);
    expect(ep.at(-1)!.economicProfit).toBeCloseTo(ep.at(-1)!.nopat! - 0.08 * ep.at(-1)!.investedCapital!, 8);
  });
  it("prices every year with year-end market cap", () => {
    const m = historicalMultiples(h);
    expect(m).toHaveLength(6);
    expect(m[0].pe).toBeCloseTo((30 * 100) / 150, 8);
  });
  it("raises ROIC once R&D is an asset when R&D grows slower than capital", () => {
    const r = rndCapitalised(h, 5);
    expect(r[4].adjustedRoic).toBeNull();
    expect(r[5].adjustedRoic).not.toBeNull();
  });
});

describe("base rates", () => {
  it("makes high growth rare for a giant", () => {
    const giant = baseRate(300e9, 0.2);
    const small = baseRate(200e6, 0.2);
    expect(giant.probability).toBeLessThan(0.03);
    expect(small.probability).toBeGreaterThan(giant.probability);
  });
  it("is close to 1 for shrinking revenue", () => {
    expect(baseRate(5e9, -0.2).probability).toBeGreaterThan(0.95);
  });
});
