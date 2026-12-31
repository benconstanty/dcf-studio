import { describe, expect, it } from "vitest";
import { annualAggregates, chainCagr, compactFrame, companyFinancials, dayNum, fillFourthQuarters, LEGACY_TAG, matchedGrowth, mergeTags, quarterAggregates, quarterOfDay, shareShifts, shiftQuarter, type Fact, type Frame, type FrameSet } from "./frames";
import { basketIndex, consensusGrowth, flowRatio, ntmFrom, rotationOf, saneBook, sensitivities, type Bar } from "./market";
import { cagrOf, capitalCycle, fadePath, impliedGrowth, outlookFrom, valueAtGrowth } from "./outlook";
import { analyse, scale } from "./insights";
import { industryBrief, parseAnswer } from "./claude";
import { COST_OF_CAPITAL, findIndustry, INDUSTRIES, industryForYahoo, parseSymbols, YAHOO_INDUSTRIES } from "./universe";

const M = 1e6;
const year = (cik: number, v: number, y: number): Fact => [cik, v * M, dayNum(`${y}-01-01`), dayNum(`${y}-12-31`)];
const frameOf = (...f: Fact[]): Frame => new Map(f.map((x) => [x[0], x]));
const Q = [["01-01", "03-31"], ["04-01", "06-30"], ["07-01", "09-30"], ["10-01", "12-31"]];
const quarter = (cik: number, v: number, y: number, q: number): Fact => [cik, v * M, dayNum(`${y}-${Q[q - 1][0]}`), dayNum(`${y}-${Q[q - 1][1]}`)];

describe("SEC frames", () => {
  it("reads a frame and prefers the first tag per company", () => {
    const a = compactFrame({ data: [{ cik: 1, val: 10, start: "2025-01-01", end: "2025-03-31" }] });
    expect(a[0]).toEqual([1, 10, dayNum("2025-01-01"), dayNum("2025-03-31")]);
    const b: Fact[] = [[1, 99, 0, 0], [2, 5, 0, 0]];
    const m = mergeTags([a, b]);
    expect(m.get(1)![1]).toBe(10);
    expect(m.get(2)![1]).toBe(5);
    expect(mergeTags([a, b], new Set([2])).has(1)).toBe(false);
  });

  it("moves between quarters", () => {
    expect(shiftQuarter("2026Q1", -1)).toBe("2025Q4");
    expect(shiftQuarter("2025Q4", 1)).toBe("2026Q1");
    expect(shiftQuarter("2026Q3", -4)).toBe("2025Q3");
  });

  it("rebuilds the unreported fourth quarter", () => {
    const qs = { "2025Q1": frameOf(quarter(1, 20, 2025, 1)), "2025Q2": frameOf(quarter(1, 22, 2025, 2)), "2025Q3": frameOf(quarter(1, 24, 2025, 3)), "2025Q4": frameOf() };
    const out = fillFourthQuarters(qs, { "2025": frameOf(year(1, 100, 2025)) });
    expect(out["2025Q4"].get(1)![1]).toBe(34 * M);
    expect(qs["2025Q4"].size).toBe(0);
  });

  it("puts an off-calendar company's missing quarter in the right place", () => {
    // Year ends 30 September, so the report that never comes is July to September.
    const f = (v: number, a: string, b: string): Fact => [1, v, dayNum(a), dayNum(b)];
    const qs = { "2024Q4": frameOf(f(10, "2024-10-01", "2024-12-31")), "2025Q1": frameOf(f(11, "2025-01-01", "2025-03-31")), "2025Q2": frameOf(f(12, "2025-04-01", "2025-06-30")), "2025Q3": frameOf() };
    const out = fillFourthQuarters(qs, { "2025": frameOf(f(50, "2024-10-01", "2025-09-30")) });
    expect(out["2025Q3"].get(1)![1]).toBe(17);
    expect(quarterOfDay(dayNum("2025-12-15"))).toBe("2025Q4");
  });

  it("leaves a year alone when two quarters are missing", () => {
    const out = fillFourthQuarters({ "2025Q1": frameOf(quarter(1, 20, 2025, 1)), "2025Q2": frameOf(quarter(1, 22, 2025, 2)), "2025Q3": frameOf(), "2025Q4": frameOf() }, { "2025": frameOf(year(1, 100, 2025)) });
    expect(out["2025Q4"].size + out["2025Q3"].size).toBe(0);
  });

  it("measures growth on companies in both periods only", () => {
    const g = matchedGrowth(frameOf(year(1, 110, 2025), year(3, 500, 2025)), frameOf(year(1, 100, 2024), year(2, 25, 2024)));
    expect(g.growth).toBeCloseTo(0.1);
    expect(g.n).toBe(1);
    expect(g.coverage).toBeCloseTo(0.8);
  });

  it("drops a half-filed year instead of showing a collapse", () => {
    const set: FrameSet = { revenue: { "2024": frameOf(year(1, 100, 2024), year(2, 100, 2024)), "2025": frameOf(year(1, 110, 2025), year(2, 120, 2025)), "2026": frameOf(year(1, 120, 2026)) } };
    const a = annualAggregates(set, ["2024", "2025", "2026"]);
    expect(a.map((y) => y.year)).toEqual(["2024", "2025"]);
    expect(a[1].growth).toBeCloseTo(0.15);
    expect(chainCagr(a, 1)).toBeCloseTo(0.15);
    expect(chainCagr(a, 2)).toBeNull();
  });

  it("adds four quarters and compares margins on the same companies", () => {
    const qs = Array.from({ length: 8 }, (_, i) => shiftQuarter("2024Q1", i));
    const mk = (f: (i: number) => number) => Object.fromEntries(qs.map((q, i) => [q, frameOf(quarter(1, f(i), Number(q.slice(0, 4)), Number(q[5])))]));
    const set: FrameSet = { revenue: mk((i) => 100 + i * 5), operatingIncome: mk((i) => 20 + i * 2) };
    const c = companyFinancials(set, [1], [], qs)[0];
    expect(c.ttmRevenue).toBe((120 + 125 + 130 + 135) * M);
    expect(c.ttmProfit).toBe((28 + 30 + 32 + 34) * M);
    expect(c.growth).toBeCloseTo(135 / 115 - 1);
    const last = quarterAggregates(set, qs).at(-1)!;
    expect(last.opMargin).toBeCloseTo(34 / 135);
    expect(last.opMarginYearAgo).toBeCloseTo(26 / 115);
  });

  it("finds who gained share", () => {
    const r = shareShifts([{ cik: 1, revenue: { "2020": 50, "2025": 150 } }, { cik: 2, revenue: { "2020": 50, "2025": 50 } }, { cik: 3, revenue: { "2025": 900 } }], "2020", "2025");
    expect(r.rows[0]).toMatchObject({ cik: 1, from: 0.5, to: 0.75 });
    expect(r.instability).toBeCloseTo(0.25);
  });
});

