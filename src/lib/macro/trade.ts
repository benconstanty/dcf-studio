import { historicalMultiples, stats } from "@/lib/dcf/quality";
import type { HistoricalYear } from "@/lib/dcf/types";
import { sectorEtf, type MacroSnapshot } from "./regime";
import type { TimingData } from "./timing";

/** The Druckenmiller layer on top of the valuation: 18 months out, the setup, the size and the exit. */

export interface ForwardView {
  eps: number;
  pe: number;
  /** Price the market would pay in 18 months at that multiple. */
  target: number;
  /** That price discounted back at the cost of equity. */
  presentValue: number;
  /** Annualised return from today's price to the target. */
  annualReturn: number | null;
}

/**
 * The multiple to expect in 18 months: the stock's own median year-end P/E. Today's price over
 * next year's earnings would only hand back today's price, so it is the fallback, and labelled.
 */
export function defaultForwardPe(h: HistoricalYear[], eps: number | null, price: number | null): { pe: number; basis: "history" | "today" | "none" } {
  const own = stats(historicalMultiples(h).map((m) => m.pe));
  if (own && own.n >= 3) return { pe: Math.min(60, Math.max(5, own.median)), basis: "history" };
  if (eps && eps > 0 && price) return { pe: Math.min(80, Math.max(5, price / eps)), basis: "today" };
  return { pe: 20, basis: "none" };
}

export function forwardView(eps: number, pe: number, price: number | null, costOfEquity: number, months = 18): ForwardView | null {
  if (!(eps > 0) || !(pe > 0)) return null;
  const years = months / 12;
  const target = eps * pe;
  return {
    eps,
    pe,
    target,
    presentValue: target / (1 + costOfEquity) ** years,
    annualReturn: price && price > 0 ? (target / price) ** (1 / years) - 1 : null,
  };
}

export interface SetupCheck {
  id: string;
  label: string;
  ok: boolean | null; // null = no data
  detail: string;
}

/** Five yes/no checks he'd want lined up before sizing up. */
export function setupChecks(m: MacroSnapshot | null, t: TimingData | null, sector?: string | null): SetupCheck[] {
  const etf = sectorEtf(sector);
  const r = m?.regime;
  const rank = etf && m ? m.sectors.findIndex((s) => s.symbol === etf) : -1;
  return [
    {
      id: "liquidity",
      label: "Liquidity is easing",
      ok: r ? (r.liquidity.votes ? r.liquidity.label === "Easing" : null) : null,
      detail: r ? `${r.liquidity.label}, ${r.liquidity.score >= 0 ? "+" : "−"}${Math.abs(r.liquidity.score)} of ${r.liquidity.votes} votes` : "No macro data",
    },
    {
      id: "sector",
      label: "The sector is leading or favoured",
      ok: !etf || !m ? null : (r?.favoured.includes(etf) ?? false) || (rank >= 0 && rank < Math.ceil(m.sectors.length / 3)),
      detail: !etf ? "No sector ETF" : rank >= 0 && m ? `${etf} ranks ${rank + 1} of ${m.sectors.length} on relative strength` : "No sector data",
    },
    {
      id: "trend",
      label: "Price is in an uptrend",
      ok: t?.trend ? t.trend.verdict === "Uptrend" : null,
      detail: t?.trend ? t.trend.verdict : "No price history",
    },
    {
      id: "rs",
      label: "The stock beats the market",
      ok: t?.vsMarket?.verdict ? t.vsMarket.verdict === "Leading" : null,
      detail: t?.vsMarket?.verdict ?? "No data",
    },
    {
      id: "revisions",
      label: "Estimates are rising",
      ok: t?.revisions?.verdict ? t.revisions.verdict === "Rising" : null,
      detail: t?.revisions?.verdict ? `${t.revisions.verdict} over 90 days` : "No consensus estimates",
    },
  ];
}

const BASE_SIZE = [0, 0.01, 0.025, 0.05, 0.1, 0.15];

/**
 * A starting position size, as a share of the portfolio. Conviction sets the base, volatility scales it
 * toward a 30% annual-volatility norm, and the setup checks nudge it up or down. A suggestion, not advice.
 */
export function suggestSize(conviction: number, vol: number | null, checks: SetupCheck[]): { size: number; base: number; volScale: number; setupScale: number } {
  const c = Math.min(5, Math.max(1, Math.round(conviction)));
  const base = BASE_SIZE[c];
  const volScale = vol && vol > 0 ? Math.min(1.5, Math.max(0.5, 0.3 / vol)) : 1;
  const known = checks.filter((k) => k.ok != null);
  const passed = known.filter((k) => k.ok).length;
  const setupScale = known.length ? 0.75 + 0.5 * (passed / known.length) : 1;
  const size = Math.round(base * volScale * setupScale * 200) / 200; // nearest 0.5%
  return { size, base, volScale, setupScale };
}

/** Annualised volatility of daily log returns. */
export function annualVol(values: number[], days = 126): number | null {
  const v = values.slice(-(days + 1));
  if (v.length < 30) return null;
  const r = v.slice(1).map((x, i) => Math.log(x / v[i]));
  const mean = r.reduce((a, x) => a + x, 0) / r.length;
  const varr = r.reduce((a, x) => a + (x - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(varr * 252);
}
