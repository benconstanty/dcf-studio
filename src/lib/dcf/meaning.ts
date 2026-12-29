import { burnView, type BurnView } from "./burn";
import { runDcf } from "./engine";
import { isBurning } from "./profile";
import type { Assumptions, CompanyData, Valuation } from "./types";

export interface Verdict {
  /** The number to show and compare with the price; null when there isn't a meaningful one. */
  value: number | null;
  /** Why there is no value, in a sentence. Null when there is one. */
  reason: string | null;
  source: "dcf" | "burn";
  burn: BurnView | null;
}

/**
 * Whether the model's answer can be read as a value per share. A forecast that never turns a
 * profit, or a total below zero, is a sign the inputs are missing something, not a price target.
 */
export function assess(c: CompanyData, a: Assumptions, price: number | null, v: Valuation = runDcf(a)): Verdict {
  const burn = a.approach !== "equity" && (isBurning(c) || a.burn) ? burnView(c, a, price) : null;
  // A target margin above zero is your own view that the business works, so the main model can use it.
  if (a.targetMargin > 0 && v.valuePerShare > 0) return { value: v.valuePerShare, reason: null, source: "dcf", burn };
  if (burn?.valuePerShare != null) return { value: burn.valuePerShare, reason: null, source: "burn", burn };
  const reason = burn
    ? "It spends far more than it earns, so its past says nothing about its value. See Cash and burn on the Model tab."
    : a.targetMargin <= 0
      ? "The model never reaches a profit. Set the target margin you think it can earn at scale."
      : Number.isFinite(v.valuePerShare)
        ? "On these assumptions the business is worth less than what it owes. Check the margins, growth and debt."
        : "Terminal growth is at or above the discount rate, so there is no finite value.";
  return { value: null, reason, source: burn ? "burn" : "dcf", burn };
}

/** Prices compare with values only in the same currency. A price you typed is taken to be in the reporting currency. */
export function comparablePrice(c: CompanyData, price: number | null, typed = false): number | null {
  return !typed && c.priceCurrency && c.priceCurrency !== c.currency ? null : price;
}
