import { big, mult, pct, signedPct } from "@/lib/format";
import type { MacroSnapshot } from "@/lib/macro/regime";
import { isRealLink, pushOf, summaryLine, type Analysis, type Financials, type MacroDrivers } from "./insights";
import type { MarketData } from "./market";
import type { IndustryDef } from "./universe";

/** The brief a user pastes into Claude, and the reader for the answer they paste back. */

export interface Question {
  id: string;
  label: string;
  ask: string;
}
export const QUESTIONS: Question[] = [
  { id: "outlook", label: "Where is it going?", ask: "Is this industry healthy, and where is it likely to be in 12 months and in 5 years? Separate what the data shows from what you infer." },
  { id: "bullbear", label: "Bull against bear", ask: "Make the strongest bull case and the strongest bear case from this data. Then say which the evidence favours and by how much." },
  { id: "winners", label: "Winners and losers", ask: "Which companies are best and worst placed over the next three years? Use share change, returns on capital, growth and valuation, and name the evidence for each." },
  { id: "cycle", label: "Capital cycle", ask: "Where is this industry in its capital cycle? Compare it with similar points in its own past or in other industries, and say what usually came next." },
  { id: "macro", label: "Macro scenarios", ask: "How would this industry do if rates fall, if rates rise, if growth slows sharply, and if the dollar moves 10%? Use the measured sensitivities, and say where they are too weak to use." },
  { id: "wrong", label: "What is the market missing?", ask: "Where do prices and fundamentals disagree most here? Give the few differences that could matter, and what would prove each one wrong." },
];

export type Stance = "bullish" | "bearish" | "neutral";
export interface SavedInsight {
  id: string;
  stance: Stance;
  title: string;
  body: string;
  evidence: string[];
  confidence: "high" | "medium" | "low" | null;
  wouldChange: string;
  question: string;
  savedAt: string;
  /** Health score when it was saved, to show what has moved since. */
  health: number | null;
}

export const ANSWER_FORMAT = `Search the web for recent news and earnings where it helps, and cite what you use.
Finish with 3 to 6 insights in one \`\`\`json code block, so I can paste your answer back into the dashboard:
[{"stance": "bullish" | "bearish" | "neutral", "title": "under 12 words", "body": "2 or 3 plain sentences", "evidence": ["figure from this brief, or a source"], "confidence": "high" | "medium" | "low", "wouldChange": "the one thing that would prove this wrong"}]`;