const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 86400_000).toISOString().slice(0, 10);
const line = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ d: day(i), v: f(i) }));

describe("market maths", () => {
  it("weights the index by market value and survives a late listing", () => {
    const flat = line(10, () => 50);
    const up = line(10, (i) => 100 * 1.1 ** i);
    expect(basketIndex([{ closes: up, weight: 1 }]).at(-1)!.v).toBeCloseTo(100 * 1.1 ** 9);
    const late = basketIndex([{ closes: flat, weight: 1 }, { closes: up.slice(5), weight: 1 }]);
    expect(late[5].v).toBeCloseTo(100); // its first day adds no return
    expect(late.at(-1)!.v).toBeGreaterThan(100);
  });

  it("scores closes at the high as buying and at the low as selling", () => {
    const bar = (rc: number): Bar => ({ d: "x", c: rc, rc, h: 10, l: 9, v: 100 });
    expect(flowRatio([[bar(10)]], 63)).toBeCloseTo(1);
    expect(flowRatio([[bar(9)]], 63)).toBeCloseTo(-1);
    expect(flowRatio([], 63)).toBeNull();
  });

  it("places a steady outperformer on the strong side of the rotation map", () => {
    const spy = line(500, () => 100);
    expect(rotationOf(line(500, (i) => 100 * 1.001 ** i), spy)!.strength).toBeGreaterThan(0);
    expect(rotationOf(line(500, (i) => 100 * 0.999 ** i), spy)!.strength).toBeLessThan(0);
    expect(rotationOf(line(500, (i) => 100 * 1.001 ** Math.min(i, 460) * 0.996 ** Math.max(0, i - 460)), spy)!.momentum).toBeLessThan(0);
    expect(rotationOf(line(60, () => 1), spy.slice(0, 60))).toBeNull();
  });

  it("recovers a known link to a factor", () => {
    const wave = (i: number) => 4 + Math.sin(i / 9) + Math.sin(i / 23) * 0.5;
    const f = line(760, wave);
    let p = 100;
    const index = f.map((x, i) => ({ d: x.d, v: (p *= i ? 1 - 0.08 * (x.v - f[i - 1].v) : 1) }));
    const [s] = sensitivities(index, line(760, () => 1), [{ id: "y", label: "y", step: "+25bp", change: (a, b) => (a - b) / 0.25, series: f }]);
    expect(s.beta).toBeCloseTo(-0.02, 2);
    expect(Math.abs(s.t)).toBeGreaterThan(10);
  });

  it("blends fiscal years into the next twelve months", () => {
    expect(ntmFrom(100, 140, "2026-12-31", "2026-12-31")).toBeCloseTo(140);
    expect(ntmFrom(100, 140, "2027-07-02", "2026-12-31")).toBeCloseTo(120, 0);
    expect(ntmFrom(100, null, "2026-12-31", "2026-06-30")).toBeNull();
  });
});

