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
  return points.length ? { ...facts, [tax]: { ...facts[tax], [name]: { units: { [currency]: points } } } } : facts;
}

/** Marketing plus general and administrative costs, for companies that report the two on separate lines. */
export const SGA_SUM = "derived:SellingPlusGeneralAndAdministrative";
function withSga(facts: Facts, currency: string): Facts {
  const ga = unitPoints(facts, "us-gaap", "GeneralAndAdministrativeExpense", currency);
  if (!ga) return facts;
  const sm = unitPoints(facts, "us-gaap", "SellingAndMarketingExpense", currency) ?? unitPoints(facts, "us-gaap", "MarketingExpense", currency);
  const key = (p: FactPoint) => [p.start, p.end, p.form, p.filed].join("|");
  const other = new Map((sm ?? []).map((p) => [key(p), p.val]));
  // Without any marketing line, general and administrative is the whole of it.
  const points = sm ? ga.flatMap((p) => (other.has(key(p)) ? [{ ...p, val: p.val + other.get(key(p))! }] : [])) : ga;
  const [tax, name] = SGA_SUM.split(":");
  return points.length ? { ...facts, [tax]: { ...facts[tax], [name]: { units: { [currency]: points } } } } : facts;
}

/** Adds two tags fact by fact, matched on period and filing. */
function withSum(facts: Facts, name: string, a: string, b: string, currency: string): Facts {
  const x = unitPoints(facts, "us-gaap", a, currency);
  const y = unitPoints(facts, "us-gaap", b, currency);
  if (!x || !y) return facts;
  const key = (p: FactPoint) => [p.start, p.end, p.form, p.filed].join("|");
  const other = new Map(y.map((p) => [key(p), p.val]));
  const points = x.flatMap((p) => (other.has(key(p)) ? [{ ...p, val: p.val + other.get(key(p))! }] : []));
  const [tax, tag] = name.split(":");
  return points.length ? { ...facts, [tax]: { ...facts[tax], [tag]: { units: { [currency]: points } } } } : facts;
}
/** US plus foreign pre-tax income, for companies that give no total (McDonald's, Oracle). */
export const PRETAX_SUM = "derived:DomesticPlusForeignPretaxIncome";
/** Depreciation plus amortisation of intangibles, for companies that list them apart (AbbVie, Danaher). */
export const DA_SUM = "derived:DepreciationPlusAmortization";
export function withDerived(facts: Facts, currency: string): Facts {
  const f = withSga(withBankRevenue(facts, currency), currency);
  const p = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes";
  return withSum(withSum(f, PRETAX_SUM, `${p}Domestic`, `${p}Foreign`, currency), DA_SUM, "Depreciation", "AmortizationOfIntangibleAssets", currency);
}

