import { runDcf } from "@/lib/dcf/engine";
import { reverseDcf, scenarioValues, tornado } from "@/lib/dcf/analysis";
import { investmentRates, rappaport } from "@/lib/dcf/rappaport";
import { MATURE_YEAR, type BurnView } from "@/lib/dcf/burn";
import { BETA_SOURCE, betaEstimate } from "@/lib/dcf/beta";
import { historicalMetrics } from "@/lib/dcf/defaults";
import type { Assumptions, CompanyData, JournalEntry, Scenario, Story } from "@/lib/dcf/types";
import { insights, MULTIPLE_KEYS } from "@/lib/insights";
import { MULTIPLE_LABELS, RATING_SOURCE } from "@/lib/dcf/quality";
import { big, money, mult, pct } from "@/lib/format";
import { terms } from "@/lib/learn";
import { computeWacc } from "@/lib/dcf/engine";
import { sectorEtf, type MacroSnapshot } from "@/lib/macro/regime";
import type { TimingData } from "@/lib/macro/timing";
import { rateSensitivity } from "@/lib/macro/rates";
import { defaultForwardPe, forwardView, setupChecks, suggestSize } from "@/lib/macro/trade";

function betaLine(c: CompanyData, a: Assumptions): string {
  const b = betaEstimate(c);
  if (Math.abs(a.beta - b.beta) > 0.005) return `- Beta ${a.beta.toFixed(2)} is my own entry (the app's estimate is ${b.beta.toFixed(2)})`;
  const own = b.own ? `its own ${b.own.beta.toFixed(2)}${b.own.months ? ` over ${b.own.months} months` : ""} (weight ${pct(b.own.weight, 0)}) blended with ` : "";
  return `- Beta ${b.beta.toFixed(2)}: ${own}${b.industry.row ? `the ${b.industry.row} industry's` : "the average US company's"} ${b.industry.beta.toFixed(2)} (${BETA_SOURCE}), then moved a quarter of the way to 1${b.raw != null ? `. Yahoo's raw five-year beta is ${b.raw.toFixed(2)}` : ""}`;
}

/**
 * A structured markdown brief to paste into Claude. It carries the numbers and the open
 * questions, and asks Claude to argue with the model rather than restate it.
 */
