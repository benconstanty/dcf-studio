/**
 * Alfred Rappaport's shareholder value approach ("Creating Shareholder Value", 1986/1998),
 * read off the same assumptions as the main DCF.
 *
 * Seven value drivers: sales growth, operating margin, cash tax rate, incremental fixed and
 * working capital investment, value growth duration, and cost of capital. The threshold margin
 * is the margin at which a year's growth just earns the cost of capital, and shareholder value
 * added (SVA) is what each year's growth adds to value, valuing every year's profit as a
 * no-growth perpetuity (Rappaport's residual value). Year-end discounting, as in the book.
 */
import { valueOf } from "./analysis";
import { DEFAULT_FIXED_CAPITAL_SHARE } from "./defaults";
import { runDcf } from "./engine";
import type { Assumptions, Valuation } from "./types";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function fixedCapitalShare(a: Assumptions): number {
  return clamp(a.fixedCapitalShare ?? DEFAULT_FIXED_CAPITAL_SHARE, 0, 1);
}

/** Investment per $1 of new revenue: in total, in fixed capital, and in working capital. */
export function investmentRates(a: Assumptions) {
  const total = 1 / Math.max(0.01, a.salesToCapital);
  const share = fixedCapitalShare(a);
  return { total, fixed: total * share, working: total * (1 - share) };
}

/** The assumptions patch that sets the two Rappaport investment rates. */
export function withInvestmentRates(a: Assumptions, fixed: number, working: number): Partial<Assumptions> {
  const f = Math.max(0, fixed);
  const w = Math.max(0, working);
  const total = Math.max(0.01, f + w);
  return { salesToCapital: 1 / total, fixedCapitalShare: f + w > 0 ? f / (f + w) : fixedCapitalShare(a) };
}

export interface RappaportYear {
  year: number;
  revenue: number;
  margin: number;
  /** Margin on total sales at which this year's SVA is zero. */
  thresholdMargin: number;
  /** Margin needed on the new revenue alone to earn the cost of capital on what it took to fund it. */
  incrementalThresholdMargin: number;
  nopat: number;
  fixedInvestment: number;
  workingCapitalInvestment: number;
  cashFlow: number;
  pvCashFlow: number;
  sva: number;
  cumulativeSva: number;
}

export interface RappaportResult {
  rate: number;
  baseNopat: number;
  /** Today's profit as a no-growth perpetuity: the value with no strategy at all. */
  preStrategyValue: number;
  years: RappaportYear[];
  totalSva: number;
  pvCashFlows: number;
  pvResidual: number;
  /** Pre-strategy value plus all SVA, which equals PV of cash flows plus the no-growth residual. */
  corporateValue: number;
  equityValue: number;
  valuePerShare: number;
  /** Years, from the start, during which growth keeps adding value (SVA > 0). */
  valueGrowthDuration: number;
}

const afterTax = (profit: number, tax: number) => (profit > 0 ? profit * (1 - tax) : profit);

export function rappaport(a: Assumptions, v: Valuation = runDcf(a)): RappaportResult {
  const k = v.wacc.wacc;
  const share = fixedCapitalShare(a);
  const baseNopat = afterTax(a.baseRevenue * a.currentMargin, a.effectiveTaxRate);
  const preStrategyValue = k > 0 ? baseNopat / k : NaN;

  const years: RappaportYear[] = [];
  let prevNopat = baseNopat;
  let prevRevenue = a.baseRevenue;
  let cumulative = 0;
  let pvCashFlows = 0;
  for (const y of v.years) {
    const t = y.year;
    const dS = y.revenue - prevRevenue;
    const I = y.reinvestment;
    const tax = y.ebit > 0 ? (y.ebit - y.nopat) / y.ebit : 0;
    const sva = (y.nopat - prevNopat) / (k * Math.pow(1 + k, t - 1)) - I / Math.pow(1 + k, t);
    const cashFlow = y.nopat - I;
    const pvCashFlow = cashFlow / Math.pow(1 + k, t);
    cumulative += sva;
    pvCashFlows += pvCashFlow;
    years.push({
      year: t,
      revenue: y.revenue,
      margin: y.margin,
      thresholdMargin: (prevNopat + (k * I) / (1 + k)) / (y.revenue * (1 - tax)),
      incrementalThresholdMargin: Math.abs(dS) > 1e-9 ? (k * (I / dS)) / ((1 + k) * (1 - tax)) : NaN,
      nopat: y.nopat,
      fixedInvestment: I * share,
      workingCapitalInvestment: I * (1 - share),
      cashFlow,
      pvCashFlow,
      sva,
      cumulativeSva: cumulative,
    });
    prevNopat = y.nopat;
    prevRevenue = y.revenue;
  }

  const n = years.length;
  const pvResidual = n ? years[n - 1].nopat / k / Math.pow(1 + k, n) : 0;
  const corporateValue = preStrategyValue + cumulative;
  const equityValue =
    a.approach === "equity"
      ? corporateValue - a.minorityInterest - (a.preferredStock ?? 0) + a.otherAdjustments
      : corporateValue + a.cash - a.debt - a.minorityInterest - (a.preferredStock ?? 0) + a.otherAdjustments;
  const firstNonPositive = years.findIndex((y) => !(y.sva > 0));

  return {
    rate: k,
    baseNopat,
    preStrategyValue,
    years,
    totalSva: cumulative,
    pvCashFlows,
    pvResidual,
    corporateValue,
    equityValue,
    valuePerShare: v.shareCount > 0 ? equityValue / v.shareCount : NaN,
    valueGrowthDuration: firstNonPositive === -1 ? n : firstNonPositive,
  };
}

export type DriverId = "growth" | "margin" | "tax" | "fixed" | "working" | "reinvestment" | "duration" | "rate";

/** Value per share after nudging each of the seven drivers by a set step, holding the rest. */
export function driverImpacts(a: Assumptions): { id: DriverId; step: string; value: number }[] {
  const w = runDcf(a).wacc.wacc;
  const r = investmentRates(a);
  const n = a.forecastYears;
  const longer =
    a.highGrowthYears < n ? { highGrowthYears: a.highGrowthYears + 1 } : { highGrowthYears: n + 1, forecastYears: n + 1 };
  const cases: { id: DriverId; step: string; patch: Partial<Assumptions> }[] = [
    { id: "growth", step: "+1 pt", patch: { revenueGrowth: a.revenueGrowth + 0.01 } },
    { id: "margin", step: "+1 pt", patch: { targetMargin: a.targetMargin + 0.01 } },
    { id: "tax", step: "−1 pt", patch: { effectiveTaxRate: a.effectiveTaxRate - 0.01, marginalTaxRate: a.marginalTaxRate - 0.01 } },
    { id: "fixed", step: "−10%", patch: withInvestmentRates(a, r.fixed * 0.9, r.working) },
    { id: "working", step: "−10%", patch: withInvestmentRates(a, r.fixed, r.working * 0.9) },
    { id: "reinvestment", step: "−10%", patch: { salesToCapital: a.salesToCapital / 0.9 } },
    { id: "duration", step: "+1 yr", patch: longer },
    { id: "rate", step: "−1 pt", patch: { waccOverride: w - 0.01 } },
  ];
  return cases.map((c) => ({ id: c.id, step: c.step, value: valueOf({ ...a, ...c.patch }) }));
}
