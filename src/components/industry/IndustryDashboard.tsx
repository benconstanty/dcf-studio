"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, ChevronDown, Eye } from "lucide-react";
import { analyse, isRealLink, pushOf, summaryLine, type Analysis, type Financials, type Health, type Insight, type MacroDrivers, type Pillar, type DriverReading } from "@/lib/industry/insights";
import { driverValue } from "@/lib/industry/claude";
import { median, type CompanyRow, type MarketData } from "@/lib/industry/market";
import type { CompanyFin } from "@/lib/industry/frames";
import type { IndustryDef } from "@/lib/industry/universe";
import { big, mult, pct, signedPct } from "@/lib/format";
import { Panel, Stat } from "../ui";
import { useMacro } from "../tabs/MacroTab";
import { AllocationChart, fit, GrowthBars, GrowthValueScatter, IndexChart, MarginLines, OutlookChart, SignedBar, valuePoints } from "./charts";
import { ClaudePanel } from "./ClaudePanel";
import { removeBasket, saveBasket, useSavedBaskets } from "./saved";
import { IndustryHeader, IndustryPicker, Loading, Pts } from "./Shell";
import { useApi, type Loaded } from "./useIndustry";

const SECTIONS = [
  { id: "verdict", label: "Verdict" },
  { id: "outlook", label: "Growth and outlook" },
  { id: "money", label: "Money flow" },
  { id: "structure", label: "Structure" },
  { id: "valuation", label: "Valuation" },
  { id: "macro", label: "Macro" },
  { id: "companies", label: "Companies" },
  { id: "claude", label: "With Claude" },
];

