"use client";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus, X } from "lucide-react";
import { Panel, Stat, chartColors, tooltipStyle } from "../ui";
import { MULTIPLE_KEYS, type Insights } from "@/lib/insights";
import { MULTIPLE_LABELS, stats, type MultipleSet } from "@/lib/dcf/quality";
import { big, money, mult, pct, signedPct } from "@/lib/format";
import type { CompanyData } from "@/lib/dcf/types";

interface PeerQuote {
  ticker: string;
  name: string | null;
  price: number | null;
  marketCap: number | null;
  evToSales: number | null;
  evToEbitda: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  priceToBook: number | null;
  revenueGrowth: number | null;
  operatingMargin: number | null;
  fcfYield: number | null;
}

/** Fictional peers for the offline sample company. */
const DEMO_PEERS: PeerQuote[] = [
  { ticker: "ACME", name: "Acme Logistics Cloud (sample)", price: 52, marketCap: 21e9, evToSales: 4.1, evToEbitda: 19, trailingPE: 31, forwardPE: 26, priceToBook: 6.2, revenueGrowth: 0.12, operatingMargin: 0.16, fcfYield: 0.031 },
  { ticker: "FRGT", name: "Freightline Software (sample)", price: 118, marketCap: 46e9, evToSales: 7.8, evToEbitda: 28, trailingPE: 44, forwardPE: 35, priceToBook: 9.1, revenueGrowth: 0.21, operatingMargin: 0.22, fcfYield: 0.022 },
  { ticker: "ROUT", name: "Routewise (sample)", price: 23, marketCap: 6e9, evToSales: 2.6, evToEbitda: 14, trailingPE: 22, forwardPE: 19, priceToBook: 3.4, revenueGrowth: 0.08, operatingMargin: 0.11, fcfYield: 0.048 },
];

const fmt = (k: keyof MultipleSet, x: number | null | undefined) => (k === "fcfYield" ? pct(x, 1) : mult(x));
const PEERS_KEY = (t: string) => `dcf:peers:${t.toUpperCase()}`;

