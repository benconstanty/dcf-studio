import { computeWacc } from "./engine";
import { annualBurn } from "./profile";
import type { Assumptions, BurnInputs, CompanyData } from "./types";

/**
 * For a company with almost no revenue, value is the cash it holds, less what it will spend
 * before it supports itself, plus the chance that the business works. New shares sold on the
 * way are priced at today's price, so a low share price costs existing holders more.
 */

/** The year in which the business, if it works, is mature. */
export const MATURE_YEAR = 10;

export const BURN_DEFAULTS = { yearsToBreakEven: 5, successChance: 0.5, matureMargin: 0.15 };

export interface BurnView {
  inputs: { annualBurn: number; yearsToBreakEven: number; successChance: number; matureMargin: number; matureRevenue: number | null };
  netCash: number;
  netCashPerShare: number;
  /** Months the cash lasts if spending falls in a straight line to zero at break-even. Null: it lasts. */
  runwayMonths: number | null;
  totalBurn: number;
  /** Cash still to be raised before break-even. */
  toRaise: number;
  newShares: number;
  /** New shares as a share of the enlarged company. */
  dilution: number;
  /** Revenue in year 10 at which value equals today's price. */
  requiredRevenue: number;
  /** Value per share at your mature revenue; null until you set one. */
  valuePerShare: number | null;
  discountRate: number;
}

export function burnView(c: CompanyData, a: Assumptions, price: number | null): BurnView | null {
  const o: BurnInputs = a.burn ?? {};
  const spend = o.annualBurn ?? annualBurn(c);
  if (spend == null || !(spend >= 0)) return null;
  const years = Math.max(1, Math.round(o.yearsToBreakEven ?? BURN_DEFAULTS.yearsToBreakEven));
  const chance = Math.min(1, Math.max(0, o.successChance ?? BURN_DEFAULTS.successChance));
  const margin = o.matureMargin ?? BURN_DEFAULTS.matureMargin;
  const matureRevenue = o.matureRevenue ?? null;
  const r = a.waccOverride ?? computeWacc(a).costOfEquity;
  const df = (t: number) => 1 / Math.pow(1 + r, t);

  const netCash = a.cash - a.debt - a.minorityInterest - (a.preferredStock ?? 0) + a.otherAdjustments;
  const cash = Math.max(0, a.cash);
  const shares = a.sharesOutstanding + Math.max(0, a.dilutiveShares ?? 0);

  // Spending falls in a straight line to zero over the years to break-even.
  let left = cash;
  let runwayMonths: number | null = null;
  let totalBurn = 0;
  let pvBurn = 0;
  let toRaise = 0;
  let pvRaise = 0;
  for (let t = 1; t <= years; t++) {
    const out = spend * (1 - (t - 1) / years);
    totalBurn += out;
    pvBurn += out * df(t - 0.5);
    if (runwayMonths == null && out > left) runwayMonths = (t - 1) * 12 + (left / out) * 12;
    const short = Math.max(0, out - left);
    left = Math.max(0, left - out);
    toRaise += short;
    pvRaise += short * df(t - 0.5);
  }

  // What each $1 of revenue in the mature year is worth today, if the business works.
  const g = a.terminalGrowth;
  const keep = a.terminalRoic > 0 ? 1 - Math.max(0, g / a.terminalRoic) : 1;
  const perDollar = r > g ? (margin * (1 - a.marginalTaxRate) * keep * df(MATURE_YEAR)) / (r - g) : NaN;

  const newShares = price && price > 0 ? toRaise / price : 0;
  const before = netCash - pvBurn;
  const requiredRevenue =
    price && price > 0 && chance > 0 && perDollar > 0 ? Math.max(0, price * shares - before) / (chance * perDollar) : NaN;
  let valuePerShare: number | null = null;
  if (matureRevenue != null && shares > 0 && Number.isFinite(perDollar)) {
    const owners = before + chance * matureRevenue * perDollar;
    // New holders pay today's price for shares worth something else; the difference falls on existing holders.
    valuePerShare = Math.max(0, price && price > 0 ? (owners + pvRaise) / (shares + pvRaise / price) : owners / shares);
  }

  return {
    inputs: { annualBurn: spend, yearsToBreakEven: years, successChance: chance, matureMargin: margin, matureRevenue },
    netCash,
    netCashPerShare: shares > 0 ? netCash / shares : NaN,
    runwayMonths,
    totalBurn,
    toRaise,
    newShares,
    dilution: newShares > 0 ? newShares / (shares + newShares) : 0,
    requiredRevenue,
    valuePerShare,
    discountRate: r,
  };
}
