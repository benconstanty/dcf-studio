"use client";
import { useMemo, useState } from "react";
import type { OverviewRow } from "@/lib/data/industry";

const W = 760;
const H = 440;
const P = 14;

/** Every industry by strength against the market and the change in it, with an 8-week trail on the one in focus. */
export function RotationMap({ rows, onOpen, focus }: { rows: OverviewRow[]; onOpen: (id: string) => void; focus?: string | null }) {
  const [hover, setHover] = useState<string | null>(null);
  const pts = useMemo(() => {
    // Industries that share an ETF would sit exactly on top of each other.
    const seen = new Map<string, OverviewRow[]>();
    for (const r of rows) if (r.rotation) seen.set(r.etf, [...(seen.get(r.etf) ?? []), r]);
    return [...seen.values()].map((rs) => ({ id: rs[0].id, ids: rs.map((r) => r.id), name: rs.map((r) => r.name).join(", "), r: rs[0].rotation! }));
  }, [rows]);
  const max = (f: (p: (typeof pts)[number]) => number[]) => Math.max(1, ...pts.flatMap((p) => f(p).map(Math.abs))) * 1.12;
  const mx = max((p) => [p.r.strength]);
  const my = max((p) => [p.r.momentum]);
  const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
  const X = (v: number) => P + ((lim(v, mx) + mx) / (2 * mx)) * (W - 2 * P);
  const Y = (v: number) => H - P - ((lim(v, my) + my) / (2 * my)) * (H - 2 * P);
  const on = hover ?? focus ?? null;
  // Name the points furthest out, skipping any label that would land on another.
  const labels = useMemo(() => {
    const placed: { x: number; y: number; w: number }[] = [];
    const out = new Set<string>();
    for (const p of [...pts].sort((a, b) => Math.hypot(b.r.strength / mx, b.r.momentum / my) - Math.hypot(a.r.strength / mx, a.r.momentum / my))) {
      const w = p.name.length * 6.8 + 14;
      const x = X(p.r.strength) > W * 0.66 ? X(p.r.strength) - w : X(p.r.strength);
      const y = Y(p.r.momentum);
      const hitsDot = pts.some((o) => o !== p && X(o.r.strength) > x - 4 && X(o.r.strength) < x + w && Math.abs(Y(o.r.momentum) - y) < 9);
      if (hitsDot || w > 230 || placed.some((q) => x < q.x + q.w && x + w > q.x && Math.abs(q.y - y) < 14)) continue;
      placed.push({ x, y, w });
      out.add(p.id);
    }
    return out;
    // X and Y only depend on pts through mx and my.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts, mx, my]);
  const corner = "fill-[var(--faint)] text-[12px]";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="group" aria-label="Rotation map of industries against the S&P 500">
      <rect x={W / 2} y={P} width={W / 2 - P} height={H / 2 - P} fill="var(--up-soft)" opacity={0.45} />
      <rect x={P} y={H / 2} width={W / 2 - P} height={H / 2 - P} fill="var(--down-soft)" opacity={0.45} />
      <line x1={W / 2} x2={W / 2} y1={P} y2={H - P} stroke="var(--rule)" />
      <line x1={P} x2={W - P} y1={H / 2} y2={H / 2} stroke="var(--rule)" />
      <text x={W - P - 6} y={P + 16} textAnchor="end" className={corner}>Leading</text>
      <text x={P + 6} y={P + 16} className={corner}>Improving</text>
      <text x={P + 6} y={H - P - 8} className={corner}>Lagging</text>
      <text x={W - P - 6} y={H - P - 8} textAnchor="end" className={corner}>Weakening</text>
      {pts
        .filter((p) => on && p.ids.includes(on))
        .map((p) => (
          <polyline key={p.id} points={p.r.tail.map((t) => `${X(t.x)},${Y(t.y)}`).join(" ")} fill="none" stroke="var(--brass)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
      {[...pts].sort((a, b) => Number(!!on && a.ids.includes(on)) - Number(!!on && b.ids.includes(on))).map((p) => {
        const sel = !!on && p.ids.includes(on);
        const x = X(p.r.strength);
        const y = Y(p.r.momentum);
        const left = x > W * 0.66;
        return (
          <g
            key={p.id}
            tabIndex={0}
            role="link"
            aria-label={`${p.name}: ${p.r.quadrant.toLowerCase()}`}
            className="cursor-pointer outline-none"
            onMouseEnter={() => setHover(p.id)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(p.id)}
            onBlur={() => setHover(null)}
            onClick={() => onOpen(p.id)}
            onKeyDown={(e) => e.key === "Enter" && onOpen(p.id)}
          >
            <circle cx={x} cy={y} r={14} fill="transparent" />
            <circle cx={x} cy={y} r={sel ? 6 : 4.5} fill={sel ? "var(--brass)" : "var(--muted)"} stroke="var(--surface)" strokeWidth={2} />
            {(sel || (labels.has(p.id) && !on)) && (
              <text
                x={left ? x - 10 : x + 10}
                y={y + 4}
                textAnchor={left ? "end" : "start"}
                className="text-[12px]"
                fill={sel ? "var(--ink)" : "var(--muted)"}
                stroke="var(--surface)"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {p.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