describe("outlook", () => {
  it("fades growth and keeps the base inside the range", () => {
    expect(fadePath(0.24, 3)[1]).toBeCloseTo(0.2);
    expect(cagrOf([0.1, 0.1])).toBeCloseTo(0.1);
    const o = outlookFrom({ consensus: 0.2, latest: null, history: [0.1, 0.2, 0, 0.15], revenue: 100, fromYear: 2026 })!;
    expect(o.bear).toBeLessThan(o.base);
    expect(o.base).toBeLessThan(o.bull);
    expect(o.base10).toBeLessThan(o.base);
    expect(o.path.at(-1)!.base).toBeCloseTo(100 * (1 + o.base) ** 5);
    expect(o.path.at(-1)!.bull).toBeCloseTo(100 * (1 + o.bull) ** 5);
  });

  it("values more growth higher when returns beat the cost of capital", () => {
    const p = { revenue: 100, marginNow: 0.3, margin: 0.3, wacc: 0.09, salesToCapital: 1.5 };
    expect(valueAtGrowth(0.15, p)).toBeGreaterThan(valueAtGrowth(0.05, p));
  });

  it("reads the capital cycle", () => {
    const y = (capex: number, margin: number) => ({ capexToSales: capex, opMargin: margin }) as never;
    const past = [y(0.1, 0.2), y(0.1, 0.2), y(0.1, 0.2), y(0.1, 0.2)];
    expect(capitalCycle([...past, y(0.15, 0.3)])!.stage).toBe("Capital flooding in");
    expect(capitalCycle([...past, y(0.15, 0.1)])!.stage).toBe("Overbuilt");
    expect(capitalCycle([...past, y(0.07, 0.1)])!.stage).toBe("Capital leaving");
    expect(capitalCycle([...past, y(0.09, 0.3)])!.stage).toBe("Disciplined");
    expect(capitalCycle([...past, y(0.1, 0.2)])!.stage).toBe("Balanced");
    expect(capitalCycle(past)).toBeNull();
  });
});

describe("conclusions", () => {
  it("scores in both directions and stays silent without data", () => {
    expect(scale(0.05, 0, 0.1)).toBeCloseTo(50);
    expect(scale(0.05, 0.1, 0)).toBeCloseTo(50);
    expect(scale(null, 0, 1)).toBeNull();
    const a = analyse(findIndustry("semiconductors")!, null, null, null);
    expect(a.health.score).toBeNull();
    expect(a.insights).toEqual([]);
    expect(industryBrief({ def: findIndustry("semiconductors")!, market: null, fin: null, macro: null, regime: null, a, ask: "Why?" })).toContain("Why?");
  });
});

