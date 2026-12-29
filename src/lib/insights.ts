import { runDcf } from "@/lib/dcf/engine";
import { assess } from "@/lib/dcf/meaning";
import {
  altmanZ,
  baseRate,
  beneishM,
  capitalAllocation,
  dilutionHistory,
  earningsQuality,
  economicProfit,
  historicalMultiples,
  impliedReturn,
  incrementalRoic,
  latestPeriod,
  leverage,
  modelCagr,
  multiplesFor,
  percentileIn,
  piotroski,
  rndCapitalised,
  stats,
  syntheticRating,
  type MultipleSet,
} from "@/lib/dcf/quality";
import type { Assumptions, CompanyData, Valuation } from "@/lib/dcf/types";

export const MULTIPLE_KEYS: (keyof MultipleSet)[] = ["evSales", "evEbit", "evEbitda", "pe", "pb", "fcfYield"];

/** Model revenue `t` years after the base period, interpolating geometrically within a forecast year. */
export function modelRevenueAt(a: Assumptions, v: Valuation, t: number) {
  if (!(t > 0)) return a.baseRevenue;
  const k = Math.min(Math.floor(t), v.years.length - 1);
  const from = k === 0 ? a.baseRevenue : v.years[k - 1].revenue;
  const to = v.years[k]?.revenue ?? from;
  return from * Math.pow(to / from, t - k);
}

/**
 * Everything the scorecard, the new tabs and the brief need, computed once from the company,
 * your assumptions and the price.
 */
export function insights(c: CompanyData, a: Assumptions, price: number | null, v: Valuation = runDcf(a)) {
  const h = c.historicals;
  const latest = latestPeriod(c);
  const eq = a.approach === "equity";
  const shareCount = v.shareCount;
  const marketCap = price ? price * shareCount : c.marketCap;
  const ev = marketCap != null ? marketCap + a.debt - a.cash + a.minorityInterest + (a.preferredStock ?? 0) : null;

  // Return and margin of safety
  const hurdle = eq ? v.wacc.wacc : v.wacc.costOfEquity;
  const verdict = assess(c, a, price, v);
  const value = verdict.value ?? NaN;
  const implied = verdict.value != null && verdict.source === "dcf" ? impliedReturn(a, price) : NaN;
  const mos = a.marginOfSafety ?? 0.25;
  const buyBelow = value * (1 - mos);

  // Quality and credit
  const f = piotroski(h);
  const z = eq ? null : altmanZ(latest, marketCap);
  const m = eq ? null : beneishM(h);
  const quality = earningsQuality(h);
  const rating = eq ? null : syntheticRating(latest?.operatingIncome ?? null, latest?.interestExpense ?? null, a.debt, marketCap);
  const lev = leverage(latest);

  // Multiples: today, the DCF's, history
  const now = latest ? multiplesFor(latest, marketCap, eq ? null : ev) : null;
  const dcf = latest ? multiplesFor(latest, v.equityValue, eq ? null : v.enterpriseValue) : null;
  const history = historicalMultiples(h);
  const range = Object.fromEntries(MULTIPLE_KEYS.map((k) => [k, stats(history.map((x) => x[k]))])) as Record<
    keyof MultipleSet,
    ReturnType<typeof stats>
  >;
  const percentile = Object.fromEntries(
    MULTIPLE_KEYS.map((k) => [k, percentileIn(history.map((x) => x[k]).filter((x): x is number => x != null), now?.[k] ?? null)]),
  ) as Record<keyof MultipleSet, number | null>;

  // Street vs model
  const baseEnd = c.ttm?.flowsEnd ?? latest?.periodEnd;
  const street = (c.street?.years ?? []).map((y) => {
    const t = y.endDate && baseEnd ? (Date.parse(y.endDate) - Date.parse(baseEnd)) / (365.25 * 86400_000) : NaN;
    const rev = Number.isFinite(t) ? modelRevenueAt(a, v, t) : NaN;
    const yr = v.years[Math.max(0, Math.min(v.years.length - 1, Math.ceil(t) - 1))];
    const margin = yr?.margin ?? a.currentMargin;
    const tax = yr?.taxRate ?? a.effectiveTaxRate;
    // Approximate EPS: operating profit less interest, after tax, over the diluted count.
    const ni = eq ? rev * margin * (1 - tax) : (rev * margin - a.preTaxCostOfDebt * a.debt) * (1 - tax);
    return {
      ...y,
      yearsAhead: t,
      modelRevenue: rev,
      modelEps: shareCount > 0 ? ni / shareCount : NaN,
      revenueGap: y.revenue ? rev / y.revenue - 1 : NaN,
      epsGap: y.eps && y.eps > 0 ? ni / shareCount / y.eps - 1 : NaN,
    };
  });

  // Returns on capital
  const ep = economicProfit(h, v.wacc.wacc);
  const projectedEp = v.years.map((y, i) => {
    const begin = i === 0 ? y.investedCapital - y.reinvestment : v.years[i - 1].investedCapital;
    return { fiscalYear: y.fiscalYear, roic: y.roic, economicProfit: y.nopat - v.wacc.wacc * begin };
  });
  const cagr5 = modelCagr(a, 5);
  const rates = baseRate(a.baseRevenue, cagr5);

  return {
    value,
    verdict,
    latest,
    marketCap,
    ev,
    shareCount,
    hurdle,
    implied,
    mos,
    buyBelow,
    f,
    z,
    m,
    quality,
    rating,
    lev,
    multiples: { now, dcf, history, range, percentile },
    street,
    ep,
    projectedEp,
    incRoic3: incrementalRoic(h, 3),
    incRoic5: incrementalRoic(h, 5),
    alloc: capitalAllocation(h),
    dilution: dilutionHistory(h),
    rnd: rndCapitalised(h),
    cagr5,
    baseRate: rates,
  };
}

export type Insights = ReturnType<typeof insights>;
