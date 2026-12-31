import { NextResponse } from "next/server";
import { fetchMarketData } from "@/lib/data/industry";
import { findIndustry } from "@/lib/industry/universe";

export const runtime = "nodejs";
export const maxDuration = 60;

/** /api/industry/market?id=semiconductors, or ?id=custom&symbols=NVDA,AMD: prices, estimates and flows. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const def = findIndustry(p.get("id") ?? "", p.get("symbols"));
  if (!def) return NextResponse.json({ error: "Unknown industry" }, { status: 404 });
  try {
    const d = await fetchMarketData(def);
    return NextResponse.json(d, { headers: { "Cache-Control": "public, s-maxage=7200, stale-while-revalidate=86400" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lookup failed" }, { status: 502 });
  }
}