describe("Claude's answer", () => {
  const meta = { question: "q", health: 60, now: new Date("2026-12-31T00:00:00Z") };
  const card = `{"stance": "Bullish", "title": "Orders are back", "body": "b", "evidence": ["x"], "confidence": "High", "wouldChange": "y"}`;
  it("reads the JSON block out of a longer reply", () => {
    const r = parseAnswer(`Here is my view [1].\n\n\`\`\`json\n[${card}]\n\`\`\`\nGood luck [2]`, meta);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ stance: "bullish", title: "Orders are back", confidence: "high", health: 60, wouldChange: "y" });
  });
  it("copes with no fence, curly quotes and a wrapper object", () => {
    expect(parseAnswer(`See [1].\n[ ${card} ]`, meta)[0].title).toBe("Orders are back");
    expect(parseAnswer(`[${card.replace(/"/g, "”")}]`, meta)[0].title).toBe("Orders are back");
    expect(parseAnswer(`{"insights": [${card}, ${card}]}`, meta)).toHaveLength(2);
  });
  it("keeps plain text as one card and ignores an empty paste", () => {
    const r = parseAnswer("## **My view**\nIt is fine.", meta);
    expect(r[0].title).toBe("My view");
    expect(r[0].body).toContain("It is fine.");
    expect(parseAnswer("  \n ", meta)).toEqual([]);
  });
});

describe("industry list", () => {
  it("has unique ids, a cost of capital for each, and members", () => {
    const all = [...INDUSTRIES, ...YAHOO_INDUSTRIES];
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    for (const i of all) expect(COST_OF_CAPITAL[i.damodaran], i.damodaran).toBeGreaterThan(0);
    for (const i of INDUSTRIES) expect(new Set(i.core).size, i.id).toBe(i.core.length);
  });
  it("finds the page for a company and reads custom lists", () => {
    expect(industryForYahoo("Semiconductors")?.id).toBe("semiconductors");
    expect(industryForYahoo("Software - Application")?.id).toBe("software");
    expect(industryForYahoo("Tobacco")?.id).toBe("y-tobacco");
    expect(parseSymbols("nvda, amd BRK.B <script>")).toEqual(["NVDA", "AMD", "BRK-B"]);
    expect(findIndustry("custom", "")).toBeNull();
    expect(findIndustry("nope")).toBeNull();
  });
});

describe("Yahoo figures that don't hold together", () => {
  it("drops consensus growth the reported growth can't support", () => {
    expect(consensusGrowth({ r0: 7e12, r1: 7.35e12, this: 1.2025, next: 1.0189, reported: 0.21 })).toEqual({ growthThis: null, growthNext: expect.closeTo(0.05, 6) });
    expect(consensusGrowth({ r0: 100, r1: 150, this: 0.91, next: 0.5, reported: 0.959 })).toEqual({ growthThis: 0.91, growthNext: 0.5 });
  });
  it("drops a price to book that P/E and ROE contradict", () => {
    expect(saneBook(6.08, 10.08, 0.142)).toBeNull(); // HSBC: five shares to one ADR
    expect(saneBook(2.31, 12.81, 0.18)).toBe(2.31); // JPMorgan
    expect(saneBook(3, null, 0.1)).toBe(3);
  });
  it("leaves out a quarter that only a few companies report", () => {
    const f = (n: number, v: number): Frame => new Map(Array.from({ length: n }, (_, i): [number, Fact] => [i, [i, v, 0, 90]]));
    const set: FrameSet = { revenue: { "2023Q4": f(2, 100), "2024Q1": f(10, 100), "2024Q4": f(2, 110), "2025Q1": f(10, 120) } };
    expect(quarterAggregates(set, ["2023Q4", "2024Q1", "2024Q4", "2025Q1"]).map((q) => q.quarter)).toEqual(["2025Q1"]);
  });
});

