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
  return new Map([...best].map(([k, v]) => [k, v.val]));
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