const row = (xs: (string | number)[]) => `| ${xs.join(" | ")} |`;
const table = (head: string[], rows: (string | number)[][]) => [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

export function industryBrief(input: { def: IndustryDef; market: MarketData | null; fin: Financials | null; macro: MacroDrivers | null; regime: MacroSnapshot | null; a: Analysis; ask: string }): string {
  const { def, market, fin, macro, regime, a, ask } = input;
  const t = a.totals;
  const out: string[] = [`# ${def.name}: industry brief`, `Data as of ${(market?.asOf ?? fin?.asOf ?? new Date().toISOString()).slice(0, 10)}. Figures cover US-listed companies.`, "## My question", ask];
  if (a.health.score != null)
    out.push("## Health", `${a.health.score.toFixed(0)} of 100 (${a.health.label}), ${a.health.direction?.toLowerCase() ?? "direction unclear"}. ${summaryLine(def, a)}`, a.health.pillars.map((p) => `- ${p.label}: ${p.score?.toFixed(0) ?? "no data"}. ${p.parts.map((x) => `${x.label} ${x.value}`).join("; ")}`).join("\n"));
  if (fin?.annual.length)
    out.push(
      "## Yearly totals (SEC filings)",
      table(
        ["Year", "Companies", "Revenue", "Growth", def.financial ? "Net margin" : "Op margin", "Capex/sales", "R&D/sales", "Capex", "R&D", "M&A", "Buybacks", "Dividends"],
        fin.annual.map((y) => [y.year, y.companies, big(y.revenue, "USD"), pct(y.growth), pct(def.financial ? y.netMargin : y.opMargin), pct(y.capexToSales), pct(y.rdToSales), ...(["capex", "rd", "acquisitions", "buybacks", "dividends"] as const).map((k) => big(y.alloc?.[k], "USD"))]),
      ),
      "Growth compares only companies present in both years. Companies that failed or were bought are missing, so the past looks somewhat better than it was.",
    );
  if (fin?.quarterly.length)
    out.push("## Recent quarters", table(["Quarter", "Growth", "Growing", "Margin", "Year ago", "Inventory days", "Contracted revenue growth"], fin.quarterly.slice(-9).map((q) => [q.quarter, pct(q.growth), pct(q.growing, 0), pct(q.opMargin), pct(q.opMarginYearAgo), q.inventoryDays?.toFixed(0) ?? "–", pct(q.rpoGrowth)])));
  if (a.outlook)
    out.push(
      "## Outlook",
      `Five-year revenue growth a year: bear ${pct(a.outlook.bear)}, base ${pct(a.outlook.base)}, bull ${pct(a.outlook.bull)}. It starts from ${a.outlook.startSource} (${pct(a.outlook.start)}) and fades toward 4%.`,
      ...(a.implied ? [`Today's prices need ${pct(a.implied.growth)} a year for ten years, at a ${pct(a.implied.wacc)} cost of capital and a ${pct(a.implied.margin, 0)} margin. The base outlook over ten years is ${pct(a.outlook.base10)}.`] : []),
    );
  if (a.cycle) out.push("## Capital cycle", `${a.cycle.stage}. Capex/sales ${pct(a.cycle.capexNow)} against ${pct(a.cycle.capexAvg)} average; operating margin ${pct(a.cycle.marginNow)} against ${pct(a.cycle.marginAvg)}.`);
  if (market && t)
    out.push(
      "## Market",
      [
        `- Against the S&P 500: 1m ${signedPct(market.relative.r1m ?? NaN, 1)}, 3m ${signedPct(market.relative.r3m ?? NaN, 1)}, 6m ${signedPct(market.relative.r6m ?? NaN, 1)}, 12m ${signedPct(market.relative.r12m ?? NaN, 1)}. Rotation: ${market.rotation?.quadrant ?? "unknown"}.`,
        `- Above 200-day average: ${pct(t.above200, 0)}. Buying pressure (−1 to +1): ${market.flow?.toFixed(2) ?? "–"}.`,
        `- Forward P/E ${mult(t.forwardPE)} for the group, ${mult(t.medianPE)} median. EV to next-year sales ${mult(t.evSalesNtm)} median. Free cash flow yield ${pct(t.fcfYield)}.`,
        `- Consensus revenue growth: ${pct(t.growthThis)} this fiscal year, ${pct(t.growthNext)} next. EPS upgrades minus downgrades: ${signedPct(t.revisionBreadth ?? NaN)}.`,
      ].join("\n"),
      "## Companies",
      table(
        ["Ticker", "Market cap", "Revenue growth", "Op margin", "FCF margin", "ROIC", "Next-year growth", "EV/sales", "Fwd P/E", "12m return", "EPS est. 90d"],
        market.companies
          .filter((c) => c.detail)
          .slice(0, 25)
          .map((c) => {
            const p = a.pool.find((x) => x.ticker === c.ticker);
            return [c.ticker, big(c.marketCap, "USD"), pct(c.revenueGrowth), pct(c.opMargin), pct(c.fcfMargin), pct(p?.roic, 0), pct(c.growthNext), mult(c.ev != null && c.ntmRevenue ? c.ev / c.ntmRevenue : null), mult(c.forwardPE), signedPct(c.r12m ?? NaN), signedPct(c.epsChange90 ?? NaN, 1)];
          }),
      ),
    );
  if (a.shifts && a.shiftYears) {
    const name = (cik: number) => market?.companies.find((c) => c.cik === cik)?.ticker;
    out.push(`## Share of listed revenue, ${a.shiftYears[0]} to ${a.shiftYears[1]}`, a.shifts.rows.filter((r) => name(r.cik)).slice(0, 12).map((r) => `- ${name(r.cik)}: ${pct(r.from)} to ${pct(r.to)}`).join("\n"));
  }
  const macroLines = [
    ...(regime ? [`- Market regime: ${regime.regime.name}.`] : []),
    ...(macro?.drivers ?? []).map((d) => `- ${d.label}: ${driverValue(d)} (${d.asOf}), ${d.vote > 0 ? "helping" : d.vote < 0 ? "hurting" : "neutral"}.`),
    ...(market?.sensitivities ?? []).map((s) => `- ${s.label}: ${signedPct(s.beta, 1)} beyond the market per ${s.step}, ${isRealLink(s) ? "statistically solid" : "too weak to rely on"}${pushOf(s) != null && isRealLink(s) ? `, ${signedPct(pushOf(s)!, 1)} from the last 3 months' move` : ""}.`),
  ];
  if (macroLines.length) out.push("## Macro", macroLines.join("\n"));
  if (a.insights.length) out.push("## What the dashboard's rules found", a.insights.map((i) => `- ${i.title}. ${i.evidence}`).join("\n"));
  out.push("## How to answer", ANSWER_FORMAT);
  return out.join("\n\n");
}

export const driverValue = (d: { as: "yoy" | "pct" | "level"; latest: number }) => (d.as === "yoy" ? `${signedPct(d.latest, 1)} year on year` : d.as === "pct" ? pct(d.latest, 2) : d.latest.toFixed(1));

const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const stanceOf = (x: unknown): Stance => {
  const s = str(x).toLowerCase();
  return s.startsWith("bull") || s === "positive" ? "bullish" : s.startsWith("bear") || s === "negative" ? "bearish" : "neutral";
};

/** The outermost [...] or {...} that parses, so a missing code fence or text around it doesn't matter. */
function findJson(text: string): unknown {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  const span = (a: string, b: string) => (text.includes(a) && text.lastIndexOf(b) > text.indexOf(a) ? [text.slice(text.indexOf(a), text.lastIndexOf(b) + 1)] : []);
  const starts = [...text.matchAll(/\[\s*\{/g)].map((m) => text.slice(m.index, text.lastIndexOf("]") + 1));
  for (const c of [...fenced.reverse(), ...starts, ...span("{", "}")]) {
    // Pasting from some apps turns straight quotes into curly ones.
    for (const s of [c, c.replace(/[“”]/g, '"')])
      try {
        return JSON.parse(s);
      } catch {
        /* try the next candidate */
      }
  }
  return null;
}

/** Cards from a pasted answer. Without readable JSON the whole text is kept as one card, so nothing is lost. */
export function parseAnswer(text: string, meta: { question: string; health: number | null; now?: Date }): SavedInsight[] {
  const savedAt = (meta.now ?? new Date()).toISOString();
  const base = { question: meta.question, health: meta.health, savedAt };
  const id = (i: number) => `${Date.parse(savedAt).toString(36)}-${i}`;
  const j = findJson(text);
  const arr = Array.isArray(j) ? j : j && typeof j === "object" ? (Array.isArray((j as { insights?: unknown }).insights) ? (j as { insights: unknown[] }).insights : [j]) : [];
  const cards = arr.flatMap((x, i): SavedInsight[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const title = str(o.title);
    if (!title) return [];
    const c = str(o.confidence).toLowerCase();
    return [
      {
        ...base,
        id: id(i),
        stance: stanceOf(o.stance),
        title: title.slice(0, 160),
        body: str(o.body).slice(0, 2000),
        evidence: (Array.isArray(o.evidence) ? o.evidence : [o.evidence]).map(str).filter(Boolean).slice(0, 8),
        confidence: c === "high" || c === "medium" || c === "low" ? c : null,
        wouldChange: str(o.wouldChange ?? o.would_change).slice(0, 400),
      },
    ];
  });
  if (cards.length) return cards.slice(0, 12);
  const clean = text.trim();
  if (!clean) return [];
  const first = clean.split("\n").find((l) => l.replace(/[#*\s]/g, ""))!.replace(/^[#*\s]+|[*\s]+$/g, "");
  return [{ ...base, id: id(0), stance: "neutral", title: first.slice(0, 120), body: clean.slice(0, 6000), evidence: [], confidence: null, wouldChange: "" }];
}