export function buildBrief(
  c: CompanyData,
  a: Assumptions,
  scenarios: Scenario[],
  price: number | null,
  notes: string,
  story?: Story,
  journal?: JournalEntry[],
  timing?: { macro: MacroSnapshot | null; stock: TimingData | null },
) {
  const v = runDcf(a);
  const x = insights(c, a, price, v);
  const fmtM = (k: (typeof MULTIPLE_KEYS)[number], n: number | null | undefined) => (k === "fcfYield" ? pct(n) : mult(n));
  const pts = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n * 100).toFixed(1)} pts`;
  const ccy = c.currency;
  const sv = scenarioValues(a, scenarios);
  const tor = tornado(a);
  const hist = historicalMetrics(c.historicals).slice(-6);
  const { verdict } = x;
  const usesDcf = verdict.value != null && verdict.source === "dcf";
  const upside = price ? x.value / price - 1 : NaN;
  const impliedGrowth = price ? reverseDcf(a, price, "revenueGrowth") : NaN;
  const impliedMargin = price ? reverseDcf(a, price, "targetMargin") : NaN;
  const T = terms(a.approach);
  const rap = rappaport(a, v);
  const rates = investmentRates(a);
  const y1 = rap.years[0];
  const yN = rap.years.at(-1);

  const lines = [
    `# Valuation brief: ${c.name} (${c.ticker})`,
    "",
    `Please act as a sceptical buy-side analyst. Using the model below, help me build the investment narrative: what story do these numbers tell, which assumptions carry the value, what would have to be true for the bull and bear cases, and what evidence I should look for. Challenge any assumption that looks inconsistent with the history, the base rates, the multiples or the Street, and say whether the quality and credit checks change how much you trust the base year. Then weigh the macro and timing section the way Druckenmiller would: is liquidity with or against this idea, what will the market pay 18 months out, and does the price action confirm it? Finish with a one-paragraph thesis, three key risks, and the two or three metrics to monitor.`,
    "",
    `## Snapshot`,
    `- Sector: ${c.sector ?? "n/a"} / ${c.industry ?? "n/a"}`,
    `- Price: ${money(price, ccy)} · Shares: ${big(a.sharesOutstanding)} · Market cap: ${big(price ? price * a.sharesOutstanding : null, ccy)}`,
    verdict.value != null
      ? `- Intrinsic value (${usesDcf ? "base" : "cash-and-burn view"}): **${money(verdict.value, ccy)}** per share (${Number.isFinite(upside) ? (upside >= 0 ? "+" : "") + pct(upside) : "n/a"} vs price)`
      : `- Intrinsic value: **not meaningful**. ${verdict.reason} Treat the DCF, scenario and driver figures below as mechanical output, not a value.`,
    usesDcf ? `- Probability-weighted value: ${money(sv.weighted, ccy)}` : "",
    `- Implied return at today's price: ${pct(x.implied)} vs a ${pct(x.hurdle)} hurdle${Number.isFinite(x.implied) ? ` (${pts(x.implied - x.hurdle)})` : ""}; buy below ${money(x.buyBelow, ccy)} for a ${pct(x.mos, 0)} margin of safety`,
    c.ttm ? `- Base period: ${c.ttm.label}` : "",
    c.description ? `- Business: ${c.description.slice(0, 600)}` : "",
    "",
    verdict.burn ? burnSection(verdict.burn, ccy) : "",
    `## Recent history`,
    `| FY | Revenue | Growth | Op. margin | Pre-tax margin | Tax rate | ROIC | ROE |`,
    `|---|---|---|---|---|---|---|---|`,
    ...hist.map(
      (h) =>
        `| ${h.fiscalYear} | ${big(h.revenue, ccy)} | ${pct(h.growth)} | ${pct(h.operatingMargin)} | ${pct(h.pretaxMargin)} | ${pct(h.taxRate)} | ${pct(h.roic)} | ${pct(h.roe)} |`,
    ),
    "",
    `## Quality and credit`,
    x.f ? `- Piotroski F-score ${x.f.score}/${x.f.tested} (FY${x.f.fiscalYear}); failed: ${x.f.tests.filter((t) => t.pass === false).map((t) => t.label.toLowerCase()).join("; ") || "none"}` : "- Piotroski F-score: not enough data",
    x.m ? `- Beneish M-score ${x.m.m.toFixed(2)} (${x.m.flag ? "above −1.78: resembles past manipulators" : "below −1.78: no manipulation pattern"})` : "",
    x.z ? `- Altman Z ${x.z.z.toFixed(2)} (${x.z.zone} zone)` : "",
    x.quality.at(-1)?.cashConversion != null ? `- Cash conversion (CFO ÷ net income) latest year ${mult(x.quality.at(-1)!.cashConversion, 2)}; accruals ${pct(x.quality.at(-1)!.accruals)} of assets` : "",
    x.rating
      ? `- Synthetic rating ${x.rating.rating} (interest coverage ${Number.isFinite(x.rating.coverage) ? mult(x.rating.coverage) : "n/a, no debt"}, spread ${pct(x.rating.spread, 2)}; ${RATING_SOURCE}); net debt/EBITDA ${mult(x.lev?.netDebtToEbitda)}`
      : "",
    "",
    `## Relative valuation`,
    `| Multiple | Today | 10y median | Percentile | Your DCF implies |`,
    `|---|---|---|---|---|`,
    ...MULTIPLE_KEYS.map(
      (k) =>
        `| ${MULTIPLE_LABELS[k]} | ${fmtM(k, x.multiples.now?.[k])} | ${fmtM(k, x.multiples.range[k]?.median)} | ${x.multiples.percentile[k] == null ? "–" : `${Math.round(x.multiples.percentile[k]! * 100)}th`} | ${fmtM(k, x.multiples.dcf?.[k])} |`,
    ),
    c.peers?.length ? `- Peers considered: ${c.peers.join(", ")}` : "",
    "",
    c.street
      ? [
          `## Street consensus vs my model`,
          `- Mean target ${money(c.street.targetMean, ccy)} (${c.street.analysts ?? "?"} analysts${c.street.recommendation ? `, consensus ${c.street.recommendation}` : ""})`,
          ...x.street.map(
            (y) =>
              `- ${y.label}${y.endDate ? ` (ends ${y.endDate})` : ""}: consensus revenue ${big(y.revenue, ccy)} vs model ${big(y.modelRevenue, ccy)} (${Number.isFinite(y.revenueGap) ? (y.revenueGap >= 0 ? "+" : "") + pct(y.revenueGap) : "n/a"}); EPS ${money(y.eps, ccy)} vs model ≈ ${money(y.modelEps, ccy)}`,
          ),
          "",
        ].join("\n")
      : "",
    `## Returns and capital allocation`,
    `- ROIC latest ${pct(x.ep.at(-1)?.roic)} vs WACC ${pct(v.wacc.wacc)}; incremental ROIC 3y ${pct(x.incRoic3)}, 5y ${pct(x.incRoic5)}`,
    `- Last ${x.alloc.years} years: FCF ${big(x.alloc.totals.fcf, ccy)}, acquisitions ${big(x.alloc.totals.acquisitions, ccy)}, dividends ${big(x.alloc.totals.dividends, ccy)}, buybacks ${big(x.alloc.totals.buybacks, ccy)}, stock pay ${big(x.alloc.totals.sbc, ccy)}`,
    x.dilution.cagr3 != null ? `- Diluted share count ${x.dilution.cagr3 >= 0 ? "grew" : "fell"} ${pct(Math.abs(x.dilution.cagr3))} a year over 3 years; RSUs and options added to the count: ${big(a.dilutiveShares ?? 0)}` : "",
    `- Base rate: ${pct(x.baseRate.probability, 0)} of companies starting at this size grew sales ${pct(x.cagr5)} a year (my 5-year forecast) or faster (Mauboussin, Base Rate Book)`,
    "",
    `## Base-case assumptions`,
    T.eq
      ? `- Approach: equity (financial company). Free cash flow to equity discounted at the cost of equity; cash and debt are treated as operating, so there is no enterprise value.`
      : `- Approach: firm. Free cash flow to the firm discounted at WACC, then cash added and debt subtracted.`,
    `- Revenue growth ${pct(a.revenueGrowth)} for ${a.highGrowthYears} years, fading to ${pct(a.terminalGrowth)} by year ${a.forecastYears}`,
    `- ${T.eq ? "Pre-tax" : "Operating"} margin ${pct(a.currentMargin)} today → ${pct(a.targetMargin)} by year ${a.marginConvergenceYear}`,
    `- ${T.stc} ${a.salesToCapital.toFixed(2)} (${T.eq ? "new book equity" : "reinvestment"} per $ of new revenue)`,
    `- Tax ${pct(a.effectiveTaxRate)} effective → ${pct(a.marginalTaxRate)} marginal`,
    T.eq
      ? `- Cost of equity ${pct(v.wacc.wacc, 2)} (rf ${pct(a.riskFreeRate, 2)} + β ${a.beta.toFixed(2)} × ERP ${pct(a.equityRiskPremium, 2)})`
      : `- WACC ${pct(v.wacc.wacc, 2)} (cost of equity ${pct(v.wacc.costOfEquity, 2)} = rf ${pct(a.riskFreeRate, 2)} + β ${a.beta.toFixed(2)} × ERP ${pct(a.equityRiskPremium, 2)}; debt weight ${pct(v.wacc.debtWeight, 0)})`,
    betaLine(c, a),
    a.terminalMethod === "perpetuity"
      ? `- Terminal: perpetuity growth ${pct(a.terminalGrowth)}, ${T.terminalReturn.toLowerCase()} ${pct(a.terminalRoic)} (implied exit ${mult(v.terminal.impliedExitMultiple)} ${T.eq ? "net income" : "EBIT"})`
      : `- Terminal: exit at ${mult(a.exitMultiple)} ${T.eq ? "net income" : "EBIT"} (implied perpetuity growth ${pct(v.terminal.impliedPerpetuityGrowth)})`,
    "",
    `## Output`,
    T.eq
      ? `- Equity value ${big(v.equityValue, ccy)} (book equity ${big(a.bookEquity ?? c.historicals.at(-1)?.equity, ccy)})`
      : `- Enterprise value ${big(v.enterpriseValue, ccy)}; equity value ${big(v.equityValue, ccy)} (cash ${big(a.cash, ccy)}, debt ${big(a.debt, ccy)})`,
    Number.isFinite(v.terminalShare)
      ? `- Terminal value is ${pct(v.terminalShare, 0)} of total present value`
      : `- Total present value is not positive, so the terminal share is not meaningful`,
    `- Year ${a.forecastYears}: revenue ${big(v.years.at(-1)!.revenue, ccy)}, ${T.eq ? "ROE" : "ROIC on invested capital"} ${pct(v.years.at(-1)!.roic)}`,
    "",
    `## Scenarios`,
    ...sv.rows.map((r) => `- ${r.scenario.label} (${pct(r.scenario.probability, 0)}): ${money(r.value, ccy)} — ${describeOverrides(r.scenario, a)}`),
    "",
    `## What the market is pricing in (reverse DCF)`,
    `- Holding everything else, the price implies revenue growth of ${pct(impliedGrowth)} (model: ${pct(a.revenueGrowth)})`,
    `- or a target ${T.margin} of ${pct(impliedMargin)} (model: ${pct(a.targetMargin)})`,
    "",
    `## Biggest value drivers`,
    ...tor.slice(0, 4).map((t) => `- ${t.label}: ${money(t.low, ccy)} (${t.lowLabel}) to ${money(t.high, ccy)} (${t.highLabel})`),
    "",
    `## Rappaport shareholder value view`,
    T.eq
      ? `- Equity retained per $1 of new revenue: ${(rates.total * 100).toFixed(1)}¢`
      : `- Incremental fixed capital ${(rates.fixed * 100).toFixed(1)}¢ and working capital ${(rates.working * 100).toFixed(1)}¢ per $1 of new revenue`,
    y1 && yN
      ? `- Threshold ${T.margin}: ${pct(y1.thresholdMargin)} in year 1 (model ${pct(y1.margin)}), ${pct(yN.thresholdMargin)} in year ${yN.year} (model ${pct(yN.margin)})`
      : "",
    `- Shareholder value added over ${rap.years.length} years: ${big(rap.totalSva, ccy)}; growth adds value for ${rap.valueGrowthDuration} of ${rap.years.length} years`,
    `- Rappaport value (no growth after the forecast): ${money(rap.valuePerShare, ccy)} per share vs ${money(v.valuePerShare, ccy)} in the base DCF`,
    "",
    v.warnings.length ? `## Model warnings\n${v.warnings.map((w) => `- ${w}`).join("\n")}\n` : "",
    timing ? macroSection(c, a, price, x.value, story, timing.macro, timing.stock) : "",
    story ? storySection(story, v.years.at(-1)?.revenue ?? NaN, a.forecastYears, ccy) : "",
    journal?.length
      ? `## Decision journal (latest ${Math.min(3, journal.length)})\n${journal
          .slice(0, 3)
          .map((j) => `- ${j.date.slice(0, 10)}: price ${money(j.price, ccy)}, value ${money(j.value, ccy)}, implied return ${pct(j.impliedReturn)}. ${j.note}`)
          .join("\n")}\n`
      : "",
    notes.trim() ? `## My notes\n${notes.trim()}\n` : "",
    `_Data: ${c.sources.join("; ")}. Generated ${new Date().toISOString().slice(0, 10)}._`,
  ];
  return lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");
}

