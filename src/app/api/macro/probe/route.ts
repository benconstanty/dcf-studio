import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Temporary: which macro data hosts this deployment can reach. */
const URLS = [
  "https://api.stlouisfed.org/fred/series/observations?series_id=DGS10&file_type=json",
  "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&cosd=2026-12-01",
  "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026",
  "https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json",
  "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?page[size]=1&sort=-record_date",
  "https://www.federalreserve.gov/releases/h41/current/default.htm",
  "https://www.chicagofed.org/-/media/publications/nfci/nfci-data-series-csv.csv",
];

export async function GET() {
  const out = await Promise.all(
    URLS.map(async (u) => {
      const t = Date.now();
      try {
        const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; DCF-Studio/1.0)" } });
        const body = (await r.text()).slice(0, 120);
        return { u, status: r.status, ms: Date.now() - t, body };
      } catch (e) {
        const err = e as Error & { cause?: { code?: string; message?: string } };
        return { u, error: `${err.message} ${err.cause?.code ?? ""} ${err.cause?.message ?? ""}`, ms: Date.now() - t };
      }
    }),
  );
  return NextResponse.json(out);
}
