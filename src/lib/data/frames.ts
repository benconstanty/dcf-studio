import "server-only";
import { unstable_cache } from "next/cache";
import { compactFrame, fillFourthQuarters, LEGACY_TAG, mergeTags, shiftQuarter, annualAggregates, companyFinancials, quarterAggregates, type Fact, type Frame, type FrameSet, type RawFrame } from "@/lib/industry/frames";
import type { Financials } from "@/lib/industry/insights";
import type { IndustryDef } from "@/lib/industry/universe";
import { secHeaders } from "./edgar";

/**
 * SEC XBRL frames: one request returns a concept for every filer in a period, so an industry of 100
 * companies costs the same as one of 10, and every industry shares the cache.
 */
const PER_SECOND = 8; // SEC allows 10 requests a second
let nextSlot = 0;
async function slot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 1000 / PER_SECOND;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function download(tag: string, period: string): Promise<Fact[]> {
  await slot();
  const r = await fetch(`https://data.sec.gov/api/xbrl/frames/us-gaap/${tag}/USD/CY${period}.json`, { headers: secHeaders, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return []; // nobody has reported this concept for the period yet
  if (!r.ok) throw new Error(`SEC frames returned ${r.status}`);
  return compactFrame((await r.json()) as RawFrame);
}

const DAY = 86400;
const memory = new Map<string, { at: number; p: Promise<Fact[]> }>();

function frame(tag: string, period: string): Promise<Fact[]> {
  const key = `${tag}/${period}`;
  // Filings for a period keep arriving for over a year. Older ones only change through restatements.
  const recent = Number(period.slice(0, 4)) >= new Date().getUTCFullYear() - 1;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < (recent ? DAY : 7 * DAY) * 1000) return hit.p;
  const p = unstable_cache(() => download(tag, period), ["sec-frame-v1", tag, period], { revalidate: recent ? DAY : 30 * DAY })();
  memory.set(key, { at: Date.now(), p });
  p.catch(() => memory.delete(key));
  return p;
}

const CONTRACT = ["RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax"];
/** Tags in order of preference for each line. */
const FLOWS: Record<string, string[]> = {
  operatingIncome: ["OperatingIncomeLoss"],
  netIncome: ["NetIncomeLoss", "ProfitLoss"],
  grossProfit: ["GrossProfit"],
  cfo: ["NetCashProvidedByUsedInOperatingActivities"],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
  rd: ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"],
  sbc: ["ShareBasedCompensation"],
  buybacks: ["PaymentsForRepurchaseOfCommonStock"],
  dividends: ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends"],
  acquisitions: ["PaymentsToAcquireBusinessesNetOfCashAcquired"],
  issued: ["ProceedsFromIssuanceOfCommonStock"],
};
const STOCKS: Record<string, string[]> = {
  inventory: ["InventoryNet"],
  rpo: ["RevenueRemainingPerformanceObligation"],
  deferred: ["ContractWithCustomerLiabilityCurrent", "ContractWithCustomerLiability"],
  equity: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
};

const LONG = 10;
const SHORT = 6;
const QUARTERS = 13;

/** Loads what an industry page needs, narrowed to its companies. Lines that fail are named in `missing`. */
async function loadSet(def: IndustryDef, ciks: Set<number>, now: Date) {
  const y1 = now.getUTCFullYear();
  const years = Array.from({ length: LONG + 1 }, (_, i) => String(y1 - LONG + i));
  const thisQ = `${y1}Q${Math.floor(now.getUTCMonth() / 3) + 1}`;
  const quarters = Array.from({ length: QUARTERS }, (_, i) => shiftQuarter(thisQ, i - QUARTERS + 1));
  const set: FrameSet = {};
  const failed = new Map<string, number>();
  const jobs: Promise<void>[] = [];
  const put = (metric: string, period: string, load: Promise<Fact[]>[], ids?: number[]) =>
    jobs.push(
      Promise.all(load)
        .then((f) => void ((set[metric] ??= {})[period] = mergeTags(f, ciks, ids)))
        .catch(() => void failed.set(metric, (failed.get(metric) ?? 0) + 1)),
    );

  /** Banks often tag only net interest income and noninterest income: their sum stands in for revenue. */
  const bankRevenue = async (period: string): Promise<Fact[]> => {
    const [nii, non] = await Promise.all([frame("InterestIncomeExpenseNet", period), frame("NoninterestIncome", period)]);
    const other = new Map(non.map((f) => [f[0], f]));
    return nii.flatMap((f): Fact[] => {
      const o = other.get(f[0]);
      return o && o[2] === f[2] && o[3] === f[3] ? [[f[0], f[1] + o[1], f[2], f[3]]] : [];
    });
  };
  /**
   * Revenue concepts, best first. For financial companies the total net of interest expense comes first: their
   * "revenue from contracts" covers fee income only (M&T Bank: $1.5B of $9.6B), and banks never use it here.
   */
  const bank = def.yahoo.some((y) => y.startsWith("Banks"));
  const order = def.financial ? ["RevenuesNetOfInterestExpense", "bank", "Revenues", ...CONTRACT] : ["Revenues", ...CONTRACT];
  const revenueTags = (period: string): [Promise<Fact[]>[], number[]] => {
    const y = Number(period.slice(0, 4));
    // Before the 2018 revenue standard, "Revenues" and "SalesRevenueNet" were both the total, and most companies
    // then moved to a contract tag. Outside finance the old total may pair with whatever replaced it.
    const old = (t: string) => !def.financial && t === "Revenues" && y <= 2017;
    const use = order.flatMap((t, id) => (CONTRACT.includes(t) && (y < 2017 || bank) ? [] : [{ id: old(t) ? LEGACY_TAG : id, load: t === "bank" ? bankRevenue(period) : frame(t, period) }]));
    if (y <= 2018) use.push({ id: LEGACY_TAG, load: frame("SalesRevenueNet", period) });
    return [use.map((u) => u.load), use.map((u) => u.id)];
  };

  const profit = def.financial ? "netIncome" : "operatingIncome";
  for (const p of quarters) {
    put("revenue", p, ...revenueTags(p));
    put(profit, p, FLOWS[profit].map((t) => frame(t, p)));
    if (!def.financial) put("grossProfit", p, FLOWS.grossProfit.map((t) => frame(t, p)));
  }
  for (const s of def.signals ?? []) for (const p of quarters) put(s, p, STOCKS[s].map((t) => frame(t, `${p}I`)));
  for (const p of quarters.slice(-4)) put("equity", p, STOCKS.equity.map((t) => frame(t, `${p}I`)));
  for (const y of years) {
    put("revenue", y, ...revenueTags(y));
    put(profit, y, FLOWS[profit].map((t) => frame(t, y)));
    if (!def.financial) put("capex", y, FLOWS.capex.map((t) => frame(t, y)));
  }
  for (const y of years.slice(-SHORT)) {
    for (const m of def.financial ? ["buybacks", "dividends"] : ["grossProfit", "cfo", "rd", "sbc", "buybacks", "dividends", "acquisitions", "issued"]) put(m, y, FLOWS[m].map((t) => frame(t, y)));
    put("assets", y, [frame("Assets", `${y}Q4I`)]);
  }
  await Promise.all(jobs);

  const only = (m: string, keys: string[]): Record<string, Frame> => Object.fromEntries(keys.flatMap((k) => (set[m]?.[k] ? [[k, set[m][k]]] : [])));
  for (const m of ["revenue", profit, "grossProfit"]) if (set[m]) Object.assign(set[m], fillFourthQuarters(only(m, quarters), only(m, years)));
  return { set, years, quarters, profit: profit as "operatingIncome" | "netIncome", missing: [...failed].map(([k, n]) => `${k} (${n})`) };
}

export async function fetchFinancials(def: IndustryDef, ciks: number[], asked: number, now = new Date()): Promise<Financials> {
  const { set, years, quarters, profit, missing } = await loadSet(def, new Set(ciks), now);
  const companies = companyFinancials(set, ciks, years, quarters, profit);
  return { id: def.id, asOf: now.toISOString(), annual: annualAggregates(set, years), quarterly: quarterAggregates(set, quarters, profit), companies, matched: companies.length, asked, missing };
}