export function MultiplesTab({ c, x, price }: { c: CompanyData; x: Insights; price: number | null }) {
  const ccy = c.currency;
  const { now, dcf, history, range, percentile } = x.multiples;
  const chart = history.map((h) => ({ fy: `FY${String(h.fiscalYear).slice(-2)}`, evEbit: h.evEbit, pe: h.pe }));
  const peers = usePeers(c);
  const peerMed = {
    evSales: stats(peers.rows.map((p) => p.evToSales))?.median ?? null,
    evEbitda: stats(peers.rows.map((p) => p.evToEbitda))?.median ?? null,
    pe: stats(peers.rows.map((p) => p.trailingPE))?.median ?? null,
    pb: stats(peers.rows.map((p) => p.priceToBook))?.median ?? null,
    fcfYield: stats(peers.rows.map((p) => p.fcfYield))?.median ?? null,
    evEbit: null,
  } as Record<keyof MultipleSet, number | null>;
  const s = c.street;

  return (
    <div className="grid gap-5">
      <Panel
        title="Multiples: today, history, peers and your DCF"
        info="multiples"
        tour="multiples"
        note={`Today on ${x.latest && "label" in x.latest ? String(x.latest.label) : `FY${x.latest?.fiscalYear ?? ""}`} figures · history at fiscal year ends`}
      >
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="num w-full min-w-[640px] text-right text-[13px]">
            <thead>
              <tr className="text-[12px] text-muted">
                <th className="pb-2 text-left font-medium">Multiple</th>
                <th className="pb-2 pl-3 font-medium">Today</th>
                <th className="pb-2 pl-3 font-medium">History low</th>
                <th className="pb-2 pl-3 font-medium">Median</th>
                <th className="pb-2 pl-3 font-medium">High</th>
                <th className="pb-2 pl-3 font-medium" title="Share of past year-ends that were cheaper than today">Percentile</th>
                <th className="pb-2 pl-3 font-medium">Peer median</th>
                <th className="pb-2 pl-3 font-medium text-brass" title="The multiple your intrinsic value implies on the same figures">Your DCF</th>
              </tr>
            </thead>
            <tbody>
              {MULTIPLE_KEYS.map((k) => {
                const p = percentile[k];
                // FCF yield is inverted: a high yield is cheap.
                const cheap = p == null ? null : k === "fcfYield" ? p >= 0.7 : p <= 0.3;
                const dear = p == null ? null : k === "fcfYield" ? p <= 0.3 : p >= 0.8;
                return (
                  <tr key={k} className="border-t border-rule">
                    <td className="py-1.5 text-left">{MULTIPLE_LABELS[k]}</td>
                    <td className="py-1.5 pl-3 font-semibold">{fmt(k, now?.[k])}</td>
                    <td className="py-1.5 pl-3 text-muted">{fmt(k, range[k]?.min)}</td>
                    <td className="py-1.5 pl-3 text-muted">{fmt(k, range[k]?.median)}</td>
                    <td className="py-1.5 pl-3 text-muted">{fmt(k, range[k]?.max)}</td>
                    <td className={clsx("py-1.5 pl-3", cheap ? "text-up" : dear ? "text-down" : "text-muted")}>
                      {p == null ? "–" : `${Math.round(p * 100)}th`}
                    </td>
                    <td className="py-1.5 pl-3 text-muted">{fmt(k, peerMed[k])}</td>
                    <td className="py-1.5 pl-3 text-brass">{fmt(k, dcf?.[k])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Read across a row: if your DCF implies a multiple the stock has rarely traded at and peers don&apos;t get, the model needs a reason. A low percentile means
          today is cheaper than most past year-ends. History uses year-end prices and diluted shares, so it is approximate.
        </p>
      </Panel>

      {chart.length >= 3 && (
        <Panel title="Multiples over time" note="At each fiscal year end">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ left: -12, right: 8, top: 4 }}>
                <CartesianGrid vertical={false} stroke={chartColors.rule} />
                <XAxis dataKey="fy" tick={{ fill: chartColors.muted, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: chartColors.muted, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}×`} width={44} />
                <Tooltip {...tooltipStyle} formatter={(v, n) => [mult(Number(v)), n === "evEbit" ? "EV / EBIT" : "P / E"]} />
                <Line dataKey="evEbit" stroke={chartColors.brass} strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
                <Line dataKey="pe" stroke={chartColors.muted} strokeWidth={1.5} strokeDasharray="4 3" dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11.5px] text-faint">Solid: EV / EBIT. Dashed: P / E.</p>
        </Panel>
      )}

      <Panel title="Street consensus" info="street" tour="street" note="Yahoo Finance analyst estimates">
        {s ? (
          <div className="grid gap-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Mean price target" value={money(s.targetMean, ccy)} sub={price && s.targetMean ? `${signedPct(s.targetMean / price - 1)} vs price` : undefined} />
              <Stat label="Target range" value={s.targetLow != null ? `${money(s.targetLow, ccy, 0)}–${money(s.targetHigh, ccy, 0)}` : "–"} />
              <Stat label="Analysts" value={s.analysts ?? "–"} sub={s.recommendation ? `Consensus: ${s.recommendation.replace("_", " ")}` : undefined} />
              <Stat
                label="Your value vs target"
                value={s.targetMean ? signedPct(x.value / s.targetMean - 1) : "–"}
                tone={s.targetMean ? (x.value > s.targetMean ? "up" : "down") : undefined}
              />
            </div>
            {x.street.length > 0 && (
              <div className="-mx-5 overflow-x-auto px-5">
                <table className="num w-full min-w-[560px] text-right text-[13px]">
                  <thead>
                    <tr className="text-[12px] text-muted">
                      <th className="pb-2 text-left font-medium">Fiscal year</th>
                      <th className="pb-2 pl-3 font-medium">Consensus revenue</th>
                      <th className="pb-2 pl-3 font-medium text-brass">Your model</th>
                      <th className="pb-2 pl-3 font-medium">Gap</th>
                      <th className="pb-2 pl-3 font-medium">Consensus EPS</th>
                      <th className="pb-2 pl-3 font-medium text-brass">Your model (approx.)</th>
                      <th className="pb-2 pl-3 font-medium">Gap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {x.street.map((y) => (
                      <tr key={y.label} className="border-t border-rule">
                        <td className="py-1.5 text-left">
                          {y.label}
                          {y.endDate && <span className="text-faint"> · ends {y.endDate}</span>}
                        </td>
                        <td className="py-1.5 pl-3">{big(y.revenue, ccy)}</td>
                        <td className="py-1.5 pl-3 text-brass">{big(y.modelRevenue, ccy)}</td>
                        <td className={clsx("py-1.5 pl-3", Math.abs(y.revenueGap) > 0.05 && (y.revenueGap > 0 ? "text-up" : "text-down"))}>
                          {signedPct(y.revenueGap, 1)}
                        </td>
                        <td className="py-1.5 pl-3">{money(y.eps, ccy)}</td>
                        <td className="py-1.5 pl-3 text-brass">{money(y.modelEps, ccy)}</td>
                        <td className={clsx("py-1.5 pl-3", Math.abs(y.epsGap) > 0.1 && (y.epsGap > 0 ? "text-up" : "text-down"))}>{signedPct(y.epsGap, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[12px] leading-relaxed text-muted">
              Your edge is only where you differ from the Street, and you should be able to say why. A gap above about 5% on revenue is a view: write it down in
              Story. Model EPS is approximate (operating profit less interest at your cost of debt, after tax, over diluted shares) and analysts often quote
              adjusted EPS that excludes stock pay.
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-muted">No analyst consensus is available for this ticker.</p>
        )}
      </Panel>

      <Panel title="Peers" tour="peers" note={c.ticker === "DEMO" ? "Fictional sample peers" : "Yahoo's similar stocks to start; add or remove your own"}>
        <PeerEditor peers={peers} />
        {peers.loading ? (
          <p className="text-[13px] text-muted">Loading peer multiples…</p>
        ) : peers.rows.length ? (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="num w-full min-w-[720px] text-right text-[13px]">
              <thead>
                <tr className="text-[12px] text-muted">
                  <th className="pb-2 text-left font-medium">Company</th>
                  <th className="pb-2 pl-3 font-medium">Market cap</th>
                  <th className="pb-2 pl-3 font-medium">EV / Sales</th>
                  <th className="pb-2 pl-3 font-medium">EV / EBITDA</th>
                  <th className="pb-2 pl-3 font-medium">P / E</th>
                  <th className="pb-2 pl-3 font-medium">Fwd P / E</th>
                  <th className="pb-2 pl-3 font-medium">P / Book</th>
                  <th className="pb-2 pl-3 font-medium">FCF yield</th>
                  <th className="pb-2 pl-3 font-medium">Growth</th>
                  <th className="pb-2 pl-3 font-medium">Op. margin</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-rule font-semibold text-brass">
                  <td className="py-1.5 text-left">{c.ticker} (today)</td>
                  <td className="py-1.5 pl-3">{big(x.marketCap, ccy)}</td>
                  <td className="py-1.5 pl-3">{mult(now?.evSales)}</td>
                  <td className="py-1.5 pl-3">{mult(now?.evEbitda)}</td>
                  <td className="py-1.5 pl-3">{mult(now?.pe)}</td>
                  <td className="py-1.5 pl-3">–</td>
                  <td className="py-1.5 pl-3">{mult(now?.pb)}</td>
                  <td className="py-1.5 pl-3">{pct(now?.fcfYield)}</td>
                  <td className="py-1.5 pl-3">–</td>
                  <td className="py-1.5 pl-3">–</td>
                </tr>
                {peers.rows.map((p) => (
                  <tr key={p.ticker} className="border-t border-rule">
                    <td className="py-1.5 text-left">
                      {c.ticker === "DEMO" ? (
                        <span>{p.ticker}</span>
                      ) : (
                        <a href={`/t/${p.ticker}`} className="text-brass hover:underline">
                          {p.ticker}
                        </a>
                      )}
                      <span className="ml-2 text-[11.5px] text-faint">{p.name}</span>
                    </td>
                    <td className="py-1.5 pl-3">{big(p.marketCap)}</td>
                    <td className="py-1.5 pl-3">{mult(p.evToSales)}</td>
                    <td className="py-1.5 pl-3">{mult(p.evToEbitda)}</td>
                    <td className="py-1.5 pl-3">{mult(p.trailingPE)}</td>
                    <td className="py-1.5 pl-3">{mult(p.forwardPE)}</td>
                    <td className="py-1.5 pl-3">{mult(p.priceToBook)}</td>
                    <td className="py-1.5 pl-3">{pct(p.fcfYield)}</td>
                    <td className="py-1.5 pl-3">{pct(p.revenueGrowth)}</td>
                    <td className="py-1.5 pl-3">{pct(p.operatingMargin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13px] text-muted">No peers yet. Add tickers above.</p>
        )}
      </Panel>
    </div>
  );
}

function usePeers(c: CompanyData) {
  const demo = c.ticker === "DEMO";
  const [list, setList] = useState<string[]>([]);
  const [rows, setRows] = useState<PeerQuote[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (demo) {
      setList(DEMO_PEERS.map((p) => p.ticker));
      return;
    }
    let saved: string[] | null = null;
    try {
      const raw = localStorage.getItem(PEERS_KEY(c.ticker));
      saved = raw ? (JSON.parse(raw) as string[]) : null;
    } catch {}
    setList(saved ?? c.peers ?? []);
  }, [c.ticker, c.peers, demo]);

  useEffect(() => {
    if (demo) {
      setRows(DEMO_PEERS.filter((p) => list.includes(p.ticker)));
      return;
    }
    if (!list.length) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/peers?symbols=${encodeURIComponent(list.join(","))}`)
      .then((r) => r.json())
      .then((j: { peers: PeerQuote[] }) => !cancelled && setRows(j.peers ?? []))
      .catch(() => !cancelled && setRows([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [list, demo]);

  const save = (next: string[]) => {
    setList(next);
    if (demo) return;
    try {
      localStorage.setItem(PEERS_KEY(c.ticker), JSON.stringify(next));
    } catch {}
  };
  return {
    list,
    rows,
    loading,
    add: (t: string) => {
      const u = t.trim().toUpperCase();
      if (u && u !== c.ticker && !list.includes(u) && /^[A-Z0-9.\-]{1,12}$/.test(u)) save([...list, u]);
    },
    remove: (t: string) => save(list.filter((x) => x !== t)),
    reset: () => {
      try {
        localStorage.removeItem(PEERS_KEY(c.ticker));
      } catch {}
      setList(demo ? DEMO_PEERS.map((p) => p.ticker) : (c.peers ?? []));
    },
  };
}

function PeerEditor({ peers }: { peers: ReturnType<typeof usePeers> }) {
  const [text, setText] = useState("");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {peers.list.map((t) => (
        <span key={t} className="num inline-flex items-center gap-1 rounded-[3px] border border-rule bg-sunk px-2 py-0.5 text-[12px]">
          {t}
          <button onClick={() => peers.remove(t)} aria-label={`Remove ${t}`} className="text-faint hover:text-ink">
            <X className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          peers.add(text);
          setText("");
        }}
        className="inline-flex items-center gap-1"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add ticker"
          aria-label="Add a peer ticker"
          className="num w-24 rounded-[3px] border border-rule bg-transparent px-2 py-0.5 text-[12px] uppercase outline-none focus-visible:border-brass"
        />
        <button type="submit" aria-label="Add peer" className="text-brass hover:opacity-80">
          <Plus className="size-4" aria-hidden />
        </button>
      </form>
      <button onClick={peers.reset} className="text-[11.5px] text-faint hover:text-brass">
        Reset list
      </button>
    </div>
  );
}