const tone = (s: number | null) => (s == null ? "text-faint" : s >= 62 ? "text-up" : s >= 42 ? "text-ink" : "text-down");
const barTone = (s: number) => (s >= 62 ? "bg-up" : s >= 42 ? "bg-muted" : "bg-down");
const pts = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)} pts`);

function PillarRow({ p }: { p: Pillar }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-rule first:border-t-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid w-full grid-cols-[minmax(0,1fr)_34%_28px_14px] items-center gap-3 py-2 text-left text-[13px]">
        <span>{p.label}</span>
        <span className="h-[8px] overflow-hidden rounded-[2px] bg-sunk" aria-hidden>
          {p.score != null && <span className={clsx("block h-full rounded-r-[2px]", barTone(p.score))} style={{ width: `${Math.max(2, p.score)}%` }} />}
        </span>
        <span className={clsx("num text-right font-semibold", tone(p.score))}>{p.score?.toFixed(0) ?? "–"}</span>
        <ChevronDown className={clsx("size-3.5 text-faint", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <table className="num mb-3 w-full text-[12px]">
          <tbody>
            {p.parts.map((x) => (
              <tr key={x.label}>
                <td className="py-1 pr-3 text-muted">
                  {x.label}
                  <span className="block text-[11px] text-faint">{x.how}</span>
                </td>
                <td className="whitespace-nowrap py-1 pr-3 text-right align-top">{x.value}</td>
                <td className={clsx("w-8 py-1 text-right align-top", tone(x.score))}>{x.score?.toFixed(0) ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  );
}

function HealthPanel({ def, h, a, loading }: { def: IndustryDef; h: Health; a: Analysis; loading: boolean }) {
  const Icon = h.direction === "Improving" ? ArrowUpRight : h.direction === "Weakening" ? ArrowDownRight : null;
  return (
    <Panel title="Health" note="0 to 100">
      {h.score == null ? (
        loading ? <Loading h={150}>Scoring once prices and filings arrive…</Loading> : <p className="text-[13px] text-muted">There isn&apos;t enough data to score this industry.</p>
      ) : (
        <>
          <div className="flex items-end gap-4">
            <span className={clsx("num text-[56px] font-bold leading-none tracking-[-0.03em]", tone(h.score))}>{h.score.toFixed(0)}</span>
            <div className="pb-1">
              <div className="text-[18px] font-semibold leading-tight">{h.label}</div>
              {h.direction && (
                <div className={clsx("flex items-center gap-1 text-[13px]", h.direction === "Improving" ? "text-up" : h.direction === "Weakening" ? "text-down" : "text-muted")}>
                  {Icon && <Icon className="size-4" aria-hidden />}
                  {h.direction}
                </div>
              )}
            </div>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">{summaryLine(def, a)}</p>
        </>
      )}
      <ul className="mt-4">
        {h.pillars.map((p) => (
          <PillarRow key={p.id} p={p} />
        ))}
      </ul>
      <p className="mt-3 text-[11.5px] leading-snug text-faint">
        A scoring rule we chose, not a backtested model. Price paid isn&apos;t part of it: see Valuation.
        {h.score != null && h.coverage < 0.95 && ` ${loading ? "Still loading: " : ""}${(h.coverage * 100).toFixed(0)}% of the inputs are in.`}
      </p>
    </Panel>
  );
}

function InsightItem({ i }: { i: Insight }) {
  const Icon = i.tone === "good" ? ArrowUpRight : i.tone === "bad" ? ArrowDownRight : Eye;
  return (
    <li className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 border-t border-rule py-4 first:border-t-0 first:pt-0">
      <Icon className={clsx("mt-0.5 size-4", i.tone === "good" ? "text-up" : i.tone === "bad" ? "text-down" : "text-muted")} aria-label={i.tone === "good" ? "Positive" : i.tone === "bad" ? "Negative" : "Worth watching"} />
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="text-[14.5px] font-semibold text-ink">{i.title}</h3>
          <span className="text-[11.5px] text-faint">{i.area}</span>
        </div>
        <p className="num mt-1 text-[13px] leading-relaxed text-ink/90">{i.evidence}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">{i.soWhat}</p>
      </div>
    </li>
  );
}

function InsightsPanel({ a, loading }: { a: Analysis; loading: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? a.insights : a.insights.slice(0, 5);
  return (
    <Panel title="What the data says" note={loading ? "Still reading some sources" : "Strongest signals first"}>
      {!a.insights.length ? (
        loading ? <Loading h={260}>Reading filings, prices and estimates…</Loading> : <p className="text-[13px] text-muted">Nothing stands out from the data available.</p>
      ) : (
        <>
          <ul>{shown.map((i) => <InsightItem key={i.id} i={i} />)}</ul>
          {a.insights.length > 5 && (
            <button type="button" onClick={() => setAll((x) => !x)} className="mt-2 text-[13px] text-brass hover:underline">
              {all ? "Show the top 5" : `Show ${a.insights.length - 5} more`}
            </button>
          )}
        </>
      )}
      {a.watch.length > 0 && !loading && (
        <div className="mt-5 rounded-[5px] bg-sunk p-4">
          <h3 className="text-[13px] font-semibold text-ink">What would change this view</h3>
          <ul className="num mt-2 grid list-disc gap-1.5 pl-4 text-[12.5px] leading-relaxed text-muted">
            {a.watch.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** Loading and failure for one data source; the rest of the page carries on. */
function Gate<T>({ l, what, children, title, h }: { l: Loaded<T>; what: string; title: string; h?: number; children: (d: T) => React.ReactNode }) {
  if (l.data) return <>{children(l.data)}</>;
  return (
    <Panel title={title}>
      {l.error ? <p className="text-[13px] text-muted">Couldn&apos;t load {what}: {l.error}</p> : <Loading h={h}>Loading {what}…</Loading>}
    </Panel>
  );
}

function Growth({ def, fin, a }: { def: IndustryDef; fin: Financials; a: Analysis }) {
  const [by, setBy] = useState<"quarter" | "year">(fin.quarterly.length >= 4 ? "quarter" : "year");
  const o = a.outlook;
  const bars = by === "quarter" ? fin.quarterly.map((q) => ({ k: q.quarter, growth: q.growth, companies: q.companies })) : fin.annual.filter((y) => y.growth != null).map((y) => ({ k: y.year, growth: y.growth, companies: y.companies }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
      <Panel title="Where it could go" note="Revenue of listed companies">
        <OutlookChart annual={fin.annual} outlook={o} />
        {o && (
          <>
            <div className="mt-4 grid grid-cols-3 gap-4">
              <Stat label="Bear, 5 years" value={`${pct(o.bear)}`} sub="a year" />
              <Stat label="Base, 5 years" value={`${pct(o.base)}`} sub="a year" />
              <Stat label="Bull, 5 years" value={`${pct(o.bull)}`} sub="a year" />
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              Starts from {o.startSource} ({pct(o.start)}) and fades toward 4%, the economy&apos;s long-run pace. The range comes from how much this industry&apos;s growth has swung each year.
            </p>
          </>
        )}
      </Panel>
      <Panel title="Growth so far">
        <div className="mb-3 flex gap-1" role="radiogroup" aria-label="Period">
          {(["quarter", "year"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={by === k} onClick={() => setBy(k)} className={clsx("rounded-[3px] px-2.5 py-1 text-[12.5px]", by === k ? "bg-brass-soft font-semibold text-brass" : "text-muted hover:text-ink")}>
              By {k}
            </button>
          ))}
        </div>
        {bars.length ? <GrowthBars data={bars} unit={by} /> : <p className="text-[13px] text-muted">Too few companies have filed for a reliable total.</p>}
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label={fin.annual.at(-1)?.year ?? "Last year"} value={pct(a.cagr.y1)} />
          <Stat label="3 years" value={pct(a.cagr.y3)} sub="a year" />
          <Stat label="5 years" value={pct(a.cagr.y5)} sub="a year" />
          {a.cagr.y9 != null && <Stat label={`${a.cagr.span} years`} value={pct(a.cagr.y9)} sub="a year" />}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-faint">Compares only companies present in both periods. Failed and acquired companies are missing, so the past looks somewhat better than it was. Acquisitions count as growth.</p>
      </Panel>
      {fin.quarterly.length >= 3 && (
        <Panel title="Profitability" note="All companies added together">
          <MarginLines data={fin.quarterly} net={def.financial} />
          <div className="mt-3 grid grid-cols-3 gap-4">
            <Stat label="Now" value={pct(a.marginNow)} />
            <Stat label="Against last year" value={pts(a.marginChange)} tone={(a.marginChange ?? 0) >= 0 ? "up" : "down"} />
            <Stat label="Long-run average" value={pct(a.marginAvg)} />
          </div>
        </Panel>
      )}
      <LeadingLines def={def} fin={fin} />
    </div>
  );
}

function LeadingLines({ def, fin }: { def: IndustryDef; fin: Financials }) {
  const rows = fin.quarterly.slice(-6);
  const inv = def.signals?.includes("inventory") && rows.some((r) => r.inventoryDays != null);
  const rpo = def.signals?.includes("rpo") && rows.some((r) => r.rpoGrowth != null);
  const dfd = def.signals?.includes("deferred") && rows.some((r) => r.deferredGrowth != null);
  return (
    <Panel title="Signals that move first" note="By calendar quarter">
      <div className="overflow-x-auto">
        <table className="num w-full text-right text-[12.5px]">
          <thead className="text-muted">
            <tr>
              <th className="pb-2 text-left font-medium">Quarter</th>
              <th className="pb-2 pl-3 font-medium">Companies growing</th>
              <th className="pb-2 pl-3 font-medium">Revenue</th>
              {rpo && <th className="pb-2 pl-3 font-medium">Contracted revenue</th>}
              {dfd && <th className="pb-2 pl-3 font-medium">Billed in advance</th>}
              {inv && <th className="pb-2 pl-3 font-medium">Inventory, days</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.quarter} className="border-t border-rule">
                <td className="py-1.5 text-left">{r.quarter}</td>
                <td className="py-1.5 pl-3">{pct(r.growing, 0)}</td>
                <td className="py-1.5 pl-3"><Pts x={r.growth} /></td>
                {rpo && <td className="py-1.5 pl-3"><Pts x={r.rpoGrowth} /></td>}
                {dfd && <td className="py-1.5 pl-3"><Pts x={r.deferredGrowth} /></td>}
                {inv && <td className="py-1.5 pl-3">{r.inventoryDays?.toFixed(0) ?? "–"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-faint">
        Growth is year on year. {rpo && "Contracted revenue is signed business not yet delivered. "}
        {inv && "Inventory growing faster than sales often comes before price cuts."}
      </p>
    </Panel>
  );
}

function MarketFlow({ def, m, a }: { def: IndustryDef; m: MarketData; a: Analysis }) {
  const t = a.totals!;
  return (
    <Panel title="Investors" note="Price, volume and insider dealing">
      <IndexChart data={m.chart} name={def.name} />
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        {(["r1m", "r3m", "r6m", "r12m"] as const).map((k) => (
          <Stat key={k} label={{ r1m: "1 month", r3m: "3 months", r6m: "6 months", r12m: "12 months" }[k]} value={<Pts x={m.relative[k]} />} sub="against S&P 500" />
        ))}
        <Stat label="Buying pressure" value={m.flow == null ? "–" : `${m.flow >= 0 ? "+" : "−"}${Math.abs(m.flow).toFixed(2)}`} tone={(m.flow ?? 0) > 0.03 ? "up" : (m.flow ?? 0) < -0.03 ? "down" : undefined} sub={m.flowPrior == null ? undefined : `${m.flowPrior >= 0 ? "+" : "−"}${Math.abs(m.flowPrior).toFixed(2)} the quarter before`} />
        <Stat label="Dollars traded" value={m.volumeSurge == null ? "–" : signedPct(m.volumeSurge)} sub="this month vs past year" />
        <Stat label="In an uptrend" value={pct(t.above200, 0)} sub="above 200-day average" />
        <Stat label="Insiders buying" value={pct(t.insiderBuying, 0)} sub="of companies, 6 months" />
      </div>
      <p className="mt-4 text-[12px] leading-relaxed text-faint">Buying pressure runs from −1 to +1 and compares dollars traded near each day&apos;s high with dollars traded near its low. It estimates demand. Actual fund flow data is paid.</p>
    </Panel>
  );
}

function CompanyFlow({ fin, a }: { fin: Financials; a: Analysis }) {
  const last = fin.annual.filter((y) => y.alloc).at(-1);
  return (
    <Panel title="Companies" note="What they spend their cash on">
      {last ? <AllocationChart annual={fin.annual} /> : <p className="text-[13px] text-muted">Not enough filings report these lines.</p>}
      {a.cycle && (
        <div className="mt-4 border-t border-rule pt-4">
          <h3 className="text-[14px] font-semibold text-ink">Capital cycle: {a.cycle.stage.toLowerCase()}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{a.cycle.summary}</p>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <Stat label="Capex, share of sales" value={pct(a.cycle.capexNow)} sub={`${pct(a.cycle.capexAvg)} average`} />
            <Stat label="Operating margin" value={pct(a.cycle.marginNow)} sub={`${pct(a.cycle.marginAvg)} average`} />
          </div>
        </div>
      )}
      <p className="mt-4 text-[12px] leading-relaxed text-faint">Yearly figures from SEC filings{last ? `, through ${last.year}` : ""}. R&amp;D is an expense in the accounts and counted here as investment.</p>
    </Panel>
  );
}

function Structure({ def, m, fin, a }: { def: IndustryDef; m: MarketData | null; fin: Financials; a: Analysis }) {
  const name = (cik: number) => m?.companies.find((c) => c.cik === cik)?.ticker;
  const shares = a.shifts?.rows.filter((r) => name(r.cik)).slice(0, 10) ?? [];
  const maxShift = Math.max(0.001, ...shares.map((r) => Math.abs(r.change)));
  const last = fin.annual.at(-1);
  const pool = a.pool.length > 12 ? [...a.pool.slice(0, 7), ...a.pool.slice(-5)] : a.pool;
  const maxPool = Math.max(1, ...pool.map((r) => Math.abs(r.economicProfit)));
  const earners = a.pool.filter((r) => r.economicProfit > 0).length;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
      <Panel title="Who is winning" note={a.shiftYears ? `Share of revenue, ${a.shiftYears[0]} to ${a.shiftYears[1]}` : undefined}>
        {shares.length ? (
          <table className="num w-full text-right text-[12.5px]">
            <thead className="text-muted">
              <tr>
                <th className="pb-2 text-left font-medium">Company</th>
                <th className="pb-2 pl-3 font-medium">{a.shiftYears![0]}</th>
                <th className="pb-2 pl-3 font-medium">{a.shiftYears![1]}</th>
                <th className="w-[36%] pb-2 pl-3 font-medium"><span className="sr-only">Change, drawn</span></th>
                <th className="pb-2 pl-3 font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {shares.map((r) => (
                <tr key={r.cik} className="border-t border-rule">
                  <td className="py-1.5 text-left"><Link href={`/t/${name(r.cik)}`} className="text-brass hover:underline">{name(r.cik)}</Link></td>
                  <td className="py-1.5 pl-3 text-muted">{pct(r.from)}</td>
                  <td className="py-1.5 pl-3">{pct(r.to)}</td>
                  <td className="py-1.5 pl-3"><SignedBar x={r.change} max={maxShift} /></td>
                  <td className="whitespace-nowrap py-1.5 pl-3">{pts(r.change)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[13px] text-muted">Too few companies have five years of filings to compare.</p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Stat label="Top four companies" value={pct(last?.top4, 0)} sub="of listed revenue" />
          <Stat label="Average share move" value={a.shifts?.instability != null ? `${(a.shifts.instability * 100).toFixed(1)} pts` : "–"} sub={a.shifts?.instability == null ? undefined : a.shifts.instability <= 0.02 ? "stable (2 or less)" : "unstable (over 2)"} />
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-faint">Shares cover US filers in this list, not the whole market, and count each company&apos;s total revenue. Foreign companies that don&apos;t report in US dollars are left out.</p>
      </Panel>
      {!def.financial && (
        <Panel title="Profit pool" note={a.pool.length ? `${earners} of ${a.pool.length} earn more than their ${pct(a.wacc)} cost of capital` : undefined}>
          {pool.length >= 4 ? (
            <table className="num w-full text-right text-[12.5px]">
              <thead className="text-muted">
                <tr>
                  <th className="pb-2 text-left font-medium">Company</th>
                  <th className="w-[40%] pb-2 pl-3 font-medium"><span className="sr-only">Economic profit, drawn</span></th>
                  <th className="pb-2 pl-3 font-medium">Economic profit</th>
                  <th className="pb-2 pl-3 font-medium">Return on capital</th>
                </tr>
              </thead>
              <tbody>
                {pool.map((r) => (
                  <tr key={r.ticker} className="border-t border-rule">
                    <td className="py-1.5 text-left"><Link href={`/t/${r.ticker}`} className="text-brass hover:underline">{r.ticker}</Link></td>
                    <td className="py-1.5 pl-3"><SignedBar x={r.economicProfit} max={maxPool} /></td>
                    <td className="whitespace-nowrap py-1.5 pl-3">{big(r.economicProfit, "USD")}</td>
                    <td className="py-1.5 pl-3">{r.roic == null ? "–" : r.roic > 2 ? "over 200%" : pct(r.roic, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[13px] text-muted">{m ? "Too few companies have the figures needed." : "Waiting for balance sheets."}</p>
          )}
          <p className="mt-3 text-[12px] leading-relaxed text-faint">
            Profit after a 24% tax, minus a charge for the capital tied up in the business. Cost of capital: Damodaran, January 2026.{a.pool.length > 12 && " Showing the top 7 and bottom 5."}
          </p>
        </Panel>
      )}
    </div>
  );
}

const BUCKETS = [
  { label: "Over 20% growth", test: (g: number) => g > 0.2 },
  { label: "10% to 20%", test: (g: number) => g > 0.1 && g <= 0.2 },
  { label: "Under 10%", test: (g: number) => g <= 0.1 },
];
function Valuation({ def, m, a }: { def: IndustryDef; m: MarketData; a: Analysis }) {
  const t = a.totals!;
  const points = valuePoints(m.companies);
  const f = fit(points);
  const buckets = BUCKETS.map((b) => {
    const xs = points.filter((p) => b.test(p.x));
    return { label: b.label, n: xs.length, v: median(xs.map((p) => p.y)) };
  });
  const top = Math.max(1, ...buckets.map((b) => b.v ?? 0));
  const cheap = f ? [...points].sort((p, q) => p.y / Math.max(0.3, f.at(p.x)) - q.y / Math.max(0.3, f.at(q.x))) : [];
  const g = a.implied;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
      <Panel title="What you pay">
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          <Stat label="Forward P/E, group" value={mult(t.forwardPE)} sub={`${mult(t.medianPE)} typical company`} />
          {def.financial ? <Stat label="Price to book" value={mult(t.priceToBook)} sub="typical company" /> : <Stat label="EV to next-year sales" value={mult(t.evSalesNtm)} sub="typical company" />}
          {def.financial ? <Stat label="Return on equity" value={pct(t.roe)} sub="typical company" /> : <Stat label="Free cash flow yield" value={pct(t.fcfYield)} sub="group" />}
          <Stat label="Expected sales growth" value={pct(t.growthNext)} sub="next fiscal year" />
          <Stat label="EPS estimate change" value={<Pts x={t.epsChange90} />} sub="typical, 90 days" />
          <Stat label="Analyst target" value={<Pts x={t.targetUpside} digits={0} />} sub="typical upside" />
        </div>
        {g && (
          <div className="mt-5 border-t border-rule pt-4">
            <h3 className="text-[14px] font-semibold text-ink">Growth built into today&apos;s prices</h3>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <Stat label="Prices need" value={g.capped ? (g.growth > 0.3 ? "Over 60%" : "Below −10%") : pct(g.growth)} sub="a year for 10 years" tone={a.outlook && g.growth > a.outlook.base10 + 0.03 ? "down" : a.outlook && g.growth < a.outlook.base10 - 0.02 ? "up" : undefined} />
              <Stat label="Base outlook" value={pct(a.outlook?.base10)} sub="a year for 10 years" />
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              A reverse DCF on {g.companies} companies together, worth {big(g.ev, "USD")}. Assumes a {pct(g.wacc)} cost of capital and an operating margin {pct(g.marginNow, 0) === pct(g.margin, 0) ? `holding at ${pct(g.margin, 0)}` : `going from ${pct(g.marginNow, 0)} to ${pct(g.margin, 0)} over five years`}.
            </p>
          </div>
        )}
      </Panel>
      {!def.financial && (
        <Panel title="Growth against price" note={f ? (f.slope > 0 ? `Growth explains ${pct(f.r2, 0)} of the differences in EV to sales` : "Faster growers aren't priced higher here") : undefined}>
          {points.length >= 5 ? (
            <>
              <GrowthValueScatter pts={points} />
              {f && f.slope > 0 && cheap.length >= 8 && (
                <p className="mt-2 text-[13px] text-muted">
                  Cheapest for their growth: <span className="text-ink">{cheap.slice(0, 3).map((p) => p.ticker).join(", ")}</span>. Dearest: <span className="text-ink">{cheap.slice(-3).reverse().map((p) => p.ticker).join(", ")}</span>. Margins and risk explain part of the gap.
                </p>
              )}
              <table className="num mt-4 w-full text-[12.5px]">
                <caption className="sr-only">Median EV to next-year sales by growth</caption>
                <tbody>
                  {buckets.map((b) => (
                    <tr key={b.label} className="border-t border-rule">
                      <td className="whitespace-nowrap py-1.5 pr-3 text-muted">{b.label}</td>
                      <td className="w-1/2 py-1.5"><div className="h-[10px] rounded-r-[3px] bg-brass" style={{ width: `${((b.v ?? 0) / top) * 100}%` }} /></td>
                      <td className="py-1.5 pl-3 text-right">{mult(b.v)}</td>
                      <td className="whitespace-nowrap py-1.5 pl-3 text-right text-faint">{b.n} {b.n === 1 ? "company" : "companies"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="text-[13px] text-muted">Too few companies have revenue estimates.</p>
          )}
        </Panel>
      )}
    </div>
  );
}

function DriverCard({ d }: { d: DriverReading }) {
  const s = d.series;
  const lo = Math.min(...s.map((p) => p.v));
  const hi = Math.max(...s.map((p) => p.v));
  const line = s.map((p, i) => `${(i / Math.max(1, s.length - 1)) * 200},${38 - ((p.v - lo) / (hi - lo || 1)) * 36}`).join(" ");
  const c = d.change3m;
  return (
    <div className="flex flex-col gap-1 rounded-[5px] border border-rule bg-paper/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] text-muted">{d.label}</span>
        {d.good !== 0 && <span className={clsx("shrink-0 rounded-[3px] px-1.5 py-0.5 text-[11.5px] font-semibold", d.vote > 0 ? "bg-up-soft text-up" : d.vote < 0 ? "bg-down-soft text-down" : "bg-sunk text-muted")}>{d.vote > 0 ? "Helping" : d.vote < 0 ? "Hurting" : "Flat"}</span>}
      </div>
      <div className="num text-[17px] font-semibold">{driverValue(d)}</div>
      {s.length > 2 && (
        <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="h-[38px] w-full" aria-hidden>
          <polyline points={line} fill="none" stroke="var(--muted)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <p className="num mt-auto text-[11.5px] text-faint">
        {c != null && `${c >= 0 ? "+" : "−"}${d.as === "level" ? Math.abs(c).toFixed(1) : `${Math.abs(c * 100).toFixed(d.as === "pct" ? 2 : 1)} pts`} in 3 months · `}
        FRED {d.id} · {new Date(`${d.asOf}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
      </p>
    </div>
  );
}

