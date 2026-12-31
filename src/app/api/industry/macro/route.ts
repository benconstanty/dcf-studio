import { NextResponse } from "next/server";
import { fetchDrivers } from "@/lib/data/industry";
import { findIndustry } from "@/lib/industry/universe";

export const runtime = "nodejs";
export const maxDuration = 30;

/** The official economic series that matter to one industry, from FRED. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const def = findIndustry(p.get("id") ?? "", p.get("symbols"));
  if (!def) return NextResponse.json({ error: "Unknown industry" }, { status: 404 });
  const d = await fetchDrivers(def);
  const age = d.drivers.length ? "s-maxage=21600, stale-while-revalidate=86400" : "s-maxage=120";
  return NextResponse.json(d, { headers: { "Cache-Control": `public, ${age}` } });
}
