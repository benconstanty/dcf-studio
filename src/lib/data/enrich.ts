import type { HistoricalYear } from "@/lib/dcf/types";
import type { Split } from "./shares";

/** Product of split ratios after a date: multiplies older share counts onto today's basis. */
export function splitFactorSince(splits: Split[], since: string | undefined): number {
  if (!since) return 1;
  return splits.filter((s) => s.date > since).reduce((f, s) => f * s.ratio, 1);
}

/**
 * Attach the split-adjusted closing price at each fiscal year end, and put diluted share counts
 * on the same basis: a count filed before a split is multiplied by it. Monthly bars are dated at the start of the month and close at its end, so
 * the right bar is the latest one dated at least 20 days before the period end.
 */
export function attachYearEndPrices(
  h: HistoricalYear[],
  closes: { date: string; close: number }[],
  splits: Split[] = [],
  /** Every event the prices are adjusted for: splits, and spin-offs Yahoo lists as splits. */
  priceEvents: Split[] = splits,
): HistoricalYear[] {
  return h.map((y) => {
    const cutoff = new Date(Date.parse(y.periodEnd) - 20 * 86400_000).toISOString().slice(0, 10);
    let px: number | null = null;
    for (const c of closes) if (c.date <= cutoff) px = c.close;
    // A bar more than ~45 days before the cutoff means the price history doesn't reach this year.
    const bar = closes.filter((c) => c.date <= cutoff).at(-1);
    if (bar && Date.parse(cutoff) - Date.parse(bar.date) > 45 * 86400_000) px = null;
    return {
      ...y,
      // Undo the spin-off part, so price times shares is what the company was worth then.
      priceAtEnd: px != null ? (px * splitFactorSince(priceEvents, y.periodEnd)) / splitFactorSince(splits, y.periodEnd) : null,
      dilutedShares: y.dilutedShares != null ? y.dilutedShares * splitFactorSince(splits, y.dilutedSharesFiled ?? h.at(-1)?.periodEnd) : y.dilutedShares,
    };
  });
}
