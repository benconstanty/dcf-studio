import { NextResponse } from "next/server";
import { fetchPeerQuotes } from "@/lib/data/market";

export const runtime = "nodejs";
export const maxDuration = 20;

/** Multiples for a peer list: /api/peers?symbols=MSFT,GOOGL */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("symbols") ?? "";
  const symbols = [...new Set(raw.split(",").map((s) => s.trim().toUpperCase()))]
    .filter((s) => /^[A-Z0-9.\-^]{1,12}$/.test(s))
    .slice(0, 12);
  if (!symbols.length) return NextResponse.json({ peers: [] });
  const peers = await fetchPeerQuotes(symbols);
  return NextResponse.json({ peers }, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
}
