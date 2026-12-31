"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { Overview as OverviewData, OverviewRow } from "@/lib/data/industry";
import { Panel } from "../ui";
import { GROUPS, IndicatorCard, RegimePanel, useMacro } from "../tabs/MacroTab";
import { IndustryHeader, IndustryPicker, Loading, Pts } from "./Shell";
import { RotationMap } from "./RotationMap";
import { useSavedBaskets } from "./saved";
import { useApi } from "./useIndustry";

type Key = "name" | "r1m" | "r3m" | "r6m" | "r12m" | "flow" | "volume";
const COLS: { key: Key; label: string; title: string }[] = [
  { key: "r1m", label: "1m", title: "Return minus the S&P 500 over 1 month" },
  { key: "r3m", label: "3m", title: "Return minus the S&P 500 over 3 months" },
  { key: "r6m", label: "6m", title: "Return minus the S&P 500 over 6 months" },
  { key: "r12m", label: "12m", title: "Return minus the S&P 500 over 12 months" },
  { key: "flow", label: "Buying pressure", title: "−1 to +1: dollars traded near the day's high against the low, over 3 months" },
  { key: "volume", label: "Volume", title: "Dollars traded a day this month against the past year" },
];
const valueOf = (r: OverviewRow, k: Key) => (k === "name" ? r.name : k === "flow" ? r.flow : k === "volume" ? r.volumeSurge : r.relative[k]);

