import type { CompanyData, HistoricalYear } from "./types";

/**
 * Seven real companies, in $ millions, as shown on stockanalysis.com between October and
 * December 2026 (income statement, statistics and forecast pages). They check that the default
 * assumptions fit very different businesses. They are test data, not live figures.
 *
 * Only the current-year revenue estimate is public there. `next` is that estimate grown at the
 * page's three-year forecast rate (Snowflake's next-year figure is quoted on its page).
 */
type Row = [end: string, revenue: number, operating: number, pretax: number, tax: number, net: number, interest: number | null, diluted: number | null];
interface Raw {
  name: string;
  industry: string;
  rows: Row[]; // fiscal years, oldest first
  ttm: { end: string; revenue: number; operating: number };
  price: number;
  shares: number;
  beta: number;
  cash: number;
  debt: number;
  equity: number;
  ocf: number;
  capex: number;
  street: [end: string, revenue: number, eps: number, analysts: number][];
}

const RAW: Record<string, Raw> = {
  WMT: {
    name: "Walmart",
    industry: "Discount Stores",
    rows: [
      ["2022-01-31", 572754, 25942, 18696, 4756, 13673, 1994, 8415],
      ["2023-01-31", 611289, 24528, 17016, 5724, 11680, 2128, 8202],
      ["2024-01-31", 648125, 27012, 21848, 5578, 15511, 2683, 8108],
      ["2025-01-31", 680985, 29348, 26309, 6152, 19436, 2728, 8081],
      ["2026-01-31", 713163, 29825, 29469, 7199, 21893, 2799, 8022],
    ],
    ttm: { end: "2026-10-31", revenue: 745180, operating: 33180 },
    price: 133.13, shares: 7930, beta: 0.53, cash: 13430, debt: 81150, equity: 106760, ocf: 43550, capex: 30640,
    street: [["2027-01-31", 754200, 2.89, 37], ["2028-01-31", 754200 * 1.0486, NaN, 37]],
  },
  MU: {
    name: "Micron",
    industry: "Semiconductors",
    rows: [
      ["2022-08-31", 30758, 9709, 9575, 888, 8687, 189, 1122],
      ["2023-08-31", 15540, -3574, -5656, 177, -5833, 388, 1093],
      ["2024-08-31", 25111, 1304, 1229, 451, 778, 562, 1118],
      ["2025-08-31", 37378, 9770, 9663, 1124, 8539, 477, 1125],
      ["2026-08-31", 133188, 99340, 99730, 14761, 84969, 106, 1143],
    ],
    ttm: { end: "2026-11-30", revenue: 183160, operating: 145960 },
    price: 806.37, shares: 1130, beta: 2.46, cash: 122640, debt: 4740, equity: 184200, ocf: 129510, capex: 38530,
    street: [["2027-08-31", 277640, 180.45, 33], ["2028-08-31", 277640 * 1.3343, NaN, 33]],
  },
  MSFT: {
    name: "Microsoft",
    industry: "Software - Infrastructure",
    rows: [
      ["2022-06-30", 198270, 83383, 83716, 10978, 72738, 2047, 7540],
      ["2023-06-30", 211915, 88523, 89311, 16950, 72361, 1995, 7472],
      ["2024-06-30", 245122, 109433, 107787, 19651, 88136, 2983, 7469],
      ["2025-06-30", 281724, 128528, 123627, 21795, 101832, 2425, 7465],
      ["2026-06-30", 331839, 155237, 165934, 32185, 133749, 3081, 7453],
    ],
    ttm: { end: "2026-09-30", revenue: 346450, operating: 163190 },
    price: 452.15, shares: 7430, beta: 1.06, cash: 64510, debt: 133930, equity: 470510, ocf: 195880, capex: 135920,
    street: [["2027-06-30", 396090, 20.08, 51], ["2028-06-30", 396090 * 1.21, NaN, 51]],
  },
  CMG: {
    name: "Chipotle",
    industry: "Restaurants",
    rows: [
      ["2021-12-31", 7547, 824.23, 812.76, 159.78, 652.98, 0.18, 1426],
      ["2022-12-31", 8635, 1182, 1182, 282.43, 899.1, 0.38, 1403],
      ["2023-12-31", 9872, 1596, 1621, 391.77, 1229, 1.54, 1386],
      ["2024-12-31", 11314, 1960, 2010, 476.12, 1534, 1.44, 1377],
      ["2025-12-31", 11926, 2021, 2010, 473.76, 1536, 0.73, 1343],
    ],
    ttm: { end: "2026-06-30", revenue: 12424, operating: 1897 },
    // The page's debt is all operating leases, whose rent is already in operating income.
    price: 35.84, shares: 1300, beta: 1, cash: 1050, debt: 0, equity: 2830, ocf: 2110, capex: 666.34,
    street: [["2026-12-31", 13000, 1.15, 33], ["2027-12-31", 13000 * 1.1086, NaN, 33]],
  },
  KO: {
    name: "Coca-Cola",
    industry: "Beverages - Non-Alcoholic",
    rows: [
      ["2021-12-31", 38655, 11433, 12425, 2621, 9771, 1597, 4340],
      ["2022-12-31", 43004, 12341, 11686, 2115, 9542, 882, 4350],
      ["2023-12-31", 45754, 13246, 12952, 2249, 10714, 1527, 4339],
      ["2024-12-31", 47061, 14292, 13086, 2437, 10631, 1656, 4320],
      ["2025-12-31", 47941, 15028, 15998, 2861, 13107, 1654, 4313],
    ],
    ttm: { end: "2026-10-02", revenue: 51054, operating: 16425 },
    price: 95.72, shares: 4300, beta: 0.26, cash: 16600, debt: 42480, equity: 39530, ocf: 16230, capex: 1950,
    street: [["2026-12-31", 50500, 3.34, 18], ["2027-12-31", 50500 * 1.0228, NaN, 18]],
  },
  SNOW: {
    name: "Snowflake",
    industry: "Software - Application",
    rows: [
      ["2022-01-31", 1219, -715.04, -676.96, 2.99, -679.95, null, 300],
      ["2023-01-31", 2066, -836.97, -815.99, -18.47, -796.71, null, 319],
      ["2024-01-31", 2806, -1088, -849.22, -11.23, -836.1, null, 328],
      ["2025-01-31", 3626, -1456, -1285, 4.11, -1286, 2.76, 333],
      ["2026-01-31", 4684, -1326, -1312, 17.13, -1332, 8.3, 337],
    ],
    ttm: { end: "2026-07-31", revenue: 5435, operating: -1219 },
    price: 254.82, shares: 352.46, beta: 1.32, cash: 4340, debt: 2760, equity: 2150, ocf: 1250, capex: 57.98,
    street: [["2027-01-31", 6320, 2.23, 47], ["2028-01-31", 8160, 3.06, 47]],
  },
  SMR: {
    name: "NuScale Power",
    industry: "Specialty Industrial Machinery",
    rows: [
      ["2021-12-31", 2.86, -174.3, -102.49, 0, -102.49, 1.72, null],
      ["2022-12-31", 11.8, -230, -141.57, 0, -57.07, null, 51],
      ["2023-12-31", 22.81, -275.57, -180.12, 0, -58.36, null, 73],
      ["2024-12-31", 37.05, -135.49, -346.45, 1.94, -136.62, null, 93],
      ["2025-12-31", 31.48, -182.18, -664.12, 0.34, -355.79, null, 164],
    ],
    // The page shows an operating profit of $248M on $2.7M of revenue: a one-off, not a margin.
    ttm: { end: "2026-09-30", revenue: 2.73, operating: 248.32 },
    price: 3.1, shares: 429.9, beta: 2.52, cash: 933.39, debt: 6.63, equity: 1970, ocf: -605.12, capex: 2.41,
    street: [["2026-12-31", 2.1, -0.53, 13]],
  },
};

