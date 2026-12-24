/**
 * Pure helpers for SEC XBRL "company facts" (no network), shared by the EDGAR adapter and tests.
 */
export interface FactPoint {
  start?: string;
  end: string;
  val: number;
  fy?: number;
  fp?: string;
  form?: string;
  filed?: string;
}
export type Facts = Record<string, Record<string, { units: Record<string, FactPoint[]> }>>;

export const ANNUAL_FORMS = new Set(["10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A", "10-KT"]);

export function days(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86400_000;
}

/** Pick the unit list for a concept: the reporting currency, or shares / per-share units. */
export function unitPoints(facts: Facts, taxonomy: string, tag: string, unit: string): FactPoint[] | null {
  const concept = facts[taxonomy]?.[tag];
  if (!concept) return null;
  if (unit === "shares") return concept.units.shares ?? null;
  if (unit.endsWith("/shares")) {
    const k = unit in concept.units ? unit : Object.keys(concept.units).find((u) => u.endsWith("/shares"));
    return k ? concept.units[k] : null;
  }
  return concept.units[unit] ?? concept.units.USD ?? Object.values(concept.units)[0] ?? null;
}

/** All points for the first tag that has any, across taxonomies. */
export function allPoints(facts: Facts, tags: string[], unit: string): FactPoint[][] {
  const out: FactPoint[][] = [];
  for (const tag of tags) {
    const [tax, name] = tag.includes(":") ? tag.split(":") : ["us-gaap", tag];
    const pts = unitPoints(facts, tax, name, unit);
    if (pts?.length) out.push(pts);
  }
  return out;
}

/**
 * Trailing-twelve-month value of a flow: the last annual figure plus the latest year-to-date
 * figure from a 10-Q, minus the same year-to-date period a year earlier.
 * Returns null when no 10-Q since the annual report has the tag.
 */
export function ttmFlow(points: FactPoint[], fyEnd: string, fyValue: number | null, asOf: string): number | null {
  if (fyValue == null) return null;
  const fyEndMs = Date.parse(fyEnd);
  const ytd = points.filter(
    (p) =>
      p.start &&
      p.end === asOf &&
      p.form?.startsWith("10-Q") &&
      Math.abs((Date.parse(p.start) - fyEndMs) / 86400_000 - 1) <= 7,
  );
  if (!ytd.length) return null;
  const cur = ytd.sort((a, b) => ((a.filed ?? "") < (b.filed ?? "") ? 1 : -1))[0];
  const len = days(cur.start!, cur.end);
  const priorEnd = Date.parse(cur.end) - 365 * 86400_000;
  const prior = points
    .filter((p) => p.start && Math.abs(days(p.start, p.end) - len) <= 8 && Math.abs((Date.parse(p.end) - priorEnd) / 86400_000) <= 8)
    .sort((a, b) => ((a.filed ?? "") < (b.filed ?? "") ? 1 : -1))[0];
  if (!prior) return null;
  return fyValue + cur.val - prior.val;
}

/** Latest 10-Q quarter end after the annual report, read from the revenue (or net income) tags. */
export function latestQuarterEnd(points: FactPoint[][], fyEnd: string): string | null {
  let best: string | null = null;
  for (const pts of points)
    for (const p of pts) if (p.form?.startsWith("10-Q") && p.end > fyEnd && (!best || p.end > best)) best = p.end;
  return best;
}

/** Value of an instant concept at a given date, latest filing first. */
export function instantAt(points: FactPoint[][], end: string): number | null {
  for (const pts of points) {
    const hit = pts.filter((p) => p.end === end && !p.start).sort((a, b) => ((a.filed ?? "") < (b.filed ?? "") ? 1 : -1))[0];
    if (hit) return hit.val;
  }
  return null;
}

/** Annual values keyed by period-end date. Duration facts must span ~a year; latest filing wins. */
export function annualSeries(points: FactPoint[], kind: "duration" | "instant"): Map<string, number> {
  return new Map([...annualFacts(points, kind)].map(([k, v]) => [k, v.val]));
}

/** The same, keeping each fact, so callers can see when it was filed. */
export function annualFacts(points: FactPoint[], kind: "duration" | "instant"): Map<string, FactPoint> {
  const best = new Map<string, FactPoint>();
  for (const p of points) {
    if (!p.form || !ANNUAL_FORMS.has(p.form)) continue;
    if (kind === "duration") {
      if (!p.start) continue;
      const d = days(p.start, p.end);
      if (d < 340 || d > 390) continue;
    }
    const prev = best.get(p.end);
    if (!prev || (p.filed ?? "") > (prev.filed ?? "")) best.set(p.end, p);
  }
  return best;
}

/** First tag (in priority order) with data for a given period end. Merges across tags so renamed concepts still fill gaps. */
export function pick(
  facts: Facts,
  tags: string[],
  kind: "duration" | "instant",
  currency: string,
): Map<string, number> {
  const merged = new Map<string, number>();
  for (const tag of tags) {
    const [tax, name] = tag.includes(":") ? tag.split(":") : ["us-gaap", tag];
    const pts = unitPoints(facts, tax, name, currency);
    if (!pts) continue;
    for (const [end, v] of annualSeries(pts, kind)) if (!merged.has(end)) merged.set(end, v);
  }
  return merged;
}

/**
 * Banks often report no total-revenue tag, only net interest income and noninterest income. Adds
 * their sum as a concept of its own, matched period by period within each filing.
 */