function burnSection(b: BurnView, ccy: string) {
  const i = b.inputs;
  const lines = [
    `## Cash and burn`,
    `- Net cash ${big(b.netCash, ccy)} (${money(b.netCashPerShare, ccy)} per share); uses ${big(i.annualBurn, ccy)} a year today, falling to zero over ${i.yearsToBreakEven} years`,
    `- Cash lasts ${b.runwayMonths == null ? "until break-even" : `about ${Math.floor(b.runwayMonths)} months`}; still to raise ${big(b.toRaise, ccy)}${b.dilution > 0 ? `, which at today's price is ${pct(b.dilution, 0)} of the enlarged company` : ""}`,
  ];
  if (Number.isFinite(b.requiredRevenue))
    lines.push(`- Today's price needs year-${MATURE_YEAR} revenue of ${big(b.requiredRevenue, ccy)} at a ${pct(i.matureMargin, 0)} operating margin and a ${pct(i.successChance, 0)} chance of success`);
  if (i.matureRevenue != null) lines.push(`- My year-${MATURE_YEAR} revenue: ${big(i.matureRevenue, ccy)}`);
  return lines.join("\n") + "\n";
}

function describeOverrides(s: Scenario, a: Assumptions) {
  const k = s.shifts;
  const parts: string[] = [];
  const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)} pts`;
  if (k.revenueGrowth) parts.push(`growth ${pts(k.revenueGrowth)}`);
  if (k.targetMargin) parts.push(`margin ${pts(k.targetMargin)}`);
  if (k.salesToCapital !== 1) parts.push(`sales/capital ×${k.salesToCapital.toFixed(2)}`);
  if (k.terminalGrowth) parts.push(`terminal g ${pts(k.terminalGrowth)}`);
  if (k.wacc) parts.push(`${terms(a.approach).rate} ${pts(k.wacc)}`);
  return parts.length ? parts.join(", ") : `base case (growth ${pct(a.revenueGrowth)}, margin ${pct(a.targetMargin)})`;
}

function storySection(st: Story, finalRevenue: number, years: number, ccy: string) {
  const lines: string[] = [];
  if (st.moat.length || st.moatWidth) lines.push(`- Moat: ${st.moatWidth ?? "unrated"}${st.moat.length ? ` (${st.moat.join(", ")})` : ""}`);
  const f = Object.entries(st.forces).filter(([, l]) => l);
  if (f.length) lines.push(`- Five forces: ${f.map(([k, l]) => `${k} ${l}`).join(", ")}`);
  if (st.management) lines.push(`- Management and capital allocation: ${st.management}`);
  if (st.tam) {
    const tamN = st.tam * Math.pow(1 + (st.tamGrowth ?? 0), years);
    lines.push(`- Market size ${big(st.tam, ccy)} growing ${pct(st.tamGrowth ?? 0)}; year-${years} revenue is ${pct(finalRevenue / tamN)} of the market then`);
  }
  if (st.thesis?.trim()) lines.push(`- Thesis: ${st.thesis.trim()}`);
  if (st.risks?.trim()) lines.push(`- Risks: ${st.risks.trim()}`);
  if (st.killCriteria?.trim()) lines.push(`- I'm wrong if: ${st.killCriteria.trim()}`);
  return lines.length ? `## My story\n${lines.join("\n")}\n` : "";
}

