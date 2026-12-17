/** A dated observation, oldest first in every series. Dates are YYYY-MM-DD. */
export interface Point {
  d: string;
  v: number;
}

/** Parse FRED's keyless CSV download (observation_date,SERIES). Missing values come as "." or blank. */
export function parseFredCsv(csv: string): Point[] {
  const out: Point[] = [];
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const [d, raw] = line.split(",");
    const v = Number(raw);
    if (!d || raw === undefined || raw.trim() === "" || raw.trim() === "." || !Number.isFinite(v)) continue;
    out.push({ d: d.trim(), v });
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}

const DAY = 86400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const shiftDate = (d: string, days: number) => new Date(toMs(d) + days * DAY).toISOString().slice(0, 10);

/** The last observation on or before a date, or null when the series starts later. */
export function valueAt(s: Point[], d: string): number | null {
  let lo = 0;
  let hi = s.length - 1;
  let hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid].d <= d) {
      hit = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return hit < 0 ? null : s[hit].v;
}

export const latest = (s: Point[]): Point | null => (s.length ? s[s.length - 1] : null);

/** Change in level from `days` before the latest observation to the latest. */
export function changeOver(s: Point[], days: number): number | null {
  const last = latest(s);
  if (!last) return null;
  const prior = valueAt(s, shiftDate(last.d, -days));
  return prior == null ? null : last.v - prior;
}

/** Percent change (decimal) over `days`. */
export function pctChangeOver(s: Point[], days: number): number | null {
  const last = latest(s);
  if (!last) return null;
  const prior = valueAt(s, shiftDate(last.d, -days));
  return prior == null || prior === 0 ? null : last.v / prior - 1;
}

/** Year-over-year percent change series (decimal), from a level series. */
export function yoy(s: Point[]): Point[] {
  return s.flatMap((p) => {
    const prior = valueAt(s, shiftDate(p.d, -365));
    if (prior == null || prior === 0) return [];
    return [{ d: p.d, v: p.v / prior - 1 }];
  });
}

/** f(a, b) on a's dates, using b's last value on or before each date. */
export function combine(a: Point[], b: Point[], f: (x: number, y: number) => number): Point[] {
  return a.flatMap((p) => {
    const y = valueAt(b, p.d);
    return y == null ? [] : [{ d: p.d, v: f(p.v, y) }];
  });
}

/** Keep the last observation of each ISO week, for compact sparklines. */
export function weekly(s: Point[]): Point[] {
  const out: Point[] = [];
  let key = "";
  for (const p of s) {
    const ms = toMs(p.d);
    const k = String(Math.floor((ms / DAY + 3) / 7)); // weeks since a Monday epoch
    if (k === key) out[out.length - 1] = p;
    else {
      out.push(p);
      key = k;
    }
  }
  return out;
}

/** Observations from `days` before the latest onward. */
export function tail(s: Point[], days: number): Point[] {
  const last = latest(s);
  if (!last) return [];
  const from = shiftDate(last.d, -days);
  return s.filter((p) => p.d >= from);
}

/** Simple moving average of the last n values, or null when there are fewer. */
export function sma(values: number[], n: number): number | null {
  if (values.length < n) return null;
  let sum = 0;
  for (let i = values.length - n; i < values.length; i++) sum += values[i];
  return sum / n;
}
