import { bisect, computeWacc, runDcf } from "./engine";
import type { Assumptions, CompanyData, DilutiveSecurities, HistoricalYear } from "./types";

/**
 * Checks that sit around the DCF: earnings quality and distress scores, a synthetic credit
 * rating, capital allocation, returns on capital, historical multiples and base rates.
 * Pure functions on reported data, so every number is reproducible from the filings.
 */

const ok = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);
const div = (a: number | null | undefined, b: number | null | undefined) => (ok(a) && ok(b) && b !== 0 ? a / b : null);
const n0 = (x: number | null | undefined) => (ok(x) ? x : 0);

// ---------------------------------------------------------------------------------------------
// Piotroski F-score

export interface FTest {
  id: string;
  group: "Profitability" | "Leverage and liquidity" | "Efficiency";
  label: string;
  pass: boolean | null; // null = not enough data
}

/** Piotroski (2000): nine pass/fail tests of profitability, balance sheet and efficiency trends. */
export function piotroski(h: HistoricalYear[]) {
  const n = h.length;
  const y = h[n - 1];
  const p = h[n - 2];
  const pp = h[n - 3];
  if (!y || !p) return null;
  const roa = (x: HistoricalYear, begin?: HistoricalYear) => div(x.netIncome, begin?.totalAssets ?? x.totalAssets);
  const roaY = roa(y, p);
  const roaP = roa(p, pp);
  const lev = (x: HistoricalYear) => div(x.longTermDebt ?? x.totalDebt, x.totalAssets);
  const cr = (x: HistoricalYear) => div(x.currentAssets, x.currentLiabilities);
  const gm = (x: HistoricalYear) => div(x.grossProfit, x.revenue);
  const at = (x: HistoricalYear, begin?: HistoricalYear) => div(x.revenue, begin?.totalAssets ?? x.totalAssets);
  const cmp = (a: number | null, b: number | null, better: "up" | "down") =>
    a == null || b == null ? null : better === "up" ? a > b : a < b;
  const levY = lev(y);
  const levP = lev(p);
  const tests: FTest[] = [
    { id: "roa", group: "Profitability", label: "Positive return on assets", pass: roaY == null ? null : roaY > 0 },
    { id: "cfo", group: "Profitability", label: "Positive operating cash flow", pass: ok(y.operatingCashFlow) ? y.operatingCashFlow > 0 : null },
    { id: "droa", group: "Profitability", label: "Return on assets improved", pass: cmp(roaY, roaP, "up") },
    {
      id: "accrual",
      group: "Profitability",
      label: "Cash flow exceeds net income",
      pass: ok(y.operatingCashFlow) && ok(y.netIncome) ? y.operatingCashFlow > y.netIncome : null,
    },
    {
      id: "lev",
      group: "Leverage and liquidity",
      label: "Long-term debt fell relative to assets",
      pass: levY == null || levP == null ? null : levY <= levP,
    },
    { id: "cr", group: "Leverage and liquidity", label: "Current ratio improved", pass: cmp(cr(y), cr(p), "up") },
    {
      id: "shares",
      group: "Leverage and liquidity",
      label: "No net new shares issued",
      pass: ok(y.dilutedShares) && ok(p.dilutedShares) ? y.dilutedShares <= p.dilutedShares * 1.005 : null,
    },
    { id: "gm", group: "Efficiency", label: "Gross margin improved", pass: cmp(gm(y), gm(p), "up") },
    { id: "at", group: "Efficiency", label: "Asset turnover improved", pass: cmp(at(y, p), at(p, pp), "up") },
  ];
  const scored = tests.filter((t) => t.pass != null);
  return {
    score: scored.filter((t) => t.pass).length,
    tested: scored.length,
    tests,
    fiscalYear: y.fiscalYear,
  };
}

// ---------------------------------------------------------------------------------------------
// Altman Z