const M = 1e6;

export function realCompany(ticker: keyof typeof RAW | string): CompanyData {
  const r = RAW[ticker];
  const historicals = r.rows.map(
    ([end, revenue, operating, pretax, tax, net, interest, diluted]): HistoricalYear => ({
      fiscalYear: Number(end.slice(0, 4)),
      periodEnd: end,
      revenue: revenue * M,
      operatingIncome: operating * M,
      pretaxIncome: pretax * M,
      incomeTax: tax * M,
      netIncome: net * M,
      depreciation: null,
      capex: null,
      sbc: null,
      cash: null,
      totalDebt: null,
      leaseLiabilities: null,
      equity: null,
      minorityInterest: null,
      interestExpense: interest == null ? null : interest * M,
      dilutedShares: diluted == null ? null : diluted * M,
    }),
  );
  const last = historicals.at(-1)!;
  return {
    ticker,
    name: r.name,
    industry: r.industry,
    currency: "USD",
    price: r.price,
    sharesOutstanding: r.shares * M,
    marketCap: r.price * r.shares * M,
    beta: r.beta,
    riskFreeRate: 0.0496, // 10-year Treasury, 1 December 2026
    historicals,
    ttm: {
      ...last,
      label: `TTM to ${r.ttm.end}`,
      asOf: r.ttm.end,
      flowsEnd: r.ttm.end,
      periodEnd: r.ttm.end,
      revenue: r.ttm.revenue * M,
      operatingIncome: r.ttm.operating * M,
      // Pre-tax income keeps pace with revenue; only the loss-making NuScale relies on it.
      pretaxIncome: ticker === "SMR" ? -206.27 * M : (last.pretaxIncome! * r.ttm.revenue * M) / last.revenue!,
      incomeTax: ticker === "SMR" ? 0 : (last.incomeTax! * r.ttm.revenue * M) / last.revenue!,
      cash: r.cash * M,
      totalDebt: r.debt * M,
      leaseLiabilities: 0,
      equity: r.equity * M,
      operatingCashFlow: r.ocf * M,
      capex: r.capex * M,
    },
    street: {
      targetMean: null,
      targetHigh: null,
      targetLow: null,
      analysts: null,
      recommendation: null,
      years: r.street.map(([endDate, revenue, eps, analysts], i) => ({
        label: i === 0 ? "Current fiscal year" : "Next fiscal year",
        endDate,
        revenue: revenue * M,
        eps: Number.isFinite(eps) ? eps : null,
        revenueGrowth: null,
        analysts,
      })),
    },
    sources: [],
    warnings: [],
    fetchedAt: "",
  };
}

export const REAL_TICKERS = Object.keys(RAW);
