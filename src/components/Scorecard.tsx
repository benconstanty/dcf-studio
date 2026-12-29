"use client";
import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { InfoTip } from "./InfoTip";
import { useModel, useUi } from "@/lib/store";
import type { Insights } from "@/lib/insights";
import type { LessonId, TabId } from "@/lib/learn";
import { money, mult, pct, signedPct } from "@/lib/format";
import { useMacro } from "./tabs/MacroTab";
import { useTiming } from "./tabs/StockTiming";
import { setupChecks } from "@/lib/macro/trade";

type Tone = "up" | "down" | "warn" | undefined;

interface Tile {
  id: string;
  label: string;
  info: LessonId;
  value: string;
  sub: string;
  tone?: Tone;
  tab?: TabId;
}

const MOS_CHOICES = [0.15, 0.25, 0.35, 0.5];

/**
 * The rapid read: one tile per question an analyst asks first. Each opens the tab with the detail.
 */
export function Scorecard({ x, price, currency }: { x: Insights; price: number | null; currency: string }) {
  const setTab = useUi((s) => s.setTab);
  const set = useModel((s) => s.set);
  const ok = (n: number | null | undefined): n is number => n != null && Number.isFinite(n);

  const edge = ok(x.implied) ? x.implied - x.hurdle : NaN;
  const evEbitPct = x.multiples.percentile.evEbit ?? x.multiples.percentile.pe;
  const multKey = x.multiples.percentile.evEbit != null ? "evEbit" : "pe";
  const multNow = x.multiples.now?.[multKey];
  const multMed = x.multiples.range[multKey]?.median;
  const st = x.street[0];
  const roicNow = x.ep.at(-1)?.roic;
  const company = useModel((s) => s.company);
  const { data: macro } = useMacro();
  const { data: timing } = useTiming(company?.ticker ?? "DEMO", company?.sector);
  const checks = setupChecks(macro, timing, company?.sector);
  const known = checks.filter((k) => k.ok != null).length;
  const passed = checks.filter((k) => k.ok).length;
  const spread = x.ep.at(-1)?.spread;

  const tiles: Tile[] = [
    {
      id: "return",
      label: "Implied return",
      info: "impliedReturn",
      value: ok(x.implied) ? pct(x.implied, 1) : price && x.verdict.value != null && x.verdict.source === "dcf" ? "off range" : "–",
      sub: `vs hurdle ${pct(x.hurdle, 1)}${Number.isFinite(edge) ? ` · ${edge >= 0 ? "+" : "−"}${Math.abs(edge * 100).toFixed(1)} pts` : ""}`,
      tone: Number.isFinite(edge) ? (edge >= 0.02 ? "up" : edge < 0 ? "down" : "warn") : undefined,
      tab: "implied",
    },
    {
      id: "quality",
      label: "Earnings quality",
      info: "piotroski",
      value: x.f ? `F ${x.f.score}/${x.f.tested}` : "–",
      sub: [x.m ? (x.m.flag ? "Beneish flag" : "Beneish clear") : null, x.z ? `Altman ${x.z.zone}` : null].filter(Boolean).join(" · ") || "Needs more filings data",
      tone: x.m?.flag || x.z?.zone === "distress" || (x.f && x.f.score <= 3) ? "down" : x.f && x.f.score >= 7 ? "up" : x.z?.zone === "grey" ? "warn" : undefined,
      tab: "quality",
    },
    {
      id: "credit",
      label: "Credit",
      info: "syntheticRating",
      value: x.rating ? x.rating.rating : "–",
      sub: x.rating
        ? `${Number.isFinite(x.rating.coverage) ? `${mult(x.rating.coverage)} coverage` : "No debt"}${ok(x.lev?.netDebtToEbitda) ? ` · ${mult(x.lev!.netDebtToEbitda)} ND/EBITDA` : ""}`
        : "Equity approach, losses or no interest data",
      tone: x.rating ? (/^(AAA|AA|A)/.test(x.rating.rating) ? "up" : /^(BBB|BB)/.test(x.rating.rating) ? "warn" : "down") : undefined,
      tab: "quality",
    },
    {
      id: "multiple",
      label: multKey === "evEbit" ? "EV / EBIT vs history" : "P / E vs history",
      info: "multiples",
      value: ok(multNow) ? mult(multNow) : "–",
      sub: ok(multMed) ? `10y median ${mult(multMed)}${ok(evEbitPct) ? ` · ${Math.round(evEbitPct * 100)}th pct` : ""}` : "No price history",
      tone: ok(evEbitPct) ? (evEbitPct <= 0.3 ? "up" : evEbitPct >= 0.8 ? "down" : undefined) : undefined,
      tab: "multiples",
    },
    {
      id: "street",
      label: "You vs the Street",
      info: "street",
      value: st && Number.isFinite(st.revenueGap) ? signedPct(st.revenueGap, 1) : "–",
      sub: st
        ? `Revenue vs consensus${x.street[0]?.label ? ` (${st.label.toLowerCase()})` : ""}`
        : "No consensus available",
      tab: "multiples",
    },
    {
      id: "base",
      label: "Base rate",
      info: "baseRates",
      value: Number.isFinite(x.baseRate.probability) ? `${Math.round(x.baseRate.probability * 100)}%` : "–",
      sub: `did ${pct(x.cagr5, 0)}/yr for 5 yrs at this size`,
      tone: x.baseRate.probability < 0.1 ? "down" : x.baseRate.probability < 0.25 ? "warn" : undefined,
      tab: "story",
    },
    {
      id: "roic",
      label: "ROIC vs WACC",
      info: "economicProfit",
      value: ok(roicNow) ? pct(roicNow, 1) : "–",
      sub: ok(spread) ? `${spread >= 0 ? "+" : "−"}${Math.abs(spread * 100).toFixed(1)} pts spread, latest year` : "Needs invested capital",
      tone: ok(spread) ? (spread > 0.02 ? "up" : spread < 0 ? "down" : "warn") : undefined,
      tab: "returns",
    },
    {
      id: "timing",
      label: "Timing setup",
      info: "timingSetup",
      value: known ? `${passed}/${known}` : "–",
      sub: macro ? macro.regime.name : "Loading macro data",
      tone: known ? (passed / known >= 0.75 ? "up" : passed / known <= 0.4 ? "down" : "warn") : undefined,
      tab: "macro",
    },
  ];

  const toneClass = (t: Tone) => (t === "up" ? "text-up" : t === "down" ? "text-down" : t === "warn" ? "text-brass" : "text-ink");

  return (
    <section data-tour="scorecard" aria-label="Scorecard" className="mt-6 rounded-[7px] border border-rule bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-[13px] font-bold">
          Scorecard
          <InfoTip id="scorecard" />
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]" data-tour="mos">
          <span className="flex items-center gap-1.5 text-muted">
            Buy below <InfoTip id="marginOfSafety" />
          </span>
          <span className={clsx("num font-semibold", price != null && price <= x.buyBelow ? "text-up" : "text-ink")}>
            {money(x.buyBelow, currency)}
          </span>
          <span className="text-faint">at a</span>
          <select
            aria-label="Margin of safety"
            value={x.mos}
            onChange={(e) => set({ marginOfSafety: Number(e.target.value) })}
            className="num rounded-[3px] border border-rule bg-sunk px-1 py-0.5 text-[12px] text-ink"
          >
            {MOS_CHOICES.map((m) => (
              <option key={m} value={m}>
                {Math.round(m * 100)}%
              </option>
            ))}
          </select>
          <span className="text-faint">margin of safety</span>
          {price != null && Number.isFinite(x.buyBelow) && (
            <span className={clsx("num", price <= x.buyBelow ? "text-up" : "text-muted")}>
              {price <= x.buyBelow ? "· price is below it" : `· price is ${signedPct(price / x.buyBelow - 1)} above`}
            </span>
          )}
        </div>
      </header>
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8">
        {tiles.map((t) => (
          <div
            key={t.id}
            role="button"
            tabIndex={0}
            data-tour={`score-${t.id}`}
            onClick={() => t.tab && setTab(t.tab)}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && t.tab && e.target === e.currentTarget) {
                e.preventDefault();
                setTab(t.tab);
              }
            }}
            className="group cursor-pointer border-b border-r border-rule px-4 py-3 text-left outline-none hover:bg-sunk focus-visible:bg-sunk"
          >
            <div className="flex items-center justify-between gap-1 text-[11.5px] text-muted">
              <span className="flex items-center gap-1">
                {t.label}
                <span onClick={(e) => e.stopPropagation()}>
                  <InfoTip id={t.info} />
                </span>
              </span>
              <ChevronRight className="size-3 text-faint opacity-0 group-hover:opacity-100" aria-hidden />
            </div>
            <div className={clsx("num text-[18px] font-semibold leading-tight", toneClass(t.tone))}>{t.value}</div>
            <div className="num text-[11px] leading-snug text-faint">{t.sub}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
