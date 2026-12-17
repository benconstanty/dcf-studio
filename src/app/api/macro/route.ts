import { NextResponse } from "next/server";
import { fetchMacroSnapshot } from "@/lib/data/macro";

export const runtime = "nodejs";
export const maxDuration = 30;

/** The market regime panel: FRED liquidity, rates, credit and growth series plus Yahoo sector ETFs. */
export async function GET() {
  try {
    const snap = await fetchMacroSnapshot();
    if (!snap.indicators.length && !snap.sectors.length)
      return NextResponse.json({ error: "FRED and Yahoo were both unreachable", missing: snap.missing }, { status: 502 });
    return NextResponse.json(snap, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
