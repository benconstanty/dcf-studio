import type { Approach, Assumptions, CompanyData, HistoricalYear } from "./types";
import { syntheticRating, treasuryStockShares } from "./quality";

export const DEFAULT_ERP = 0.043; // Damodaran implied ERP, approx. Edit in the app.
export const DEFAULT_RF = 0.043;
export const DEFAULT_MARGINAL_TAX = 0.25; // US federal 21% + state

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const num = (x: number | null | undefined, d = 0) => (x == null || !Number.isFinite(x) ? d : x);

function cagr(first: number, last: number, years: number) {
  if (first <= 0 || last <= 0 || years <= 0) return NaN;
  return Math.pow(last / first, 1 / years) - 1;
}

export interface HistoricalMetrics {
  fiscalYear: number;
  revenue: number | null;
  growth: number | null;
  operatingMargin: number | null;
  pretaxMargin: number | null;
  taxRate: number | null;
  sbcPct: number | null;
  capexPct: number | null;
  roic: number | null;
  roe: number | null; // net income / average book equity
}

export function historicalMetrics(h: HistoricalYear[]): HistoricalMetrics[] {
  return h.map((y, i) => {
    const prev = h[i - 1];
    const rev = y.revenue;
    const ic = num(y.equity, NaN) + num(y.totalDebt) + num(y.leaseLiabilities) - num(y.cash);
    const nopat =
      y.operatingIncome != null && y.pretaxIncome && y.incomeTax != null
        ? y.operatingIncome * (1 - clamp(y.incomeTax / y.pretaxIncome, 0, 0.5))
        : null;
    return {
      fiscalYear: y.fiscalYear,
      revenue: rev,
      growth: rev && prev?.revenue ? rev / prev.revenue - 1 : null,
      operatingMargin: rev && y.operatingIncome != null ? y.operatingIncome / rev : null,
      pretaxMargin: rev && y.pretaxIncome != null ? y.pretaxIncome / rev : null,
      taxRate: y.pretaxIncome && y.pretaxIncome > 0 && y.incomeTax != null ? y.incomeTax / y.pretaxIncome : null,
      sbcPct: rev && y.sbc != null ? y.sbc / rev : null,
      capexPct: rev && y.capex != null ? y.capex / rev : null,
      roic: nopat != null && Number.isFinite(ic) && ic > 0 ? nopat / ic : null,
      roe: roe(y, prev),
    };
  });
}

function roe(y: HistoricalYear, prev?: HistoricalYear) {
  if (y.netIncome == null || y.equity == null) return null;
  const avg = prev?.equity != null ? (y.equity + prev.equity) / 2 : y.equity;
  return avg > 0 ? y.netIncome / avg : null;
}

/**
 * Banks, brokers, insurers and similar lenders. Their debt and cash are raw material, not
 * financing, so an enterprise-value (FCFF) model gives nonsense; they get the equity approach.
 * Card networks and payment companies (Yahoo files them under "Credit Services") are left on
 * FCFF because they look like ordinary businesses. Matches Yahoo Finance industry names.
 */
export function isFinancial(c: Pick<CompanyData, "sector" | "industry">): boolean {
  const ind = (c.industry ?? "").toLowerCase();
  if (!ind) return false;
  if (/insurance.?brokers|financial data|stock exchanges/.test(ind)) return false;
  return /^banks|capital markets|^insurance|mortgage finance|financial conglomerates|savings|thrift|reinsurance|broker.?dealer/.test(ind);
}

