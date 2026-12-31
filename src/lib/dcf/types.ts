/** One fiscal year of reported financials, in the company's reporting currency. */
export interface HistoricalYear {
  fiscalYear: number;
  periodEnd: string; // ISO date
  revenue: number | null;
  /** Growth on the year before as restated in the same filing, so spin-offs and new definitions don't distort it. */
  revenueGrowth?: number | null;
  operatingIncome: number | null; // EBIT (GAAP, SBC already expensed)
  pretaxIncome: number | null;
  incomeTax: number | null;
  netIncome: number | null;
  depreciation: number | null;
  capex: number | null; // positive number = cash spent
  sbc: number | null;
  cash: number | null; // cash + short- and long-term investments
  totalDebt: number | null; // incl. current portion, excl. leases
  leaseLiabilities: number | null; // financing leases: all of them under IFRS, finance leases only under US GAAP
  /** US operating leases. Shown for reference: their rent is already in operating income, so they are not debt. */
  operatingLeases?: number | null;
  equity: number | null; // book equity
  minorityInterest: number | null;
  // Added for the quality, credit and capital-allocation views. Optional: older cached data
  // and the Yahoo fallback may not have them.
  operatingCashFlow?: number | null;
  grossProfit?: number | null;
  sga?: number | null;
  rnd?: number | null;
  interestExpense?: number | null; // positive number
  receivables?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  totalAssets?: number | null;
  totalLiabilities?: number | null;
  retainedEarnings?: number | null;
  ppe?: number | null; // net property, plant and equipment
  longTermDebt?: number | null;
  dividendsPaid?: number | null; // positive = cash paid
  buybacks?: number | null; // positive = cash spent
  stockIssued?: number | null; // positive = cash raised
  acquisitions?: number | null; // positive = cash spent
  dilutedShares?: number | null; // weighted average diluted shares, on today's split basis
  /** When that share count was last filed: splits after this date aren't in it. */
  dilutedSharesFiled?: string | null;
  preferredStock?: number | null;
  /** Share price at period end (split-adjusted), for historical multiples. */
  priceAtEnd?: number | null;
}

/** Trailing twelve months: latest annual year plus the year-to-date quarters since. */
export interface TtmData extends HistoricalYear {
  /** e.g. "TTM to 2026-09-27" */
  label: string;
  /** Quarter-end of the latest 10-Q that went into it. */
  asOf: string;
  /** Where the income statement ends: the fiscal year end when the quarters can't be rolled forward. */
  flowsEnd?: string;
}

/** Wall Street consensus from Yahoo Finance. */
export interface StreetData {
  targetMean: number | null;
  targetHigh: number | null;
  targetLow: number | null;
  analysts: number | null;
  recommendation: string | null; // e.g. "buy"
  /** Consensus for the current and next fiscal year. */
  years: { label: string; endDate: string | null; revenue: number | null; eps: number | null; revenueGrowth: number | null; analysts: number | null }[];
}

/** Unvested and unexercised equity awards that will become shares. */
export interface DilutiveSecurities {
  rsus: number | null; // unvested restricted stock units, shares
  options: number | null; // options outstanding, shares
  optionStrike: number | null; // weighted average exercise price
  /** Diluted minus basic weighted-average shares in the latest 10-K: the company's own treasury-stock count. */
  reportedDilution?: number | null;
}

/** A beta measured from monthly returns against the S&P 500. */
export interface BetaHistory {
  beta: number;
  /** Standard error: how uncertain the measurement is. */
  se: number;
  months: number;
}

export interface CompanyData {
  ticker: string;
  name: string;
  exchange?: string;
  currency: string;
  sector?: string;
  industry?: string;
  description?: string;
  price: number | null;
  /** Currency the shares trade in, when it differs from the reporting currency. */
  priceCurrency?: string;
  sharesOutstanding: number | null;
  marketCap: number | null;
  /** Yahoo's five-year monthly beta, as published. */
  beta: number | null;
  /** The stock's beta over up to ten years, with its precision. Missing on data fetched before this existed. */
  betaHistory?: BetaHistory | null;
  historicals: HistoricalYear[]; // oldest -> newest
  riskFreeRate: number | null; // decimal, e.g. 0.043
  sources: string[];
  warnings: string[];
  /** Most recent stock split within the last year, if any. */
  lastSplit?: { date: string; ratio: number };
  ttm?: TtmData | null;
  street?: StreetData | null;
  dilutive?: DilutiveSecurities | null;
  /** Net operating loss carryforwards in the latest annual filing (gross, not tax-effected). */
  nolCarryforward?: number | null;
  /** Yahoo's "similar stocks", a starting peer list. */
  peers?: string[];
  fetchedAt: string;
}

export type TerminalMethod = "perpetuity" | "exitMultiple";

/**
 * "firm": classic FCFF model discounted at WACC, then cash added and debt subtracted.
 * "equity": for banks, brokers and insurers, whose debt and cash are part of operations.
 * Cash flow to equity (net income minus the equity retained to grow) is discounted at the
 * cost of equity, and there is no cash/debt bridge.
 */
export type Approach = "firm" | "equity";

/** Your entries for a company living off its cash. Anything left out uses the default. */
export interface BurnInputs {
  annualBurn?: number;
  yearsToBreakEven?: number;
  successChance?: number;
  matureRevenue?: number;
  matureMargin?: number;
}

