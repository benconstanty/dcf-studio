"use client";
import clsx from "clsx";
import { Check, Minus, X } from "lucide-react";
import { Panel, Stat } from "../ui";
import { useModel } from "@/lib/store";
import { RATING_SOURCE } from "@/lib/dcf/quality";
import type { Insights } from "@/lib/insights";
import type { Assumptions, CompanyData } from "@/lib/dcf/types";
import { big, mult, pct } from "@/lib/format";

const BENEISH_LABELS: Record<string, string> = {
  DSRI: "Receivables vs sales",
  GMI: "Gross margin decline",
  AQI: "Asset quality",
  SGI: "Sales growth",
  DEPI: "Slower depreciation",
  SGAI: "SG&A vs sales",
  LVGI: "Leverage",
  TATA: "Accruals to assets",
};

export function QualityTab({ c, a, x }: { c: CompanyData; a: Assumptions; x: Insights }) {
  const set = useModel((s) => s.set);
  const eq = a.approach === "equity";
  const ccy = c.currency;
  const q = x.quality.slice(-6);
  const synthCost = x.rating ? a.riskFreeRate + x.rating.spread : null;
  const fy = (n: number) => `FY${String(n).slice(-2)}`;

  return (
    <div className="grid gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Piotroski F-score" info="piotroski" tour="piotroski" note={x.f ? `${fy(x.f.fiscalYear)} vs the year before` : undefined}>
          {x.f ? (
            <>
              <div className="mb-3 flex items-baseline gap-3">
                <span className={clsx("num text-[32px] font-bold leading-none", x.f.score >= 7 ? "text-up" : x.f.score <= 3 ? "text-down" : "text-ink")}>
                  {x.f.score}
                </span>
                <span className="num text-[13px] text-muted">
                  of {x.f.tested} tests passed{x.f.tested < 9 ? ` (${9 - x.f.tested} lacked data)` : ""}
                </span>
              </div>
              <ul className="grid gap-1.5 text-[13px]">
                {x.f.tests.map((t) => (
                  <li key={t.id} className="flex items-center gap-2">
                    {t.pass == null ? (
                      <Minus className="size-3.5 text-faint" aria-label="No data" />
                    ) : t.pass ? (
                      <Check className="size-3.5 text-up" aria-label="Pass" />
                    ) : (
                      <X className="size-3.5 text-down" aria-label="Fail" />
                    )}
                    <span className={t.pass == null ? "text-faint" : "text-ink"}>{t.label}</span>
                    <span className="ml-auto text-[11px] text-faint">{t.group}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[13px] text-muted">Needs at least two years of filings.</p>
          )}
        </Panel>

        <div className="grid gap-5">
          <Panel title="Credit: synthetic rating" info="syntheticRating" tour="credit" note={RATING_SOURCE}>
            {eq ? (
              <p className="text-[13px] text-muted">For a bank or broker, interest is an operating cost, so coverage ratios don&apos;t rate its credit. Use regulatory capital ratios instead.</p>
            ) : x.rating ? (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Stat label="Rating" value={x.rating.rating} sub={x.rating.note} />
                  <Stat label="Interest coverage" value={Number.isFinite(x.rating.coverage) ? mult(x.rating.coverage) : "No debt"} sub="EBIT ÷ interest" />
                  <Stat label="Default spread" value={pct(x.rating.spread, 2)} sub={`Cost of debt ${pct(synthCost, 2)}`} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Stat label="Net debt / EBITDA" value={mult(x.lev?.netDebtToEbitda)} sub={`Net debt ${big(x.lev?.netDebt, ccy)}`} />
                  <Stat label="Current ratio" value={mult(x.lev?.currentRatio, 2)} />
                  <Stat label="Debt / equity" value={mult(x.lev?.debtToEquity, 2)} />
                </div>
                {synthCost != null && Math.abs(synthCost - a.preTaxCostOfDebt) > 0.0005 && (
                  <p className="mt-3 text-[12.5px] text-muted">
                    Your pre-tax cost of debt is {pct(a.preTaxCostOfDebt, 2)}; the rating implies {pct(synthCost, 2)}.{" "}
                    <button onClick={() => set({ preTaxCostOfDebt: synthCost })} className="text-brass hover:underline">
                      Use {pct(synthCost, 2)}
                    </button>
                  </p>
                )}
              </>
            ) : (
              <p className="text-[13px] text-muted">The filings don&apos;t show interest expense, so the rating can&apos;t be computed.</p>
            )}
          </Panel>

          <Panel title="Altman Z-score" info="altman" tour="altman">
            {x.z ? (
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <span className={clsx("num text-[28px] font-bold leading-none", x.z.zone === "safe" ? "text-up" : x.z.zone === "distress" ? "text-down" : "text-brass")}>
                  {x.z.z.toFixed(2)}
                </span>
                <span className="text-[13px] capitalize text-muted">{x.z.zone} zone</span>
                <span className="num text-[11.5px] text-faint">
                  Safe above 2.99 · distress below 1.81{x.z.missing.length ? ` · missing ${x.z.missing.join(", ")}` : ""}
                </span>
              </div>
            ) : (
              <p className="text-[13px] text-muted">{eq ? "Not meaningful for financial companies." : "Needs total assets and liabilities from the filings."}</p>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Beneish M-score" info="beneish" tour="beneish" note="Each index is 1.0 when nothing changed; higher means more like past manipulators">
        {x.m ? (
          <>
            <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className={clsx("num text-[28px] font-bold leading-none", x.m.flag ? "text-down" : "text-up")}>{x.m.m.toFixed(2)}</span>
              <span className="text-[13px] text-muted">{x.m.flag ? "Above −1.78: read the revenue and accrual footnotes" : "Below −1.78: no manipulation pattern"}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
              {Object.entries(x.m.idx).map(([k, val]) => {
                const hot = val != null && (k === "TATA" ? val > 0.03 : val > 1.15);
                return (
                  <div key={k}>
                    <div className="text-[11.5px] text-muted">{BENEISH_LABELS[k]}</div>
                    <div className={clsx("num text-[15px] font-semibold", val == null ? "text-faint" : hot ? "text-down" : "text-ink")}>
                      {val == null ? "n/a" : k === "TATA" ? pct(val, 1) : val.toFixed(2)}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <p className="text-[13px] text-muted">{eq ? "Not meaningful for financial companies." : "Needs receivables, assets and cash flow from the filings."}</p>
        )}
      </Panel>

      <Panel title="Accruals and cash conversion" info="accruals" tour="accruals" note={`${ccy} millions`}>
        {q.some((r) => r.cashConversion != null || r.accruals != null) ? (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="num w-full min-w-[520px] text-right text-[13px]">
              <thead>
                <tr className="text-[12px] text-muted">
                  <th className="pb-2 text-left font-medium" />
                  {q.map((r) => (
                    <th key={r.fiscalYear} className="pb-2 pl-3 font-medium">
                      {fy(r.fiscalYear)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Row label="Free cash flow" cells={q.map((r) => (r.fcf == null ? "–" : (r.fcf / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })))} />
                <Row label="Cash conversion (CFO ÷ NI)" cells={q.map((r) => mult(r.cashConversion, 2))} warn={q.map((r) => r.cashConversion != null && r.cashConversion < 0.9)} />
                <Row label="FCF ÷ net income" cells={q.map((r) => mult(r.fcfConversion, 2))} warn={q.map((r) => r.fcfConversion != null && r.fcfConversion < 0.7)} />
                <Row label="Accruals ÷ assets" cells={q.map((r) => pct(r.accruals, 1))} warn={q.map((r) => r.accruals != null && r.accruals > 0.05)} />
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13px] text-muted">The filings for this company don&apos;t include operating cash flow.</p>
        )}
      </Panel>
    </div>
  );
}

function Row({ label, cells, warn }: { label: string; cells: string[]; warn?: boolean[] }) {
  return (
    <tr className="border-t border-rule">
      <td className="py-1.5 pr-3 text-left">{label}</td>
      {cells.map((v, i) => (
        <td key={i} className={clsx("py-1.5 pl-3", warn?.[i] ? "text-down" : "")}>
          {v}
        </td>
      ))}
    </tr>
  );
}
