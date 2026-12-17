"use client";
import clsx from "clsx";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel, Stat, chartColors, tooltipStyle } from "../ui";
import type { Insights } from "@/lib/insights";
import type { CompanyData, Valuation } from "@/lib/dcf/types";
import { big, mm, pct } from "@/lib/format";

export function ReturnsTab({ c, v, x }: { c: CompanyData; v: Valuation; x: Insights }) {
  const ccy = c.currency;
  const fy = (n: number) => `FY${String(n).slice(-2)}`;
  const wacc = v.wacc.wacc;
  const epData = [
    ...x.ep.filter((e) => e.economicProfit != null).map((e) => ({ fy: fy(e.fiscalYear), ep: e.economicProfit!, roic: e.roic, kind: "actual" })),
    ...x.projectedEp.map((e) => ({ fy: fy(e.fiscalYear), ep: e.economicProfit, roic: e.roic, kind: "forecast" })),
  ];
  const histRoic = x.ep.map((e) => e.roic).filter((r): r is number => r != null);
  const avgRoic = histRoic.length ? histRoic.slice(-5).reduce((s, r) => s + r, 0) / Math.min(5, histRoic.length) : NaN;
  const projRoic = x.projectedEp.at(-1)?.roic;
  const a = x.alloc;
  const fcf = a.totals.fcf;
  const share = (n: number) => (fcf > 0 ? pct(n / fcf, 0) : "–");
  const rnd = x.rnd.filter((r) => r.adjustedRoic != null).slice(-5);
  const dil = x.dilution.rows.slice(-6);

  return (
    <div className="grid gap-5">
      <Panel title="Economic profit" info="economicProfit" tour="economicProfit" note={`(ROIC − ${(wacc * 100).toFixed(1)}% WACC) × invested capital · ${ccy}`}>
        <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="ROIC, 5-yr average" value={pct(avgRoic)} tone={avgRoic > wacc ? "up" : "down"} />
          <Stat label={`ROIC, year ${v.years.length} of forecast`} value={pct(projRoic)} sub={Number.isFinite(avgRoic) && projRoic != null ? (projRoic > avgRoic * 1.3 ? "Well above history: why?" : "In line with history") : undefined} />
          <Stat label="Incremental ROIC, 3 yrs" info="incrementalRoic" value={pct(x.incRoic3)} />
          <Stat label="Incremental ROIC, 5 yrs" value={pct(x.incRoic5)} />
        </div>
        {epData.length > 0 ? (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={epData} margin={{ left: -4, right: 0, top: 4 }}>
                <CartesianGrid vertical={false} stroke={chartColors.rule} />
                <XAxis dataKey="fy" tick={{ fill: chartColors.muted, fontSize: 10.5 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: chartColors.muted, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(t) => big(t)} width={56} />
                <ReferenceLine y={0} stroke={chartColors.muted} />
                <Tooltip
                  {...tooltipStyle}
                  formatter={(val, _n, item) => [
                    `${big(Number(val), ccy)} · ROIC ${pct((item.payload as { roic: number | null }).roic)}`,
                    (item.payload as { kind: string }).kind === "actual" ? "Reported" : "Forecast",
                  ]}
                />
                <Bar dataKey="ep" radius={[2, 2, 0, 0]}>
                  {epData.map((d, i) => (
                    <Cell
                      key={i}
                      fill={d.ep >= 0 ? (d.kind === "actual" ? chartColors.up : chartColors.brass) : chartColors.down}
                      fillOpacity={d.kind === "actual" ? 0.85 : 0.55}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-[13px] text-muted">Needs operating income and invested capital from the filings.</p>
        )}
        <p className="mt-2 text-[12px] leading-relaxed text-muted">
          Solid bars are reported years, lighter bars your forecast. A business is worth more than its capital only while it earns above WACC; a forecast that
          jumps far above the reported bars needs a story to match.
        </p>
      </Panel>

      <Panel title="Capital allocation" info="capitalAllocation" tour="capitalAllocation" note={`Last ${a.years} years · ${ccy} millions`}>
        {a.rows.some((r) => r.fcf != null) ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
              <Stat label="Free cash flow" value={big(fcf, ccy)} sub={`${a.years}-yr total`} />
              <Stat label="Acquisitions" value={big(a.totals.acquisitions, ccy)} sub={`${share(a.totals.acquisitions)} of FCF`} />
              <Stat label="Dividends" value={big(a.totals.dividends, ccy)} sub={`${share(a.totals.dividends)} of FCF`} />
              <Stat label="Buybacks" value={big(a.totals.buybacks, ccy)} sub={`${share(a.totals.buybacks)} of FCF`} />
              <Stat
                label="Shareholder yield"
                value={x.marketCap ? pct((n0(a.rows.at(-1)?.dividends) + n0(a.rows.at(-1)?.buybacks) - n0(a.rows.at(-1)?.issued)) / x.marketCap, 1) : "–"}
                sub="Last year's dividends + net buybacks ÷ market cap"
              />
            </div>
            <div className="-mx-5 overflow-x-auto px-5">
              <table className="num w-full min-w-[560px] text-right text-[13px]">
                <thead>
                  <tr className="text-[12px] text-muted">
                    <th className="pb-2 text-left font-medium" />
                    {a.rows.map((r) => (
                      <th key={r.fiscalYear} className="pb-2 pl-3 font-medium">
                        {fy(r.fiscalYear)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Operating cash flow", "cfo"],
                      ["Capex", "capex"],
                      ["Free cash flow", "fcf"],
                      ["Acquisitions", "acquisitions"],
                      ["Dividends", "dividends"],
                      ["Buybacks", "buybacks"],
                      ["Stock issued", "issued"],
                      ["Stock-based comp", "sbc"],
                    ] as const
                  ).map(([label, k]) => (
                    <tr key={k} className={clsx("border-t border-rule", k === "fcf" && "font-semibold")}>
                      <td className="py-1 pr-3 text-left">{label}</td>
                      {a.rows.map((r) => (
                        <td key={r.fiscalYear} className="py-1 pl-3">
                          {mm(r[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-[13px] text-muted">The filings for this company don&apos;t include the cash flow statement lines.</p>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Share count and dilution" info="dilutiveShares" tour="dilution" note="Weighted average diluted shares">
          {dil.length >= 2 ? (
            <>
              <Stat
                label="Net change per year, last 3 years"
                value={x.dilution.cagr3 != null ? `${x.dilution.cagr3 >= 0 ? "+" : ""}${pct(x.dilution.cagr3, 1)}` : "–"}
                tone={x.dilution.cagr3 != null ? (x.dilution.cagr3 > 0.01 ? "down" : x.dilution.cagr3 < -0.005 ? "up" : undefined) : undefined}
                sub={x.dilution.cagr3 != null && x.dilution.cagr3 < 0 ? "Buybacks are shrinking the count" : "Stock pay is outrunning buybacks"}
              />
              <table className="num mt-3 w-full text-right text-[13px]">
                <tbody>
                  {dil.map((r) => (
                    <tr key={r.fiscalYear} className="border-t border-rule">
                      <td className="py-1 text-left">{fy(r.fiscalYear)}</td>
                      <td className="py-1 pl-3">{big(r.shares)}</td>
                      <td className={clsx("py-1 pl-3", r.change != null && (r.change > 0.01 ? "text-down" : r.change < 0 ? "text-up" : ""))}>
                        {r.change == null ? "" : `${r.change >= 0 ? "+" : ""}${pct(r.change, 1)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[12px] leading-relaxed text-muted">
                Stock pay is already a cost in operating income, so the model doesn&apos;t also project dilution. Awards already granted are added to the share count
                in the equity bridge (RSUs and options).
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted">The filings don&apos;t report diluted share counts.</p>
          )}
        </Panel>

        <Panel title="ROIC with R&D capitalised" info="rndCapitalised" tour="rnd" note="5-year straight-line amortisation">
          {rnd.length ? (
            <table className="num w-full text-right text-[13px]">
              <thead>
                <tr className="text-[12px] text-muted">
                  <th className="pb-2 text-left font-medium" />
                  <th className="pb-2 pl-3 font-medium">Reported ROIC</th>
                  <th className="pb-2 pl-3 font-medium">R&D capitalised</th>
                  <th className="pb-2 pl-3 font-medium">Research asset</th>
                </tr>
              </thead>
              <tbody>
                {rnd.map((r) => (
                  <tr key={r.fiscalYear} className="border-t border-rule">
                    <td className="py-1 text-left">{fy(r.fiscalYear)}</td>
                    <td className="py-1 pl-3">{pct(r.roic)}</td>
                    <td className="py-1 pl-3 text-brass">{pct(r.adjustedRoic)}</td>
                    <td className="py-1 pl-3">{big(r.researchAsset, ccy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[13px] text-muted">Needs six years of R&D expense; this company reports little or none.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

const n0 = (x: number | null | undefined) => (x != null && Number.isFinite(x) ? x : 0);
