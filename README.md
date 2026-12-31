# DCF Studio

Value any US-listed stock in minutes. Type a ticker and DCF Studio reads up to ten years of annual filings from SEC EDGAR, pulls the live price and beta, and builds a driver-based discounted cash flow model you can bend.

## What's inside

- **Driver-based FCFF model.** Revenue growth with a fade to terminal growth, operating margin converging to a target, effective-to-marginal tax, and reinvestment through a sales-to-capital ratio. Mid-year or year-end discounting.
- **Terminal value** by perpetuity growth (with return on new capital, so growth has to be paid for) or by exit EV/EBIT, each cross-checked against the other.
- **WACC builder**: CAPM with the live 10-year Treasury, an editable equity risk premium, beta, cost of debt and target capital structure. Or set WACC directly.
- **Beta anchored to the industry**: Damodaran's five-year industry beta at the company's own debt, blended with the stock's ten-year beta by how precisely that is measured, then moved a quarter of the way to 1 (`src/lib/dcf/beta.ts`).
- **Defaults from the company's own record**: growth from analysts' consensus, cycle-aware target margins, and scenario sizes from its own swings (`src/lib/dcf/profile.ts`).
- **Cash and burn** for companies with almost no revenue: runway, capital still to raise, dilution, and the revenue today's price needs. The headline reads "Not meaningful" when the DCF has nothing to stand on.
- **Scenarios**: bear and bull as shifts from your base case, with probabilities and a weighted value.
- **Sensitivity tables**: WACC × terminal growth, growth × margin, WACC × exit multiple.
- **Market-implied (reverse DCF)**: the growth, margin or discount rate that today's price implies.
- **Value drivers and Monte Carlo**: a tornado of one-at-a-time swings and a simulated range of outcomes.
- **Scorecard**: implied return vs hurdle, buy-below price at your margin of safety, earnings quality, synthetic credit rating, multiple vs history, you vs the Street, base rate, ROIC vs WACC.
- **Multiples & Street**: today vs the stock's own 10-year range and its peers, the multiples your DCF implies, and analyst consensus vs your model.
- **Quality**: Piotroski F-score, Altman Z, Beneish M, accruals and cash conversion, and a Damodaran synthetic rating that sets the cost of debt.
- **Returns & capital**: economic profit (reported and forecast), incremental ROIC, capital allocation, dilution, and ROIC with R&D capitalised.
- **Story**: Mauboussin base rates for your growth, a market size check, moat and five forces, thesis and kill criteria, and a decision journal.
- **Industries and macro** (`/industries`): the market regime, a rotation map and every industry ranked by leadership. Open one, any Yahoo industry or your own tickers for a health score, ranked findings, growth and outlook, money flow, market shares, profit pool, valuation, macro sensitivities and saved insights from Claude.
- **What's new tour** walks through all of the above.
- **Brief for Claude**: one click copies a structured markdown brief (history, assumptions, scenarios, implied expectations, your notes) to paste into Claude and build the investment narrative.
- Models save automatically in your browser. No account, no database.

Non-US companies: v1 lets you model them by hand (enter base revenue, margins, balance sheet and price). Automatic global data is planned for v1.1.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # valuation engine tests
```

Open `/t/DEMO` for a fictional sample company that works offline.

## Deploy to Vercel (free Hobby plan)

1. Sign in to the Vercel account you want to use at [vercel.com](https://vercel.com).
2. **Add New → Project**, then **Import** this GitHub repository (grant Vercel access to it if asked).
3. Leave the framework preset as **Next.js** and all build settings at their defaults.
4. Under **Environment Variables** add `SEC_USER_AGENT` = `DCF Studio your-email@example.com`. The SEC refuses requests (HTTP 403) from clients that do not identify themselves with a contact address. Without it, history falls back to Yahoo Finance (fewer years).
5. Optional, for real-time prices: add `FINNHUB_API_KEY` with a free key from [finnhub.io/register](https://finnhub.io/register). Without it, prices come from Yahoo Finance (may be delayed).
6. Click **Deploy**. Every push to `main` redeploys automatically.

## Data sources

| Data | Source | Notes |
|---|---|---|
| Annual financials | SEC EDGAR XBRL company facts | Free, no key. 10-K, 20-F and 40-F filers. |
| Live price (stock page, watchlist) | Finnhub `/quote`, Yahoo fallback | Real-time with `FINNHUB_API_KEY` (free tier: 60 calls/min; the app caches 10s and slows polling for long lists). Falls back to Yahoo without a key or when rate-limited. |
| Price chart | TradingView Advanced Chart widget | Display only; the app can't read prices from it. |
| Shares, beta, profile, analyst targets, dates | Yahoo Finance via `yahoo-finance2` | Unofficial; if it fails, type the price in. |
| Risk-free rate | US 10-year Treasury yield (`^TNX`) | Falls back to 4.3%. |
| Equity risk premium | Default 4.62% (Damodaran's implied ERP, 1 December 2026) | Edit in the app. |
| Industry totals | SEC XBRL frames | One request returns a line for every filer in a period. Fourth quarters are the year minus the three reported quarters. The first load of the day takes up to a minute at the SEC's rate limit; after that it is cached. |
| Industry members | Yahoo Finance screener, hand-picked lists for themes | `src/lib/industry/universe.ts` |
| Economic series per industry | FRED | Needs `FRED_API_KEY` on Vercel (free). |
| Cost of capital by industry | Damodaran, January 2026 | Update yearly in `universe.ts`. |
| Betas by industry | Damodaran `betas.xls`, 2022–2026 average | Update yearly in `src/lib/dcf/beta.ts`. |

## Methodology notes

- FCFF = NOPAT − reinvestment, where reinvestment = Δrevenue ÷ sales-to-capital.
- Tax-loss carryforwards shelter profits; forecast losses add to the balance. The default is the gross NOL from the latest 10-K.
- The model starts from trailing-twelve-month figures (latest 10-K plus 10-Q year-to-date, minus the prior year-to-date) when available.
- When revenue or profit can't be rolled forward, results stay annual and only the balance sheet moves to the latest quarter.
- Unvested RSUs and in-the-money options (treasury stock method) are added to the share count. Stock pay is expensed in EBIT, so future dilution is not projected on top.
- Perpetuity terminal FCFF = NOPAT₍N+1₎ × (1 − g ÷ ROIC_terminal), discounted at (WACC − g).
- With mid-year discounting, explicit flows are discounted at t − 0.5 and the perpetuity value at N − 0.5; an exit-multiple value is discounted at N.
- Equity value = EV + cash − debt (incl. finance leases) − minority interest − preferred stock + other adjustments.
- ROIC in the projection uses invested capital implied by the sales-to-capital ratio, so it stays consistent with the reinvestment assumption.

## Code map

```
src/lib/dcf/        valuation engine (pure TypeScript, unit tested)
src/lib/data/       SEC EDGAR + Yahoo Finance adapters (server only)
src/lib/industry/   industry totals, health score, findings, outlook, Claude brief (pure, unit tested)
src/app/api/        /api/company/[ticker], /api/search, /api/industries, /api/industry/*
src/components/     workbench UI, value rail, tabs
```