/** Altman (1968) Z-score with market value of equity. Built on manufacturers: read it as a distress screen. */
export function altmanZ(y: HistoricalYear | undefined, marketCap: number | null) {
  if (!y || !ok(y.totalAssets) || y.totalAssets <= 0) return null;
  const ta = y.totalAssets;
  const wc = ok(y.currentAssets) && ok(y.currentLiabilities) ? y.currentAssets - y.currentLiabilities : null;
  const tl = y.totalLiabilities ?? (ok(y.equity) ? ta - y.equity - n0(y.minorityInterest) : null);
  const parts = {
    workingCapital: div(wc, ta),
    retainedEarnings: div(y.retainedEarnings, ta),
    ebit: div(y.operatingIncome ?? y.pretaxIncome, ta),
    marketToLiabilities: div(marketCap, tl),
    sales: div(y.revenue, ta),
  };
  const missing = Object.entries(parts).filter(([, v]) => v == null).map(([k]) => k);
  if (missing.length > 1) return null;
  const z =
    1.2 * n0(parts.workingCapital) +
    1.4 * n0(parts.retainedEarnings) +
    3.3 * n0(parts.ebit) +
    0.6 * Math.min(n0(parts.marketToLiabilities), 20) +
    1.0 * n0(parts.sales);
  const zone: "safe" | "grey" | "distress" = z > 2.99 ? "safe" : z >= 1.81 ? "grey" : "distress";
  return { z, zone, parts, missing };
}

// ---------------------------------------------------------------------------------------------
// Beneish M

/** Beneish (1999) eight-variable M-score. Above −1.78 the pattern resembles past earnings manipulators. */
export function beneishM(h: HistoricalYear[]) {
  const y = h.at(-1);
  const p = h.at(-2);
  if (!y || !p || !ok(y.totalAssets) || !ok(y.netIncome) || !ok(y.operatingCashFlow)) return null;
  const ratio = (a: number | null, b: number | null) => (a != null && b != null && b !== 0 ? a / b : null);
  const aq = (x: HistoricalYear) =>
    ok(x.currentAssets) && ok(x.ppe) && ok(x.totalAssets) ? 1 - (x.currentAssets + x.ppe) / x.totalAssets : null;
  const dep = (x: HistoricalYear) => (ok(x.depreciation) && ok(x.ppe) ? x.depreciation / (x.depreciation + x.ppe) : null);
  const lv = (x: HistoricalYear) =>
    ok(x.currentLiabilities) && ok(x.totalAssets) ? (x.currentLiabilities + n0(x.longTermDebt ?? x.totalDebt)) / x.totalAssets : null;
  const idx = {
    DSRI: ratio(div(y.receivables, y.revenue), div(p.receivables, p.revenue)),
    GMI: ratio(div(p.grossProfit, p.revenue), div(y.grossProfit, y.revenue)),
    AQI: ratio(aq(y), aq(p)),
    SGI: div(y.revenue, p.revenue),
    DEPI: ratio(dep(p), dep(y)),
    SGAI: ratio(div(y.sga, y.revenue), div(p.sga, p.revenue)),
    LVGI: ratio(lv(y), lv(p)),
    TATA: (y.netIncome - y.operatingCashFlow) / y.totalAssets,
  };
  const missing = Object.entries(idx).filter(([, v]) => v == null).map(([k]) => k);
  if (missing.length > 3 || idx.SGI == null) return null;
  const v = (k: keyof typeof idx) => idx[k] ?? (k === "TATA" ? 0 : 1); // a missing index counts as neutral
  const m =
    -4.84 +
    0.92 * v("DSRI") +
    0.528 * v("GMI") +
    0.404 * v("AQI") +
    0.892 * v("SGI") +
    0.115 * v("DEPI") -
    0.172 * v("SGAI") +
    4.679 * v("TATA") -
    0.327 * v("LVGI");
  return { m, flag: m > -1.78, idx, missing };
}

// ---------------------------------------------------------------------------------------------
// Earnings quality

