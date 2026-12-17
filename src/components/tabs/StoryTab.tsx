"use client";
import { useState } from "react";
import clsx from "clsx";
import { Camera, Trash2 } from "lucide-react";
import { Panel, Stat } from "../ui";
import { Field } from "../Field";
import { useModel } from "@/lib/store";
import { BASE_RATE_SOURCE } from "@/lib/dcf/quality";
import type { Insights } from "@/lib/insights";
import { FORCES, MOAT_SOURCES, type Assumptions, type CompanyData, type Force, type ForceLevel, type MoatSource, type Valuation } from "@/lib/dcf/types";
import { big, money, pct, signedPct } from "@/lib/format";

const MOAT_LABELS: Record<MoatSource, string> = {
  switchingCosts: "Switching costs",
  networkEffects: "Network effects",
  intangibles: "Brands, patents, licences",
  costAdvantage: "Cost advantage",
  efficientScale: "Efficient scale",
};
const FORCE_LABELS: Record<Force, string> = {
  rivalry: "Rivalry among competitors",
  newEntrants: "Threat of new entrants",
  substitutes: "Threat of substitutes",
  buyers: "Bargaining power of customers",
  suppliers: "Bargaining power of suppliers",
};
const LEVELS: ForceLevel[] = ["low", "medium", "high"];

