import { basePeriod, isFinancial } from "./profile";
import type { BetaHistory, CompanyData } from "./types";

/**
 * The beta a new model starts from. One stock's price history is a noisy guide to its risk
 * (Exxon's five-year beta was 0.19 in December 2026), so it is anchored to its industry:
 *
 * 1. the industry's beta with the effect of debt removed, averaged over five years,
 * 2. adjusted for the company's own debt,
 * 3. blended with the stock's own ten-year beta, which counts for more when it is measured precisely,
 * 4. moved a quarter of the way to the market's 1.0, as betas tend to drift there.
 *
 * Tested on 294 US-listed companies at five dates from 2011 to 2021: against the beta of the
 * following five years, the typical error was 0.57 with these steps and 0.75 with the raw
 * five-year beta, and it was lower at every date. That test used the average of industry peers
 * in place of Damodaran's table, which has no such history.
 *
 * Damodaran, betas by US industry, January 2026 (pages.stern.nyu.edu/~adamodar, betas.xls). His
 * business betas are corrected for cash and averaged here over 2022 to 2026: a single year is
 * unstable too (integrated oil went from 1.25 to 0.28). The levered figure scales the
 * January 2026 one to the same five years.
 */
/** [US companies in the group, five-year average business beta, the same with the group's own debt]. */
const INDUSTRY_BETAS: Record<string, [firms: number, unlevered: number, levered: number]> = {
  "Advertising": [52, 1.167, 1.4], "Aerospace/Defense": [79, 0.988, 1.07], "Air Transport": [23, 0.753, 1.18], "Apparel": [35, 0.934, 1.1],
  "Auto & Truck": [33, 1.257, 1.4], "Auto Parts": [35, 1.131, 1.34], "Bank (Money Center)": [15, 0.677, 1.16], "Banks (Regional)": [568, 0.488, 0.52],
  "Beverage (Alcoholic)": [14, 0.742, 0.96], "Beverage (Soft)": [27, 0.82, 0.91], "Broadcasting": [24, 0.562, 0.84],
  "Brokerage & Investment Banking": [32, 0.613, 1.06], "Building Materials": [41, 1.117, 1.29], "Business & Consumer Services": [155, 0.932, 1.03],
  "Chemical (Basic)": [29, 0.853, 1.36], "Chemical (Specialty)": [59, 0.933, 1.1], "Coal & Related Energy": [16, 1.188, 1.08],
  "Computer Services": [64, 0.993, 1.12], "Computers/Peripherals": [36, 1.204, 1.23], "Construction Supplies": [40, 1.049, 1.15], "Diversified": [20, 0.917, 0.96],
  "Drugs (Biotechnology)": [496, 1.102, 1.16], "Drugs (Pharmaceutical)": [228, 1.005, 1.08], "Education": [32, 0.977, 1.06],
  "Electrical Equipment": [112, 1.233, 1.3], "Electronics (General)": [114, 0.999, 1.04], "Engineering/Construction": [48, 0.978, 1.04],
  "Entertainment": [92, 0.957, 1.03], "Environmental & Waste Services": [53, 0.876, 1.0], "Farming/Agriculture": [35, 0.825, 1.1],
  "Financial Svcs. (Non-bank & Insurance)": [176, 0.251, 0.74], "Food Processing": [78, 0.55, 0.71], "Food Wholesalers": [13, 0.773, 1.03],
  "Furn/Home Furnishings": [27, 0.829, 1.05], "Green & Renewable Energy": [15, 0.701, 1.27], "Healthcare Products": [204, 0.967, 1.03],
  "Healthcare Support Services": [104, 0.905, 1.06], "Healthcare Information and Technology": [115, 1.121, 1.22], "Homebuilding": [30, 1.3, 1.39],
  "Hospitals/Healthcare Facilities": [31, 0.676, 0.96], "Hotel/Gaming": [63, 1.075, 1.33], "Household Products": [110, 0.864, 0.95],
  "Information Services": [15, 0.973, 1.19], "Insurance (General)": [21, 0.799, 0.93], "Insurance (Life)": [20, 0.648, 0.78],
  "Insurance (Prop/Cas.)": [57, 0.644, 0.68], "Investments & Asset Management": [283, 0.596, 0.67], "Machinery": [105, 1.017, 1.1],
  "Metals & Mining": [73, 1.046, 1.08], "Office Equipment & Services": [14, 0.967, 1.24], "Oil/Gas (Integrated)": [4, 0.715, 0.77],
  "Oil/Gas (Production and Exploration)": [142, 0.883, 1.1], "Oil/Gas Distribution": [23, 0.614, 0.88], "Oilfield Svcs/Equip.": [97, 0.957, 1.16],
  "Packaging & Container": [19, 0.75, 1.02], "Paper/Forest Products": [6, 1.089, 1.35], "Power": [46, 0.413, 0.63], "Precious Metals": [56, 0.997, 1.0],
  "Publishing & Newspapers": [19, 0.854, 0.94], "R.E.I.T.": [190, 0.665, 1.06], "Real Estate (Development)": [14, 0.648, 0.97],
  "Real Estate (General/Diversified)": [12, 0.675, 0.87], "Real Estate (Operations & Services)": [54, 0.873, 0.98], "Recreation": [49, 0.933, 1.3],
  "Restaurant/Dining": [64, 1.034, 1.22], "Retail (Automotive)": [34, 0.993, 1.3], "Retail (Building Supply)": [14, 1.515, 1.76],
  "Retail (Distributors)": [62, 0.942, 1.11], "Retail (General)": [23, 1.048, 1.08], "Retail (Grocery and Food)": [15, 0.473, 0.62],
  "Retail (REITs)": [26, 0.869, 1.22], "Retail (Special Lines)": [94, 1.09, 1.18], "Semiconductor": [66, 1.419, 1.43], "Semiconductor Equip": [31, 1.48, 1.49],
  "Shipbuilding & Marine": [8, 0.691, 0.79], "Shoe": [11, 1.231, 1.25], "Software (Entertainment)": [77, 1.175, 1.18],
  "Software (System & Application)": [309, 1.255, 1.28], "Steel": [19, 1.036, 1.17], "Telecom. Equipment": [57, 1.025, 1.07], "Telecom. Services": [39, 0.459, 0.76],
  "Tobacco": [10, 1.023, 1.18], "Transportation": [19, 0.846, 1.02], "Transportation (Railroads)": [4, 0.817, 0.98], "Trucking": [26, 1.074, 1.25],
  "Utility (General)": [14, 0.353, 0.57], "Utility (Water)": [14, 0.552, 0.81], "Total Market (without financials)": [4822, 1.002, 1.1],
};

