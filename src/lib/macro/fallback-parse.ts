import type { Point } from "./series";

/** Keyless official sources used when FRED can't be reached. Parsers only, so they can be tested offline. */

const mdy = (s: string) => {
  const m = s.trim().replace(/"/g, "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};
const sortPts = (p: Point[]) => p.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

/** A CSV with a MM/DD/YYYY date in the first column; picks one column by header (case-insensitive). */
export function parseDatedCsv(csv: string, column: string): Point[] {
  const lines = csv.trim().split(/\r?\n/);
  const head = lines[0].split(",").map((h) => h.trim().replace(/"/g, "").toLowerCase());
  const col = head.indexOf(column.toLowerCase());
  if (col < 0) return [];
  const out: Point[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const d = mdy(cells[0] ?? "");
    const v = Number((cells[col] ?? "").replace(/"/g, ""));
    if (d && cells[col] && cells[col].trim() !== "" && Number.isFinite(v)) out.push({ d, v });
  }
  return sortPts(out);
}

/** NY Fed markets API: effective fed funds rate. */
export function parseEffr(j: unknown): Point[] {
  const rows = (j as { refRates?: { effectiveDate?: string; percentRate?: number }[] })?.refRates ?? [];
  return sortPts(rows.flatMap((r) => (r.effectiveDate && typeof r.percentRate === "number" ? [{ d: r.effectiveDate, v: r.percentRate }] : [])));
}

/** NY Fed markets API: overnight reverse repo accepted, converted to $ billions like FRED's RRPONTSYD. */
export function parseReverseRepo(j: unknown): Point[] {
  const ops = (j as { repo?: { operations?: { operationDate?: string; totalAmtAccepted?: number; term?: string }[] } })?.repo?.operations ?? [];
  const byDay = new Map<string, number>();
  for (const o of ops) {
    if (!o.operationDate || typeof o.totalAmtAccepted !== "number") continue;
    if (o.term && !/overnight/i.test(o.term)) continue;
    byDay.set(o.operationDate, (byDay.get(o.operationDate) ?? 0) + o.totalAmtAccepted / 1e9);
  }
  return sortPts([...byDay].map(([d, v]) => ({ d, v })));
}

/** Treasury Fiscal Data, Daily Treasury Statement: TGA closing balance in $ millions like FRED's WTREGEN. */
export function parseTga(j: unknown): Point[] {
  const rows = (j as { data?: { record_date?: string; account_type?: string; close_today_bal?: string; open_today_bal?: string }[] })?.data ?? [];
  return sortPts(
    rows.flatMap((r) => {
      if (!r.record_date || !/closing balance/i.test(r.account_type ?? "")) return [];
      const v = Number(r.open_today_bal && r.open_today_bal !== "null" ? r.open_today_bal : r.close_today_bal);
      return Number.isFinite(v) ? [{ d: r.record_date, v }] : [];
    }),
  );
}