function MacroLink({ def, m, drivers }: { def: IndustryDef; m: Loaded<MarketData>; drivers: Loaded<MacroDrivers> }) {
  const regime = useMacro();
  const s = m.data?.sensitivities ?? [];
  const max = Math.max(0.001, ...s.map((x) => Math.abs(x.beta)));
  const real = s.filter(isRealLink);
  const lead = regime.data?.regime.favoured.includes(def.etf);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {regime.data && (
        <Panel title="Market regime" note={<Link href="/industries#macro" className="text-brass hover:underline">See all the macro data</Link>}>
          <p className="text-[16px] font-semibold">{regime.data.regime.name}</p>
          <p className="mt-1 max-w-[80ch] text-[13px] leading-relaxed text-muted">
            {regime.data.regime.summary} {lead && `${def.name} (${def.etf}) is among the groups that usually lead here.`}
          </p>
        </Panel>
      )}
      <Gate l={drivers} what="economic data" title="Economic data behind it" h={120}>
        {(d) => (
          <Panel title="Economic data behind it" note="Tags show the 3-month direction and what it means here">
            {d.drivers.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {d.drivers.map((x) => (
                  <DriverCard key={x.id} d={x} />
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-muted">FRED returned none of the series for this industry.</p>
            )}
            {d.missing.length > 0 && <p className="mt-3 text-[11.5px] text-faint">Not available right now: {d.missing.join(", ")}.</p>}
          </Panel>
        )}
      </Gate>
      <Gate l={m} what="price sensitivities" title="What moves it" h={160}>
        {() => (
          <Panel title="What moves it" note="Weekly moves beyond the S&P 500, last 2 years">
            <div className="overflow-x-auto">
              <table className="num w-full min-w-[620px] text-right text-[12.5px]">
                <thead className="text-muted">
                  <tr>
                    <th className="pb-2 text-left font-medium">When this moves</th>
                    <th className="w-[30%] pb-2 pl-3 font-medium"><span className="sr-only">Effect, drawn</span></th>
                    <th className="pb-2 pl-3 font-medium">Industry moves</th>
                    <th className="pb-2 pl-3 text-left font-medium">Evidence</th>
                    <th className="pb-2 pl-3 font-medium">Push from last 3 months</th>
                  </tr>
                </thead>
                <tbody>
                  {[...s].sort((x, y) => Math.abs(y.t) - Math.abs(x.t)).map((x) => {
                    const ok = isRealLink(x);
                    return (
                      <tr key={x.id} className={clsx("border-t border-rule", !ok && "text-faint")}>
                        <td className="py-1.5 text-left">{x.label} {x.step}</td>
                        <td className={clsx("py-1.5 pl-3", !ok && "opacity-35")}><SignedBar x={x.beta} max={max} /></td>
                        <td className="py-1.5 pl-3">{signedPct(x.beta, 1)}</td>
                        <td className="py-1.5 pl-3 text-left">{ok ? "Solid" : "Too weak to use"}</td>
                        <td className="py-1.5 pl-3">{ok ? <Pts x={pushOf(x)} /> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              {real.length ? "These are past patterns, each measured on its own, so the pushes overlap and shouldn't be added up." : "None of these has moved the group reliably over the last two years. It trades on its own news."} Solid means a t-statistic of 2.5 or more.
            </p>
          </Panel>
        )}
      </Gate>
    </div>
  );
}

type SortKey = "ticker" | "marketCap" | "growth" | "opMargin" | "roic" | "growthNext" | "epsChange90" | "evSales" | "forwardPE" | "r3m" | "r12m";
interface TableRow extends CompanyRow {
  growth: number | null;
  margin: number | null;
  roic: number | null;
  evSales: number | null;
}
function Companies({ def, m, a, fins }: { def: IndustryDef; m: MarketData; a: Analysis; fins: Map<number, CompanyFin> }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "marketCap", dir: -1 });
  const [all, setAll] = useState(false);
  const cols: { key: SortKey; label: string; title: string }[] = [
    { key: "marketCap", label: "Market cap", title: "Market value of all shares" },
    { key: "growth", label: "Growth", title: "Latest quarter revenue against a year earlier" },
    { key: "opMargin", label: def.financial ? "Net margin" : "Op margin", title: "Last twelve months, from filings where available" },
    ...(def.financial ? [] : [{ key: "roic" as const, label: "ROIC", title: "After-tax operating profit over capital invested" }]),
    { key: "growthNext", label: "Next year", title: "Consensus revenue growth, next fiscal year" },
    { key: "epsChange90", label: "EPS est. 90d", title: "Change in next year's EPS estimate over 90 days" },
    ...(def.financial ? [] : [{ key: "evSales" as const, label: "EV/sales", title: "Enterprise value to next-twelve-month revenue" }]),
    { key: "forwardPE", label: "Fwd P/E", title: "Price to next year's expected earnings" },
    { key: "r3m", label: "3m", title: "Share price return" },
    { key: "r12m", label: "12m", title: "Share price return" },
  ];
  const rows = useMemo(() => {
    const pool = new Map(a.pool.map((p) => [p.ticker, p.roic]));
    const list: TableRow[] = m.companies.map((c) => {
      const f = c.cik != null ? fins.get(c.cik) : undefined;
      return {
        ...c,
        growth: f?.growth ?? c.revenueGrowth,
        margin: f?.ttmRevenue && f.ttmProfit != null ? f.ttmProfit / f.ttmRevenue : def.financial ? null : c.opMargin,
        roic: pool.get(c.ticker) ?? null,
        evSales: c.ev != null && c.ntmRevenue ? c.ev / c.ntmRevenue : null,
      };
    });
    const val = (r: TableRow) => (sort.key === "opMargin" ? r.margin : r[sort.key]);
    return list.sort((x, y) => {
      const p = val(x);
      const q = val(y);
      if (p == null || q == null) return p == null ? (q == null ? 0 : 1) : -1;
      return (p < q ? -1 : p > q ? 1 : 0) * sort.dir;
    });
  }, [m, a.pool, fins, sort, def.financial]);
  const shown = all ? rows : rows.slice(0, 20);
  const cell = "whitespace-nowrap py-1.5 pl-3";
  return (
    <Panel title="Companies" note={m.listed > m.companies.length ? `The ${m.companies.length} largest of ${m.listed} listed` : `${m.companies.length} companies`}>
      <div className="overflow-x-auto">
        <table className="num w-full min-w-[960px] text-right text-[12.5px]">
          <thead className="text-muted">
            <tr>
              {[{ key: "ticker" as const, label: "Company", title: "" }, ...cols].map((c) => (
                <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={clsx("pb-2 font-medium", c.key === "ticker" ? "sticky left-0 bg-surface text-left" : "pl-3")}>
                  <button type="button" title={c.title || undefined} onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : c.key === "ticker" ? 1 : -1 }))} className="inline-flex items-center gap-1 hover:text-ink">
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.ticker} className="border-t border-rule">
                <td className="sticky left-0 bg-surface py-1.5 text-left">
                  <Link href={`/t/${r.ticker}`} className="font-semibold text-brass hover:underline">{r.ticker}</Link>
                  <span className="ml-2 hidden max-w-[190px] truncate align-bottom text-faint sm:inline-block">{r.name}</span>
                </td>
                <td className={cell}>{big(r.marketCap, "USD")}</td>
                <td className={cell}><Pts x={r.growth} /></td>
                <td className={cell}>{pct(r.margin)}</td>
                {!def.financial && <td className={cell}>{r.roic == null ? "–" : r.roic > 2 ? "over 200%" : pct(r.roic, 0)}</td>}
                <td className={cell}><Pts x={r.growthNext} /></td>
                <td className={cell}><Pts x={r.epsChange90} /></td>
                {!def.financial && <td className={cell}>{mult(r.evSales)}</td>}
                <td className={cell}>{r.forwardPE != null && r.forwardPE < 0 ? <span className="text-faint">loss</span> : mult(r.forwardPE)}</td>
                <td className={cell}><Pts x={r.r3m} digits={0} /></td>
                <td className={cell}><Pts x={r.r12m} digits={0} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 20 && (
        <button type="button" onClick={() => setAll((x) => !x)} className="mt-3 text-[13px] text-brass hover:underline">
          {all ? "Show the first 20" : `Show all ${rows.length}`}
        </button>
      )}
      <p className="mt-3 text-[12px] leading-relaxed text-faint">
        Estimates and price history cover the {a.totals?.detailed} largest, which hold {pct(a.totals?.detailedCap, 0)} of the value. {def.note} {m.notes.join(" ")}
      </p>
    </Panel>
  );
}

function SaveGroup({ def }: { def: IndustryDef }) {
  const saved = useSavedBaskets();
  const symbols = def.core.join(",");
  const mine = saved.find((b) => b.symbols === symbols);
  const [name, setName] = useState(mine?.name ?? (def.name === "Your list" ? "" : def.name));
  if (mine)
    return (
      <button type="button" onClick={() => removeBasket(symbols)} className="rounded-[3px] border border-rule px-3 py-2 text-[13px] text-brass hover:opacity-80">
        Remove from your groups
      </button>
    );
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) saveBasket({ name: name.trim().slice(0, 60), symbols });
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name this group" placeholder="Name this group" className="w-[170px] rounded-[3px] border border-rule bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-faint focus-visible:border-brass" />
      <button type="submit" disabled={!name.trim()} className="rounded-[3px] border border-rule px-3 py-2 text-[13px] text-brass hover:opacity-80 disabled:opacity-50">
        Save
      </button>
    </form>
  );
}