/** Yahoo industry (as a slug) to the closest row in Damodaran's table. */
const ROW_FOR: Record<string, string> = {
  "advertising-agencies": "Advertising", "aerospace-and-defense": "Aerospace/Defense", "airlines": "Air Transport", "apparel-manufacturing": "Apparel",
  "luxury-goods": "Apparel", "auto-manufacturers": "Auto & Truck", "auto-parts": "Auto Parts", "banks-diversified": "Bank (Money Center)",
  "banks-regional": "Banks (Regional)", "beverages-brewers": "Beverage (Alcoholic)", "beverages-wineries-and-distilleries": "Beverage (Alcoholic)",
  "beverages-non-alcoholic": "Beverage (Soft)", "broadcasting": "Broadcasting", "capital-markets": "Brokerage & Investment Banking",
  "building-products-and-equipment": "Building Materials", "consulting-services": "Business & Consumer Services",
  "personal-services": "Business & Consumer Services", "security-and-protection-services": "Business & Consumer Services",
  "specialty-business-services": "Business & Consumer Services", "staffing-and-employment-services": "Business & Consumer Services",
  "rental-and-leasing-services": "Business & Consumer Services", "chemicals": "Chemical (Basic)", "agricultural-inputs": "Chemical (Basic)",
  "specialty-chemicals": "Chemical (Specialty)", "thermal-coal": "Coal & Related Energy", "coking-coal": "Coal & Related Energy",
  "information-technology-services": "Computer Services", "computer-hardware": "Computers/Peripherals", "consumer-electronics": "Computers/Peripherals",
  "building-materials": "Construction Supplies", "conglomerates": "Diversified", "financial-conglomerates": "Diversified", "biotechnology": "Drugs (Biotechnology)",
  "drug-manufacturers-general": "Drugs (Pharmaceutical)", "drug-manufacturers-specialty-and-generic": "Drugs (Pharmaceutical)",
  "education-and-training-services": "Education", "electrical-equipment-and-parts": "Electrical Equipment", "electronic-components": "Electronics (General)",
  "scientific-and-technical-instruments": "Electronics (General)", "engineering-and-construction": "Engineering/Construction", "entertainment": "Entertainment",
  "waste-management": "Environmental & Waste Services", "pollution-and-treatment-controls": "Environmental & Waste Services", "farm-products": "Farming/Agriculture",
  "mortgage-finance": "Financial Svcs. (Non-bank & Insurance)", "packaged-foods": "Food Processing", "confectioners": "Food Processing",
  "food-distribution": "Food Wholesalers", "furnishings-fixtures-and-appliances": "Furn/Home Furnishings", "utilities-renewable": "Green & Renewable Energy",
  "medical-devices": "Healthcare Products", "medical-instruments-and-supplies": "Healthcare Products", "diagnostics-and-research": "Healthcare Products",
  "healthcare-plans": "Healthcare Support Services", "medical-distribution": "Healthcare Support Services",
  "pharmaceutical-retailers": "Healthcare Support Services", "health-information-services": "Healthcare Information and Technology",
  "residential-construction": "Homebuilding", "medical-care-facilities": "Hospitals/Healthcare Facilities", "lodging": "Hotel/Gaming",
  "resorts-and-casinos": "Hotel/Gaming", "gambling": "Hotel/Gaming", "travel-services": "Hotel/Gaming", "household-and-personal-products": "Household Products",
  "financial-data-and-stock-exchanges": "Information Services", "credit-services": "Information Services", "insurance-diversified": "Insurance (General)",
  "insurance-brokers": "Insurance (General)", "insurance-life": "Insurance (Life)", "insurance-property-and-casualty": "Insurance (Prop/Cas.)",
  "insurance-specialty": "Insurance (Prop/Cas.)", "insurance-reinsurance": "Insurance (Prop/Cas.)", "asset-management": "Investments & Asset Management",
  "specialty-industrial-machinery": "Machinery", "farm-and-heavy-construction-machinery": "Machinery", "metal-fabrication": "Machinery",
  "tools-and-accessories": "Machinery", "copper": "Metals & Mining", "aluminum": "Metals & Mining", "other-industrial-metals-and-mining": "Metals & Mining",
  "uranium": "Metals & Mining", "business-equipment-and-supplies": "Office Equipment & Services", "oil-and-gas-integrated": "Oil/Gas (Integrated)",
  "oil-and-gas-eandp": "Oil/Gas (Production and Exploration)", "oil-and-gas-midstream": "Oil/Gas Distribution", "oil-and-gas-drilling": "Oilfield Svcs/Equip.",
  "oil-and-gas-equipment-and-services": "Oilfield Svcs/Equip.", "oil-and-gas-refining-and-marketing": "Oilfield Svcs/Equip.",
  "packaging-and-containers": "Packaging & Container", "paper-and-paper-products": "Paper/Forest Products", "lumber-and-wood-production": "Paper/Forest Products",
  "utilities-independent-power-producers": "Power", "gold": "Precious Metals", "silver": "Precious Metals", "other-precious-metals-and-mining": "Precious Metals",
  "publishing": "Publishing & Newspapers", "reit-diversified": "R.E.I.T.", "reit-healthcare-facilities": "R.E.I.T.", "reit-hotel-and-motel": "R.E.I.T.",
  "reit-industrial": "R.E.I.T.", "reit-mortgage": "R.E.I.T.", "reit-office": "R.E.I.T.", "reit-residential": "R.E.I.T.", "reit-specialty": "R.E.I.T.",
  "real-estate-development": "Real Estate (Development)", "real-estate-diversified": "Real Estate (General/Diversified)",
  "real-estate-services": "Real Estate (Operations & Services)", "leisure": "Recreation", "recreational-vehicles": "Recreation", "restaurants": "Restaurant/Dining",
  "auto-and-truck-dealerships": "Retail (Automotive)", "home-improvement-retail": "Retail (Building Supply)", "industrial-distribution": "Retail (Distributors)",
  "electronics-and-computer-distribution": "Retail (Distributors)", "discount-stores": "Retail (General)", "department-stores": "Retail (General)",
  "internet-retail": "Retail (General)", "grocery-stores": "Retail (Grocery and Food)", "reit-retail": "Retail (REITs)", "apparel-retail": "Retail (Special Lines)",
  "specialty-retail": "Retail (Special Lines)", "semiconductors": "Semiconductor", "semiconductor-equipment-and-materials": "Semiconductor Equip",
  "marine-shipping": "Shipbuilding & Marine", "footwear-and-accessories": "Shoe", "electronic-gaming-and-multimedia": "Software (Entertainment)",
  "internet-content-and-information": "Software (Entertainment)", "software-application": "Software (System & Application)",
  "software-infrastructure": "Software (System & Application)", "steel": "Steel", "communication-equipment": "Telecom. Equipment",
  "telecom-services": "Telecom. Services", "tobacco": "Tobacco", "integrated-freight-and-logistics": "Transportation", "airports-and-air-services": "Transportation",
  "railroads": "Transportation (Railroads)", "trucking": "Trucking", "utilities-regulated-electric": "Utility (General)",
  "utilities-regulated-gas": "Utility (General)", "utilities-diversified": "Utility (General)", "utilities-regulated-water": "Utility (Water)",
  "solar": "Electrical Equipment",
};

