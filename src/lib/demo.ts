import type { CompanyData } from "@/lib/dcf/types";

/**
 * A fictional company for trying the app offline or without live data.
 * The numbers are made up and describe no real business.
 */
export const DEMO_COMPANY: CompanyData = {
  ticker: "DEMO",
  name: "Northwind Software (sample)",
  currency: "USD",
  sector: "Technology",
  industry: "Software, application",
  description:
    "A fictional vertical-software company used to demo the app. It sells subscription workflow software to mid-sized logistics firms, growing in the high teens with expanding margins.",
  price: 84.5,
  sharesOutstanding: 412e6,
  marketCap: 84.5 * 412e6,
  beta: 1.15,
  riskFreeRate: 0.043,
  historicals: [
    [2016, 1180, 0.04, 0.17, 0.06],
    [2017, 1390, 0.06, 0.18, 0.065],
    [2018, 1655, 0.08, 0.2, 0.07],
    [2019, 1960, 0.1, 0.19, 0.07],
    [2020, 2280, 0.11, 0.18, 0.072],
    [2021, 2790, 0.13, 0.19, 0.075],
    [2022, 3310, 0.12, 0.2, 0.08],
    [2023, 3880, 0.15, 0.2, 0.078],
    [2024, 4560, 0.17, 0.21, 0.076],
    [2025, 5370, 0.19, 0.21, 0.074],
  ].map(([fy, revM, margin, tax, sbcPct], i) => {
    const revenue = revM * 1e6;
    const ebit = revenue * margin;
    const pretax = ebit * 1.02;
    return {
      fiscalYear: fy,
      periodEnd: `${fy}-12-31`,
      revenue,
      operatingIncome: ebit,
      pretaxIncome: pretax,
      incomeTax: pretax * tax,
      netIncome: pretax * (1 - tax),
      depreciation: revenue * 0.035,
      capex: revenue * 0.04,
      sbc: revenue * sbcPct,
      cash: (900 + i * 220) * 1e6,
      totalDebt: 1500e6,
      leaseLiabilities: 180e6,
      equity: (1600 + i * 330) * 1e6,
      minorityInterest: 0,
      operatingCashFlow: revenue * (margin + 0.035 + sbcPct) * (1 - tax * 0.8),
      grossProfit: revenue * (0.68 + i * 0.006),
      sga: revenue * (0.34 - i * 0.008),
      rnd: revenue * 0.16,
      interestExpense: 72e6,
      receivables: revenue * 0.14,
      currentAssets: (900 + i * 220) * 1e6 + revenue * 0.2,
      currentLiabilities: revenue * 0.22,
      totalAssets: (1600 + i * 330) * 1e6 + 1500e6 + 180e6 + revenue * 0.22,
      totalLiabilities: 1500e6 + 180e6 + revenue * 0.22,
      retainedEarnings: (200 + i * 260) * 1e6,
      ppe: revenue * 0.12,
      longTermDebt: 1500e6,
      dividendsPaid: i >= 6 ? revenue * 0.02 : 0,
      buybacks: i >= 4 ? revenue * 0.04 : 0,
      stockIssued: revenue * 0.006,
      acquisitions: i === 5 ? 420e6 : 0,
      dilutedShares: 412e6 * Math.pow(1 / 1.012, 9 - i),
      priceAtEnd: [21, 24, 30, 36, 52, 71, 48, 62, 77, 81][i],
    };
  }),
  ttm: null,
  street: {
    targetMean: 96,
    targetHigh: 120,
    targetLow: 70,
    analysts: 18,
    recommendation: "buy",
    years: [
      { label: "Current fiscal year", endDate: "2026-12-31", revenue: 6280e6, eps: 2.24, revenueGrowth: 0.17, analysts: 18 },
      { label: "Next fiscal year", endDate: "2027-12-31", revenue: 7230e6, eps: 2.71, revenueGrowth: 0.15, analysts: 16 },
    ],
  },
  dilutive: { rsus: 9.5e6, options: 6e6, optionStrike: 41 },
  nolCarryforward: 0,
  peers: [],
  sources: ["Sample data (fictional)"],
  warnings: [],
  fetchedAt: new Date(0).toISOString(),
};
