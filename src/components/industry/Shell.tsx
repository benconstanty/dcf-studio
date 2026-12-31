"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ChevronDown, Layers } from "lucide-react";
import { INDUSTRIES, MAX_BASKET, YAHOO_INDUSTRIES, parseSymbols, type IndustryDef } from "@/lib/industry/universe";
import { WatchlistLink } from "../FollowButton";
import { ThemeToggle } from "../ThemeToggle";

export function IndustriesLink() {
  return (
    <Link href="/industries" className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-brass hover:underline">
      <Layers className="size-3.5" aria-hidden />
      <span className="hidden sm:inline">Industries</span>
      <span className="sr-only sm:hidden">Industries</span>
    </Link>
  );
}

export function IndustryHeader({ current, children }: { current?: string; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper">
      <div className="mx-auto flex max-w-[1440px] items-center gap-4 px-4 py-2.5 sm:px-6">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[13px] text-brass">
          <Link href="/" className="shrink-0 hover:underline">
            DCF Studio
          </Link>
          <span className="text-faint">/</span>
          {current ? (
            <>
              <Link href="/industries" className="hover:underline">
                Industries
              </Link>
              <span className="hidden text-faint sm:inline">/</span>
              <span aria-current="page" className="hidden truncate sm:inline">
                {current}
              </span>
            </>
          ) : (
            <span aria-current="page">Industries</span>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <WatchlistLink />
          <ThemeToggle />
        </div>
      </div>
      {children}
    </header>
  );
}

const groupBy = (xs: IndustryDef[]) => {
  const m = new Map<string, IndustryDef[]>();
  for (const x of xs) m.set(x.group, [...(m.get(x.group) ?? []), x]);
  return [...m];
};

/** Search every industry, or type tickers to build a list. */
export function IndustryPicker({ label = "Choose an industry", autoFocus }: { label?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (i: IndustryDef) => words.every((w) => `${i.name} ${i.group} ${i.yahoo.join(" ")}`.toLowerCase().includes(w));
  const main = INDUSTRIES.filter(match);
  const rest = words.length ? YAHOO_INDUSTRIES.filter(match).slice(0, 14) : [];
  // Two or more comma-separated or capitalised codes read as tickers, not a search.
  const tickers = /,|^[A-Z.\-]{1,6}(\s+[A-Z.\-]{1,6})+$/.test(q.trim()) ? parseSymbols(q) : [];
  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };
  const first = tickers.length > 1 ? null : (main[0] ?? rest[0]);
  const item = (i: IndustryDef) => (
    <li key={i.id}>
      <button type="button" onClick={() => go(`/industries/${i.id}`)} className="w-full rounded-[3px] px-2 py-1.5 text-left text-[13px] hover:bg-brass-soft">
        {i.name}
      </button>
    </li>
  );
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        autoFocus={autoFocus}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-[3px] bg-brass px-4 py-2 text-[13px] font-semibold text-[#111] hover:opacity-90"
      >
        {label}
        <ChevronDown className={clsx("size-4", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-40 mt-2 w-[min(640px,calc(100vw-32px))] rounded-[7px] border border-rule bg-surface p-3 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.6)]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tickers.length > 1) go(`/industries/custom?symbols=${tickers.join(",")}`);
              else if (first) go(`/industries/${first.id}`);
            }}
          >
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search industries or type tickers"
              placeholder="Search, or type tickers: NVDA, AMD, AVGO"
              className="w-full rounded-[3px] border border-rule bg-sunk px-3 py-2 text-[13px] outline-none placeholder:text-faint focus-visible:border-brass"
            />
          </form>
          <div className="mt-3 max-h-[56vh] overflow-y-auto">
            {tickers.length > 1 && (
              <button type="button" onClick={() => go(`/industries/custom?symbols=${tickers.join(",")}`)} className="mb-2 w-full rounded-[3px] bg-brass-soft px-2 py-2 text-left text-[13px] font-semibold text-brass">
                Analyse these {tickers.length} companies as a group{tickers.length === MAX_BASKET ? ` (the limit is ${MAX_BASKET})` : ""}
              </button>
            )}
            <div className="gap-x-4 sm:columns-2">
              {groupBy(main).map(([g, xs]) => (
                <div key={g} className="mb-3 break-inside-avoid">
                  <div className="px-2 text-[11.5px] text-faint">{g}</div>
                  <ul>{xs.map(item)}</ul>
                </div>
              ))}
            </div>
            {rest.length > 0 && (
              <div className="border-t border-rule pt-2">
                <div className="px-2 text-[11.5px] text-faint">More from Yahoo&apos;s list</div>
                <ul className="sm:columns-2">{rest.map(item)}</ul>
              </div>
            )}
            {!main.length && !rest.length && tickers.length < 2 && <p className="px-2 py-3 text-[13px] text-muted">No industry matches. Separate tickers with commas to build your own group.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function Loading({ children, h = 180 }: { children: React.ReactNode; h?: number }) {
  return (
    <div role="status">
      <p className="text-[13px] text-muted">{children}</p>
      <div className="mt-3 animate-pulse rounded-[3px] bg-sunk" style={{ height: h }} />
    </div>
  );
}

export function Pts({ x, digits = 1 }: { x: number | null | undefined; digits?: number }) {
  if (x == null || !Number.isFinite(x)) return <span className="text-faint">–</span>;
  const v = Number((x * 100).toFixed(digits));
  return (
    <span className={clsx(v > 0 && "text-up", v < 0 && "text-down")}>
      {v > 0 ? "+" : v < 0 ? "−" : ""}
      {Math.abs(v).toFixed(digits)}%
    </span>
  );
}