export const BANK_REVENUE = "derived:NetInterestPlusNoninterestIncome";
export function withBankRevenue(facts: Facts, currency: string): Facts {
  const nii = unitPoints(facts, "us-gaap", "InterestIncomeExpenseNet", currency);
  const non = unitPoints(facts, "us-gaap", "NoninterestIncome", currency);
  if (!nii || !non) return facts;
  const key = (p: FactPoint) => [p.start, p.end, p.form, p.filed].join("|");
  const other = new Map(non.map((p) => [key(p), p.val]));
  const points = nii.flatMap((p) => (other.has(key(p)) ? [{ ...p, val: p.val + other.get(key(p))! }] : []));
  const [tax, name] = BANK_REVENUE.split(":");
  return points.length ? { ...facts, [tax]: { [name]: { units: { [currency]: points } } } } : facts;
}

/** Reads a tag on one balance-sheet date. */
export type Reader = (tag: string) => number | null;

const firstOf = (read: Reader, tags: string[]) => {
  for (const t of tags) {
    const v = read(t);
    if (v != null) return v;
  }
  return null;
};
const add = (...xs: (number | null)[]) => (xs.every((x) => x == null) ? null : xs.reduce<number>((a, x) => a + (x ?? 0), 0));

const NONCURRENT_DEBT = ["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations", "ifrs-full:NoncurrentPortionOfNoncurrentBorrowings"];
const CURRENT_LTD = ["LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent", "ifrs-full:CurrentPortionOfNoncurrentBorrowings"];
const SHORT_BORROWINGS = ["ShortTermBorrowings", "CommercialPaper", "ifrs-full:ShorttermBorrowings"];
const CONVERTIBLE_NONCURRENT = ["ConvertibleNotesPayableNoncurrent", "ConvertibleLongTermNotesPayable", "ConvertibleDebtNoncurrent"];
const CONVERTIBLE_CURRENT = ["ConvertibleNotesPayableCurrent", "ConvertibleDebtCurrent"];
const CONVERTIBLE_TOTAL = ["ConvertibleNotesPayable", "ConvertibleDebt"];
const DEBT_WITH_LEASES = ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent"];

/**
 * Total borrowings on one date, counting each dollar once. In the US taxonomy `LongTermDebt`
 * includes the current portion and `DebtCurrent` includes short-term borrowings, so neither can
 * simply be added to the narrower tags. Convertible notes count only when the general debt tags
 * are absent, because those already include them.
 */
export function totalDebtAt(read: Reader): number | null {
  const noncurrent = firstOf(read, NONCURRENT_DEBT);
  const allLongTerm = read("LongTermDebt");
  const currentLtd = firstOf(read, CURRENT_LTD);
  const borrowings = firstOf(read, SHORT_BORROWINGS);
  const allCurrent = read("DebtCurrent");

  if (noncurrent == null && allLongTerm == null) {
    const convertible = add(firstOf(read, CONVERTIBLE_NONCURRENT), firstOf(read, CONVERTIBLE_CURRENT)) ?? firstOf(read, CONVERTIBLE_TOTAL);
    const current = Math.max(allCurrent ?? -Infinity, add(currentLtd, borrowings) ?? -Infinity);
    return add(convertible, Number.isFinite(current) ? current : null);
  }
  // Borrowings beyond the current portion of long-term debt.
  const short = borrowings ?? (allCurrent != null && currentLtd != null ? Math.max(0, allCurrent - currentLtd) : 0);
  if (noncurrent == null) return allLongTerm! + short;
  const current = Math.max(allCurrent ?? 0, (currentLtd ?? 0) + (borrowings ?? 0));
  const total = noncurrent + current;
  // Notes on a line of their own can sit outside the balance-sheet tags but inside `LongTermDebt`.
  return allLongTerm != null && allLongTerm + short > total * 1.05 ? allLongTerm + short : total;
}

/**
 * Lease liabilities that are financing: every lease under IFRS, finance leases only under US GAAP.
 * US operating lease rent is already an expense in operating income, so its liability isn't debt here.
 */
export function financingLeasesAt(read: Reader): number | null {
  const ifrs = read("ifrs-full:LeaseLiabilities") ?? add(read("ifrs-full:NoncurrentLeaseLiabilities"), read("ifrs-full:CurrentLeaseLiabilities"));
  if (ifrs != null) return ifrs;
  if (read("LongTermDebtNoncurrent") == null && firstOf(read, DEBT_WITH_LEASES) != null) return null; // already in debt
  return read("FinanceLeaseLiability") ?? add(read("FinanceLeaseLiabilityNoncurrent"), read("FinanceLeaseLiabilityCurrent"));
}

export const operatingLeasesAt = (read: Reader) =>
  read("OperatingLeaseLiability") ?? add(read("OperatingLeaseLiabilityNoncurrent"), read("OperatingLeaseLiabilityCurrent"));

/** Cash plus short- and long-term investments, including non-marketable stakes. */
export function cashAndInvestmentsAt(read: Reader): number | null {
  const cash = firstOf(read, ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "ifrs-full:CashAndCashEquivalents"]);
  const shortTerm = firstOf(read, ["ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"]);
  const longTerm =
    read("LongTermInvestments") ??
    add(firstOf(read, ["MarketableSecuritiesNoncurrent", "AvailableForSaleSecuritiesDebtSecuritiesNoncurrent"]), read("OtherLongTermInvestments"));
  return add(cash, shortTerm, longTerm);
}