const median = (xs: number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Build a sensible starting model from reported data. Every number is editable afterwards.
 * `approach` defaults to "equity" for financials and "firm" for everything else.
 */
export function deriveAssumptions(c: CompanyData, approach: Approach = isFinancial(c) ? "equity" : "firm"): Assumptions {
  const h = c.historicals.filter((y) => y.revenue && y.revenue > 0);
  // The latest reported period: trailing twelve months when the 10-Qs give one. Growth history
  // stays annual; the starting revenue, margin and balance sheet come from the latest period.
  const ttm = c.ttm && c.ttm.revenue && c.ttm.revenue > 0 ? c.ttm : null;
  const last = ttm ?? h[h.length - 1];
  const m = historicalMetrics(ttm ? [...h, ttm] : h);
  const recent = m.slice(-3);
  const equityApproach = approach === "equity";

  const baseRevenue = num(last?.revenue, 1000);
  const n = h.length;
  const lastFy = h[n - 1];
  const growth3 = n >= 4 ? cagr(h[n - 4].revenue!, lastFy.revenue!, 3) : n >= 2 ? cagr(h[0].revenue!, lastFy.revenue!, n - 1) : 0.05;
  const revenueGrowth = clamp(Number.isFinite(growth3) ? growth3 : 0.05, -0.1, 0.4);

  // Equity approach works on pre-tax income. The firm approach uses operating income, and
  // falls back to pre-tax income when a company (often a broker or bank) doesn't report it.
  const marginOf = (x: HistoricalMetrics) => (equityApproach ? x.pretaxMargin : x.operatingMargin ?? x.pretaxMargin);
  const currentMargin = clamp(num(recent.length ? marginOf(recent[recent.length - 1]) : null, 0.1), -0.5, 0.7);
  const avgMargin = median(recent.map((x) => marginOf(x) ?? NaN));
  const targetMargin = clamp(Number.isFinite(avgMargin) ? Math.max(avgMargin, currentMargin) : currentMargin, -0.2, 0.6);

  const eff = median(recent.map((x) => x.taxRate ?? NaN));
  const effectiveTaxRate = clamp(Number.isFinite(eff) ? eff : 0.2, 0, 0.4);

  let salesToCapital: number;
  if (equityApproach) {
    // Sales to book equity. The model applies it to *new* revenue, so prefer the incremental
    // ratio (revenue added per $ of equity added over up to 3 years). The average ratio
    // overstates the capital a growing broker needs when it already holds excess capital.
    const avgRatio = num(last?.equity) > 0 ? baseRevenue / last.equity! : NaN;
    const first = h[Math.max(0, n - 4)];
    const dRev = num(last?.revenue) - num(first?.revenue);
    const dEq = num(last?.equity, NaN) - num(first?.equity, NaN);
    const incRatio = first !== last && dRev > 0 && dEq > 0 ? dRev / dEq : NaN;
    const stc = Number.isFinite(incRatio) ? incRatio : Number.isFinite(avgRatio) ? avgRatio : 0.5;
    salesToCapital = clamp(stc, 0.2, 5);
  } else {
    // Sales-to-capital: revenue / (book equity + debt - cash), bounded to a sane range.
    const ic = num(last?.equity) + num(last?.totalDebt) + num(last?.leaseLiabilities) - num(last?.cash);
    const stc = ic > 0 ? baseRevenue / ic : 2;
    salesToCapital = clamp(stc, 0.5, 5);
  }

  const fixedCapitalShare = equityApproach ? undefined : deriveFixedCapitalShare(h, salesToCapital);

  const rf = c.riskFreeRate ?? DEFAULT_RF;
  const beta = clamp(num(c.beta, 1), 0.4, 2.5);
  const debt = num(last?.totalDebt) + num(last?.leaseLiabilities);
  const mcap = num(c.marketCap, NaN);
  const debtToCapital = Number.isFinite(mcap) && mcap + debt > 0 ? clamp(debt / (mcap + debt), 0, 0.7) : 0.15;

  // Pre-tax cost of debt from a synthetic rating on interest coverage (Damodaran), when the
  // filings show interest expense; otherwise a BBB-ish 1.5% spread.
  const rating = equityApproach ? null : syntheticRating(last?.operatingIncome ?? null, last?.interestExpense ?? null, debt, Number.isFinite(mcap) ? mcap : null);
  const preTaxCostOfDebt = rf + (rating?.spread ?? 0.015);

  const terminalGrowth = Math.min(0.03, rf);
  const ke = rf + beta * DEFAULT_ERP;
  const wacc0 = equityApproach ? ke : (1 - debtToCapital) * ke + debtToCapital * preTaxCostOfDebt * (1 - DEFAULT_MARGINAL_TAX);

  return {
    approach,
    forecastYears: 10,
    baseRevenue,
    revenueGrowth,
    highGrowthYears: 5,
    currentMargin,
    targetMargin,
    marginConvergenceYear: 5,
    effectiveTaxRate,
    marginalTaxRate: DEFAULT_MARGINAL_TAX,
    salesToCapital,
    fixedCapitalShare,
    riskFreeRate: rf,
    equityRiskPremium: DEFAULT_ERP,
    beta,
    preTaxCostOfDebt,
    debtToCapital,
    waccOverride: null,
    terminalMethod: "perpetuity",
    terminalGrowth,
    terminalRoic: Math.max(wacc0 + 0.02, 0.1),
    exitMultiple: equityApproach ? 12 : 15,
    cash: num(last?.cash),
    debt,
    // Negative book minority interest means partners share past losses; it is not an asset of yours.
    minorityInterest: Math.max(0, num(last?.minorityInterest)),
    preferredStock: Math.max(0, num(last?.preferredStock)),
    otherAdjustments: 0,
    bookEquity: last?.equity != null && last.equity > 0 ? last.equity : undefined,
    sharesOutstanding: num(c.sharesOutstanding, 1),
    dilutiveShares: Math.round(treasuryStockShares(c.dilutive, c.price)),
    // Gross carryforwards, capped so a stale or state-level figure can't dominate.
    nolBalance: Math.min(Math.max(0, num(c.nolCarryforward)), baseRevenue * 2),
    midYear: true,
    marginOfSafety: 0.25,
  };
}

/** Used when the filings don't show capex and depreciation alongside revenue growth. */
export const DEFAULT_FIXED_CAPITAL_SHARE = 0.6;

/**
 * Rappaport's split of reinvestment. Net capex (capex minus depreciation) per $1 of revenue
 * added over up to 3 years gives the fixed-capital rate; as a share of the total reinvestment
 * rate (1 / sales to capital), the remainder is working capital.
 */
export function deriveFixedCapitalShare(h: HistoricalYear[], salesToCapital: number): number {
  const n = h.length;
  if (n < 2) return DEFAULT_FIXED_CAPITAL_SHARE;
  const window = h.slice(Math.max(1, n - 3));
  const first = h[Math.max(0, n - 4)];
  const dRev = num(h[n - 1].revenue) - num(first.revenue);
  if (window.some((y) => y.capex == null || y.depreciation == null) || dRev <= 0) return DEFAULT_FIXED_CAPITAL_SHARE;
  const netCapex = window.reduce((s, y) => s + num(y.capex) - num(y.depreciation), 0);
  const fixedRate = Math.max(0, netCapex) / dRev;
  return clamp(fixedRate * salesToCapital, 0, 1);
}