/** Every input the model needs. Rates are decimals (0.08 = 8%). */
export interface Assumptions {
  approach: Approach;
  forecastYears: number; // 5..10
  baseRevenue: number;
  // Revenue growth: constant for `highGrowthYears`, then fades linearly to terminal growth.
  revenueGrowth: number;
  highGrowthYears: number;
  // Operating margin (pre-tax margin in the equity approach): moves linearly from current to target by `marginConvergenceYear`.
  currentMargin: number;
  targetMargin: number;
  marginConvergenceYear: number;
  // Tax: effective today, converging to marginal by the final year.
  effectiveTaxRate: number;
  marginalTaxRate: number;
  // Reinvestment: each $1 of new revenue requires 1/salesToCapital of invested capital
  // (of book equity in the equity approach).
  salesToCapital: number;
  // Rappaport's split of that reinvestment: the share that is fixed capital (capex net of
  // depreciation); the rest is working capital. It changes no value, only how it is shown.
  fixedCapitalShare?: number;
  // Cost of capital
  riskFreeRate: number;
  equityRiskPremium: number;
  beta: number;
  preTaxCostOfDebt: number;
  debtToCapital: number; // target weight of debt
  waccOverride: number | null;
  // Terminal value
  terminalMethod: TerminalMethod;
  terminalGrowth: number;
  terminalRoic: number; // return on new capital (ROE in the equity approach) in perpetuity
  exitMultiple: number; // EV / EBIT on final-year EBIT (P/E on net income in the equity approach)
  // Bridge from enterprise value to equity value
  cash: number;
  debt: number; // borrowings and finance leases; US operating leases stay out, as rent is in operating income
  minorityInterest: number;
  /** Preferred stock, which is paid before common shareholders. */
  preferredStock?: number;
  otherAdjustments: number; // + non-operating assets, - other claims
  bookEquity?: number; // latest book equity; the equity approach starts from it
  sharesOutstanding: number;
  /** Unvested RSUs plus in-the-money options (treasury stock method), added to the share count. */
  dilutiveShares?: number;
  /** Tax-loss carryforwards that shelter future operating profit from tax. */
  nolBalance?: number;
  // Conventions
  midYear: boolean;
  /** Discount to value you want before buying. Display only: it changes no value. */
  marginOfSafety?: number;
  /** One standard deviation of growth and margin, from the company's record. Sizes the scenarios, sensitivity and simulation. */
  uncertainty?: { growth: number; margin: number };
  /** Your entries in the cash-and-burn view. */
  burn?: BurnInputs;
}

export interface ProjectionYear {
  year: number; // 1..N
  fiscalYear: number;
  growth: number;
  revenue: number;
  margin: number;
  ebit: number; // pre-tax income in the equity approach
  taxRate: number;
  nopat: number; // net income in the equity approach
  reinvestment: number;
  fcff: number; // free cash flow to equity in the equity approach
  investedCapital: number; // end of year (book equity in the equity approach)
  roic: number; // NOPAT / beginning invested capital (ROE in the equity approach)
  discountFactor: number;
  pvFcff: number;
}

export interface WaccBreakdown {
  costOfEquity: number;
  afterTaxCostOfDebt: number;
  equityWeight: number;
  debtWeight: number;
  wacc: number; // the discount rate actually used: cost of equity in the equity approach
}

export interface Valuation {
  wacc: WaccBreakdown;
  years: ProjectionYear[];
  terminal: {
    fcff: number;
    value: number;
    pv: number;
    impliedExitMultiple: number; // TV / final EBIT
    impliedPerpetuityGrowth: number; // growth implied if exit multiple used
    reinvestmentRate: number;
  };
  sumPvFcff: number;
  enterpriseValue: number; // NaN in the equity approach
  equityValue: number;
  /** Shares the equity value is divided by: outstanding plus dilutive securities. */
  shareCount: number;
  valuePerShare: number;
  terminalShare: number; // PV(TV) / total PV; NaN when total PV is not positive
  warnings: string[];
}

/** Scenario shifts are relative to the base case, so editing the base moves every scenario with it. */
export interface ScenarioShifts {
  revenueGrowth: number; // added, in decimal points
  targetMargin: number; // added
  salesToCapital: number; // multiplier, 1 = unchanged
  wacc: number; // added
  terminalGrowth: number; // added
}

export interface Scenario {
  id: "bear" | "base" | "bull";
  label: string;
  probability: number;
  shifts: ScenarioShifts;
}

export type ForceLevel = "low" | "medium" | "high";
export const FORCES = ["rivalry", "newEntrants", "substitutes", "buyers", "suppliers"] as const;
export type Force = (typeof FORCES)[number];
export const MOAT_SOURCES = ["switchingCosts", "networkEffects", "intangibles", "costAdvantage", "efficientScale"] as const;
export type MoatSource = (typeof MOAT_SOURCES)[number];

/** Your qualitative view, saved with the model and sent with the brief. */
export interface Story {
  /** Total addressable market today, in the reporting currency. */
  tam?: number;
  tamGrowth?: number;
  moat: MoatSource[];
  moatWidth?: "none" | "narrow" | "wide";
  forces: Partial<Record<Force, ForceLevel>>;
  management?: "poor" | "average" | "strong";
  thesis?: string;
  risks?: string;
  /** What would make you sell or admit you were wrong. */
  killCriteria?: string;
  /** The trade: conviction 1–5, the forward EPS and P/E for the 18-month view, and the exit price. */
  conviction?: number;
  forwardEps?: number;
  forwardPe?: number;
  stopPrice?: number;
}

/** A dated snapshot for the decision journal. */
export interface JournalEntry {
  id: string;
  date: string; // ISO
  price: number | null;
  value: number;
  weighted: number;
  impliedReturn: number | null;
  note: string;
  assumptions: Pick<Assumptions, "revenueGrowth" | "targetMargin" | "terminalGrowth">;
}
