import { NextResponse } from "next/server";
import { fetchOverview } from "@/lib/data/industry";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/** Every industry's price leadership, rotation and money flow, read through its ETF or its largest companies. */
export async function GET() {
  try {
    const o = await fetchOverview();
    return NextResponse.json(o, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lookup failed" }, { status: 502 });
  }
}
