"use client";
import { Field } from "./Field";
import { Panel, Stat } from "./ui";
import { useModel } from "@/lib/store";
import { annualBurn } from "@/lib/dcf/profile";
import { BURN_DEFAULTS, MATURE_YEAR, type BurnView } from "@/lib/dcf/burn";
import type { BurnInputs, CompanyData } from "@/lib/dcf/types";
import { big, money, pct } from "@/lib/format";

/** For a company living off its cash: how long it lasts, what it still has to raise, and what the price needs. */
export function BurnPanel({ c, b, price }: { c: CompanyData; b: BurnView; price: number | null }) {
  const burn = useModel((s) => s.assumptions?.burn);
  const set = useModel((s) => s.set);
  const patch = (p: BurnInputs) => set({ burn: { ...burn, ...p } });
  const ccy = c.currency;
  const i = b.inputs;
  const reported = annualBurn(c) ?? undefined;
  const revenueScale = Math.max(1e9, Number.isFinite(b.requiredRevenue) ? b.requiredRevenue * 2 : 0);
  const period = c.ttm?.label ?? "last fiscal year";

  return (
    <Panel title="Cash and burn" info="burn" tour="burn" note="Used instead of the DCF when a company lives off its cash">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Net cash per share" value={money(b.netCashPerShare, ccy)} sub={`${big(b.netCash, ccy)} after debt and other claims`} />
        <Stat
          label="Cash lasts"
          value={b.runwayMonths == null ? "To break-even" : `${Math.floor(b.runwayMonths)} months`}
          tone={b.runwayMonths != null && b.runwayMonths < 24 ? "down" : undefined}
          sub={`${big(b.totalBurn, ccy)} to spend before break-even`}
        />
        <Stat
          label="Still to raise"
          value={b.toRaise > 0 ? big(b.toRaise, ccy) : "Nothing"}
          sub={b.toRaise > 0 && price ? `New shares at ${money(price, ccy)}: ${pct(b.dilution, 0)} of the company` : "Its cash covers the plan"}
        />
        <Stat
          label={`Revenue the price needs by year ${MATURE_YEAR}`}
          value={big(b.requiredRevenue, ccy)}
          sub={`at a ${pct(i.matureMargin, 0)} margin and a ${pct(i.successChance, 0)} chance of success`}
        />
      </div>

      <div className="mt-5 grid gap-x-8 border-t border-rule pt-3 md:grid-cols-2">
        <Field
          label="Cash used a year today"
          unit="money"
          min={0}
          max={Math.max((reported ?? 0) * 3, 1e8)}
          step={1e6}
          value={i.annualBurn}
          defaultValue={reported}
          onChange={(v) => patch({ annualBurn: v })}
          hint={`Operating cash flow less capex, ${period}. Take out one-off payments.`}
        />
        <Field
          label="Years to break-even"
          unit="years"
          min={1}
          max={MATURE_YEAR}
          step={1}
          value={i.yearsToBreakEven}
          defaultValue={BURN_DEFAULTS.yearsToBreakEven}
          onChange={(v) => patch({ yearsToBreakEven: v })}
          hint="Spending falls in a straight line to zero by then."
        />
        <Field
          label="Chance the business works"
          unit="pct"
          decimals={0}
          min={0.05}
          max={1}
          step={0.05}
          value={i.successChance}
          defaultValue={BURN_DEFAULTS.successChance}
          onChange={(v) => patch({ successChance: v })}
          hint="A placeholder: this is your judgment, not a statistic."
        />
        <Field
          label="Operating margin when mature"
          unit="pct"
          min={0.02}
          max={0.5}
          step={0.01}
          value={i.matureMargin}
          defaultValue={BURN_DEFAULTS.matureMargin}
          onChange={(v) => patch({ matureMargin: v })}
          hint="A placeholder: look at what mature companies in the industry earn."
        />
        <Field
          label={`Your revenue in year ${MATURE_YEAR}`}
          unit="money"
          min={0}
          max={revenueScale}
          step={1e7}
          value={i.matureRevenue ?? 0}
          defaultValue={0}
          onChange={(v) => patch({ matureRevenue: v > 0 ? v : undefined })}
          hint="Set this to get a value per share."
        />
        <div className="py-2">
          <Stat
            label="Value per share"
            value={b.valuePerShare == null ? "Not set" : money(b.valuePerShare, ccy)}
            sub={b.valuePerShare == null ? "Needs your year-10 revenue" : `After new shares, discounted at ${pct(b.discountRate, 1)}`}
          />
        </div>
      </div>
    </Panel>
  );
}
