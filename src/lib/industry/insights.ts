import { big, mult, pct, signedPct } from "@/lib/format";
import { chainCagr, shareShifts, type AnnualAgg, type CompanyFin, type QuarterAgg } from "./frames";
import { T_CUTOFF, marketTotals, type MarketData, type MarketTotals, type Sensitivity } from "./market";
import { capitalCycle, impliedGrowth, outlookFrom, profitPool, type CapitalCycle, type Implied, type Outlook, type ProfitRow } from "./outlook";
import { waccFor, type IndustryDef } from "./universe";

/** Everything the page concludes from the data: the health score, the findings, and what would change them. */

export interface Financials {
  id: string;
  asOf: string;
  annual: AnnualAgg[];
  quarterly: QuarterAgg[];
  companies: CompanyFin[];
  /** Companies matched to an SEC filer, out of those asked for. */
  matched: number;
  asked: number;
  missing: string[];
}
export interface DriverReading {
  id: string;
  label: string;
  as: "yoy" | "pct" | "level";
  good: 1 | 0 | -1;
  latest: number;
  asOf: string;
  /** The reading's change over about three months. */
  change3m: number | null;
  /** +1 helping, −1 hurting, 0 flat or neutral. */
  vote: 1 | 0 | -1;
  series: { d: string; v: number }[];
}
export interface MacroDrivers {
  id: string;
  drivers: DriverReading[];
  missing: string[];
}

export type Tone = "good" | "bad" | "watch";
export interface Insight {
  id: string;
  tone: Tone;
  area: "Growth" | "Profitability" | "Capital" | "Estimates" | "Money flow" | "Valuation" | "Macro" | "Structure";
  title: string;
  evidence: string;
  soWhat: string;
  weight: number;
}
export interface ScorePart {
  label: string;
  value: string;
  score: number | null;
  how: string;
}
export interface Pillar {
  id: "growth" | "profit" | "capital" | "estimates" | "trend";
  label: string;
  weight: number;
  score: number | null;
  parts: ScorePart[];
}
export interface Health {
  score: number | null;
  label: "Healthy" | "Mixed" | "Stressed" | null;
  /** Whether growth, margins and estimates are getting better or worse. */
  direction: "Improving" | "Steady" | "Weakening" | null;
  pillars: Pillar[];
  /** Share of the full weighting that had data. */
  coverage: number;
}