function SectionNav() {
  const [on, setOn] = useState(SECTIONS[0].id);
  useEffect(() => {
    const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setOn(e.target.id)), { rootMargin: "-110px 0px -65% 0px" });
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) seen.observe(el);
    });
    return () => seen.disconnect();
  }, []);
  return (
    <nav aria-label="Sections" className="mx-auto flex max-w-[1440px] overflow-x-auto px-4 sm:px-6">
      {SECTIONS.map((s) => (
        <a key={s.id} href={`#${s.id}`} aria-current={on === s.id ? "true" : undefined} className={clsx("shrink-0 border-b-2 px-3 py-2 text-[13px]", on === s.id ? "border-brass font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}>
          {s.label}
        </a>
      ))}
    </nav>
  );
}

const Section = ({ id, title, children }: { id: string; title?: string; children: React.ReactNode }) => (
  <section id={id} data-section className="mt-10 first:mt-6">
    {title && <h2 className="mb-4 text-[18px] font-bold tracking-[-0.01em] text-ink">{title}</h2>}
    {children}
  </section>
);

export function IndustryDashboard({ def }: { def: IndustryDef }) {
  const q = `id=${encodeURIComponent(def.id)}${def.id === "custom" ? `&symbols=${encodeURIComponent(def.core.join(","))}` : ""}`;
  const market = useApi<MarketData>(`/api/industry/market?${q}`);
  // Filings wait for prices: both need the member list, and the second call then finds it cached.
  const fin = useApi<Financials>(market.loading ? null : `/api/industry/financials?${q}`);
  const macro = useApi<MacroDrivers>(`/api/industry/macro?${q}`);
  const regime = useMacro();
  const a = useMemo(() => analyse(def, market.data, fin.data, macro.data), [def, market.data, fin.data, macro.data]);
  const fins = useMemo(() => new Map((fin.data?.companies ?? []).map((c) => [c.cik, c])), [fin.data]);
  const loading = market.loading || fin.loading;
  const cap = a.totals?.cap;
  return (
    <div className="min-h-dvh">
      <IndustryHeader current={def.name}>
        <SectionNav />
      </IndustryHeader>
      <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(22px,3.2vw,32px)] font-bold leading-[1.1] tracking-[-0.02em]">{def.name}</h1>
            <p className="num mt-2 text-[13px] text-muted">
              {market.data ? (
                <>
                  {market.data.companies.length} companies worth {big(cap, "USD")}
                  {fin.data && ` · ${big(a.ttmRevenue, "USD")} revenue from ${fin.data.matched} SEC filers`}
                </>
              ) : market.error ? (
                "Prices are unavailable"
              ) : (
                "Finding the companies…"
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {def.id === "custom" && <SaveGroup def={def} />}
            <IndustryPicker label="Change industry" />
          </div>
        </div>
        <Section id="verdict">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-start">
            <HealthPanel def={def} h={a.health} a={a} loading={loading} />
            <InsightsPanel a={a} loading={loading || macro.loading} />
          </div>
        </Section>
        <Section id="outlook" title="Growth and outlook">
          <Gate l={fin} what="ten years of SEC filings (the first visit of the day can take up to a minute)" title="Growth">
            {(d) => (d.annual.length || d.quarterly.length ? <Growth key={d.asOf} def={def} fin={d} a={a} /> : null)}
          </Gate>
          {fin.data && fin.data.missing.length > 0 && <p className="mt-3 text-[11.5px] text-faint">The SEC didn&apos;t return everything: {fin.data.missing.join(", ")}. Reload in a few minutes.</p>}
        </Section>
        <Section id="money" title="Where money is going">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2 lg:items-start">
            <Gate l={market} what="prices and volume" title="Investors" h={260}>
              {(d) => (a.totals ? <MarketFlow def={def} m={d} a={a} /> : null)}
            </Gate>
            <Gate l={fin} what="company spending" title="Companies" h={260}>
              {(d) => <CompanyFlow fin={d} a={a} />}
            </Gate>
          </div>
        </Section>
        <Section id="structure" title="Structure">
          <Gate l={fin} what="market shares" title="Who is winning">
            {(d) => <Structure def={def} m={market.data} fin={d} a={a} />}
          </Gate>
        </Section>
        <Section id="valuation" title="Valuation">
          <Gate l={market} what="multiples" title="What you pay">
            {(d) => (a.totals ? <Valuation def={def} m={d} a={a} /> : null)}
          </Gate>
        </Section>
        <Section id="macro" title="Macro">
          <MacroLink def={def} m={market} drivers={macro} />
        </Section>
        <Section id="companies">
          <Gate l={market} what="companies" title="Companies" h={300}>
            {(d) => <Companies def={def} m={d} a={a} fins={fins} />}
          </Gate>
        </Section>
        <Section id="claude">
          <ClaudePanel def={def} market={market.data} fin={fin.data} macro={macro.data} regime={regime.data} a={a} ready={!loading && !!(market.data || fin.data)} />
        </Section>
        <p className="mt-8 text-[11.5px] leading-relaxed text-faint">
          Sources: SEC EDGAR, Yahoo Finance, FRED, Damodaran. {market.data && `Prices as of ${new Date(market.data.asOf).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`} For research, not investment advice.
        </p>
      </main>
    </div>
  );
}