export function earningsQuality(h: HistoricalYear[]) {
  return h.map((y, i) => {
    const p = h[i - 1];
    const avgTa = ok(y.totalAssets) ? (ok(p?.totalAssets) ? (y.totalAssets + p.totalAssets) / 2 : y.totalAssets) : null;
    const fcf = ok(y.operatingCashFlow) && ok(y.capex) ? y.operatingCashFlow - y.capex : null;
    return {
      fiscalYear: y.fiscalYear,
      accruals: ok(y.netIncome) && ok(y.operatingCashFlow) ? div(y.netIncome - y.operatingCashFlow, avgTa) : null,
      cashConversion: ok(y.netIncome) && y.netIncome > 0 ? div(y.operatingCashFlow, y.netIncome) : null,
      fcf,
      fcfConversion: ok(y.netIncome) && y.netIncome > 0 ? div(fcf, y.netIncome) : null,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Synthetic credit rating (Damodaran)

/** [minimum coverage, rating, default spread]. Damodaran, January 2026 update. */
const LARGE: [number, string, number][] = [
  [8.5, "AAA", 0.004],
  [6.5, "AA", 0.0055],
  [5.5, "A+", 0.007],
  [4.25, "A", 0.0078],
  [3, "A−", 0.0089],
  [2.5, "BBB", 0.0111],
  [2.25, "BB+", 0.0138],
  [2, "BB", 0.0184],
  [1.75, "B+", 0.0275],
  [1.5, "B", 0.0321],
  [1.25, "B−", 0.0509],
  [0.8, "CCC", 0.0885],
  [0.65, "CC", 0.1261],
  [0.2, "C", 0.16],
  [-Infinity, "D", 0.19],
];
/** Smaller and riskier firms (market cap under $5B) need more coverage for the same rating. */
const SMALL_MIN = [12.5, 9.5, 7.5, 6, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1.25, 0.8, 0.5, -Infinity];

export const RATING_SOURCE = "Damodaran synthetic ratings, January 2026";

export function syntheticRating(ebit: number | null, interest: number | null, debt: number, marketCap: number | null) {
  if (!ok(ebit)) return null;
  const small = ok(marketCap) && marketCap < 5e9;
  if (!ok(interest) || interest <= 0) {
    // No debt says nothing about the credit of a company that loses money.
    if (debt <= 0 && ebit > 0) return { coverage: Infinity, rating: "AAA", spread: LARGE[0][2], small, note: "No debt" };
    return null;
  }
  const coverage = ebit / interest;
  const i = LARGE.findIndex((row, k) => coverage >= (small ? SMALL_MIN[k] : row[0]));
  const [, rating, spread] = LARGE[i];
  return { coverage, rating, spread, small, note: small ? "Small-firm table (market cap under $5B)" : "Large-firm table" };
}

export function leverage(y: HistoricalYear | undefined) {
  if (!y) return null;
  const ebitda = ok(y.operatingIncome) ? y.operatingIncome + n0(y.depreciation) : null;
  const netDebt = n0(y.totalDebt) + n0(y.leaseLiabilities) - n0(y.cash);
  return {
    ebitda,
    netDebt,
    netDebtToEbitda: ebitda && ebitda > 0 ? netDebt / ebitda : null,
    currentRatio: div(y.currentAssets, y.currentLiabilities),
    debtToEquity: ok(y.equity) && y.equity > 0 ? (n0(y.totalDebt) + n0(y.leaseLiabilities)) / y.equity : null,
  };
}

// ---------------------------------------------------------------------------------------------
// Returns on capital, economic profit and capital allocation

/** After-tax operating profit and invested capital, the way the History tab computes them. */
export function nopatAndCapital(y: HistoricalYear) {
  const t = ok(y.incomeTax) && ok(y.pretaxIncome) && y.pretaxIncome > 0 ? Math.min(0.5, Math.max(0, y.incomeTax / y.pretaxIncome)) : 0.21;
  const nopat = ok(y.operatingIncome) ? y.operatingIncome * (1 - t) : null;
  const ic = ok(y.equity) ? y.equity + n0(y.totalDebt) + n0(y.leaseLiabilities) - n0(y.cash) : null;
  return { nopat, ic, taxRate: t };
}

/** McKinsey's economic profit: (ROIC − WACC) × invested capital at the start of the year. */
export function economicProfit(h: HistoricalYear[], wacc: number) {
  return h.map((y, i) => {
    const { nopat, ic } = nopatAndCapital(y);
    const begin = i > 0 ? nopatAndCapital(h[i - 1]).ic : ic;
    const roic = nopat != null && begin != null && begin > 0 ? nopat / begin : null;
    return {
      fiscalYear: y.fiscalYear,
      nopat,
      investedCapital: begin,
      roic,
      spread: roic != null ? roic - wacc : null,
      economicProfit: nopat != null && begin != null && begin > 0 ? nopat - wacc * begin : null,
    };
  });
}

/** Return on the capital added over a window: change in NOPAT ÷ change in invested capital. */
export function incrementalRoic(h: HistoricalYear[], years: number) {
  const n = h.length;
  if (n < years + 2) return null;
  const now = nopatAndCapital(h[n - 1]);
  const then = nopatAndCapital(h[n - 1 - years]);
  const icNow = nopatAndCapital(h[n - 2]).ic;
  const icThen = nopatAndCapital(h[n - 2 - years]).ic;
  if (now.nopat == null || then.nopat == null || icNow == null || icThen == null) return null;
  const dIc = icNow - icThen;
  if (Math.abs(dIc) < 1e-6 || dIc < 0) return null;
  return (now.nopat - then.nopat) / dIc;
}

export function capitalAllocation(h: HistoricalYear[], years = 5) {
  const w = h.slice(-years);
  const rows = w.map((y) => ({
    fiscalYear: y.fiscalYear,
    cfo: y.operatingCashFlow ?? null,
    capex: y.capex,
    fcf: ok(y.operatingCashFlow) && ok(y.capex) ? y.operatingCashFlow - y.capex : null,
    acquisitions: y.acquisitions ?? null,
    dividends: y.dividendsPaid ?? null,
    buybacks: y.buybacks ?? null,
    issued: y.stockIssued ?? null,
    sbc: y.sbc,
  }));
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((s, r) => s + n0(r[k] as number | null), 0);
  const totals = {
    fcf: sum("fcf"),
    acquisitions: sum("acquisitions"),
    dividends: sum("dividends"),
    buybacks: sum("buybacks"),
    issued: sum("issued"),
    sbc: sum("sbc"),
  };
  return { rows, totals, years: rows.length };
}

/** Annual change in diluted share count, and how much of it buybacks offset. */
export function dilutionHistory(h: HistoricalYear[]) {
  const s = h.filter((y) => ok(y.dilutedShares) && y.dilutedShares! > 0);
  const rows = s.map((y, i) => ({
    fiscalYear: y.fiscalYear,
    shares: y.dilutedShares!,
    change: i > 0 ? y.dilutedShares! / s[i - 1].dilutedShares! - 1 : null,
  }));
  // A change above 40% in a year is almost always an unadjusted split, not dilution.
  // Never measure across one: keep only the years since the last break.
  const broken = rows.findLastIndex((r) => r.change != null && Math.abs(r.change) >= 0.4);
  const span = rows.slice(Math.max(0, broken)).slice(-4);
  const cagr =
    span.length >= 2 ? Math.pow(span.at(-1)!.shares / span[0].shares, 1 / (span.at(-1)!.fiscalYear - span[0].fiscalYear || 1)) - 1 : null;
  return { rows, cagr3: cagr };
}

/**
 * Damodaran's R&D capitalisation: treat research as an investment amortised over `life` years.
 * Operating income rises by R&D minus amortisation; invested capital gains the unamortised
 * research asset. Returns the adjusted ROIC where there are enough years of R&D.
 */
export function rndCapitalised(h: HistoricalYear[], life = 5) {
  return h.map((y, i) => {
    if (i < life || !ok(y.rnd)) return { fiscalYear: y.fiscalYear, roic: null, adjustedRoic: null, researchAsset: null };
    const past = h.slice(i - life, i + 1).map((x) => x.rnd);
    if (past.some((x) => !ok(x))) return { fiscalYear: y.fiscalYear, roic: null, adjustedRoic: null, researchAsset: null };
    const r = past as number[]; // oldest → current, length life + 1
    const asset = r.reduceRight((s, x, k) => s + x * (1 - (r.length - 1 - k) / life), 0);
    const amort = r.slice(0, life).reduce((s, x) => s + x / life, 0);
    const { nopat, ic, taxRate } = nopatAndCapital(y);
    if (nopat == null || ic == null) return { fiscalYear: y.fiscalYear, roic: null, adjustedRoic: null, researchAsset: asset };
    const adjNopat = nopat + (y.rnd! - amort) * (1 - taxRate);
    return {
      fiscalYear: y.fiscalYear,
      roic: ic > 0 ? nopat / ic : null,
      adjustedRoic: ic + asset > 0 ? adjNopat / (ic + asset) : null,
      researchAsset: asset,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Multiples

export interface MultipleSet {
  evSales: number | null;
  evEbit: number | null;
  evEbitda: number | null;
  pe: number | null;
  pb: number | null;
  fcfYield: number | null;
}

export const MULTIPLE_LABELS: Record<keyof MultipleSet, string> = {
  evSales: "EV / Sales",
  evEbit: "EV / EBIT",
  evEbitda: "EV / EBITDA",
  pe: "P / E",
  pb: "P / Book",
  fcfYield: "FCF yield",
};

export function multiplesFor(y: HistoricalYear, marketCap: number | null, ev?: number | null): MultipleSet {
  const enterprise =
    ev ?? (ok(marketCap) ? marketCap + n0(y.totalDebt) + n0(y.leaseLiabilities) + Math.max(0, n0(y.minorityInterest)) + n0(y.preferredStock) - n0(y.cash) : null);
  const pos = (x: number | null) => (x != null && x > 0 ? x : null);
  const fcf = ok(y.operatingCashFlow) && ok(y.capex) ? y.operatingCashFlow - y.capex : null;
  return {
    evSales: pos(div(enterprise, y.revenue)),
    evEbit: ok(y.operatingIncome) && y.operatingIncome > 0 ? pos(div(enterprise, y.operatingIncome)) : null,
    evEbitda: ok(y.operatingIncome) && y.operatingIncome + n0(y.depreciation) > 0 ? pos(div(enterprise, y.operatingIncome + n0(y.depreciation))) : null,
    pe: ok(y.netIncome) && y.netIncome > 0 ? pos(div(marketCap, y.netIncome)) : null,
    pb: ok(y.equity) && y.equity > 0 ? pos(div(marketCap, y.equity)) : null,
    fcfYield: div(fcf, marketCap),
  };
}

/** Year-end multiples for every year with a price and a share count. */
export function historicalMultiples(h: HistoricalYear[]) {
  return h
    .filter((y) => ok(y.priceAtEnd) && ok(y.dilutedShares))
    .map((y) => ({ fiscalYear: y.fiscalYear, marketCap: y.priceAtEnd! * y.dilutedShares!, ...multiplesFor(y, y.priceAtEnd! * y.dilutedShares!) }));
}

/** Where today's multiple sits in its own history: 0 = cheapest year, 1 = dearest. */
export function percentileIn(values: number[], x: number | null) {
  const v = values.filter(Number.isFinite);
  if (x == null || !Number.isFinite(x) || v.length < 3) return null;
  return v.filter((y) => y < x).length / v.length;
}

export function stats(values: (number | null)[]) {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return { min: v[0], max: v.at(-1)!, median: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, n: v.length };
}

// ---------------------------------------------------------------------------------------------
// Dilutive securities, expected return and base rates

/** Treasury stock method: unvested RSUs count in full; options only for the shares the strike doesn't buy back. */
export function treasuryStockShares(d: DilutiveSecurities | null | undefined, price: number | null): number {
  if (!d) return 0;
  // Filings rarely give RSU counts outside a dimension, so prefer the company's own diluted-minus-basic count.
  if (ok(d.reportedDilution) && d.reportedDilution > 0) return d.reportedDilution;
  const rsus = n0(d.rsus);
  const opts = ok(d.options) && ok(d.optionStrike) && ok(price) && price > d.optionStrike ? (d.options * (price - d.optionStrike)) / price : 0;
  return Math.max(0, rsus + opts);
}

/**
 * The annual return on the shares if you pay today's price and the model's cash flows arrive:
 * the cost of equity at which value equals price, holding the capital structure and cost of debt.
 */
export function impliedReturn(a: Assumptions, price: number | null): number {
  if (!ok(price) || price <= 0) return NaN;
  const w = computeWacc(a);
  const kd = a.approach === "equity" ? 0 : w.afterTaxCostOfDebt;
  const e = w.equityWeight;
  const rate = (ke: number) => e * ke + (1 - e) * kd;
  const lo = Math.max(0.0001, (a.terminalGrowth + 0.003 - (1 - e) * kd) / e);
  const f = (ke: number) => runDcf({ ...a, waccOverride: rate(ke) }).valuePerShare - price;
  return bisect(f, lo, 0.6);
}

/**
 * Mauboussin, Callahan & Majd, "The Base Rate Book" (Credit Suisse, 2016), exhibit 4: share of
 * companies by five-year real sales CAGR, by starting sales in 2015 dollars ($M), 1950–2015.
 */
const BUCKETS = [-Infinity, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.45, Infinity];
const BASE_RATES: [number, number[]][] = [
  [0, [6.8, 16.1, 22.1, 18.2, 10.1, 6.7, 8.0, 4.9, 7.2]],
  [325, [9.8, 23.3, 26.4, 15.2, 7.2, 3.5, 3.6, 1.5, 1.3]],
  [700, [14.4, 26.6, 26.6, 15.3, 7.3, 4.2, 3.3, 1.4, 0.9]],
  [1250, [15.4, 29.6, 27.0, 13.6, 6.2, 3.4, 3.0, 1.0, 0.7]],
  [2000, [17.3, 31.9, 26.9, 12.0, 5.4, 3.2, 2.3, 0.5, 0.4]],
  [3000, [20.9, 31.3, 25.2, 12.3, 5.2, 2.6, 1.9, 0.5, 0.2]],
  [4500, [23.0, 33.2, 23.1, 10.5, 5.6, 2.2, 1.7, 0.5, 0.3]],
  [7000, [27.6, 31.9, 23.5, 9.5, 4.0, 1.5, 1.7, 0.3, 0.1]],
  [12000, [31.1, 33.3, 21.1, 8.2, 3.6, 1.7, 1.1, 0.3, 0.0]],
  [25000, [35.6, 32.6, 18.1, 8.5, 3.2, 1.2, 0.6, 0.2, 0.0]],
  [50000, [38.9, 34.0, 16.9, 7.0, 2.3, 0.6, 0.4, 0.0, 0.0]],
];
export const BASE_RATE_SOURCE = "Mauboussin, Callahan & Majd, The Base Rate Book (2016), 5-year real sales growth, 1950–2015";
/** US CPI, 2015 to 2026, to put today's revenue in the table's 2015 dollars. */
const CPI_2015_TO_NOW = 1.37;
const INFLATION = 0.025;

/** Share of companies of this size that grew sales at least this fast over five years. */
export function baseRate(revenueUsd: number, nominalCagr: number) {
  const size = revenueUsd / 1e6 / CPI_2015_TO_NOW;
  const row = [...BASE_RATES].reverse().find(([min]) => size >= min) ?? BASE_RATES[0];
  const total = row[1].reduce((s, x) => s + x, 0);
  const shares = row[1].map((x) => x / total);
  const real = (1 + nominalCagr) / (1 + INFLATION) - 1;
  let above = 0;
  for (let i = 0; i < shares.length; i++) {
    const lo = BUCKETS[i];
    const hi = BUCKETS[i + 1];
    if (real <= lo) above += shares[i];
    else if (real < hi) {
      // Inside the bucket: assume companies spread evenly across it (open ends get a 10-point width).
      const a = Number.isFinite(lo) ? lo : hi - 0.1;
      const b = Number.isFinite(hi) ? hi : lo + 0.3;
      above += shares[i] * Math.max(0, Math.min(1, (b - real) / (b - a)));
    }
  }
  const label = row[0] >= 50000 ? "over $50B" : `$${(row[0] / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })}B+`;
  return { probability: above, realCagr: real, sizeBucket: label };
}

/** Five-year revenue CAGR the model assumes. */
export function modelCagr(a: Assumptions, years = 5) {
  const v = runDcf(a);
  const y = v.years[Math.min(years, v.years.length) - 1];
  return y ? Math.pow(y.revenue / a.baseRevenue, 1 / Math.min(years, v.years.length)) - 1 : NaN;
}

/** The latest reported period: TTM when the 10-Qs give one, else the last fiscal year. */
export function latestPeriod(c: CompanyData): HistoricalYear | undefined {
  return c.ttm ?? c.historicals.at(-1);
}
