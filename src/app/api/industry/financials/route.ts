import { NextResponse } from "next/server";
import { fetchFinancials } from "@/lib/data/frames";
import { cikOf, getUniverse } from "@/lib/data/industry";
import { findIndustry } from "@/lib/industry/universe";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Ten years of industry totals and recent quarters from SEC filings. The first load of the day is the slow one. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const def = findIndustry(p.get("id") ?? "", p.get("symbols"));
  if (!def) return NextResponse.json({ error: "Unknown industry" }, { status: 404 });
  try {
    const u = await getUniverse(def);
    const symbols = u.rows.map((r) => String(r.symbol));
    const ciks = [...new Set((await cikOf(symbols)).values())];
    if (!ciks.length) throw new Error("The SEC company list is unavailable");
    const d = await fetchFinancials(def, ciks, symbols.length);
    if (!d.annual.length && !d.quarterly.length) throw new Error("The SEC returned no figures for these companies");
    // A partial answer shouldn't be kept for the day.
    const age = d.missing.length ? "s-maxage=300" : "s-maxage=43200, stale-while-revalidate=604800";
    return NextResponse.json(d, { headers: { "Cache-Control": `public, ${age}` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lookup failed" }, { status: 502 });
  }
}