describe("revenue tagged in more than one way", () => {
  const d = (s: string) => dayNum(s);
  const y = (cik: number, v: number, yr: number): Fact => [cik, v, d(`${yr}-01-01`), d(`${yr}-12-31`)];
  const q = (cik: number, v: number, yr: number, n: number): Fact => [cik, v, d(`${yr}-${String(n * 3 - 2).padStart(2, "0")}-01`), d(`${yr}-${String(n * 3).padStart(2, "0")}-28`)];
  // A bank that reports total revenue every year, and fee income (a subset) only from 2024.
  const total = { "2023": 9643, "2024": 9900 };

  it("compares a year with the one before on the same concept", () => {
    // 2023 carries only the total; 2024 carries a better-ranked subset as well.
    const was = mergeTags([[], [y(1, total["2023"], 2023)]]);
    const now = mergeTags([[y(1, 1541, 2024)], [y(1, total["2024"], 2024)]]);
    expect(now.get(1)![1]).toBe(1541);
    const g = matchedGrowth(now, was);
    expect(g.growth).toBeCloseTo(9900 / 9643 - 1);
    expect(g.n).toBe(1);
  });
  it("leaves a company out when no concept is in both periods", () => {
    const g = matchedGrowth(mergeTags([[y(1, 1541, 2024)], []]), mergeTags([[], [y(1, 9643, 2023)]]));
    expect(g.n).toBe(0);
    expect(g.coverage).toBe(0);
  });
  it("lets the sales tag retired in 2018 pair with its replacement", () => {
    const g = matchedGrowth(mergeTags([[y(1, 110, 2018)]], undefined, [0]), mergeTags([[y(1, 100, 2017)]], undefined, [LEGACY_TAG]));
    expect(g.growth).toBeCloseTo(0.1);
  });
  it("rebuilds a fourth quarter only from the year's own concept", () => {
    const quarters = { "2025Q1": mergeTags([[], [q(1, 100, 2025, 1)]]), "2025Q2": mergeTags([[], [q(1, 100, 2025, 2)]]), "2025Q3": mergeTags([[], [q(1, 100, 2025, 3)]]), "2025Q4": mergeTags([]) };
    // The year has a subset under the better tag and the total under the same tag as the quarters.
    const filled = fillFourthQuarters(quarters, { "2025": mergeTags([[y(1, 50, 2025)], [y(1, 420, 2025)]]) });
    expect(filled["2025Q4"].get(1)![1]).toBe(120);
  });
  it("adds four quarters and keeps a company's yearly history on one concept", () => {
    const qs = ["2025Q1", "2025Q2", "2025Q3", "2025Q4", "2026Q1"];
    const rev: FrameSet["revenue"] = Object.fromEntries(qs.map((k, i) => [k, mergeTags([i === 4 ? [q(1, 30, 2026, 1)] : [], [q(1, 100 + i * 10, Number(k.slice(0, 4)), Number(k[5]))]])]));
    rev["2023"] = mergeTags([[], [y(1, 300, 2023)]]);
    rev["2024"] = mergeTags([[y(1, 40, 2024)], [y(1, 350, 2024)]]);
    rev["2025"] = mergeTags([[y(1, 45, 2025)], [y(1, 460, 2025)]]);
    const c = companyFinancials({ revenue: rev }, [1], ["2023", "2024", "2025"], qs)[0];
    // The newest quarter's best tag has no history, so the sum uses the concept all four quarters share.
    expect(c.ttmRevenue).toBe(110 + 120 + 130 + 140);
    expect(c.growth).toBeCloseTo(140 / 100 - 1);
    expect(c.revenue).toEqual({ "2023": 300, "2024": 350, "2025": 460 });
  });
});

describe("growth built into prices", () => {
  it("gives no answer when growth lowers value", () => {
    const row = (t: string, cik: number) => ({ ticker: t, name: t, cik, ev: 1000, netDebt: 0, marketCap: 1000 }) as never;
    const fin = (cik: number, margin: number) => [cik, { cik, revenue: {}, ttmRevenue: 1000, ttmProfit: 1000 * margin, growth: null, accel: null, ttmEnd: null, equity: 2000, rdToSales: null, capexToSales: null }] as const;
    const rows = [1, 2, 3, 4].map((c) => row(`T${c}`, c));
    // A 6% margin on 0.5 of sales per dollar of capital earns about 2%, far below an 8% cost of capital.
    expect(impliedGrowth(rows, new Map([1, 2, 3, 4].map((c) => fin(c, 0.06))), 0.08)).toBeNull();
    expect(impliedGrowth(rows, new Map([1, 2, 3, 4].map((c) => fin(c, 0.4))), 0.08)?.growth).toBeGreaterThan(-0.1);
  });
  it("drops a consensus fall that reported growth contradicts", () => {
    expect(consensusGrowth({ r0: 100, r1: 115, this: -0.3577, next: 0.15, reported: 0.808 }).growthThis).toBeNull();
    expect(consensusGrowth({ r0: 100, r1: 90, this: -0.3, next: -0.1, reported: -0.25 }).growthThis).toBe(-0.3);
  });
});
