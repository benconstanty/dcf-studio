"use client";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel, Stat, chartColors, tooltipStyle } from "../ui";
import { money, pct } from "@/lib/format";
import { rateSensitivity } from "@/lib/macro/rates";
import type { Assumptions, CompanyData } from "@/lib/dcf/types";
import { useMacro } from "./MacroTab";
import { TradePanel } from "./TradePanel";
import type { Relative, TimingData } from "@/lib/macro/timing";

const cache = new Map<string, TimingData>();

export function useTiming(ticker: string, sector?: string) {
  const key = `${ticker}|${sector ?? ""}`;
  const [data, setData] = useState<TimingData | null>(cache.get(key) ?? null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (ticker === "DEMO" || cache.has(key)) return;
    let cancelled = false;
    setError("");
    fetch(`/api/timing/${encodeURIComponent(ticker)}${sector ? `?sector=${encodeURIComponent(sector)}` : ""}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Lookup failed");
        return j as TimingData;
      })
      .then((d) => {
        cache.set(key, d);
        if (!cancelled) setData(d);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [ticker, sector, key]);
  return { data, error };
}

const signed = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%`);
const tone = (x: number | null | undefined) => (x == null ? undefined : x > 0 ? "up" : x < 0 ? "down" : undefined);
const MONTH = new Intl.DateTimeFormat("en-US", { month: "short" });
const DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

function relSub(r: Relative | null) {
  if (!r) return "No data";
  return `3m ${signed(r.rel3m)} · 6m ${signed(r.rel6m)} · 12m ${signed(r.rel12m)}`;
}

function RateSensitivityPanel({ a, currency, price }: { a: Assumptions; currency: string; price: number | null }) {
  const r = useMemo(() => rateSensitivity(a), [a]);
  const dur = r.duration;
  return (
    <Panel title="Rate sensitivity" note="Risk-free rate, cost of debt and any typed-in WACC moved together; terminal growth held">
      <div className="overflow-x-auto">
        <table className="num w-full min-w-[460px] text-right text-[13px]">
          <thead className="text-muted">
            <tr>
              <th className="pb-2 text-left font-medium">Rates move</th>
              {r.rows.map((x) => (
                <th key={x.shift} className={clsx("pb-2 pl-3 font-medium", x.shift === 0 && "text-ink")}>
                  {x.shift === 0 ? "Today" : `${x.shift > 0 ? "+" : "−"}${Math.abs(x.shift * 10000)}bp`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-rule">
              <td className="py-1.5 text-left text-muted">Value per share</td>
              {r.rows.map((x) => (
                <td key={x.shift} className={clsx("py-1.5 pl-3", x.shift === 0 && "font-semibold", price != null && price > 0 && x.value >= price ? "text-up" : "text-down")}>
                  {money(x.value, currency)}
                </td>
              ))}
            </tr>
            <tr className="border-t border-rule">
              <td className="py-1.5 text-left text-muted">Change</td>
              {r.rows.map((x) => (
                <td key={x.shift} className="py-1.5 pl-3 text-faint">
                  {x.shift === 0 ? "–" : signed(x.change)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-muted">
        {dur == null
          ? "The model has no positive value to measure against."
          : `About ${Math.abs(dur * 100).toFixed(0)}% of value per share moves with each 1-point change in rates${
              Number.isFinite(r.terminalShare) ? `, and ${pct(r.terminalShare, 0)} of value sits in the terminal` : ""
            }. ${dur > 0.15 ? "That's long duration: the regime's real-yield direction matters a lot for this one." : dur > 0.08 ? "Moderate duration." : "Short duration: rates are a smaller factor than the business."} Green values are above today's price.`}
      </p>
    </Panel>
  );
}

export function StockTiming({
  c,
  a,
  price,
  value,
}: {
  c: CompanyData;
  a: Assumptions;
  price: number | null;
  value: number;
}) {
  const { ticker, sector, currency } = c;
  const { data, error } = useTiming(ticker, sector);
  const { data: macro } = useMacro();
  const t = data?.trend;
  const rev = data?.revisions;
  const fy = rev?.periods.find((p) => p.period === "0y") ?? rev?.periods[0];

  return (
    <>
      <Panel title="This stock's timing" note="Is price confirming, and is the Street moving your way?" tour="macro-stock">
        {ticker === "DEMO" ? (
          <p className="text-[13px] text-muted">The sample company has no price history or analyst estimates. Open a real ticker for trend, relative strength and revisions.</p>
        ) : error ? (
          <p className="text-[13px] text-muted">Couldn&apos;t load price and estimate data: {error}</p>
        ) : !data ? (
          <div className="h-[200px] animate-pulse rounded-[3px] bg-sunk" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat
                label="Trend"
                value={t?.verdict ?? "–"}
                tone={t?.verdict === "Uptrend" ? "up" : t?.verdict === "Downtrend" ? "down" : undefined}
                sub={t ? `${signed(t.vs50)} vs 50d · ${signed(t.vs200)} vs 200d` : "No price history"}
              />
              <Stat
                label="Against the market"
                value={data.vsMarket?.verdict ?? "–"}
                tone={data.vsMarket?.verdict === "Leading" ? "up" : data.vsMarket?.verdict === "Lagging" ? "down" : undefined}
                sub={relSub(data.vsMarket)}
              />
              <Stat
                label={data.sectorEtf ? `Against its sector (${data.sectorEtf})` : "Against its sector"}
                value={data.vsSector?.verdict ?? "–"}
                tone={data.vsSector?.verdict === "Leading" ? "up" : data.vsSector?.verdict === "Lagging" ? "down" : undefined}
                sub={data.vsSector ? relSub(data.vsSector) : "No sector ETF for this sector"}
              />
              <Stat
                label="EPS estimates, 90 days"
                value={rev?.verdict ?? "–"}
                tone={rev?.verdict === "Rising" ? "up" : rev?.verdict === "Falling" ? "down" : undefined}
                sub={fy ? `${fy.label}: ${signed(fy.chg90)} · ${fy.up30 ?? 0} up, ${fy.down30 ?? 0} down in 30d` : "No consensus estimates"}
              />
            </div>
            {t && t.chart.length > 5 && (
              <div className="mt-5 h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={t.chart} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={chartColors.rule} vertical={false} />
                    <XAxis
                      dataKey="d"
                      tickFormatter={(d: string) => MONTH.format(new Date(`${d}T12:00:00`))}
                      tick={{ fill: chartColors.faint, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={28}
                    />
                    <YAxis domain={["auto", "auto"]} tick={{ fill: chartColors.faint, fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                    <Tooltip {...tooltipStyle} formatter={(v, n) => [money(Number(v), currency), n === "price" ? "Close" : "200-day average"]} />
                    <Line type="monotone" dataKey="price" stroke={chartColors.ink} strokeWidth={1.6} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="sma200" stroke={chartColors.brass} strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {t && (
              <p className="mt-2 text-[12px] text-faint">
                Weekly closes over the past year, with the 200-day average dashed. {signed(t.fromHigh)} from the 52-week high · 3m {signed(t.r3m)} · 6m{" "}
                {signed(t.r6m)} · 12m {signed(t.r12m)}.
              </p>
            )}
          </>
        )}
      </Panel>

      {rev && rev.periods.length > 0 && (
        <Panel title="Estimate revisions" note="Consensus EPS now and in the past 90 days · Yahoo">
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[620px] text-right text-[13px]">
              <thead className="text-muted">
                <tr>
                  <th className="pb-2 text-left font-medium">Period</th>
                  <th className="pb-2 pl-3 font-medium">Now</th>
                  <th className="pb-2 pl-3 font-medium">30 days ago</th>
                  <th className="pb-2 pl-3 font-medium">90 days ago</th>
                  <th className="pb-2 pl-3 font-medium">30d change</th>
                  <th className="pb-2 pl-3 font-medium">90d change</th>
                  <th className="pb-2 pl-3 font-medium" title="Analysts raising / cutting in the last 30 days">Up / down</th>
                </tr>
              </thead>
              <tbody>
                {rev.periods.map((p) => (
                  <tr key={p.period} className="border-t border-rule">
                    <td className="py-1.5 text-left">{p.label}</td>
                    <td className="py-1.5 pl-3 font-semibold">{money(p.current, currency)}</td>
                    <td className="py-1.5 pl-3 text-muted">{money(p.ago30, currency)}</td>
                    <td className="py-1.5 pl-3 text-muted">{money(p.ago90, currency)}</td>
                    <td className={clsx("py-1.5 pl-3", tone(p.chg30) === "up" && "text-up", tone(p.chg30) === "down" && "text-down")}>{signed(p.chg30)}</td>
                    <td className={clsx("py-1.5 pl-3", tone(p.chg90) === "up" && "text-up", tone(p.chg90) === "down" && "text-down")}>{signed(p.chg90)}</td>
                    <td className="py-1.5 pl-3 text-muted">
                      {p.up30 ?? 0} / {p.down30 ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12px] text-faint">
            The market prices the change, not the level. Rising estimates with the stock still lagging can be an opening; falling estimates under a strong chart are a
            warning.
          </p>
        </Panel>
      )}

      <TradePanel c={c} a={a} price={price} value={value} macro={macro} timing={data} />

      <RateSensitivityPanel a={a} currency={currency} price={price} />

      {data && data.catalysts.length > 0 && (
        <Panel title="Next catalysts" note="When the change could show up">
          <ul className="grid gap-2 text-[13px]">
            {data.catalysts.map((c) => (
              <li key={c.label + c.date} className="flex items-baseline justify-between gap-4 border-t border-rule pt-2 first:border-t-0 first:pt-0">
                <span>{c.label}</span>
                <span className="num text-muted">
                  {DAY.format(new Date(`${c.date}T12:00:00`))}
                  {c.estimate ? " (estimated)" : ""}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
