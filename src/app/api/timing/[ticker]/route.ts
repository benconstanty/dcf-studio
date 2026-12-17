import { NextResponse } from "next/server";
import { fetchTiming } from "@/lib/data/timing";

export const runtime = "nodejs";
export const maxDuration = 20;

/** /api/timing/AAPL?sector=Technology: trend, relative strength, estimate revisions and catalysts. */
export async function GET(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  if (!/^[A-Za-z0-9.\-^]{1,12}$/.test(ticker)) return NextResponse.json({ error: "That doesn't look like a ticker." }, { status: 400 });
  const sector = new URL(req.url).searchParams.get("sector");
  try {
    const data = await fetchTiming(ticker, sector);
    return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Lookup failed" }, { status: 502 });
  }
}
