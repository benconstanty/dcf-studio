import { runDcf } from "@/lib/dcf/engine";
import type { Assumptions } from "@/lib/dcf/types";

/** Shift every rate input by the same amount: risk-free rate, cost of debt and a typed-in WACC. */
export function shiftRates(a: Assumptions, delta: number): Assumptions {
  return {
    ...a,
    riskFreeRate: a.riskFreeRate + delta,
    preTaxCostOfDebt: Math.max(0, a.preTaxCostOfDebt + delta),
    waccOverride: a.waccOverride == null ? null : a.waccOverride + delta,
  };
}

export interface RateSensitivity {
  rows: { shift: number; value: number; change: number }[];
  /** Percent change in value per share for a 1-point move in rates, averaged over up and down (positive = falls when rates rise). */
  duration: number | null;
  terminalShare: number;
}

/** Value per share if rates move by each shift, with terminal growth held where it is. */
export function rateSensitivity(a: Assumptions, shifts = [-0.01, -0.005, 0, 0.005, 0.01]): RateSensitivity {
  const base = runDcf(a);
  const v0 = base.valuePerShare;
  const rows = shifts.map((s) => {
    const value = s === 0 ? v0 : runDcf(shiftRates(a, s)).valuePerShare;
    return { shift: s, value, change: v0 > 0 ? value / v0 - 1 : NaN };
  });
  const up = rows.find((r) => r.shift === 0.01)?.value;
  const dn = rows.find((r) => r.shift === -0.01)?.value;
  const duration = v0 > 0 && up != null && dn != null && Number.isFinite(up) && Number.isFinite(dn) ? (dn - up) / (2 * v0) : null;
  return { rows, duration, terminalShare: base.terminalShare };
}
