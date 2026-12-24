"use client";
import { useMemo } from "react";
import clsx from "clsx";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel, Stat, chartColors, tooltipStyle } from "../ui";
import { Field } from "../Field";
import { InfoTip } from "../InfoTip";
import { useModel } from "@/lib/store";
import { driverImpacts, investmentRates, rappaport, withInvestmentRates, type DriverId } from "@/lib/dcf/rappaport";
import { big, mm, money, pct, signedPct } from "@/lib/format";
import { terms, type LessonId } from "@/lib/learn";
import type { Assumptions, Valuation } from "@/lib/dcf/types";

const cents = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}¢` : "–");

export function DriversTab({ v, a, currency, lastFy }: { v: Valuation; a: Assumptions; currency: string; lastFy: number }) {
  const T = terms(a.approach);
  const set = useModel((s) => s.set);
  const d = useModel((s) => s.defaults)!;
  const r = useMemo(() => rappaport(a, v), [a, v]);
  const impacts = useMemo(() => driverImpacts(a), [a]);
  const rates = investmentRates(a);
  const dRates = investmentRates(d);
  const base = v.valuePerShare;
  const fy = (t: number) => `FY${String(lastFy + t).slice(-2)}`;

  const rows: { id: DriverId; n: number; label: string; model: string; info: LessonId }[] = [
    {
      id: "growth",
      n: 1,
      label: "Sales growth",
      model: `${pct(a.revenueGrowth)} for ${a.highGrowthYears} yrs, then fades to ${pct(a.terminalGrowth)}`,
      info: "revenueGrowth",
    },
    {
      id: "margin",
      n: 2,
      label: T.eq ? "Pre-tax margin" : "Operating profit margin",
      model: `${pct(a.currentMargin)} today → ${pct(a.targetMargin)} by year ${a.marginConvergenceYear}`,
      info: T.marginTargetLesson,
    },
    {
      id: "tax",
      n: 3,
      label: "Cash tax rate",
      model: `${pct(a.effectiveTaxRate)} → ${pct(a.marginalTaxRate)}`,
      info: "marginalTaxRate",
    },
    ...(T.eq
      ? [
          {
            id: "reinvestment" as const,
            n: 4,
            label: "Equity retained to grow",
            model: `${cents(rates.total)} per $1 of new revenue`,
            info: "salesToEquity" as LessonId,
          },
        ]
      : [
          {
            id: "fixed" as const,
            n: 4,
            label: "Incremental fixed capital",
            model: `${cents(rates.fixed)} per $1 of new revenue`,
            info: "fixedCapital" as LessonId,
          },
          {
            id: "working" as const,
            n: 5,
            label: "Incremental working capital",
            model: `${cents(rates.working)} per $1 of new revenue`,
            info: "workingCapital" as LessonId,
          },
        ]),
    {
      id: "duration",
      n: T.eq ? 5 : 6,
      label: "Value growth duration",
      model: `${a.highGrowthYears} yrs of high growth · SVA positive ${r.valueGrowthDuration} of ${r.years.length} yrs`,
      info: "valueGrowthDuration",
    },
    { id: "rate", n: T.eq ? 6 : 7, label: T.eq ? "Cost of equity" : "Cost of capital", model: pct(v.wacc.wacc, 2), info: T.rateLesson },
  ];
  const byId = Object.fromEntries(impacts.map((x) => [x.id, x]));
  const maxSwing = Math.max(...rows.map((row) => Math.abs((byId[row.id]?.value ?? base) - base)), 1e-9);

  const chart = r.years.map((y) => ({ name: fy(y.year), sva: y.sva / 1e6 }));
  const growthValue = v.equityValue - r.equityValue;

  return (
    <div className="grid gap-5">
      <Panel
        title="Rappaport's seven value drivers"
        info="rappaport"
        tour="drivers"
        note="Value per share when one driver moves a step in the company's favour"
      >
        {T.eq && (
          <p className="mb-3 text-[12px] leading-snug text-faint">
            Rappaport built the model for operating companies. On the equity approach, margin is pre-tax, the two capital
            drivers become the equity retained to grow, and the rate is the cost of equity.
          </p>
        )}
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="pb-2 font-normal">Driver</th>
                <th className="pb-2 font-normal">Your model</th>
                <th className="pb-2 text-right font-normal">Step</th>
                <th className="pb-2 pl-3 text-right font-normal">Value</th>
                <th className="w-[28%] pb-2 pl-3 font-normal">Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const imp = byId[row.id];
                const delta = (imp?.value ?? NaN) - base;
                return (
                  <tr key={row.id} className="border-t border-rule">
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-1.5">
                        <span className="num w-4 text-faint">{row.n}</span>
                        {row.label}
                        <InfoTip id={row.info} />
                      </span>
                    </td>
                    <td className="num py-2 pr-3 text-muted">{row.model}</td>
                    <td className="num whitespace-nowrap py-2 text-right text-muted">{imp?.step}</td>
                    <td className="num py-2 pl-3 text-right font-semibold">{money(imp?.value, currency)}</td>
                    <td className="py-2 pl-3">
                      <div className="flex items-center gap-2">
                        <div className="relative h-2.5 flex-1 rounded-sm bg-sunk">
                          <div
                            className={clsx("absolute inset-y-0 left-0 rounded-sm", delta >= 0 ? "bg-up/60" : "bg-down/60")}
                            style={{ width: `${Number.isFinite(delta) ? (Math.abs(delta) / maxSwing) * 100 : 0}%` }}
                          />
                        </div>
                        <span className={clsx("num w-12 text-right text-[12px]", delta >= 0 ? "text-up" : "text-down")}>
                          {base ? signedPct(delta / Math.abs(base), 1) : "–"}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!T.eq && (
          <div className="mt-4 grid gap-x-6 border-t border-rule pt-2 sm:grid-cols-2">
            <Field
              label="Fixed capital per $1 of new sales"
              unit="pct"
              min={0}
              max={1.5}
              step={0.005}
              value={rates.fixed}
              defaultValue={dRates.fixed}
              onChange={(x) => set(withInvestmentRates(a, x, rates.working))}
              info="fixedCapital"
              hint="Capex above depreciation. As a % of new revenue."
            />
            <Field
              label="Working capital per $1 of new sales"
              unit="pct"
              min={0}
              max={1.5}
              step={0.005}
              value={rates.working}
              defaultValue={dRates.working}
              onChange={(x) => set(withInvestmentRates(a, rates.fixed, x))}
              info="workingCapital"
              hint={`Together they set ${T.stc.toLowerCase()} (${a.salesToCapital.toFixed(2)}×).`}
            />
          </div>
        )}
      </Panel>

      <Panel title="Threshold margin" info="thresholdMargin" note={`${T.eq ? "Pre-tax" : "Operating"} margin needed for each year's growth to earn ${pct(r.rate, 1)}`}>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="num w-full min-w-[640px] text-right text-[13px]">
            <thead>
              <tr className="text-[12px] text-muted">
                <th className="sticky left-0 bg-surface pb-2 text-left font-normal" />
                {r.years.map((y) => (
                  <th key={y.year} className="pb-2 pl-3 font-medium">
                    {fy(y.year)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="sticky left-0 bg-surface py-1 pr-3 text-left">Your margin</td>
                {r.years.map((y) => (
                  <td key={y.year} className="py-1 pl-3">{pct(y.margin)}</td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 bg-surface py-1 pr-3 text-left">Threshold margin</td>
                {r.years.map((y) => (
                  <td key={y.year} className="py-1 pl-3">{pct(y.thresholdMargin)}</td>
                ))}
              </tr>
              <tr className="border-t border-rule font-semibold">
                <td className="sticky left-0 bg-surface py-1 pr-3 text-left">Spread</td>
                {r.years.map((y) => {
                  const s = y.margin - y.thresholdMargin;
                  return (
                    <td key={y.year} className={clsx("py-1 pl-3", s >= 0 ? "text-up" : "text-down")}>
                      {`${s >= 0 ? "+" : "−"}${Math.abs(s * 100).toFixed(1)}`}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="sticky left-0 bg-surface py-1 pr-3 text-left text-muted">Incremental threshold</td>
                {r.years.map((y) => (
                  <td key={y.year} className="py-1 pl-3 text-muted">{pct(y.incrementalThresholdMargin)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-snug text-faint">
          Spread in percentage points. The incremental threshold is the margin the new revenue alone must earn to cover the
          capital it takes{T.eq ? "" : ` (${cents(rates.total)} per $1)`} at {pct(r.rate, 1)}.
        </p>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Panel title="Shareholder value added" info="sva" note={`${currency} millions · year-end discounting`}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: -8, right: 4, top: 4 }}>
                <CartesianGrid vertical={false} stroke={chartColors.rule} />
                <XAxis dataKey="name" tick={{ fill: chartColors.muted, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: chartColors.muted, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(x) => big(x * 1e6)} width={64} />
                <Tooltip {...tooltipStyle} formatter={(x) => [big(Number(x) * 1e6, currency), "SVA"]} />
                <Bar dataKey="sva" radius={[2, 2, 0, 0]}>
                  {chart.map((c) => (
                    <Cell key={c.name} fill={c.sva >= 0 ? chartColors.brass : chartColors.down} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="-mx-5 mt-3 overflow-x-auto px-5">
            <table className="num w-full min-w-[560px] text-right text-[12.5px]">
              <thead>
                <tr className="text-[12px] text-muted">
                  <th className="sticky left-0 bg-surface pb-1 text-left font-normal" />
                  {r.years.map((y) => (
                    <th key={y.year} className="pb-1 pl-3 font-medium">{fy(y.year)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(T.eq
                  ? [{ label: "Equity retained", get: (i: number) => mm(-(r.years[i].fixedInvestment + r.years[i].workingCapitalInvestment)) }]
                  : [
                      { label: "Fixed capital", get: (i: number) => mm(-r.years[i].fixedInvestment) },
                      { label: "Working capital", get: (i: number) => mm(-r.years[i].workingCapitalInvestment) },
                    ]
                ).map((row) => (
                  <tr key={row.label} className="text-muted">
                    <td className="sticky left-0 bg-surface py-0.5 pr-3 text-left">{row.label}</td>
                    {r.years.map((_, i) => (
                      <td key={i} className="py-0.5 pl-3">{row.get(i)}</td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-rule font-semibold">
                  <td className="sticky left-0 bg-surface py-0.5 pr-3 text-left">SVA</td>
                  {r.years.map((y) => (
                    <td key={y.year} className={clsx("py-0.5 pl-3", y.sva < 0 && "text-down")}>{mm(y.sva)}</td>
                  ))}
                </tr>
                <tr className="text-muted">
                  <td className="sticky left-0 bg-surface py-0.5 pr-3 text-left">Cumulative</td>
                  {r.years.map((y) => (
                    <td key={y.year} className="py-0.5 pl-3">{mm(y.cumulativeSva)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Rappaport value" info="sva">
          <dl className="num text-[13.5px]">
            {[
              { label: `Pre-strategy value (${T.afterTax} today ÷ ${pct(r.rate, 1)})`, value: r.preStrategyValue },
              { label: `Plus SVA, ${r.years.length} years`, value: r.totalSva },
              { label: T.eq ? "Value of equity operations" : "Corporate value", value: r.corporateValue, total: true },
              ...(T.eq
                ? []
                : [
                    { label: "Plus cash", value: a.cash },
                    { label: "Less debt", value: -a.debt },
                  ]),
              { label: "Less minority interest", value: -a.minorityInterest },
              ...(a.preferredStock ? [{ label: "Less preferred stock", value: -a.preferredStock }] : []),
              { label: "Other adjustments", value: a.otherAdjustments },
              { label: "Shareholder value", value: r.equityValue, total: true },
            ]
              .filter((row) => row.total || row.value !== 0)
              .map((row) => (
                <div key={row.label} className={clsx("flex justify-between gap-3 py-1.5", row.total ? "border-t border-rule font-semibold" : "text-muted")}>
                  <dt>{row.label}</dt>
                  <dd className={row.total ? "text-ink" : ""}>{big(row.value, currency)}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-rule pt-3">
            <Stat label="Per share" value={money(r.valuePerShare, currency)} sub={`Your DCF ${money(base, currency)}`} />
            <Stat
              label="Growth after the forecast"
              value={big(growthValue, currency)}
              sub="Your DCF less Rappaport"
              tone={growthValue < 0 ? "down" : undefined}
            />
          </div>
          <p className="mt-3 text-[11.5px] leading-snug text-faint">
            Rappaport values the years after the forecast as a no-growth perpetuity, so growth then adds nothing. The gap to
            your DCF is the value you give to growth beyond year {r.years.length}
            {a.terminalMethod === "perpetuity" ? ` at a ${pct(a.terminalRoic, 0)} return on new capital` : " through the exit multiple"}
            {a.midYear ? ", plus mid-year timing" : ""}.
          </p>
        </Panel>
      </div>
    </div>
  );
}
