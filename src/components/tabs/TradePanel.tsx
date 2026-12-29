"use client";
import { useMemo } from "react";
import clsx from "clsx";
import { Check, Minus, X } from "lucide-react";
import { Panel, Stat } from "../ui";
import { Field } from "../Field";
import { money, mult, pct } from "@/lib/format";
import { useModel } from "@/lib/store";
import { computeWacc } from "@/lib/dcf/engine";
import { defaultForwardPe, forwardView, setupChecks, suggestSize } from "@/lib/macro/trade";
import type { Assumptions, CompanyData } from "@/lib/dcf/types";
import type { MacroSnapshot } from "@/lib/macro/regime";
import type { TimingData } from "@/lib/macro/timing";

const signed = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%`);
const CONVICTION = ["", "Starter", "Some", "Solid", "High", "Highest"];

/** Defaults for the 18-month view and the exit, from the Street and the chart. */
export function tradeDefaults(c: CompanyData, price: number | null, t: TimingData | null) {
  const next = c.street?.years.find((y) => y.label.startsWith("Next")) ?? c.street?.years.at(-1);
  const eps = next?.eps && next.eps > 0 ? next.eps : null;
  const { pe, basis } = defaultForwardPe(c.historicals, eps, price);
  const sma = t?.trend?.sma200 ?? null;
  const stop = price ? Math.max(sma != null && sma < price ? sma : 0, price * 0.85) : null;
  return { eps, pe, basis, stop };
}

export function TradePanel({
  c,
  a,
  price,
  value,
  macro,
  timing,
}: {
  c: CompanyData;
  a: Assumptions;
  price: number | null;
  value: number;
  macro: MacroSnapshot | null;
  timing: TimingData | null;
}) {
  const story = useModel((s) => s.story);
  const setStory = useModel((s) => s.setStory);
  const ccy = c.currency;
  const d = tradeDefaults(c, price, timing);
  const eps = story.forwardEps ?? d.eps ?? 0;
  const pe = story.forwardPe ?? d.pe;
  const conviction = story.conviction ?? 3;
  const stop = story.stopPrice ?? d.stop ?? 0;
  const ke = computeWacc(a).costOfEquity;
  const fwd = forwardView(eps, pe, price, ke);
  const checks = useMemo(() => setupChecks(macro, timing, c.sector), [macro, timing, c.sector]);
  const size = suggestSize(conviction, timing?.trend?.vol ?? null, checks);
  const passed = checks.filter((k) => k.ok).length;
  const known = checks.filter((k) => k.ok != null).length;
  const broken = price != null && stop > 0 && price < stop;

  return (
    <>
      <Panel title="18 months out" info="forward18m" note="Never invest in the present: what will the market pay for next year's earnings?" tour="macro-forward">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
          <div className="grid gap-4">
            <Field
              label="Next fiscal year EPS"
              value={eps}
              onChange={(v) => setStory({ forwardEps: v })}
              unit="num"
              decimals={2}
              min={0}
              max={Math.max(10, (d.eps ?? 5) * 3)}
              step={0.05}
              defaultValue={d.eps ?? undefined}
              hint={d.eps ? `Street consensus ${money(d.eps, ccy)}` : "No Street estimate: type your own"}
            />
            <Field
              label="P/E the market pays then"
              value={pe}
              onChange={(v) => setStory({ forwardPe: v })}
              unit="x"
              decimals={1}
              min={3}
              max={80}
              step={0.5}
              defaultValue={d.pe}
              hint={
                d.basis === "history"
                  ? "Starts at the stock's own median year-end P/E. Ask what multiple fits the story 18 months from now."
                  : d.basis === "today"
                    ? "Too few profitable years for a median, so this is today's forward P/E, which gives back today's price. Type your own."
                    : "A placeholder. Ask what multiple fits the story 18 months from now."
              }
            />
          </div>
          <div>
            {fwd ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Price in 18 months" value={money(fwd.target, ccy)} sub={`${money(fwd.eps, ccy)} × ${mult(fwd.pe)}`} />
                <Stat label="Return a year" value={signed(fwd.annualReturn)} tone={fwd.annualReturn == null ? undefined : fwd.annualReturn > ke ? "up" : fwd.annualReturn < 0 ? "down" : undefined} sub={`vs cost of equity ${pct(ke)}`} />
                <Stat label="Worth today" value={money(fwd.presentValue, ccy)} sub="Target discounted back" />
                <Stat
                  label="Against the DCF"
                  value={Number.isFinite(value) && value > 0 ? signed(fwd.presentValue / value - 1) : "–"}
                  sub={`DCF ${money(value, ccy)} per share`}
                />
              </div>
            ) : (
              <p className="text-[13px] text-muted">Needs a positive EPS estimate and P/E.</p>
            )}
            <p className="mt-4 text-[12.5px] text-muted">
              The DCF asks what the business is worth. This asks what the market will pay for it in 18 months if next year&apos;s earnings come in. When both point the same way,
              the idea has a value case and a price path. When the forward view is far above the DCF, you are relying on the multiple holding up.
            </p>
          </div>
        </div>
      </Panel>

      <Panel title="Setup, size and exit" info="timingSetup" note="Concentrate when it lines up; cut fast when the thesis breaks" tour="macro-trade">
        <div className="grid gap-6 lg:grid-cols-3">
          <div>
            <h3 className="mb-2 text-[12.5px] font-semibold text-muted">
              Setup · {passed} of {known || checks.length} line up
            </h3>
            <ul className="grid gap-1.5 text-[13px]">
              {checks.map((k) => (
                <li key={k.id} className="flex items-start gap-2">
                  {k.ok == null ? (
                    <Minus className="mt-0.5 size-4 shrink-0 text-faint" aria-label="No data" />
                  ) : k.ok ? (
                    <Check className="mt-0.5 size-4 shrink-0 text-up" aria-label="Yes" />
                  ) : (
                    <X className="mt-0.5 size-4 shrink-0 text-down" aria-label="No" />
                  )}
                  <span>
                    {k.label}
                    <span className="block text-[11.5px] text-faint">{k.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-[12.5px] font-semibold text-muted">Conviction and size</h3>
            <div role="radiogroup" aria-label="Conviction" className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={conviction === n}
                  onClick={() => setStory({ conviction: n })}
                  className={clsx(
                    "num h-8 flex-1 rounded-[3px] border text-[13px]",
                    conviction === n ? "border-brass bg-brass-soft font-semibold text-brass" : "border-rule text-muted hover:text-ink",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] text-faint">{CONVICTION[conviction]} conviction</p>
            <div className="mt-3">
              <Stat label="Suggested starting size" value={pct(size.size, 1)} sub={`${pct(size.base, 1)} base × ${size.volScale.toFixed(2)} volatility × ${size.setupScale.toFixed(2)} setup`} />
            </div>
            <p className="mt-2 text-[11.5px] text-faint">
              Share of the portfolio. Volatility scales toward a 30% a year norm{timing?.trend?.vol != null ? ` (this stock ${pct(timing.trend.vol, 0)})` : ""}. A rule of thumb to
              think with, not advice.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-[12.5px] font-semibold text-muted">Where the thesis is wrong</h3>
            <Field
              label="Exit price"
              value={stop}
              onChange={(v) => setStory({ stopPrice: v })}
              unit="num"
              decimals={2}
              min={0}
              max={Math.max(10, (price ?? 100) * 1.5)}
              step={0.5}
              defaultValue={d.stop ?? undefined}
              hint="Starts at the higher of the 200-day average and 15% below today."
            />
            <p className={clsx("mt-2 text-[12.5px]", broken ? "font-semibold text-down" : "text-muted")}>
              {price == null || !(stop > 0)
                ? "Set an exit price."
                : broken
                  ? `Price ${money(price, ccy)} is below your exit line. Re-examine the thesis before anything else.`
                  : `Price is ${signed(price / stop - 1)} above your exit line.`}
            </p>
            <label className="mt-3 block">
              <span className="mb-1 block text-[12px] text-muted">I&apos;m wrong if…</span>
              <textarea
                value={story.killCriteria ?? ""}
                onChange={(e) => setStory({ killCriteria: e.target.value })}
                rows={3}
                placeholder="Measurable signals that would make you sell."
                className="w-full resize-y rounded-[3px] border border-rule bg-sunk p-2 text-[13px] outline-none placeholder:text-faint focus-visible:border-brass"
              />
            </label>
          </div>
        </div>
      </Panel>
    </>
  );
}