const MARKET_ROW = "Total Market (without financials)";
const TAX = 0.25; // the marginal rate Damodaran unlevers with
/**
 * How far a company's true beta is likely to sit from its industry's, as a variance: 0.2 for a steady
 * stock, more for a volatile one (Coinbase really is unlike an exchange). Both parts were fitted
 * in the test above: without the second, volatile stocks came out 0.1 too low.
 */
const trueSpread = (se: number) => 0.2 ** 2 + 0.25 * se ** 2;
const TYPICAL_ERROR = 0.25; // when only Yahoo's figure is at hand, without its precision
const PULL_TO_MARKET = 0.25;
const MAX_DEBT_TO_EQUITY = 7 / 3; // 70% debt, the most the default capital structure allows
const LARGE_BANK = 50e9;

export const BETA_SOURCE = "Damodaran, five-year average to January 2026";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type DebtView = Pick<CompanyData, "industry" | "historicals" | "ttm">;
/** Ford's, Deere's or American Express's debt is most of a year's revenue; Tesla's or Visa's is not. */
const heavyDebt = (c: DebtView) => {
  const y = c.ttm ?? c.historicals.at(-1);
  return (y?.totalDebt ?? 0) > 0.35 * (y?.revenue ?? Infinity);
};
/** Carmakers and heavy-equipment makers whose debt mostly funds loans to their customers. */
export const hasLendingArm = (c: DebtView) => heavyDebt(c) && /auto manufacturers|farm & heavy/i.test(c.industry ?? "");
/** Card and consumer lenders, which are valued as firms but still borrow to lend. */
const isLender = (c: DebtView) => heavyDebt(c) && /credit services/i.test(c.industry ?? "");