function Spark({ s }: { s: { v: number }[] }) {
  if (s.length < 3) return null;
  const lo = Math.min(...s.map((p) => p.v));
  const hi = Math.max(...s.map((p) => p.v));
  const pts = s.map((p, i) => `${(i / (s.length - 1)) * 90 + 1},${23 - ((p.v - lo) / (hi - lo || 1)) * 22}`).join(" ");
  return (
    <svg viewBox="0 0 92 24" className="h-[24px] w-[92px]" aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

function headline(rows: OverviewRow[]): string {
  const by = [...rows].filter((r) => r.relative.r3m != null).sort((a, b) => b.relative.r3m! - a.relative.r3m!);
  // Industries sharing an ETF have identical returns: name one of them.
  const uniq = by.filter((r, i) => by.findIndex((x) => x.etf === r.etf) === i);
  if (uniq.length < 4) return "";
  const n = (r: OverviewRow) => r.name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  const s = `${n(uniq[0])} and ${n(uniq[1])} led the market over the last 3 months. ${uniq[uniq.length - 1].name} and ${n(uniq[uniq.length - 2])} trailed it most.`;
  return s[0].toUpperCase() + s.slice(1);
}

export function Overview() {
  const router = useRouter();
  const { data, error, loading } = useApi<OverviewData>("/api/industries");
  const macro = useMacro();
  const saved = useSavedBaskets();
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "r3m", dir: -1 });
  const [hover, setHover] = useState<string | null>(null);
  const rows = useMemo(
    () =>
      [...(data?.rows ?? [])].sort((a, b) => {
        const x = valueOf(a, sort.key);
        const y = valueOf(b, sort.key);
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      }),
    [data, sort],
  );
  return (
    <div className="min-h-dvh">
      <IndustryHeader />
      <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(22px,3.2vw,32px)] font-bold leading-[1.1] tracking-[-0.02em]">Industries and macro</h1>
            <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-muted">{data ? headline(data.rows) : "Which industries are healthy, where money is going, and where each one is likely to go."}</p>
          </div>
          <IndustryPicker />
        </div>
        {saved.length > 0 && (
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            Your groups:
            {saved.map((b) => (
              <Link key={b.symbols} href={`/industries/custom?symbols=${b.symbols}&name=${encodeURIComponent(b.name)}`} className="text-brass hover:underline">
                {b.name}
              </Link>
            ))}
          </p>
        )}
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5">
          {macro.data ? (
            <RegimePanel m={macro.data} />
          ) : (
            <Panel title="Market regime">{macro.error ? <p className="text-[13px] text-muted">Couldn&apos;t load the macro data: {macro.error}</p> : <Loading h={120}>Reading Fed, Treasury and credit data…</Loading>}</Panel>
          )}
          <Panel title="Rotation map" note="Right: stronger than the market. Up: gaining on it. Industries usually turn clockwise.">
            {loading && <Loading h={380}>Reading a year of prices for every industry…</Loading>}
            {error && <p className="text-[13px] text-muted">Couldn&apos;t load the industries: {error}</p>}
            {data && (
              <>
                <div className="mx-auto max-w-[980px]">
                  <RotationMap rows={data.rows} onOpen={(id) => router.push(`/industries/${id}`)} focus={hover} />
                </div>
                <p className="mt-2 text-[11.5px] text-faint">Point at an industry to see its last 8 weeks. Each is read through its ETF, or its largest companies where no ETF fits. Our own formula, in the style of Relative Rotation Graphs.</p>
              </>
            )}
          </Panel>
          {data && (
            <Panel title="Every industry" note="Returns are measured against the S&P 500">
              <div className="overflow-x-auto">
                <table className="num w-full min-w-[820px] text-right text-[12.5px]">
                  <thead className="text-muted">
                    <tr>
                      <th className="pb-2 text-left font-medium" aria-sort={sort.key === "name" ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                        <button onClick={() => setSort((s) => ({ key: "name", dir: s.key === "name" && s.dir === 1 ? -1 : 1 }))} className="hover:text-ink">
                          Industry
                        </button>
                      </th>
                      <th className="pb-2 pl-3 text-left font-medium">12 months</th>
                      <th className="pb-2 pl-3 text-left font-medium">Rotation</th>
                      {COLS.map((c) => (
                        <th key={c.key} className="pb-2 pl-3 font-medium" aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                          <button title={c.title} onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === -1 ? 1 : -1 }))} className="inline-flex items-center gap-1 hover:text-ink">
                            {c.label}
                            {sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-t border-rule hover:bg-brass-soft" onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)}>
                        <td className="py-1.5 text-left">
                          <Link href={`/industries/${r.id}`} className="font-semibold text-brass hover:underline">
                            {r.name}
                          </Link>{" "}
                          <span className="text-faint">{r.basis}</span>
                        </td>
                        <td className="py-1 pl-3"><Spark s={r.spark} /></td>
                        <td className={clsx("py-1.5 pl-3 text-left", r.rotation?.quadrant === "Leading" ? "text-up" : r.rotation?.quadrant === "Lagging" ? "text-down" : "text-muted")}>{r.rotation?.quadrant ?? "–"}</td>
                        {(["r1m", "r3m", "r6m", "r12m"] as const).map((k) => (
                          <td key={k} className="py-1.5 pl-3"><Pts x={r.relative[k]} /></td>
                        ))}
                        <td className={clsx("py-1.5 pl-3", (r.flow ?? 0) > 0.03 ? "text-up" : (r.flow ?? 0) < -0.03 && "text-down")}>{r.flow == null ? "–" : `${r.flow >= 0 ? "+" : "−"}${Math.abs(r.flow).toFixed(2)}`}</td>
                        <td className="py-1.5 pl-3 text-muted">{r.volumeSurge == null ? "–" : `${r.volumeSurge >= 0 ? "+" : "−"}${Math.abs(r.volumeSurge * 100).toFixed(0)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.missing.length > 0 && <p className="mt-3 text-[11.5px] text-faint">Not available right now: {data.missing.join(", ")}.</p>}
            </Panel>
          )}
        </div>
        {macro.data && (
          <section id="macro" data-section className="mt-10">
            <h2 className="mb-4 text-[18px] font-bold tracking-[-0.01em] text-ink">Macro data behind the regime</h2>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
              {GROUPS.map((g) => {
                const items = macro.data!.indicators.filter((i) => i.group === g.id);
                return items.length ? (
                  <Panel key={g.id} title={g.title} note={g.note}>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {items.map((i) => (
                        <IndicatorCard key={i.id} i={i} />
                      ))}
                    </div>
                  </Panel>
                ) : null;
              })}
              {macro.data.missing.length > 0 && <p className="text-[11.5px] text-faint">Not available right now: {macro.data.missing.join(", ")}.</p>}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