const clamp = (x: number) => Math.min(100, Math.max(0, x));
/** 0 at lo, 100 at hi; lo may exceed hi when lower is better. */
export const scale = (x: number | null | undefined, lo: number, hi: number) => (x == null || !Number.isFinite(x) ? null : clamp(((x - lo) / (hi - lo)) * 100));
const mean = (xs: (number | null)[]) => {
  const r = xs.filter((x): x is number => x != null);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
};
const pp = (x: number | null | undefined, digits = 1) => (x == null || !Number.isFinite(x) ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(digits)} pts`);

export interface Analysis {
  totals: MarketTotals | null;
  latestQ: QuarterAgg | null;
  accel: number | null;
  /** True once a completed quarter exists to compare against. */
  cagr: { y1: number | null; y3: number | null; y5: number | null; y9: number | null; span: number };
  marginAvg: number | null;
  marginNow: number | null;
  marginChange: number | null;
  pool: ProfitRow[];
  poolRoic: number | null;
  wacc: number;
  cycle: CapitalCycle | null;
  outlook: Outlook | null;
  implied: Implied | null;
  shifts: ReturnType<typeof shareShifts> | null;
  shiftYears: [string, string] | null;
  ttmRevenue: number | null;
  health: Health;
  insights: Insight[];
  watch: string[];
}

export function analyse(def: IndustryDef, market: MarketData | null, fin: Financials | null, macro: MacroDrivers | null): Analysis {
  const annual = fin?.annual ?? [];
  const q = fin?.quarterly ?? [];
  const latestQ = q.at(-1) ?? null;
  const accel = q.length >= 3 ? q[q.length - 1].growth! - q[q.length - 3].growth! : null;
  const margin = (y: AnnualAgg) => (def.financial ? y.netMargin : y.opMargin);
  const pastMargins = annual.map(margin).filter((x): x is number => x != null);
  const marginAvg = pastMargins.length >= 4 ? mean(pastMargins) : null;
  const marginNow = latestQ?.opMargin ?? pastMargins.at(-1) ?? null;
  const marginChange = latestQ?.opMargin != null && latestQ.opMarginYearAgo != null ? latestQ.opMargin - latestQ.opMarginYearAgo : null;
  const totals = market?.companies.length ? marketTotals(market.companies) : null;
  const byCik = new Map((fin?.companies ?? []).map((c) => [c.cik, c]));
  const rows = market?.companies ?? [];
  const wacc = waccFor(def);
  const pool = def.financial ? [] : profitPool(rows, byCik, wacc).sort((a, b) => b.economicProfit - a.economicProfit);
  const poolCap = pool.reduce((s, r) => s + r.capital, 0);
  const poolRoic = pool.length >= 4 && poolCap > 0 ? pool.reduce((s, r) => s + r.nopat, 0) / poolCap : null;
  const cycle = def.financial ? null : capitalCycle(annual);
  const span = Math.min(9, annual.filter((y) => y.growth != null).length);
  const cagr = { y1: annual.at(-1)?.growth ?? null, y3: chainCagr(annual, 3), y5: chainCagr(annual, 5), y9: span > 5 ? chainCagr(annual, span) : null, span };
  const ttm = (fin?.companies ?? []).reduce((s, c) => s + Math.max(0, c.ttmRevenue ?? 0), 0);
  const outlook = ttm
    ? outlookFrom({ consensus: totals?.growthNext ?? null, latest: latestQ?.growth ?? null, history: annual.map((y) => y.growth), revenue: ttm, fromYear: Number((fin?.asOf ?? new Date().toISOString()).slice(0, 4)) })
    : null;
  const implied = def.financial ? null : impliedGrowth(rows, byCik, wacc, def.matureMargin, marginAvg);
  const years = annual.map((y) => y.year);
  const shiftYears: [string, string] | null = years.length >= 6 ? [years[years.length - 6], years[years.length - 1]] : null;
  const shifts = shiftYears && fin ? shareShifts(fin.companies, shiftYears[0], shiftYears[1]) : null;
  const base = { totals, latestQ, accel, cagr, marginAvg, marginNow, marginChange, pool, poolRoic, wacc, cycle, outlook, implied, shifts, shiftYears, ttmRevenue: ttm || null };
  const health = healthOf(def, market, annual, base);
  const insights = findings(def, market, annual, q, macro, base);
  return { ...base, health, insights, watch: watchList(def, base, macro) };
}
type Base = Omit<Analysis, "health" | "insights" | "watch">;

function healthOf(def: IndustryDef, market: MarketData | null, annual: AnnualAgg[], a: Base): Health {
  const t = a.totals;
  const last = annual.at(-1);
  const m = def.financial ? "Net margin" : "Operating margin";
  const capexGap = (() => {
    const ys = annual.slice(-3);
    if (def.financial || ys.length < 3 || ys.some((y) => y.capexGrowth == null || y.growth == null)) return null;
    return ys.reduce((s, y) => s + y.capexGrowth! - y.growth!, 0) / 3;
  })();
  const part = (label: string, value: string, score: number | null, how: string): ScorePart => ({ label, value: score == null ? "–" : value, score, how });
  const pillars: Omit<Pillar, "score">[] = [
    {
      id: "growth",
      label: "Growth",
      weight: 0.25,
      parts: [
        part("Latest quarter revenue, year on year", pct(a.latestQ?.growth), scale(a.latestQ?.growth, -0.1, 0.25), "0 at −10%, 100 at +25%"),
        part("Change in that growth over two quarters", pp(a.accel), scale(a.accel, -0.08, 0.08), "0 at −8 points, 100 at +8 points"),
        part("Companies growing", pct(a.latestQ?.growing, 0), scale(a.latestQ?.growing, 0.3, 0.9), "0 at 30%, 100 at 90%"),
      ],
    },
    {
      id: "profit",
      label: "Profitability",
      weight: 0.25,
      parts: [
        part(`${m} against its own average`, pp(a.marginNow != null && a.marginAvg != null ? a.marginNow - a.marginAvg : null), scale(a.marginNow != null && a.marginAvg != null ? a.marginNow - a.marginAvg : null, -0.06, 0.06), "0 at 6 points below, 100 at 6 points above"),
        part(`${m} against a year ago`, pp(a.marginChange), scale(a.marginChange, -0.04, 0.04), "0 at −4 points, 100 at +4 points"),
        part("Companies making a profit", pct(last?.profitable, 0), scale(last?.profitable, 0.3, 0.95), "0 at 30%, 100 at 95%"),
        ...(def.financial ? [] : [part("Return on capital minus its cost", pp(a.poolRoic != null ? a.poolRoic - a.wacc : null), scale(a.poolRoic != null ? a.poolRoic - a.wacc : null, -0.05, 0.15), "0 at 5 points below cost, 100 at 15 points above")]),
      ],
    },
    {
      id: "capital",
      label: "Capital discipline",
      weight: def.financial ? 0 : 0.15,
      parts: def.financial
        ? []
        : [
            part("Capex growth minus revenue growth, 3 years", pp(capexGap), scale(capexGap, 0.25, -0.05), "0 when capex outgrows sales by 25 points a year"),
            part("Free cash flow margin", pct(t?.fcfMargin ?? last?.fcfMargin), scale(t?.fcfMargin ?? last?.fcfMargin, -0.05, 0.25), "0 at −5%, 100 at 25%"),
            part("Stock pay as a share of sales", pct(last?.sbcToSales), scale(last?.sbcToSales, 0.2, 0), "0 at 20%, 100 at none"),
          ],
    },
    {
      id: "estimates",
      label: "Analyst estimates",
      weight: 0.175,
      parts: [
        part("Upgrades minus downgrades, 30 days", signedPct(t?.revisionBreadth ?? NaN), scale(t?.revisionBreadth, -0.6, 0.6), "Net share of EPS changes; 0 at −60%, 100 at +60%"),
        part("Companies with higher EPS estimates than 90 days ago", pct(t?.raised, 0), scale(t?.raised, 0.15, 0.85), "0 at 15%, 100 at 85%"),
      ],
    },
    {
      id: "trend",
      label: "Market trend",
      weight: 0.175,
      parts: [
        part("6-month return against the S&P 500", pp(market?.relative.r6m), scale(market?.relative.r6m, -0.2, 0.2), "0 at 20 points behind, 100 at 20 ahead"),
        part("Stocks above their 200-day average", pct(t?.above200, 0), scale(t?.above200, 0.15, 0.85), "0 at 15%, 100 at 85%"),
        part("Buying pressure, 3 months", (market?.flow ?? 0).toFixed(2), scale(market?.flow, -0.12, 0.12), "Dollars traded near the day's high against the low"),
      ],
    },
  ];
  const full: Pillar[] = pillars.filter((p) => p.weight > 0).map((p) => ({ ...p, score: mean(p.parts.map((x) => x.score)) }));
  const have = full.filter((p) => p.score != null);
  const w = have.reduce((s, p) => s + p.weight, 0);
  const all = full.reduce((s, p) => s + p.weight, 0);
  // With under half the evidence a single number would mislead.
  const score = w / all >= 0.5 ? have.reduce((s, p) => s + p.score! * p.weight, 0) / w : null;
  const signals = [
    a.accel == null ? null : a.accel > 0.015 ? 1 : a.accel < -0.015 ? -1 : 0,
    a.marginChange == null ? null : a.marginChange > 0.005 ? 1 : a.marginChange < -0.005 ? -1 : 0,
    t?.revisionBreadth == null ? null : t.revisionBreadth > 0.15 ? 1 : t.revisionBreadth < -0.15 ? -1 : 0,
  ].filter((x): x is 1 | 0 | -1 => x != null);
  const net = signals.reduce<number>((s, x) => s + x, 0);
  return {
    score,
    label: score == null ? null : score >= 62 ? "Healthy" : score >= 42 ? "Mixed" : "Stressed",
    direction: signals.length < 2 ? null : net >= 2 ? "Improving" : net <= -2 ? "Weakening" : "Steady",
    pillars: full,
    coverage: w / all,
  };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export const isRealLink = (s: Sensitivity) => Math.abs(s.t) >= T_CUTOFF;
/** What the factor's move over the last 3 months would do on its usual link. */
export const pushOf = (s: Sensitivity) => (s.move3m == null ? null : s.beta * s.move3m);

function findings(def: IndustryDef, market: MarketData | null, annual: AnnualAgg[], q: QuarterAgg[], macro: MacroDrivers | null, a: Base): Insight[] {
  const out: Insight[] = [];
  const add = (x: Insight | false | null | undefined) => x && out.push(x);
  const t = a.totals;
  const lq = a.latestQ;
  const n = def.name;

  // Growth
  if (lq?.growth != null && a.accel != null) {
    const up = a.accel > 0;
    const big_ = Math.abs(a.accel) >= 0.015;
    add({
      id: "growth",
      tone: lq.growth < 0 ? "bad" : !big_ ? (lq.growth > 0.06 ? "good" : "watch") : up ? "good" : "watch",
      area: "Growth",
      title: big_ ? `Growth is ${up ? "speeding up" : "slowing down"}` : lq.growth < 0 ? "Revenue is shrinking" : "Growth is steady",
      evidence: `Revenue grew ${pct(lq.growth)} in ${lq.quarter} against ${pct(q[q.length - 3].growth)} two quarters earlier. ${pct(lq.growing, 0)} of ${lq.companies} companies grew.`,
      soWhat: big_ ? (up ? "Share prices respond more to the change in growth than to its level, so this helps while it lasts." : "Watch whether estimates come down to match. Multiples usually shrink when growth slows.") : "Without a change in pace, returns depend more on margins and price paid.",
      weight: 60 + Math.min(40, Math.abs(a.accel) * 500),
    });
  }
  if (lq?.growth != null && lq.growing != null && lq.growth > 0.08 && lq.growing < 0.6)
    add({ id: "narrow", tone: "watch", area: "Growth", title: "A few companies carry the growth", evidence: `Total revenue grew ${pct(lq.growth)}, but only ${pct(lq.growing, 0)} of companies grew at all.`, soWhat: "The industry total flatters the typical company. Pick names rather than buying the group.", weight: 70 });

  // Leading balance-sheet lines
  if (lq?.rpoGrowth != null && lq.growth != null) {
    const gap = lq.rpoGrowth - lq.growth;
    if (Math.abs(gap) > 0.02)
      add({ id: "rpo", tone: gap > 0 ? "good" : "bad", area: "Growth", title: gap > 0 ? "Signed contracts are growing faster than sales" : "Signed contracts are growing slower than sales", evidence: `Contracted future revenue grew ${pct(lq.rpoGrowth)} in ${lq.quarter} against ${pct(lq.growth)} for revenue.`, soWhat: gap > 0 ? "The backlog points to revenue growth holding up or rising over the next year." : "The backlog is being used up faster than it is refilled, which usually shows in revenue within a year.", weight: 75 + Math.min(20, Math.abs(gap) * 200) });
  } else if (lq?.deferredGrowth != null && lq.growth != null && Math.abs(lq.deferredGrowth - lq.growth) > 0.04) {
    const up = lq.deferredGrowth > lq.growth;
    add({ id: "deferred", tone: up ? "good" : "watch", area: "Growth", title: `Cash billed in advance is growing ${up ? "faster" : "slower"} than sales`, evidence: `Deferred revenue grew ${pct(lq.deferredGrowth)} against ${pct(lq.growth)} for revenue.`, soWhat: up ? "Customers are committing ahead, which supports the next few quarters." : "Fewer advance commitments can come before slower revenue.", weight: 62 });
  }
  const yearAgo = q.length >= 5 ? q[q.length - 5] : null;
  if (def.signals?.includes("inventory") && lq?.inventoryDays != null && yearAgo?.inventoryDays) {
    const chg = lq.inventoryDays / yearAgo.inventoryDays - 1;
    if (Math.abs(chg) > 0.07)
      add({ id: "inventory", tone: chg > 0 ? "bad" : "good", area: "Growth", title: chg > 0 ? "Inventory is building" : "Inventory is clearing", evidence: `Stock on hand equals ${lq.inventoryDays.toFixed(0)} days of sales, against ${yearAgo.inventoryDays.toFixed(0)} a year ago.`, soWhat: chg > 0 ? "Too much stock tends to come before price cuts and lower orders, unless companies are building ahead of launches." : "Lean stock gives producers pricing power if demand holds.", weight: 68 + Math.min(20, Math.abs(chg) * 80) });
  }

  // Profitability
  if (a.marginChange != null && a.marginNow != null && Math.abs(a.marginChange) > 0.005) {
    const up = a.marginChange > 0;
    add({ id: "margin", tone: up ? "good" : "bad", area: "Profitability", title: up ? "Margins are widening" : "Margins are narrowing", evidence: `${def.financial ? "Net" : "Operating"} margin was ${pct(a.marginNow)} in ${lq!.quarter}, ${pp(a.marginChange)} from a year earlier${a.marginAvg != null ? `, against a ${annual.length}-year average of ${pct(a.marginAvg)}` : ""}.`, soWhat: up ? (a.marginAvg != null && a.marginNow > a.marginAvg + 0.05 ? "Margins this far above average draw in competitors. Check how much is lasting and how much is the cycle." : "Profits are growing faster than sales.") : "Costs are rising faster than sales or prices are falling. Find out which before buying the dip.", weight: 58 + Math.min(35, Math.abs(a.marginChange) * 600) });
  }
  if (a.pool.length >= 6) {
    const pos = a.pool.filter((r) => r.economicProfit > 0);
    const total = pos.reduce((s, r) => s + r.economicProfit, 0);
    const top = pos.slice(0, 3);
    const share = total ? top.reduce((s, r) => s + r.economicProfit, 0) / total : 0;
    if (total > 0 && share > 0.5)
      add({ id: "pool", tone: "watch", area: "Structure", title: `${list(top.map((r) => r.ticker))} earn most of the real profit`, evidence: `They take ${pct(share, 0)} of the profit left after paying for capital. ${pos.length} of ${a.pool.length} companies measured earn more than their ${pct(a.wacc)} cost of capital.`, soWhat: "The question for any other company here is what lets it take profit from these leaders.", weight: 66 + share * 15 });
    else if (total <= 0) add({ id: "pool", tone: "bad", area: "Structure", title: "The industry doesn't earn its cost of capital", evidence: `None of the ${a.pool.length} companies measured earns more than the ${pct(a.wacc)} cost of capital.`, soWhat: "Growth destroys value here until returns improve.", weight: 88 });
  }
  if (a.shifts && a.shiftYears && a.shifts.rows.length >= 5) {
    const name = (cik: number) => market?.companies.find((c) => c.cik === cik)?.ticker ?? null;
    const named = a.shifts.rows.filter((r) => name(r.cik));
    const win = [...named].sort((x, y) => y.change - x.change)[0];
    const lose = [...named].sort((x, y) => x.change - y.change)[0];
    if (win && lose && win.change > 0.02)
      add({ id: "share", tone: "watch", area: "Structure", title: `${name(win.cik)} is taking share, ${name(lose.cik)} is losing it`, evidence: `From ${a.shiftYears[0]} to ${a.shiftYears[1]}, ${name(win.cik)} went from ${pct(win.from)} to ${pct(win.to)} of listed industry revenue and ${name(lose.cik)} from ${pct(lose.from)} to ${pct(lose.to)}.`, soWhat: (a.shifts.instability ?? 0) > 0.02 ? "Shares are moving more than two points on average, which Mauboussin reads as a sign of weak barriers to entry." : "Apart from this, shares are stable, which usually goes with durable advantages.", weight: 55 + Math.min(25, win.change * 200) });
  }

  // Capital
  if (a.cycle && a.cycle.stage !== "Balanced")
    add({ id: "cycle", tone: a.cycle.stage === "Disciplined" ? "good" : a.cycle.stage === "Overbuilt" ? "bad" : "watch", area: "Capital", title: `Capital cycle: ${a.cycle.stage.toLowerCase()}`, evidence: `Capex is ${pct(a.cycle.capexNow)} of sales against an average of ${pct(a.cycle.capexAvg)}. Operating margin is ${pct(a.cycle.marginNow)} against ${pct(a.cycle.marginAvg)}.`, soWhat: a.cycle.summary, weight: 72 });
  const al = annual.filter((y) => y.alloc);
  if (al.length >= 3) {
    const now = al[al.length - 1];
    const then = al[Math.max(0, al.length - 4)];
    const tot = (y: AnnualAgg) => Object.values(y.alloc!).reduce((s, x) => s + x, 0);
    const invest = (y: AnnualAgg) => (y.alloc!.capex + y.alloc!.rd + y.alloc!.acquisitions) / tot(y);
    if (tot(now) > 0 && tot(then) > 0) {
      const d = invest(now) - invest(then);
      add({ id: "alloc", tone: "watch", area: "Capital", title: Math.abs(d) < 0.03 ? "Companies haven't changed how they split their cash" : d > 0 ? "More cash is going into building the business" : "More cash is going back to shareholders", evidence: `In ${now.year}, ${pct(invest(now), 0)} of ${big(tot(now), "USD")} deployed went to capex, R&D and acquisitions, against ${pct(invest(then), 0)} in ${then.year}.`, soWhat: d > 0.03 ? "Investment pays only if returns stay above the cost of capital, so check the profit pool below." : d < -0.03 ? "Higher payouts support the share price now and can mean fewer good projects ahead." : "No change in priorities to read into.", weight: 40 + Math.min(35, Math.abs(d) * 250) });
    }
  }

  // Estimates
  if (t?.revisionBreadth != null && Math.abs(t.revisionBreadth) > 0.15) {
    const up = t.revisionBreadth > 0;
    add({ id: "revisions", tone: up ? "good" : "bad", area: "Estimates", title: up ? "Analyst upgrades outnumber cuts" : "Analyst cuts outnumber upgrades", evidence: `${pct((1 + t.revisionBreadth) / 2, 0)} of ${t.revisionCount} EPS changes in the last 30 days were upgrades. The typical estimate moved ${signedPct(t.epsChange90 ?? NaN, 1)} in 90 days.`, soWhat: up ? "Revisions tend to trend, so upgrades often come in runs." : "Cuts tend to come in runs, so cheap-looking multiples can be based on earnings that are still falling.", weight: 70 + Math.min(20, Math.abs(t.revisionBreadth) * 25) });
  }

  // Money flow
  const rel = market?.relative;
  if (rel?.r3m != null && rel.r12m != null) {
    const turn = Math.sign(rel.r3m) !== Math.sign(rel.r12m) && Math.abs(rel.r3m) > 0.04;
    if (turn || Math.abs(rel.r3m) > 0.05)
      add({ id: "leadership", tone: rel.r3m > 0 ? "good" : "bad", area: "Money flow", title: turn ? (rel.r3m > 0 ? "Money is coming back after a weak year" : "Leadership has broken after a strong year") : rel.r3m > 0 ? "The group is beating the market" : "The group is trailing the market", evidence: `${n} returned ${pp(rel.r3m)} against the S&P 500 over 3 months and ${pp(rel.r12m)} over 12.${market!.rotation ? ` On the rotation map it is ${market!.rotation.quadrant.toLowerCase()}.` : ""}`, soWhat: turn ? "A reversal this size is either a rotation to join or a warning ahead of the numbers. Compare it with estimates above." : rel.r3m > 0 ? "Relative strength tends to persist for months." : "Weak relative strength tends to persist for months too, so look for it to stop falling first.", weight: 64 + Math.min(30, Math.abs(rel.r3m) * 150) });
  }
  if (market?.flow != null && rel?.r3m != null && Math.abs(market.flow) > 0.03 && Math.sign(market.flow) !== Math.sign(rel.r3m) && Math.abs(rel.r3m) > 0.03)
    add({ id: "divergence", tone: "watch", area: "Money flow", title: market.flow > 0 ? "Buyers are stepping in as the price lags" : "Sellers are active behind the rally", evidence: `Buying pressure is ${market.flow > 0 ? "+" : "−"}${Math.abs(market.flow).toFixed(2)} over 3 months while the group is ${pp(rel.r3m)} against the market.`, soWhat: "Volume and price disagree, which can come before a turn. Treat it as a reason to look closer, not a signal to act on alone.", weight: 60 });
  if (market?.equalMinusCap3m != null && Math.abs(market.equalMinusCap3m) > 0.04)
    add({ id: "breadth", tone: market.equalMinusCap3m > 0 ? "good" : "watch", area: "Money flow", title: market.equalMinusCap3m > 0 ? "The average stock is beating the giants" : "The giants are hiding a weaker group", evidence: `The equal-weighted group is ${pp(market.equalMinusCap3m)} against the size-weighted one over 3 months. ${pct(t?.above200, 0)} of stocks are above their 200-day average.`, soWhat: market.equalMinusCap3m > 0 ? "Broad gains are healthier than gains from a few names." : "When only the largest hold up, the group is more fragile than its index suggests.", weight: 58 });

  // Valuation
  if (a.implied && a.outlook) {
    const gap = a.implied.growth - a.outlook.base10;
    add({ id: "implied", tone: gap > 0.03 ? "bad" : gap < -0.02 ? "good" : "watch", area: "Valuation", title: gap > 0.03 ? "Prices need more growth than the outlook supports" : gap < -0.02 ? "Prices assume less growth than the outlook" : "Prices are close to the outlook", evidence: `At a ${pct(a.wacc)} cost of capital and a ${pct(a.implied.margin, 0)} operating margin, today's prices need ${a.implied.capped && a.implied.growth > 0.5 ? "over 60%" : a.implied.capped ? "less than −10%" : pct(a.implied.growth)} growth a year for ten years. The base outlook is ${pct(a.outlook.base10)}.`, soWhat: gap > 0.03 ? "Good results may already be in the price. The upside has to come from beating these expectations." : gap < -0.02 ? "Meeting the base outlook would be better than what the market expects." : "Returns should track results, so stock selection matters more than the group.", weight: 74 + Math.min(20, Math.abs(gap) * 200) });
  }

  // Macro
  const real = (market?.sensitivities ?? []).filter(isRealLink).sort((x, y) => Math.abs(pushOf(y) ?? 0) - Math.abs(pushOf(x) ?? 0));
  const top = real[0];
  if (top && pushOf(top) != null && Math.abs(pushOf(top)!) > 0.01)
    add({ id: "macro", tone: pushOf(top)! > 0 ? "good" : "bad", area: "Macro", title: `${top.label} has been a ${pushOf(top)! > 0 ? "tailwind" : "headwind"}`, evidence: `Over ${top.weeks} weeks the group moved ${signedPct(top.beta, 1)} beyond the market for each ${top.step}. That factor moved ${top.move3m! >= 0 ? "+" : "−"}${Math.abs(top.move3m!).toFixed(1)} such steps in 3 months.`, soWhat: "This is a past pattern, not a rule. If the factor reverses, expect this pressure to reverse with it.", weight: 56 + Math.min(25, Math.abs(pushOf(top)!) * 300) });
  const votes = (macro?.drivers ?? []).filter((x) => x.good !== 0);
  if (votes.length >= 2) {
    const s = votes.reduce((x, v) => x + v.vote, 0);
    const good = votes.filter((v) => v.vote > 0).map((v) => v.label.toLowerCase());
    const bad = votes.filter((v) => v.vote < 0).map((v) => v.label.toLowerCase());
    if (good.length || bad.length)
      add({ id: "drivers", tone: s > 0 ? "good" : s < 0 ? "bad" : "watch", area: "Macro", title: s > 0 ? "The economic data behind it is improving" : s < 0 ? "The economic data behind it is getting worse" : "The economic data behind it is split", evidence: [good.length ? `Helping: ${list(good)}.` : "", bad.length ? `Hurting: ${list(bad)}.` : ""].filter(Boolean).join(" "), soWhat: "These official series cover the whole economy, private companies included, so they check what listed companies say.", weight: 52 + Math.abs(s) * 8 });
  }
  return out.sort((x, y) => y.weight - x.weight);
}

