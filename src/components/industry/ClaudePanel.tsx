"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, Copy, Download, ExternalLink, Trash2 } from "lucide-react";
import { industryBrief, parseAnswer, QUESTIONS, type SavedInsight, type Stance } from "@/lib/industry/claude";
import type { Analysis, Financials, MacroDrivers } from "@/lib/industry/insights";
import type { MarketData } from "@/lib/industry/market";
import type { IndustryDef } from "@/lib/industry/universe";
import type { MacroSnapshot } from "@/lib/macro/regime";
import { Panel } from "../ui";
import { addInsights, removeInsight, useSavedInsights } from "./saved";

const TAG: Record<Stance, string> = { bullish: "bg-up-soft text-up", bearish: "bg-down-soft text-down", neutral: "bg-sunk text-muted" };

/** Saved insights are kept per industry; a custom group is keyed by its tickers. */
export const storeKey = (def: IndustryDef) => (def.id === "custom" ? `custom:${[...def.core].sort().join(",")}` : def.id);

function InsightCard({ i, onRemove, healthNow }: { i: SavedInsight; onRemove: () => void; healthNow: number | null }) {
  const [sure, setSure] = useState(false);
  const moved = i.health != null && healthNow != null ? healthNow - i.health : null;
  return (
    <li className="flex flex-col gap-2 rounded-[5px] border border-rule bg-paper/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[14px] font-semibold leading-snug text-ink">{i.title}</h3>
        <span className={clsx("shrink-0 rounded-[3px] px-1.5 py-0.5 text-[11.5px] font-semibold", TAG[i.stance])}>{i.stance[0].toUpperCase() + i.stance.slice(1)}</span>
      </div>
      {i.body && <p className="max-h-[320px] overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{i.body}</p>}
      {i.evidence.length > 0 && (
        <ul className="grid list-disc gap-1 pl-4 text-[12.5px] text-muted">
          {i.evidence.map((e) => (
            <li key={e} className="break-words">{e}</li>
          ))}
        </ul>
      )}
      {i.wouldChange && <p className="border-l-2 border-brass pl-2 text-[12.5px] text-muted">Would change it: {i.wouldChange}</p>}
      <div className="mt-auto flex items-center justify-between gap-3 pt-1 text-[11.5px] text-faint">
        <span>
          {new Date(i.savedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          {i.confidence && ` · ${i.confidence} confidence`}
          {moved != null && Math.abs(moved) >= 3 && ` · health score ${moved > 0 ? "up" : "down"} ${Math.abs(moved).toFixed(0)} since`}
        </span>
        <button type="button" onClick={() => (sure ? onRemove() : setSure(true))} onBlur={() => setSure(false)} aria-label={sure ? "Confirm delete" : `Delete insight: ${i.title}`} className="inline-flex items-center gap-1 hover:text-down">
          <Trash2 className="size-3.5" aria-hidden />
          {sure && "Delete?"}
        </button>
      </div>
    </li>
  );
}

export function ClaudePanel({ def, market, fin, macro, regime, a, ready }: { def: IndustryDef; market: MarketData | null; fin: Financials | null; macro: MacroDrivers | null; regime: MacroSnapshot | null; a: Analysis; ready: boolean }) {
  const key = storeKey(def);
  const saved = useSavedInsights(key);
  const [q, setQ] = useState(QUESTIONS[0].id);
  const [own, setOwn] = useState("");
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState("");
  const preset = QUESTIONS.find((x) => x.id === q);
  const ask = preset?.ask ?? own.trim();
  const brief = useMemo(() => industryBrief({ def, market, fin, macro, regime, a, ask: ask || "(type your question)" }), [def, market, fin, macro, regime, a, ask]);
  const usable = ready && !!ask;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNote("Your browser blocked copying. Use Download instead.");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([brief], { type: "text/markdown" }));
    const el = document.createElement("a");
    el.href = url;
    el.download = `${def.id}-industry-brief.md`;
    el.click();
    URL.revokeObjectURL(url);
  };
  const save = () => {
    const cards = parseAnswer(answer, { question: ask, health: a.health.score });
    if (!cards.length) return;
    if (!addInsights(key, cards)) {
      setNote("Your browser is out of storage, so nothing was saved. Delete some insights first.");
      return;
    }
    setNote(cards.length === 1 ? "Saved 1 insight." : `Saved ${cards.length} insights.`);
    setAnswer("");
  };

  return (
    <Panel title="Insights with Claude" note="Uses your Claude plan. Saved in this browser.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-[13px] font-semibold text-ink">1. Pick a question and copy the brief</h3>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Question for Claude">
            {[...QUESTIONS, { id: "own", label: "Ask your own" }].map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={q === x.id}
                onClick={() => setQ(x.id)}
                className={clsx("rounded-[3px] border px-2.5 py-1.5 text-[12.5px]", q === x.id ? "border-brass bg-brass-soft font-semibold text-brass" : "border-rule text-muted hover:text-ink")}
              >
                {x.label}
              </button>
            ))}
          </div>
          {preset ? (
            <p className="mt-3 text-[13px] leading-relaxed text-muted">{preset.ask}</p>
          ) : (
            <textarea value={own} onChange={(e) => setOwn(e.target.value)} rows={3} aria-label="Your question" placeholder="What do you want to know about this industry?" className="mt-3 w-full resize-y rounded-[3px] border border-rule bg-sunk p-3 text-[13px] outline-none placeholder:text-faint focus-visible:border-brass" />
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={copy} disabled={!usable} className="inline-flex items-center gap-2 rounded-[3px] bg-brass px-4 py-2 text-[13px] font-semibold text-[#111] hover:opacity-90 disabled:opacity-50">
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? "Copied" : "Copy brief"}
            </button>
            <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-[3px] border border-rule px-4 py-2 text-[13px] text-brass hover:opacity-80">
              Open Claude
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
            <button type="button" onClick={download} disabled={!usable} className="inline-flex items-center gap-2 rounded-[3px] border border-rule px-4 py-2 text-[13px] text-brass hover:opacity-80 disabled:opacity-50">
              <Download className="size-4" aria-hidden />
              Download
            </button>
          </div>
          {!ready && <p className="mt-2 text-[12px] text-faint">The brief is ready once the data above has loaded.</p>}
          <details className="mt-3 text-[12.5px] text-muted">
            <summary className="cursor-pointer text-brass">Read the brief</summary>
            <pre className="mt-2 max-h-[360px] overflow-auto whitespace-pre-wrap rounded-[3px] bg-sunk p-3 text-[11.5px] leading-relaxed">{brief}</pre>
          </details>
        </div>
        <div>
          <h3 className="text-[13px] font-semibold text-ink">2. Paste Claude&apos;s answer to save it here</h3>
          <textarea
            value={answer}
            onChange={(e) => {
              setAnswer(e.target.value);
              setNote("");
            }}
            rows={8}
            aria-label="Claude's answer"
            placeholder="Paste the whole answer. Its insights become cards."
            className="mt-3 w-full resize-y rounded-[3px] border border-rule bg-sunk p-3 text-[13px] leading-relaxed outline-none placeholder:text-faint focus-visible:border-brass"
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={save} disabled={!answer.trim()} className="rounded-[3px] bg-brass px-4 py-2 text-[13px] font-semibold text-[#111] hover:opacity-90 disabled:opacity-50">
              Save insights
            </button>
            <span role="status" className="text-[12.5px] text-muted">{note}</span>
          </div>
        </div>
      </div>
      {saved.length > 0 && (
        <ul className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {saved.map((i) => (
            <InsightCard key={i.id} i={i} healthNow={a.health.score} onRemove={() => removeInsight(key, i.id)} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
