import "server-only";
import { parseFacts, type ParsedFacts } from "./edgar-parse";
import { mergeFacts, type Facts } from "./xbrl";

/**
 * SEC EDGAR XBRL "company facts" API. Free, no key. SEC asks every client to send a
 * descriptive User-Agent with a contact address: set SEC_USER_AGENT in your environment,
 * e.g. "DCF Studio you@example.com".
 */
const UA = process.env.SEC_USER_AGENT || "DCF Studio personal-research";

export const secHeaders = { "User-Agent": UA, Accept: "application/json" };
const headers = secHeaders;

interface TickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

let tickerCache: { at: number; map: Map<string, TickerEntry> } | null = null;

export async function loadTickerMap(): Promise<Map<string, TickerEntry>> {
  if (tickerCache && Date.now() - tickerCache.at < 24 * 3600_000) return tickerCache.map;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`SEC ticker list returned ${res.status}`);
  const json = (await res.json()) as Record<string, TickerEntry>;
  const map = new Map<string, TickerEntry>();
  for (const e of Object.values(json)) map.set(e.ticker.toUpperCase(), e);
  tickerCache = { at: Date.now(), map };
  return map;
}

export async function searchTickers(q: string, limit = 8) {
  const map = await loadTickerMap();
  const query = q.trim().toUpperCase();
  if (!query) return [];
  const out: { ticker: string; name: string }[] = [];
  const exact = map.get(query);
  if (exact) out.push({ ticker: exact.ticker, name: exact.title });
  for (const e of map.values()) {
    if (out.length >= limit) break;
    if (e === exact) continue;
    if (e.ticker.startsWith(query) || e.title.toUpperCase().includes(query)) out.push({ ticker: e.ticker, name: e.title });
  }
  return out;
}

export interface EdgarResult extends ParsedFacts {
  cik: string;
  name: string;
}

/**
 * Companies that moved to a new holding company file under a new number, and the SEC keeps the
 * earlier reports under the old one. New number → old number.
 */
const PREDECESSOR: Record<number, number> = {
  2115436: 34088, // Exxon Mobil
  2134688: 96021, // Sysco
  2012383: 1364742, // BlackRock
  2161815: 1001085, // Brookfield Corporation
  2155396: 1406234, // Brookfield Infrastructure Partners
  2154631: 1533232, // Brookfield Renewable Partners
  2058897: 1071371, // Bancolombia (Grupo Cibest)
  1996862: 1144519, // Bunge
  2011641: 1832433, // Ferguson
  1973832: 1067428, // AngloGold Ashanti
  2074176: 1602065, // Viper Energy
};

async function companyFacts(cik: number): Promise<{ entityName: string; facts: Facts }> {
  const res = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, "0")}.json`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`SEC company facts returned ${res.status}`);
  return res.json();
}

export async function fetchEdgar(ticker: string, years = 10): Promise<EdgarResult | null> {
  const map = await loadTickerMap();
  const entry = map.get(ticker.toUpperCase()) ?? map.get(ticker.toUpperCase().replace(".", "-"));
  if (!entry) return null;
  const old = PREDECESSOR[entry.cik_str];
  const [now, before] = await Promise.all([companyFacts(entry.cik_str), old ? companyFacts(old).catch(() => null) : null]);
  const facts = before ? mergeFacts(now.facts, before.facts) : now.facts;
  return { cik: String(entry.cik_str).padStart(10, "0"), name: now.entityName, ...parseFacts(facts, years) };
}