/** The currency with the most facts under the revenue tags: some issuers add a US dollar translation. */
export function reportingCurrency(facts: Facts, tags: string[]): string {
  const n = new Map<string, number>();
  for (const tag of tags) {
    const [tax, name] = tag.includes(":") ? tag.split(":") : ["us-gaap", tag];
    for (const [unit, pts] of Object.entries(facts[tax]?.[name]?.units ?? {}))
      if (/^[A-Z]{3}$/.test(unit)) n.set(unit, (n.get(unit) ?? 0) + pts.length);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
}

/** Whether the latest annual report is a 20-F or 40-F. */
export function isForeignFiler(facts: Facts): boolean {
  const pts = Object.values(facts.dei?.EntityCommonStockSharesOutstanding?.units ?? {}).flat();
  const last = pts.filter((p) => p.form && ANNUAL_FORMS.has(p.form)).sort((a, b) => ((a.filed ?? "") < (b.filed ?? "") ? 1 : -1))[0];
  return !!last?.form && /^[24]0-F/.test(last.form);
}

/** Adds the facts a company filed under an earlier registration number. */
export function mergeFacts(now: Facts, before: Facts): Facts {
  const out: Facts = { ...before };
  for (const [tax, tags] of Object.entries(now)) {
    out[tax] = { ...before[tax] };
    for (const [tag, c] of Object.entries(tags)) {
      const units: Record<string, FactPoint[]> = { ...before[tax]?.[tag]?.units };
      for (const [u, pts] of Object.entries(c.units)) units[u] = [...(units[u] ?? []), ...pts];
      out[tax][tag] = { units };
    }
  }
  return out;
}

/** A 52/53-week year that ends in the first days of January belongs to the year before. */
export function fiscalYearOf(end: string): number {
  const y = Number(end.slice(0, 4));
  return end.slice(5, 7) === "01" && Number(end.slice(8, 10)) <= 7 ? y - 1 : y;
}

const gapDays = (a: string, b: string) => Math.abs(days(a, b));

/**
 * Yearly revenue under one definition. Filings label revenue in several ways (total, contracts
 * only, net of interest), and which labels they carry changes from year to year, so taking the
 * first label found each year can compare two different things. The label that covers the latest
 * year sets the definition; another fills a missing year only when the two agree where they overlap.
 *
 * `growth` compares each year with the year before as restated in the same filing, so a spin-off
 * doesn't look like a collapse in sales.
 */
export function consistentRevenue(facts: Facts, tags: string[], currency: string) {
  const series = tags.flatMap((tag) => {
    const [tax, name] = tag.includes(":") ? tag.split(":") : ["us-gaap", tag];
    const pts = unitPoints(facts, tax, name, currency);
    const s = pts ? annualSeries(pts, "duration") : null;
    return pts && s?.size ? [{ tag, pts, s }] : [];
  });
  const latest = series.flatMap((x) => [...x.s.keys()]).sort().at(-1);
  if (!latest) return { values: new Map<string, number>(), growth: new Map<string, number>() };

  const current = series.filter((x) => x.s.has(latest));
  const main = current[0];

  const values = new Map(main.s);
  const source = new Map([...main.s.keys()].map((end) => [end, main]));
  for (const x of series) {
    if (x === main) continue;
    const both = [...x.s.keys()].filter((end) => main.s.has(end));
    if (both.some((end) => Math.abs(x.s.get(end)! / main.s.get(end)! - 1) > 0.03)) continue;
    for (const [end, v] of x.s) {
      if (values.has(end)) continue;
      values.set(end, v);
      source.set(end, x);
    }
  }

  // Keep the unbroken run up to the latest year: growth across a missing year means nothing.
  const ends = [...values.keys()].sort();
  let from = ends.length - 1;
  while (from > 0 && gapDays(ends[from - 1], ends[from]) <= 400) from--;
  for (const end of ends.slice(0, from)) values.delete(end);

  const growth = new Map<string, number>();
  const kept = ends.slice(from);
  kept.slice(1).forEach((end, i) => {
    const prior = kept[i];
    const annual = source.get(end)!.pts.filter((p) => p.start && p.form && ANNUAL_FORMS.has(p.form) && days(p.start, p.end) >= 340 && days(p.start, p.end) <= 390);
    const filed = annual.filter((p) => p.end === end).sort((a, b) => ((a.filed ?? "") < (b.filed ?? "") ? 1 : -1));
    for (const p of filed) {
      const q = annual.find((x) => x.end === prior && x.filed === p.filed);
      if (q && q.val > 0) return growth.set(end, p.val / q.val - 1);
    }
  });
  return { values, growth };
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
/** Property companies often list borrowings by kind, with no total. */
const NOTES = ["NotesPayable", "SeniorNotes", "UnsecuredDebt"];
const CREDIT_LINES = ["LineOfCredit", "LongTermLineOfCredit"];
const DEBT_WITH_LEASES = ["LongTermDebtAndCapitalLeaseObligations", "LongTermDebtAndCapitalLeaseObligationsCurrent"];

/**
 * Total borrowings on one date, counting each dollar once. In the US taxonomy `LongTermDebt`
 * includes the current portion and `DebtCurrent` includes short-term borrowings, so neither can
 * simply be added to the narrower tags. Convertible notes count only when the general debt tags
 * are absent, because those already include them.
 */
export function totalDebtAt(read: Reader): number | null {
  const stated = read("DebtLongtermAndShorttermCombinedAmount");
  const noncurrent = firstOf(read, NONCURRENT_DEBT);
  const allLongTerm = read("LongTermDebt");
  const currentLtd = firstOf(read, CURRENT_LTD);
  const short0 = firstOf(read, SHORT_BORROWINGS);
  // Some issuers put the same current debt under both tags (IBM, ICE).
  const borrowings = short0 != null && currentLtd != null && Math.abs(short0 - currentLtd) <= 0.01 * currentLtd ? 0 : short0;
  const allCurrent = read("DebtCurrent");
  if (stated != null) {
    // Walmart's combined figure is long-term debt with its current portion, without other borrowings.
    const longTermOnly = noncurrent != null && borrowings != null && Math.abs(stated - noncurrent - (currentLtd ?? 0)) <= 0.005 * stated;
    return longTermOnly ? stated + borrowings : stated;
  }

  if (noncurrent == null && allLongTerm == null) {
    const convertible = add(firstOf(read, CONVERTIBLE_NONCURRENT), firstOf(read, CONVERTIBLE_CURRENT)) ?? firstOf(read, CONVERTIBLE_TOTAL);
    const current = Math.max(allCurrent ?? -Infinity, add(currentLtd, borrowings) ?? -Infinity);
    const byLabel = add(convertible, Number.isFinite(current) ? current : null);
    const byKind = add(firstOf(read, NOTES), read("LoansPayable"), read("SecuredDebt"), firstOf(read, CREDIT_LINES), borrowings);
    return byKind != null && byKind > (byLabel ?? 0) ? byKind : byLabel;
  }
  // Borrowings beyond the current portion of long-term debt.
  const short = borrowings ?? (allCurrent != null && currentLtd != null ? Math.max(0, allCurrent - currentLtd) : 0);
  if (noncurrent == null) return allLongTerm! + short;
  // `DebtCurrent` is the whole of current debt; commercial paper beside it may be counted as long term.
  const current = allCurrent != null ? Math.max(allCurrent, currentLtd ?? 0) : (currentLtd ?? 0) + (borrowings ?? 0);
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

/** Insurance claims owed to policyholders, which part of the investments is set aside to pay. */
const CLAIMS = [
  "LiabilityForFuturePolicyBenefitsAndUnpaidClaimsAndClaimsAdjustmentExpense",
  "LiabilityForClaimsAndClaimsAdjustmentExpense",
  "LiabilityForFuturePolicyBenefits",
];

/**
 * Cash plus short- and long-term investments, including non-marketable stakes. Investments that
 * back insurance claims (GE's old policies, a health insurer's reserves) aren't spare, so the
 * claims come off them first.
 */
export function cashAndInvestmentsAt(read: Reader): number | null {
  const cash = firstOf(read, ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "ifrs-full:CashAndCashEquivalents"]);
  const total = firstOf(read, ["ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"]);
  // Nvidia lists its bonds and its shares separately.
  const bonds = read("DebtSecuritiesCurrent");
  const shortTerm = total ?? (bonds != null ? add(bonds, read("EquitySecuritiesFvNi")) : null);
  const longTerm =
    read("LongTermInvestments") ??
    add(firstOf(read, ["MarketableSecuritiesNoncurrent", "AvailableForSaleSecuritiesDebtSecuritiesNoncurrent"]), read("OtherLongTermInvestments")) ??
    (total == null && bonds != null ? read("EquitySecuritiesWithoutReadilyDeterminableFairValueAmount") : null);
  const investments = add(shortTerm, longTerm);
  const claims = firstOf(read, CLAIMS);
  return add(cash, investments != null && claims != null ? Math.max(0, investments - claims) : investments);
}