/** Specific readings that would change the view, from where the numbers stand now. */
function watchList(def: IndustryDef, a: Base, macro: MacroDrivers | null): string[] {
  const out: string[] = [];
  if (a.latestQ?.growth != null) out.push(`Revenue growth for the next quarter ${a.latestQ.growth > 0 ? `below ${pct(Math.max(0, a.latestQ.growth - 0.03), 0)} would confirm a slowdown` : "turning positive would mark a floor"} (${pct(a.latestQ.growth)} in ${a.latestQ.quarter}).`);
  if (a.totals?.revisionBreadth != null) out.push(a.totals.revisionBreadth > 0 ? "Downgrades outnumbering upgrades would remove the support from estimates." : "Upgrades outnumbering downgrades would show the cuts are over.");
  if (a.cycle) out.push(`Capex moving ${a.cycle.capexNow > a.cycle.capexAvg ? "back below" : "above"} ${pct(a.cycle.capexAvg)} of sales would change the capital cycle reading.`);
  if (def.signals?.includes("inventory") && a.latestQ?.inventoryDays != null) out.push(`Inventory rising above ${(a.latestQ.inventoryDays * 1.1).toFixed(0)} days of sales would signal oversupply (${a.latestQ.inventoryDays.toFixed(0)} now).`);
  const m = macro?.drivers.find((x) => x.good !== 0 && x.vote !== 0);
  if (m) out.push(`${m.label} is ${m.vote > 0 ? "helping" : "hurting"} now. A change of direction there would matter.`);
  return out.slice(0, 5);
}

export const summaryLine = (def: IndustryDef, a: Analysis): string => {
  const bits: string[] = [];
  if (a.latestQ?.growth != null) bits.push(`revenue is ${a.latestQ.growth >= 0 ? "growing" : "shrinking"} ${pct(Math.abs(a.latestQ.growth))} a year`);
  if (a.marginNow != null) bits.push(`${def.financial ? "net" : "operating"} margin is ${pct(a.marginNow)}${a.marginAvg != null ? ` against a ${pct(a.marginAvg)} average` : ""}`);
  if (a.totals?.forwardPE != null) bits.push(`the group trades on ${mult(a.totals.forwardPE)} forward earnings`);
  if (!bits.length) return "";
  const s = list(bits);
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
};
