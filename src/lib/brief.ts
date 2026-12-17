import { runDcf } from "@/lib/dcf/engine";
import { reverseDcf, scenarioValues, tornado } from "@/lib/dcf/analysis";
import { investmentRates, rappaport } from "@/lib/dcf/rappaport";
import { historicalMetrics } from "@/lib/dcf/defaults";
import type { Assumptions, CompanyData, JournalEntry, Scenario, Story } from "@/lib/dcf/types";
import { insights, MULTIPLE_KEYS } from "@/lib/insights";
import { MULTIPLE_LABELS, RATING_SOURCE } from "@/lib/dcf/quality";
import { big, money, mult, pct } from "@/lib/format";
import { terms } from "@/lib/learn";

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
) {
  const v = runDcf(a);
  const x = insights(c, a, price, v);
  const fmtM = (k: (typeof MULTIPLE_KEYS)[number], n: number | null | undefined) => (k === "fcfYield" ? pct(n) : mult(n));
  const pts = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n * 100).toFixed(1)} pts`;
  const ccy = c.currency;
  const sv = scenarioValues(a, scenarios);
  const tor = tornado(a);
  const hist = historicalMetrics(c.historicals).slice(-6);
  const upside = price ? v.valuePerShare / price - 1 : NaN;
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
    `Please act as a sceptical buy-side analyst. Using the model below, help me build the investment narrative: what story do these numbers tell, which assumptions carry the value, what would have to be true for the bull and bear cases, and what evidence I should look for. Challenge any assumption that looks inconsistent with the history, the base rates, the multiples or the Street, and say whether the quality and credit checks change how much you trust the base year. Finish with a one-paragraph thesis, three key risks, and the two or three metrics to monitor.`,
    "",
    `## Snapshot`,
    `- Sector: ${c.sector ?? "n/a"} / ${c.industry ?? "n/a"}`,
    `- Price: ${money(price, ccy)} · Shares: ${big(a.sharesOutstanding)} · Market cap: ${big(price ? price * a.sharesOutstanding : null, ccy)}`,
    `- Intrinsic value (base): **${money(v.valuePerShare, ccy)}** per share (${Number.isFinite(upside) ? (upside >= 0 ? "+" : "") + pct(upside) : "n/a"} vs price)`,
    `- Probability-weighted value: ${money(sv.weighted, ccy)}`,
    `- Implied return at today's price: ${pct(x.implied)} vs a ${pct(x.hurdle)} hurdle${Number.isFinite(x.implied) ? ` (${pts(x.implied - x.hurdle)})` : ""}; buy below ${money(x.buyBelow, ccy)} for a ${pct(x.mos, 0)} margin of safety`,
    c.ttm ? `- Base period: ${c.ttm.label} (trailing twelve months from the 10-Qs)` : "",
    c.description ? `- Business: ${c.description.slice(0, 600)}` : "",
    "",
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
