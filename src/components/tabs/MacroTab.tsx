"use client";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { Panel, chartColors } from "../ui";
import { sectorEtf, SECTOR_ETFS, type Group, type Indicator, type MacroSnapshot, type Quadrant } from "@/lib/macro/regime";

// The market panel is the same for every ticker: fetch it once per browser session.
let cache: MacroSnapshot | null = null;

export function useMacro() {
  const [data, setData] = useState<MacroSnapshot | null>(cache);
  const [error, setError] = useState("");
  useEffect(() => {
    if (cache) return;
    let cancelled = false;
    fetch("/api/macro")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Lookup failed");
        return j as MacroSnapshot;
      })
      .then((d) => {
        cache = d;
        if (!cancelled) setData(d);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);
  return { data, error };
}

export const GROUPS: { id: Group; title: string; note: string }[] = [
  { id: "liquidity", title: "Liquidity", note: "What the Fed and Treasury are adding or draining" },
  { id: "rates", title: "Rates and the curve", note: "Policy path and the price of money" },
  { id: "credit", title: "Credit and conditions", note: "Credit usually cracks before equities" },
  { id: "growth", title: "Growth pulse", note: "Which way the cycle is turning" },
  { id: "dollar", title: "Dollar and commodities", note: "Global liquidity and real-economy prices" },
];

const QUADS: { id: Quadrant; liq: string; growth: string }[] = [
  { id: "easing-rising", liq: "Easing", growth: "Rising" },
  { id: "tightening-rising", liq: "Tightening", growth: "Rising" },
  { id: "easing-slowing", liq: "Easing", growth: "Slowing" },
  { id: "tightening-slowing", liq: "Tightening", growth: "Slowing" },
];

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const fmtDay = (d: string | null) => (d ? DAY.format(new Date(`${d}T12:00:00`)) : "–");
const etfLabel = (s: string) => SECTOR_ETFS.find((e) => e.symbol === s)?.label ?? s;

export function fmtLevel(i: Pick<Indicator, "unit">, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "–";
  switch (i.unit) {
    case "pct":
      return `${(v * 100).toFixed(2)}%`;
    case "pp":
      return (v * 100).toFixed(2);
    case "usdTn":
      return `$${v.toFixed(2)}T`;
    case "thousands":
      return `${v.toFixed(0)}K`;
    case "usd":
      return `$${v.toFixed(2)}`;
    default:
      return v.toFixed(2);
  }
}

export function fmtChange(i: Pick<Indicator, "unit" | "latest">, c: number | null): string {
  if (c == null || !Number.isFinite(c)) return "–";
  const zero = (i.unit === "pct" || i.unit === "pp") && Math.round(Math.abs(c) * 10000) === 0;
  const s = zero ? "" : c >= 0 ? "+" : "−";
  const a = Math.abs(c);
  switch (i.unit) {
    case "pct":
    case "pp":
      return `${s}${Math.round(a * 10000)}bp`;
    case "usdTn":
      return `${s}$${(a * 1000).toFixed(0)}B`;
    case "thousands":
      return `${s}${a.toFixed(0)}K`;
    default: {
      const base = (i.latest ?? 0) - c;
      return base ? `${s}${((a / Math.abs(base)) * 100).toFixed(1)}%` : "–";
    }
  }
}

function VoteTag({ i }: { i: Indicator }) {
  if (!i.axis || i.vote == null) return null;
  const words = i.axis === "liquidity" ? ["Tightening", "Neutral", "Easing"] : ["Slowing", "Steady", "Rising"];
  return (
    <span
      className={clsx(
        "rounded-[3px] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide",
        i.vote > 0 && "bg-up-soft text-up",
        i.vote < 0 && "bg-down-soft text-down",
        i.vote === 0 && "bg-sunk text-muted",
      )}
    >
      {words[i.vote + 1]}
    </span>
  );
}

function Spark({ i }: { i: Indicator }) {
  if (i.series.length < 3) return null;
  const color = i.vote == null ? chartColors.muted : i.vote > 0 ? chartColors.up : i.vote < 0 ? chartColors.down : chartColors.muted;
  return (
    <div className="h-[38px]" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={i.series} margin={{ top: 3, right: 0, bottom: 3, left: 0 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function IndicatorCard({ i }: { i: Indicator }) {
  return (
    <div className="flex flex-col gap-1 rounded-[5px] border border-rule bg-paper/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] text-muted">{i.label}</span>
        <VoteTag i={i} />
      </div>
      <div className="flex items-baseline gap-2">
        <span className="num text-[19px] font-semibold leading-tight">{fmtLevel(i, i.latest)}</span>
        <span className="num text-[11.5px] text-faint" title="Change over 3 months / 12 months">
          {fmtChange(i, i.change3m)} 3m · {fmtChange(i, i.change12m)} 12m
        </span>
      </div>
      <Spark i={i} />
      {i.reading && <p className="text-[12px] leading-snug text-muted">{i.reading}</p>}
      <p className="mt-auto text-[10.5px] text-faint">
        {i.source} · {fmtDay(i.asOf)}
      </p>
    </div>
  );
}

export function RegimePanel({ m, sector }: { m: MacroSnapshot; sector?: string }) {
  const r = m.regime;
  const mine = sectorEtf(sector);
  const inFavour = mine ? r.favoured.includes(mine) : null;
  const meter = (score: number, votes: number) => (votes ? `${score > 0 ? "+" : score < 0 ? "−" : ""}${Math.abs(score)} of ${votes}` : "no data");
  return (
    <Panel title="Market regime" info="macroRegime" note="Liquidity first, then growth: the order Druckenmiller reads them" tour="macro-regime">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <p className="text-[20px] font-semibold leading-snug">{r.name}</p>
          <p className="mt-1.5 max-w-[62ch] text-[13px] text-muted">{r.summary}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:max-w-[420px]">
            <div>
              <div className="text-[12px] text-muted">Liquidity votes</div>
              <div className={clsx("num text-[16px] font-semibold", r.liquidity.score > 0 && "text-up", r.liquidity.score < 0 && "text-down")}>
                {r.liquidity.label} · {meter(r.liquidity.score, r.liquidity.votes)}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-muted">Growth votes</div>
              <div className={clsx("num text-[16px] font-semibold", r.growth.score > 0 && "text-up", r.growth.score < 0 && "text-down")}>
                {r.growth.label} · {meter(r.growth.score, r.growth.votes)}
              </div>
            </div>
          </div>
          {r.favoured.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="text-muted">Tends to lead here:</span>
              {r.favoured.map((s) => (
                <span key={s} className={clsx("rounded-[3px] px-1.5 py-0.5", s === mine ? "bg-brass-soft font-semibold text-brass" : "bg-sunk text-muted")}>
                  {etfLabel(s)}
                </span>
              ))}
            </div>
          )}
          {mine && inFavour != null && r.quadrant && (
            <p className={clsx("mt-2 text-[12.5px]", inFavour ? "text-up" : "text-muted")}>
              {inFavour
                ? `${etfLabel(mine)} (${mine}) is among the groups that usually lead in this regime.`
                : `${etfLabel(mine)} (${mine}) isn't among the usual leaders in this regime, so the stock has to win on its own story.`}
            </p>
          )}
        </div>
        <div>
          <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-center text-[11px]">
            <span />
            <span className="text-faint">Easing</span>
            <span className="text-faint">Tightening</span>
            {["Rising", "Slowing"].map((g) => (
              <div key={g} className="contents">
                <span className="self-center pr-1 text-right text-faint">{g}</span>
                {QUADS.filter((q) => q.growth === g).map((q) => (
                  <div
                    key={q.id}
                    className={clsx(
                      "flex h-[54px] items-center justify-center rounded-[4px] border text-[11px]",
                      r.quadrant === q.id ? "border-brass bg-brass-soft font-semibold text-brass" : "border-rule text-faint",
                    )}
                  >
                    {r.quadrant === q.id ? "Now" : ""}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-faint">
            Each indicator votes on its 3-month direction. A rule of thumb, not a backtested model.
          </p>
        </div>
      </div>
    </Panel>
  );
}

function SectorPanel({ m, sector }: { m: MacroSnapshot; sector?: string }) {
  const mine = sectorEtf(sector);
  const max = Math.max(0.01, ...m.sectors.map((s) => Math.abs(s.score ?? 0)));
  const rel = (x: number | null) => (x == null ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`);
  return (
    <Panel title="Sector leadership" note="Return minus the S&P 500 (SPY) · ranked by the average of 3, 6 and 12 months" tour="macro-sectors">
      <div className="overflow-x-auto">
        <table className="num w-full min-w-[560px] text-right text-[12.5px]">
          <thead className="text-muted">
            <tr>
              <th className="pb-2 text-left font-medium">Group</th>
              <th className="w-[38%] pb-2 pl-3 text-left font-medium">Relative strength</th>
              <th className="pb-2 pl-3 font-medium">3m</th>
              <th className="pb-2 pl-3 font-medium">6m</th>
              <th className="pb-2 pl-3 font-medium">12m</th>
            </tr>
          </thead>
          <tbody>
            {m.sectors.map((s) => {
              const w = s.score == null ? 0 : (Math.abs(s.score) / max) * 50;
              return (
                <tr key={s.symbol} className={clsx("border-t border-rule", s.symbol === mine && "bg-brass-soft")}>
                  <td className="py-1.5 text-left">
                    <span className={clsx(s.symbol === mine && "font-semibold text-brass")}>{s.label}</span>{" "}
                    <span className="text-faint">{s.symbol}</span>
                    {m.regime.favoured.includes(s.symbol) && <span className="ml-1.5 text-[10.5px] text-faint" title="Tends to lead in the current regime">◆</span>}
                  </td>
                  <td className="py-1.5 pl-3">
                    <div className="relative h-[10px] w-full rounded-[2px] bg-sunk">
                      <div className="absolute top-0 left-1/2 h-full w-px bg-rule" />
                      {s.score != null && (
                        <div
                          className={clsx("absolute top-0 h-full rounded-[2px]", s.score >= 0 ? "bg-up" : "bg-down")}
                          style={s.score >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
                        />
                      )}
                    </div>
                  </td>
                  <td className={clsx("py-1.5 pl-3", (s.rel3m ?? 0) > 0 ? "text-up" : (s.rel3m ?? 0) < 0 && "text-down")}>{rel(s.rel3m)}</td>
                  <td className={clsx("py-1.5 pl-3", (s.rel6m ?? 0) > 0 ? "text-up" : (s.rel6m ?? 0) < 0 && "text-down")}>{rel(s.rel6m)}</td>
                  <td className={clsx("py-1.5 pl-3", (s.rel12m ?? 0) > 0 ? "text-up" : (s.rel12m ?? 0) < 0 && "text-down")}>{rel(s.rel12m)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[11.5px] text-faint">
        ◆ marks groups that usually lead in the current regime. When leadership and the regime agree, the macro read is more reliable; when they don&apos;t, the
        market may be pricing a turn the data hasn&apos;t shown yet.
      </p>
    </Panel>
  );
}

export function MacroTab({ sector, children }: { sector?: string; children?: React.ReactNode }) {
  const { data, error } = useMacro();
  if (error)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Panel title="Market regime">
          <p className="text-[13px] text-muted">Couldn&apos;t load the macro data: {error}</p>
        </Panel>
        {children}
      </div>
    );
  if (!data)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Panel title="Market regime">
          <p className="text-[13px] text-muted">Reading Fed, Treasury and credit data from FRED and sector ETFs from Yahoo…</p>
          <div className="mt-4 h-[160px] animate-pulse rounded-[3px] bg-sunk" />
        </Panel>
        {children}
      </div>
    );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <RegimePanel m={data} sector={sector} />
      {children}
      {GROUPS.map((g) => {
        const items = data.indicators.filter((i) => i.group === g.id);
        if (!items.length) return null;
        return (
          <Panel key={g.id} title={g.title} note={g.note}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((i) => (
                <IndicatorCard key={i.id} i={i} />
              ))}
            </div>
          </Panel>
        );
      })}
      {data.sectors.length > 0 && <SectorPanel m={data} sector={sector} />}
      {data.missing.length > 0 && <p className="text-[11.5px] text-faint">Not available right now: {data.missing.join(", ")}.</p>}
    </div>
  );
}