export interface BetaEstimate {
  /** The beta the model uses. */
  beta: number;
  /** Yahoo's five-year figure. */
  raw: number | null;
  /** The stock's own beta in the blend: ten years of months, or Yahoo's when that history is missing. */
  own: { beta: number; months: number | null; weight: number } | null;
  /** The industry's beta at this company's debt. `row` is null when the industry isn't in the table. */
  industry: { beta: number; row: string | null; firms: number; ownDebt: boolean };
}

export function betaEstimate(c: CompanyData): BetaEstimate {
  let row = c.industry ? (ROW_FOR[slug(c.industry)] ?? null) : null;
  // Hundreds of small, rarely traded banks pull the regional average down. The largest regionals trade like the big banks.
  if (row === "Banks (Regional)" && (c.marketCap ?? 0) >= LARGE_BANK) row = "Bank (Money Center)";
  const [firms, unlevered, levered] = INDUSTRY_BETAS[row ?? MARKET_ROW];

  const y = basePeriod(c) ?? c.historicals.at(-1);
  const debt = (y?.totalDebt ?? 0) + (y?.leaseLiabilities ?? 0);
  // A lender's debt is its raw material, so it takes the industry's beta as it stands.
  const ownDebt = c.marketCap != null && c.marketCap > 0 && !isFinancial(c) && !hasLendingArm(c) && !isLender(c);
  const industry = ownDebt ? unlevered * (1 + (1 - TAX) * clamp(debt / c.marketCap!, 0, MAX_DEBT_TO_EQUITY)) : levered;

  const raw = c.beta != null && Number.isFinite(c.beta) ? c.beta : null;
  const h = c.betaHistory;
  const own = h ? { beta: h.beta, months: h.months, se: h.se } : raw != null ? { beta: raw, months: null, se: TYPICAL_ERROR } : null;
  const weight = own ? trueSpread(own.se) / (trueSpread(own.se) + own.se ** 2) : 0;
  const blend = own ? weight * own.beta + (1 - weight) * industry : industry;
  const beta = clamp((1 - PULL_TO_MARKET) * blend + PULL_TO_MARKET, 0.4, 2.5);
  return {
    beta: Math.round(beta * 100) / 100,
    raw,
    own: own && { beta: own.beta, months: own.months, weight },
    industry: { beta: industry, row, firms, ownDebt },
  };
}

