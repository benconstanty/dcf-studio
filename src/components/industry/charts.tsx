"use client";
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import type { AnnualAgg, QuarterAgg } from "@/lib/industry/frames";
import type { CompanyRow } from "@/lib/industry/market";
import type { Outlook } from "@/lib/industry/outlook";
import { big, mult, pct } from "@/lib/format";
import { chartColors, tooltipStyle } from "../ui";

const tick = { fill: chartColors.muted, fontSize: 11 };
const axis = { tick, axisLine: false, tickLine: false } as const;
const grid = <CartesianGrid stroke={chartColors.rule} vertical={false} />;
const pc0 = (v: number) => `${(v * 100).toFixed(0)}%`;
const usd = (v: number) => (v >= 1e12 ? `$${+(v / 1e12).toFixed(1)}T` : `$${+(v / 1e9).toFixed(v < 1e10 ? 1 : 0)}B`);

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className={i.line ? "h-[2px] w-4" : "size-2.5 rounded-[2px]"} style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function IndexChart({ data, name }: { data: { d: string; industry: number; market: number }[]; name: string }) {
  return (
    <>
      <Legend items={[{ label: name, color: chartColors.brass, line: true }, { label: "S&P 500", color: chartColors.muted, line: true }]} />
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="d" {...axis} minTickGap={60} tickFormatter={(d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit" })} />
            <YAxis {...axis} width={38} domain={["auto", "auto"]} />
            <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--faint)" }} formatter={(v, k) => [Number(v).toFixed(1), k === "industry" ? name : "S&P 500"]} />
            <Line dataKey="market" stroke={chartColors.muted} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="industry" stroke={chartColors.brass} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

/** Reported revenue, then the outlook range. */
export function OutlookChart({ annual, outlook }: { annual: AnnualAgg[]; outlook: Outlook | null }) {
  const history = annual.map((y) => ({ year: Number(y.year), reported: y.revenue }));
  const data = [
    ...history.filter((h) => !outlook || h.year < outlook.path[0].year),
    ...(outlook?.path.map((p, i) => ({ year: p.year, reported: i === 0 ? p.base : undefined, base: p.base, range: [p.bear, p.bull] as [number, number] })) ?? []),
  ];
  return (
    <>
      <Legend items={[{ label: "Reported", color: chartColors.ink, line: true }, ...(outlook ? [{ label: "Base outlook", color: chartColors.brass, line: true }, { label: "Bear to bull", color: "var(--brass-soft)" }] : [])]} />
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="year" {...axis} minTickGap={16} />
            <YAxis {...axis} width={52} tickFormatter={usd} />
            <Tooltip
              {...tooltipStyle}
              cursor={{ stroke: "var(--faint)" }}
              formatter={(v, k) => (Array.isArray(v) ? [`${usd(Number(v[0]))} to ${usd(Number(v[1]))}`, "Bear to bull"] : [usd(Number(v)), k === "reported" ? "Reported" : "Base outlook"])}
            />
            <Area dataKey="range" stroke="none" fill={chartColors.brass} fillOpacity={0.16} isAnimationActive={false} activeDot={false} />
            <Line dataKey="reported" stroke={chartColors.ink} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="base" stroke={chartColors.brass} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

export function GrowthBars({ data, unit }: { data: { k: string; growth: number | null; companies: number }[]; unit: string }) {
  return (
    <div className="h-[200px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="k" {...axis} interval="preserveStartEnd" minTickGap={12} />
          <YAxis {...axis} width={40} tickFormatter={pc0} />
          <Tooltip {...tooltipStyle} formatter={(v, _k, p) => [`${pct(Number(v))}, ${(p.payload as { companies: number }).companies} companies`, `Growth by ${unit}`]} />
          <ReferenceLine y={0} stroke="var(--faint)" />
          <Bar dataKey="growth" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.k} fill={(d.growth ?? 0) < 0 ? chartColors.down : chartColors.brass} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MarginLines({ data, net }: { data: QuarterAgg[]; net?: boolean }) {
  const gross = !net && data.some((d) => d.grossMargin != null);
  const name = net ? "Net margin" : "Operating margin";
  return (
    <>
      <Legend items={[{ label: name, color: chartColors.brass, line: true }, ...(gross ? [{ label: "Gross margin", color: chartColors.muted, line: true }] : [])]} />
      <div className="h-[176px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="quarter" {...axis} minTickGap={12} />
            <YAxis {...axis} width={40} tickFormatter={pc0} />
            <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--faint)" }} formatter={(v, k) => [pct(Number(v)), k === "opMargin" ? name : "Gross margin"]} />
            {gross && <Line dataKey="grossMargin" stroke={chartColors.muted} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />}
            <Line dataKey="opMargin" stroke={chartColors.brass} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

export const USES = [
  { key: "capex", label: "Capex", color: "var(--cat-1)" },
  { key: "rd", label: "R&D", color: "var(--cat-2)" },
  { key: "acquisitions", label: "Acquisitions", color: "var(--cat-3)" },
  { key: "buybacks", label: "Buybacks", color: "var(--cat-4)" },
  { key: "dividends", label: "Dividends", color: "var(--cat-5)" },
] as const;

export function AllocationChart({ annual }: { annual: AnnualAgg[] }) {
  const data = annual.filter((y) => y.alloc).map((y) => ({ year: y.year, ...y.alloc! }));
  const used = USES.filter((u) => data.some((d) => d[u.key] > 0));
  return (
    <>
      <Legend items={used.map((u) => ({ label: u.label, color: u.color }))} />
      <div className="h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="year" {...axis} />
            <YAxis {...axis} width={52} tickFormatter={usd} />
            <Tooltip {...tooltipStyle} formatter={(v, k) => [big(Number(v), "USD"), USES.find((u) => u.key === k)?.label ?? k]} />
            {used.map((u) => (
              <Bar key={u.key} dataKey={u.key} stackId="a" fill={u.color} stroke="var(--surface)" strokeWidth={2} maxBarSize={32} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

/** Least squares on growth against multiple, with R². */
export function fit(pts: { x: number; y: number }[]) {
  const n = pts.length;
  if (n < 6) return null;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const syy = pts.reduce((s, p) => s + (p.y - my) ** 2, 0);
  const sxy = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  if (!sxx || !syy) return null;
  const slope = sxy / sxx;
  return { slope, at: (x: number) => my + slope * (x - mx), r2: (sxy * sxy) / (sxx * syy) };
}

export interface ValuePoint {
  ticker: string;
  x: number;
  y: number;
  cap: number;
}
export function valuePoints(rows: CompanyRow[]): ValuePoint[] {
  const pts = rows.flatMap((r) => (r.detail && r.ev != null && r.ev > 0 && r.ntmRevenue && r.growthNext != null ? [{ ticker: r.ticker, x: r.growthNext, y: r.ev / r.ntmRevenue, cap: r.marketCap }] : []));
  // One 200% grower would squash everyone else into a corner.
  return pts.filter((p) => p.x > -0.3 && p.x < 1 && p.y < 60);
}

export function GrowthValueScatter({ pts }: { pts: ValuePoint[] }) {
  const f = fit(pts);
  const xs = pts.map((p) => p.x);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const named = new Set([...pts].sort((a, b) => b.cap - a.cap).slice(0, 8).map((p) => p.ticker));
  if (f) for (const p of [...pts].sort((a, b) => Math.abs(b.y - f.at(b.x)) - Math.abs(a.y - f.at(a.x))).slice(0, 4)) named.add(p.ticker);
  return (
    <div className="h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 12, right: 44, bottom: 22, left: 0 }}>
          <CartesianGrid stroke={chartColors.rule} />
          <XAxis type="number" dataKey="x" {...axis} tickFormatter={pc0} domain={["auto", "auto"]} label={{ value: "Expected revenue growth, next fiscal year", position: "insideBottom", offset: -14, fill: chartColors.muted, fontSize: 11 }} />
          <YAxis type="number" dataKey="y" {...axis} width={40} tickFormatter={(v: number) => `${v}×`} domain={[0, "auto"]} />
          <ZAxis range={[70, 70]} />
          <Tooltip
            cursor={false}
            content={({ payload }) => {
              const p = payload?.[0]?.payload as ValuePoint | undefined;
              return p ? (
                <div className="num rounded-[8px] border border-faint bg-sunk px-3 py-2 text-[12px]">
                  <div className="font-semibold text-ink">{p.ticker}</div>
                  <div className="text-muted">Growth {pct(p.x)}</div>
                  <div className="text-muted">EV to sales {mult(p.y)}</div>
                </div>
              ) : null;
            }}
          />
          {f && <ReferenceLine segment={[{ x: x0, y: Math.max(0, f.at(x0)) }, { x: x1, y: Math.max(0, f.at(x1)) }]} stroke={chartColors.muted} strokeDasharray="6 4" strokeWidth={1.5} />}
          <Scatter
            data={pts}
            isAnimationActive={false}
            shape={(props: unknown) => {
              const { cx, cy, payload } = props as { cx: number; cy: number; payload: ValuePoint };
              return (
                <g>
                  <circle cx={cx} cy={cy} r={5} fill={chartColors.brass} stroke="var(--surface)" strokeWidth={2} />
                  {named.has(payload.ticker) && (
                    <text x={cx + 8} y={cy + 4} fontSize={11} fill={chartColors.muted}>
                      {payload.ticker}
                    </text>
                  )}
                </g>
              );
            }}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One signed bar around a centre line, for table rows. */
export function SignedBar({ x, max }: { x: number; max: number }) {
  const w = Math.min(50, (Math.abs(x) / (max || 1)) * 50);
  return (
    <div className="relative h-[10px] w-full min-w-[70px] rounded-[2px] bg-sunk" aria-hidden>
      <div className="absolute top-0 left-1/2 h-full w-px bg-faint" />
      <div className={`absolute top-0 h-full ${x >= 0 ? "rounded-r-[2px] bg-up" : "rounded-l-[2px] bg-down"}`} style={x >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
    </div>
  );
}