const sgn = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "n/a" : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%`);

function macroSection(
  c: CompanyData,
  a: Assumptions,
  price: number | null,
  value: number,
  story: Story | undefined,
  m: MacroSnapshot | null,
  t: TimingData | null,
): string {
  const ccy = c.currency;
  const out: string[] = ["## Macro and timing (Druckenmiller lens)"];
  if (m) {
    const r = m.regime;
    out.push(`- Regime: ${r.name}. Liquidity votes ${r.liquidity.score >= 0 ? "+" : "−"}${Math.abs(r.liquidity.score)} of ${r.liquidity.votes}; growth votes ${r.growth.score >= 0 ? "+" : "−"}${Math.abs(r.growth.score)} of ${r.growth.votes}.`);
    for (const i of m.indicators.filter((i) => i.reading)) out.push(`  - ${i.label}: ${i.reading}`);
    const etf = sectorEtf(c.sector);
    const rank = etf ? m.sectors.findIndex((s) => s.symbol === etf) : -1;
    if (etf && rank >= 0) out.push(`- Sector ${etf} ranks ${rank + 1} of ${m.sectors.length} on relative strength vs SPY${r.favoured.includes(etf) ? ", and is among the usual leaders in this regime" : ""}.`);
    const lead = m.sectors.slice(0, 3).map((s) => s.label).join(", ");
    if (lead) out.push(`- Leading groups: ${lead}.`);
  }
  if (t?.trend) {
    out.push(`- Trend: ${t.trend.verdict} (${sgn(t.trend.vs50)} vs 50-day, ${sgn(t.trend.vs200)} vs 200-day, ${sgn(t.trend.fromHigh)} from 52-week high).`);
  }
  if (t?.vsMarket) out.push(`- Relative strength vs ${t.vsMarket.against}: ${t.vsMarket.verdict ?? "n/a"} (3m ${sgn(t.vsMarket.rel3m)}, 6m ${sgn(t.vsMarket.rel6m)}, 12m ${sgn(t.vsMarket.rel12m)}).`);
  if (t?.vsSector) out.push(`- Relative strength vs ${t.vsSector.against}: ${t.vsSector.verdict ?? "n/a"} (3m ${sgn(t.vsSector.rel3m)}, 6m ${sgn(t.vsSector.rel6m)}).`);
  if (t?.revisions) {
    const rows = t.revisions.periods.map((p) => `${p.label.toLowerCase()} ${money(p.current, ccy)} (${sgn(p.chg90)} in 90 days)`).join("; ");
    out.push(`- EPS estimates ${t.revisions.verdict?.toLowerCase() ?? "n/a"}: ${rows}.`);
  }
  const rs = rateSensitivity(a);
  const at = (s: number) => rs.rows.find((r) => r.shift === s)?.value;
  out.push(`- Rate sensitivity: ${money(at(-0.01), ccy)} per share if rates fall 1 point, ${money(at(0.01), ccy)} if they rise 1 point (about ${rs.duration == null ? "n/a" : `${Math.abs(rs.duration * 100).toFixed(0)}%`} per point).`);
  const next = c.street?.years.find((y) => y.label.startsWith("Next"));
  const eps = story?.forwardEps ?? (next?.eps && next.eps > 0 ? next.eps : null);
  const pe = story?.forwardPe ?? defaultForwardPe(c.historicals, eps, price).pe;
  const ke = computeWacc(a).costOfEquity;
  const fwd = eps ? forwardView(eps, pe, price, ke) : null;
  if (fwd)
    out.push(
      `- 18 months out: ${money(fwd.eps, ccy)} EPS × ${pe.toFixed(1)}× = ${money(fwd.target, ccy)} (${sgn(fwd.annualReturn)} a year from today; ${money(fwd.presentValue, ccy)} discounted back vs DCF ${money(value, ccy)}).`,
    );
  const checks = setupChecks(m, t, c.sector);
  const known = checks.filter((k) => k.ok != null);
  if (known.length) out.push(`- Setup: ${known.filter((k) => k.ok).length} of ${known.length} line up (${known.map((k) => `${k.label.toLowerCase()}: ${k.ok ? "yes" : "no"}`).join("; ")}).`);
  if (story?.conviction) {
    const sz = suggestSize(story.conviction, t?.trend?.vol ?? null, checks);
    out.push(`- My conviction: ${story.conviction} of 5; suggested starting size ${pct(sz.size, 1)} of the portfolio.`);
  }
  if (story?.stopPrice) out.push(`- My exit line: ${money(story.stopPrice, ccy)}${price ? ` (price is ${sgn(price / story.stopPrice - 1)} from it)` : ""}.`);
  return out.join("\n") + "\n";
}
