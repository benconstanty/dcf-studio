/**
 * Share counts lag stock splits: SEC cover pages only update with the next filing, and Yahoo's
 * shares figure can trail the split by days. A DCF divides equity value by shares, so a stale
 * count after an 8-for-1 split makes value per share 8x too high against a split-adjusted price.
 * These helpers put every share count on today's (post-split) basis.
 */

export interface Split {
  /** ISO date the split took effect (ex-date). */
  date: string;
  /** New shares per old share: 8 for 8-for-1, 0.1 for a 1-for-10 reverse split. */
  ratio: number;
}

export interface ShareCount {
  date: string;
  shares: number;
}

/** Whether a ratio looks like a stock split: a whole number, one over a whole number, or a small fraction. */
const plainRatio = (r: number) =>
  [1, 2, 3, 4].some((q) => [r * q, q / r].some((n) => Math.round(n) >= 1 && Math.abs(n / Math.round(n) - 1) < 0.001));

/**
 * Yahoo lists spin-offs as splits, because both adjust the old prices: Comcast's 1067:1000 in
 * January 2026 is Versant leaving, and no share was added. Keeps the real splits only. An odd ratio
 * is checked against the share counts filed on either side; Honeywell's 1907:2000 is a 1-for-2
 * reverse split and a spin-off on the same day.
 */
export function realSplits(events: Split[], counts: ShareCount[]): Split[] {
  const sorted = [...counts].filter((c) => c.shares > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  const near = (c: ShareCount | undefined, date: string) => (c && Math.abs(Date.parse(c.date) - Date.parse(date)) < 200 * 86400_000 ? c.shares : null);
  return events
    .map((e) => {
      if (plainRatio(e.ratio)) return e;
      const before = near(sorted.findLast((c) => c.date < e.date), e.date);
      const after = near(sorted.find((c) => c.date >= e.date), e.date);
      if (!before || !after) return { ...e, ratio: e.ratio > 1 ? 1 : e.ratio };
      const seen = after / before;
      const options = [1, e.ratio];
      if (seen > 1.4 || seen < 0.7) options.push(seen > 1 ? Math.round(seen) : 1 / Math.round(1 / seen));
      return { ...e, ratio: options.reduce((a, b) => (off(b, seen) < off(a, seen) ? b : a)) };
    })
    .filter((e) => e.ratio !== 1);
}

/** Product of every split ratio after `asOf` (exclusive). 1 when nothing happened since. */
export function splitFactorSince(splits: Split[], asOf: string): number {
  return splits.filter((s) => s.date > asOf && s.ratio > 0 && Number.isFinite(s.ratio)).reduce((f, s) => f * s.ratio, 1);
}

/**
 * Yahoo's `sharesOutstanding` covers only the listed class (5.9B of Alphabet's 12.2B shares). Its
 * implied count covers every class, plus partnership units that convert into stock.
 */
export function allClassShares(listed: number | null, implied: number | null): number | null {
  if (!implied || !(implied > 0)) return listed;
  return !listed || implied > listed ? implied : listed;
}

const off = (a: number, b: number) => Math.abs(Math.log(a / b));
/** Within 25%: share counts move with buybacks and issuance, never by a split ratio. */
const CLOSE = Math.log(1.25);

export interface SharesInput {
  /** Yahoo's shares outstanding. No as-of date, can trail a split. */
  yahooShares: number | null;
  /** SEC cover-page shares and the date they were counted. */
  secShares: number | null;
  secAsOf: string | null;
  /** Yahoo market cap and price, a third view of the share count. */
  marketCap: number | null;
  price: number | null;
  splits: Split[];
  /** Today, ISO date. Splits in the last year are the ones a data feed may not have caught up with. */
  today: string;
}

export interface SharesResult {
  shares: number | null;
  source: "yahoo" | "sec" | "none";
  /** Set when the count was adjusted for a split, for the warning shown to the user. */
  adjustedFrom: number | null;
  split: Split | null;
}

/**
 * Pick the share count on today's basis.
 * 1. SEC shares are dated, so they are adjusted exactly for every split after their date.
 * 2. Yahoo's count is undated. If it disagrees with the split-adjusted SEC count (or with market
 *    cap / price) by about the size of a recent split, and applying that split brings it back in
 *    line, Yahoo hasn't caught up yet and the split is applied.
 */
export function reconcileShares(i: SharesInput): SharesResult {
  const yearAgo = new Date(Date.parse(i.today) - 365 * 86400_000).toISOString().slice(0, 10);
  // A ratio smaller than the usual drift in share counts can't be told apart from it.
  const recent = i.splits.filter((s) => s.date > yearAgo && s.date <= i.today && s.ratio > 0 && off(s.ratio, 1) >= CLOSE);
  const latest = recent.at(-1) ?? null;

  // Comcast's last cover-page count in the SEC data is from 2009.
  const stale = i.secAsOf != null && Date.parse(i.today) - Date.parse(i.secAsOf) > 400 * 86400_000;
  const secAdj = !stale && i.secShares && i.secShares > 0 ? i.secShares * (i.secAsOf ? splitFactorSince(i.splits, i.secAsOf) : 1) : null;
  const implied = i.marketCap && i.price && i.marketCap > 0 && i.price > 0 ? i.marketCap / i.price : null;
  const y = i.yahooShares && i.yahooShares > 0 ? i.yahooShares : null;

  if (y) {
    if (recent.length) {
      const recentFactor = recent.reduce((f, s) => f * s.ratio, 1);
      // Try the most recent split alone, then all splits in the last year.
      for (const factor of [latest!.ratio, recentFactor]) {
        const fixed = y * factor;
        for (const ref of [secAdj, implied]) {
          if (ref && off(fixed, ref) < CLOSE && off(fixed, ref) < off(y, ref)) {
            return { shares: fixed, source: "yahoo", adjustedFrom: y, split: latest };
          }
        }
      }
    }
    return { shares: y, source: "yahoo", adjustedFrom: null, split: null };
  }
  if (secAdj) {
    const adjusted = secAdj !== i.secShares;
    return { shares: secAdj, source: "sec", adjustedFrom: adjusted ? i.secShares : null, split: adjusted ? latest : null };
  }
  return { shares: null, source: "none", adjustedFrom: null, split: null };
}

/** "8-for-1" or "1-for-10". */
export function splitLabel(s: Split): string {
  if (s.ratio >= 1) return `${+s.ratio.toFixed(2)}-for-1`;
  return `1-for-${+(1 / s.ratio).toFixed(2)}`;
}

const RATIOS = [1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 20, 25, 30, 40, 50, 100, 200];
/**
 * Ordinary shares per depositary share: 8 for Alibaba, 5 for TSMC, 1 when the ordinary shares
 * trade. Statements count ordinary shares while Yahoo counts the shares that trade.
 */
export function depositaryRatio(foreign: boolean, ordinary: number | null, traded: number | null): number {
  if (!foreign || !ordinary || !traded || !(ordinary > 0) || !(traded > 0)) return 1;
  const r = ordinary / traded;
  if (r <= 1.4 && r >= 0.7) return 1;
  // The two counts are taken months apart, so settle on the nearest ratio in use.
  const nearest = (x: number) => RATIOS.reduce((a, b) => (off(b, x) < off(a, x) ? b : a));
  return r > 1 ? nearest(r) : 1 / nearest(1 / r);
}