type Close = { date: string; close: number };
const MIN_MONTHS = 24;

/**
 * Beta against the S&P 500 from up to `months` monthly returns, with its standard error. Uses
 * finished months only, so the default doesn't move during a month. Null with under two years.
 */
export function regressBeta(stock: Close[], index: Close[], months = 120, today = new Date()): BetaHistory | null {
  // A bar is stamped at the start of its month in the exchange's time zone, which can be the day before in UTC.
  const key = (date: string) => {
    const d = new Date(Date.parse(date) + 86400_000);
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
  };
  const current = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const byMonth = (xs: Close[]) => new Map(xs.map((x) => [key(x.date), x.close] as const).filter(([k]) => k < current));
  const s = byMonth(stock);
  const m = byMonth(index);
  const pairs: [number, number][] = [];
  for (let k = current - months; k < current; k++) {
    const [s0, s1, m0, m1] = [s.get(k - 1), s.get(k), m.get(k - 1), m.get(k)];
    if (s0 && s1 && m0 && m1) pairs.push([m1 / m0 - 1, s1 / s0 - 1]);
  }
  const n = pairs.length;
  if (n < MIN_MONTHS) return null;
  const mx = pairs.reduce((t, p) => t + p[0], 0) / n;
  const my = pairs.reduce((t, p) => t + p[1], 0) / n;
  const sxx = pairs.reduce((t, p) => t + (p[0] - mx) ** 2, 0);
  if (!(sxx > 0)) return null;
  const beta = pairs.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / sxx;
  const sse = pairs.reduce((t, p) => t + (p[1] - my - beta * (p[0] - mx)) ** 2, 0);
  return { beta, se: Math.sqrt(sse / (n - 2) / sxx), months: n };
}