export function StoryTab({
  c,
  a,
  v,
  x,
  price,
  weighted,
}: {
  c: CompanyData;
  a: Assumptions;
  v: Valuation;
  x: Insights;
  price: number | null;
  weighted: number;
}) {
  const story = useModel((s) => s.story);
  const setStory = useModel((s) => s.setStory);
  const journal = useModel((s) => s.journal);
  const addJournal = useModel((s) => s.addJournal);
  const removeJournal = useModel((s) => s.removeJournal);
  const [note, setNote] = useState("");
  const ccy = c.currency;

  const last = v.years.at(-1);
  const n = v.years.length;
  const tamN = story.tam ? story.tam * Math.pow(1 + (story.tamGrowth ?? 0), n) : null;
  const share = tamN && last ? last.revenue / tamN : null;
  const shareNow = story.tam ? a.baseRevenue / story.tam : null;
  const br = x.baseRate;

  return (
    <div className="grid gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Base rates: the outside view" info="baseRates" tour="baseRates" note="Inflation-adjusted, by starting size">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Your 5-year revenue growth" value={`${pct(x.cagr5, 1)} / yr`} sub={`${pct(br.realCagr, 1)} after 2.5% inflation`} />
            <Stat
              label="Companies that did it"
              value={`${(br.probability * 100).toFixed(br.probability < 0.1 ? 1 : 0)}%`}
              tone={br.probability < 0.1 ? "down" : br.probability > 0.4 ? "up" : undefined}
              sub={`of firms starting at ${br.sizeBucket} in sales`}
            />
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
            {br.probability < 0.05
              ? "Very rare. You are forecasting something few companies of this size have ever done: write down exactly why this one is different."
              : br.probability < 0.15
                ? "Uncommon. Possible for a company with a real edge, but the base rate says to shade it down unless you have evidence."
                : br.probability < 0.4
                  ? "Achievable: a meaningful minority of companies this size have done it."
                  : "Comfortably within what companies this size usually do."}
          </p>
          <p className="mt-2 text-[11px] text-faint">{BASE_RATE_SOURCE}.</p>
        </Panel>

        <Panel title="Market size check" info="tam" tour="tam" note="Your final-year revenue as a share of the market">
          <Field
            label="Addressable market today"
            unit="money"
            min={0}
            max={Math.max(a.baseRevenue * 50, (story.tam ?? 0) * 2, 1e9)}
            step={1e8}
            value={story.tam ?? 0}
            onChange={(t) => setStory({ tam: t || undefined })}
            hint={`${ccy} millions. Your own estimate of the total market the company sells into.`}
          />
          <Field
            label="Market growth per year"
            unit="pct"
            min={-0.05}
            max={0.4}
            step={0.005}
            value={story.tamGrowth ?? 0.05}
            onChange={(g) => setStory({ tamGrowth: g })}
          />
          {share != null && last ? (
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat label="Share today" value={pct(shareNow)} />
              <Stat label={`Market in year ${n}`} value={big(tamN, ccy)} />
              <Stat label={`Share in year ${n}`} value={pct(share)} tone={share > 0.3 ? "down" : undefined} sub={share > 0.3 ? "Dominant: is that credible?" : undefined} />
            </div>
          ) : (
            <p className="mt-2 text-[12.5px] text-muted">Enter a market size to see the share your forecast needs.</p>
          )}
        </Panel>
      </div>

      <Panel title="Moat and five forces" info="moat" tour="moat" note="Saved with this model and sent with the brief">
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Source of advantage</h3>
            <div className="flex flex-wrap gap-2">
              {MOAT_SOURCES.map((m) => {
                const on = story.moat.includes(m);
                return (
                  <button
                    key={m}
                    aria-pressed={on}
                    onClick={() => setStory({ moat: on ? story.moat.filter((x) => x !== m) : [...story.moat, m] })}
                    className={clsx(
                      "rounded-[3px] border px-2.5 py-1 text-[12.5px]",
                      on ? "border-brass bg-brass-soft font-semibold text-ink" : "border-rule text-muted hover:text-ink",
                    )}
                  >
                    {MOAT_LABELS[m]}
                  </button>
                );
              })}
            </div>
            <h3 className="mb-2 mt-4 text-[13px] font-semibold">Moat width</h3>
            <Segmented
              value={story.moatWidth}
              options={["none", "narrow", "wide"] as const}
              onChange={(w) => setStory({ moatWidth: w })}
            />
            <p className="mt-2 text-[11.5px] leading-snug text-faint">
              A wide moat should show up as ROIC well above WACC for many years (Returns tab) and justifies a terminal return on capital above WACC.
            </p>
            <h3 className="mb-2 mt-4 text-[13px] font-semibold">Management and capital allocation</h3>
            <Segmented value={story.management} options={["poor", "average", "strong"] as const} onChange={(m) => setStory({ management: m })} />
          </div>
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Porter&apos;s five forces</h3>
            <ul className="grid gap-2">
              {FORCES.map((f) => (
                <li key={f} className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-muted">{FORCE_LABELS[f]}</span>
                  <Segmented value={story.forces[f]} options={LEVELS} onChange={(l) => setStory({ forces: { ...story.forces, [f]: l } })} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11.5px] leading-snug text-faint">High pressure from several forces caps margins. Check it against your target margin.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <TextBlock label="Thesis in one paragraph" value={story.thesis} onChange={(t) => setStory({ thesis: t })} placeholder="Why the market is wrong, and what will make it see it." />
          <TextBlock label="Key risks" value={story.risks} onChange={(t) => setStory({ risks: t })} placeholder="What could break the story?" />
          <TextBlock label="I'm wrong if…" value={story.killCriteria} onChange={(t) => setStory({ killCriteria: t })} placeholder="Measurable signals that would make you sell." />
        </div>
      </Panel>

      <Panel title="Decision journal" info="journal" tour="journal" note="Snapshots stay in this browser with the model">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[240px] flex-1">
            <span className="mb-1 block text-[12px] text-muted">What you think and why, today</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Buying a starter position: margins should recover as the new plant ramps."
              className="w-full rounded-[3px] border border-rule bg-transparent px-2 py-1.5 text-[13px] outline-none focus-visible:border-brass"
            />
          </label>
          <button
            onClick={() => {
              addJournal({
                id: `${Date.now()}`,
                date: new Date().toISOString(),
                price,
                value: v.valuePerShare,
                weighted,
                impliedReturn: Number.isFinite(x.implied) ? x.implied : null,
                note: note.trim(),
                assumptions: { revenueGrowth: a.revenueGrowth, targetMargin: a.targetMargin, terminalGrowth: a.terminalGrowth },
              });
              setNote("");
            }}
            className="inline-flex items-center gap-1.5 rounded-[3px] bg-brass px-3 py-1.5 text-[12.5px] font-semibold text-[#111] hover:opacity-90"
          >
            <Camera className="size-3.5" aria-hidden />
            Save snapshot
          </button>
        </div>
        {journal.length ? (
          <div className="-mx-5 mt-4 overflow-x-auto px-5">
            <table className="num w-full min-w-[640px] text-right text-[13px]">
              <thead>
                <tr className="text-[12px] text-muted">
                  <th className="pb-2 text-left font-medium">Date</th>
                  <th className="pb-2 pl-3 font-medium">Price then</th>
                  <th className="pb-2 pl-3 font-medium">Value then</th>
                  <th className="pb-2 pl-3 font-medium">Implied return</th>
                  <th className="pb-2 pl-3 font-medium">Price since</th>
                  <th className="pb-2 pl-3 font-medium">Value since</th>
                  <th className="pb-2 pl-3 text-left font-medium">Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {journal.map((j) => (
                  <tr key={j.id} className="border-t border-rule align-top">
                    <td className="py-1.5 text-left">{new Date(j.date).toLocaleDateString()}</td>
                    <td className="py-1.5 pl-3">{money(j.price, ccy)}</td>
                    <td className="py-1.5 pl-3">{money(j.value, ccy)}</td>
                    <td className="py-1.5 pl-3">{pct(j.impliedReturn)}</td>
                    <td className={clsx("py-1.5 pl-3", price && j.price ? (price >= j.price ? "text-up" : "text-down") : "")}>
                      {price && j.price ? signedPct(price / j.price - 1, 1) : "–"}
                    </td>
                    <td className="py-1.5 pl-3">{signedPct(v.valuePerShare / j.value - 1, 1)}</td>
                    <td className="max-w-[320px] py-1.5 pl-3 text-left font-sans text-[12.5px] text-muted">{j.note || "–"}</td>
                    <td className="py-1.5 pl-2">
                      <button onClick={() => removeJournal(j.id)} aria-label="Delete snapshot" className="text-faint hover:text-down">
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted">No snapshots yet. Save one whenever you make a decision, so you can check later whether you were right for the right reasons.</p>
        )}
      </Panel>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T | undefined; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-[3px] border border-rule">
      {options.map((o) => (
        <button
          key={o}
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={clsx("px-2.5 py-0.5 text-[12px] capitalize", value === o ? "bg-brass font-semibold text-[#111]" : "text-muted hover:text-ink")}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function TextBlock({ label, value, onChange, placeholder }: { label: string; value?: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-semibold">{label}</span>
      <textarea
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={4}
        className="w-full resize-y rounded-[3px] border border-rule bg-transparent p-2 text-[13px] leading-relaxed outline-none focus-visible:border-brass"
      />
    </label>
  );
}
