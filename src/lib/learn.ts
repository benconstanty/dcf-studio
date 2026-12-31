/**
 * Teaching content: one entry per input and output. Tooltips and the guided tour both read
 * from here, so the explanation of a number is written once.
 *
 * Each entry: what it is, how a disciplined analyst thinks about it, and a rule of thumb.
 */
export interface Lesson {
  title: string;
  what: string;
  think?: string;
  rule?: string;
}

export const LESSONS = {
  price: {
    title: "Market price",
    what: "What the market will pay for one share today. It is your starting point, not your answer.",
    think:
      "Expectations investing (Mauboussin & Rappaport) starts here: the price already embeds a set of beliefs about growth, margins and risk. Your job is to judge whether those beliefs are too high or too low.",
    rule: "Never ask 'is this a good company?' alone. Ask 'is it better than the price assumes?'",
  },
  intrinsic: {
    title: "Intrinsic value per share",
    what: "The present value of all the cash the business will generate for its owners, divided by shares outstanding.",
    think:
      "This is Buffett's definition of value: the discounted cash that can be taken out of a business over its remaining life. It is an estimate, a range really, never a precise number.",
    rule: "Treat it as the centre of a range. The bear-to-bull band matters more than the decimal places.",
  },
  upside: {
    title: "Margin of safety",
    what: "How far value sits above (or below) the price.",
    think:
      "Graham and Buffett insist on buying with a margin of safety because your inputs will be wrong. The wider your uncertainty, the bigger the discount you should demand.",
    rule: "Many value investors want 25–50% upside on the base case before acting, more for fragile businesses.",
  },
  rail: {
    title: "Value rail",
    what: "Price against every estimate: base, probability-weighted, bear to bull, and the middle 80% of simulated outcomes.",
    think:
      "Read it like a risk/reward picture. If the price sits near the bear case, the downside is limited; if it sits beyond the bull case, you need everything to go right.",
  },
  history: {
    title: "Reported history",
    what: "Up to ten years of revenue, margins, taxes, reinvestment and returns from annual filings.",
    think:
      "Understand the business before forecasting it. Look for the shape of growth, how cyclical margins are, and above all whether returns on capital have stayed above the cost of capital. That persistence is what a moat looks like in numbers.",
    rule: "If you can't explain why the last 10 years looked the way they did, you can't forecast the next 10.",
  },
  revenueGrowth: {
    title: "Revenue growth",
    what: "Annual growth during the high-growth period, before it fades to terminal growth.",
    think:
      "Use base rates (Mauboussin): very few large companies sustain double-digit growth for a decade, and growth rates regress toward the economy over time. Start from the outside view, then adjust for what is genuinely different about this company.",
    rule: "The default is the analysts' consensus, or the company's own three-year rate when there is none. Check your number against the 3, 5 and 10-year history and against the company's size. Bigger companies grow slower.",
  },
  highGrowthYears: {
    title: "Years at that growth",
    what: "How long the company keeps its current growth rate before it starts to fade.",
    think:
      "This is the competitive advantage period in disguise: how long can the business outgrow the economy before competitors, saturation or size catch up?",
    rule: "The default is 5 years, or 3–4 for fast growers. 3–5 years for most companies; longer only with a clear, durable advantage.",
  },
  forecastYears: {
    title: "Forecast length",
    what: "How many years are modelled explicitly before the terminal value takes over.",
    think: "Long enough for the company to reach a steady state: growth near the economy and margins at their mature level.",
    rule: "10 years for growing companies, 5 for mature ones.",
  },
  currentMargin: {
    title: "Operating margin today",
    what: "Operating income (EBIT) divided by revenue in the latest year. If the filings don't report operating income, it starts from pre-tax income instead.",
    think: "Your starting point. Check whether it is a normal year or a peak or trough before projecting from it.",
  },
  pretaxMargin: {
    title: "Pre-tax margin today",
    what: "Pre-tax income divided by revenue in the latest year. For a financial company, interest paid is an operating cost, so pre-tax income is the right profit line.",
    think: "Check whether credit losses, trading gains or one-offs made the latest year unusual.",
  },
  targetPretaxMargin: {
    title: "Target pre-tax margin",
    what: "The pre-tax margin you expect the business to settle at once mature.",
    think: "Anchor it to the company's own history and to the best-run peers. For lenders, a normal year includes normal credit losses.",
  },
  salesToEquity: {
    title: "Sales to equity",
    what: "Revenue added per $1 of new book equity. It sets how much of each year's earnings must be retained to fund growth.",
    think:
      "Financials grow on capital: regulators and counterparties require equity behind every loan, trade or policy. The default uses revenue added over equity added in recent years.",
    rule: "Lower it for capital-hungry lenders; higher for asset-light brokers and asset managers.",
  },
  terminalRoe: {
    title: "Return on new equity",
    what: "The return the company earns on equity retained in the terminal period.",
    think: "If it equals the cost of equity, growth adds nothing to value. A durable franchise (cheap deposits, scale, brand) keeps it above.",
    rule: "Set it equal to the cost of equity for an average financial, a few points above for a strong franchise.",
  },
  exitPE: {
    title: "Exit P/E",
    what: "An alternative terminal value: final-year net income times a price-to-earnings multiple.",
    think: "It imports today's market mood into your long-run estimate. Use it as a cross-check against the perpetuity method.",
  },
  targetMargin: {
    title: "Target operating margin",
    what: "The margin you expect the business to settle at once mature.",
    think:
      "This is one of the two or three inputs that drive most of the value. Anchor it to the company's own history and to the best peers in its industry, then ask what would let it do better or force it to do worse: scale, pricing power, competition.",
    rule: "The default is midway between today's margin and its three-year median, or the full-cycle median for a cyclical company. Margins above the industry's best need an explicit reason.",
  },
  marginConvergenceYear: {
    title: "Margin reached by year",
    what: "When the margin arrives at its target. It moves in a straight line until then.",
    think: "Margin expansion takes time: operating leverage, mix shift or cost programmes rarely deliver in one year.",
  },
  effectiveTaxRate: {
    title: "Effective tax rate",
    what: "Taxes actually paid as a share of pre-tax income.",
    think: "Often lower than the statutory rate thanks to credits, foreign profits or deferrals that may not last.",
  },
  marginalTaxRate: {
    title: "Marginal tax rate",
    what: "The statutory rate on the next dollar of profit. The model drifts toward it over time and uses it forever after.",
    think: "Tax breaks tend to fade, so in the long run assume the company pays the full rate.",
    rule: "About 25% for US companies (21% federal plus state).",
  },
  salesToCapital: {
    title: "Sales to capital",
    what: "Revenue generated per $1 of capital invested. It sets how much the company must reinvest to grow.",
    think:
      "Growth is not free. Value is created only when the return on the capital invested to grow beats the cost of that capital. This ratio links the two: high sales-to-capital means cheap growth and high returns.",
    rule: "Software and asset-light businesses: 2–5×. Industrials, utilities and retailers with stores: below 1.5×.",
  },
  costOfEquity: {
    title: "Cost of equity",
    what: "The return shareholders require: the risk-free rate plus beta times the equity risk premium. In the equity approach it is the discount rate.",
    think: "Debt is not part of the discount rate here, because the cash flows are already after interest paid to depositors and lenders.",
    rule: "8–11% for a large, stable bank or insurer; 12%+ for volatile brokers and fintechs.",
  },
  costOfCapital: {
    title: "Cost of capital (WACC)",
    what: "The return investors require for the risk of owning the business, blended across equity and debt.",
    think:
      "It is the hurdle every future dollar must clear. Buffett famously skips the beta machinery and uses one demanding rate for everything; analysts build it up with CAPM. Either way, be consistent and don't fiddle with it to reach a target price.",
    rule: "7–9% for a stable US company, 10%+ for riskier or smaller ones.",
  },
  riskFreeRate: {
    title: "Risk-free rate",
    what: "The yield on the 10-year US Treasury, pulled live.",
    think: "Everything is priced off it. When rates rise, every stream of future cash is worth less today.",
  },
  equityRiskPremium: {
    title: "Equity risk premium",
    what: "The extra return investors demand to hold stocks instead of Treasuries.",
    think: "Aswath Damodaran publishes an implied estimate from market prices every month; 4–5% has been typical recently.",
  },
  beta: {
    title: "Beta",
    what: "How much the stock moves with the market. 1 means in line; above 1 means more volatile.",
    think:
      "One stock's price history is a noisy guide: Exxon's five-year beta was 0.19 in December 2026, as if oil carried almost no risk. New models start from the industry's average, adjusted for the company's debt, and blend in the stock's own ten-year beta. The more precisely that is measured, the more it counts. The result then moves a quarter of the way to 1, because betas tend to drift there.",
    rule: "0.5–0.8 for utilities and food, about 1 for a typical company, 1.3 and up for chips, software and young companies.",
  },
  preTaxCostOfDebt: {
    title: "Pre-tax cost of debt",
    what: "The interest rate the company would pay to borrow today.",
    think: "Roughly the risk-free rate plus a credit spread for the company's rating. Interest is tax-deductible, so the model uses it after tax.",
  },
  debtToCapital: {
    title: "Debt share of capital",
    what: "Debt as a share of debt plus market value of equity, used to weight the cost of capital.",
    think: "Use a target or industry-typical mix rather than a single year's number.",
  },
  terminal: {
    title: "Terminal value",
    what: "The value of all cash flows after the forecast period, captured in one number.",
    think:
      "It is often 60–80% of the total, which is why the assumptions behind it deserve the most scrutiny, not the least.",
  },
  terminalGrowth: {
    title: "Terminal growth",
    what: "The growth rate the company sustains forever after the forecast.",
    think: "No company can outgrow the economy forever, or it would eventually become the economy.",
    rule: "Keep it at or below the risk-free rate, usually 2–3%.",
  },
  terminalRoic: {
    title: "Return on new capital",
    what: "The return the company earns on money reinvested in the terminal period.",
    think:
      "This is where the moat shows up in the long run. If returns equal the cost of capital, growth adds nothing to value. A wide moat lets returns stay above it for longer.",
    rule: "The default equals WACC, which suits an average company. Set it a few points higher for a durable franchise.",
  },
  exitMultiple: {
    title: "Exit EV / EBIT",
    what: "An alternative terminal value: final-year operating profit times a market multiple.",
    think:
      "It's convenient, but it imports today's market mood into your long-run estimate. Use it as a cross-check against the perpetuity method rather than the main answer.",
  },
  midYear: {
    title: "Cash flow timing",
    what: "Mid-year assumes cash arrives evenly through each year; year-end assumes it lands on the last day.",
    think: "Mid-year is closer to reality and standard in banking models. It adds a few percent to value.",
  },
  cash: {
    title: "Cash & investments",
    what: "Cash and short-term investments on the balance sheet. They are added to enterprise value.",
    think: "Check whether some of it is trapped abroad or needed to run the business.",
  },
  debt: {
    title: "Debt incl. finance leases",
    what: "Borrowings, convertible notes and finance leases. They are subtracted to get to equity.",
    think: "US operating leases are left out: their rent is already an expense in operating income, so subtracting them too would count them twice.",
  },
  minorityInterest: {
    title: "Minority interest",
    what: "The part of consolidated subsidiaries owned by other shareholders. It is subtracted.",
  },
  otherAdjustments: {
    title: "Other adjustments",
    what: "Anything else that belongs to or has a claim on the company outside operations.",
    think: "Add equity stakes and excess real estate; subtract pension deficits, litigation and employee options.",
  },
  sharesOutstanding: {
    title: "Shares outstanding",
    what: "Shares outstanding from the latest filing or quote. Unvested RSUs and in-the-money options are added on top (next field), so value is divided by the fully diluted count.",
    think:
      "Stock-based compensation keeps adding shares. Either count it as an expense in margins (the model does, through GAAP operating income) or raise the share count. Never ignore it.",
  },
  dilutiveShares: {
    title: "RSUs and options",
    what: "Shares that granted RSUs and in-the-money options will add, by the treasury stock method. Taken from the latest 10-K as diluted minus basic weighted-average shares (the company's own count); failing that, unvested RSUs plus options net of their exercise price.",
    think:
      "Stock-based pay is already a cost in operating income, so the model doesn't also project future dilution (that would count it twice). But awards already granted are claims on today's equity, and they belong in the share count.",
    rule: "For software and internet companies this is often 2–5% of shares. Ignore it and value per share is that much too high.",
  },
  nolBalance: {
    title: "Tax-loss carryforwards",
    what: "Past operating losses that can be set against future profits, so early profits pay little or no tax. New losses in the forecast are added to the balance.",
    think:
      "Reported as a gross amount in the tax footnote. It often mixes federal, state and foreign losses with different limits and expiry dates, so treat the default as an upper bound.",
    rule: "Matters for companies just turning profitable. For a mature profitable company it is usually small.",
  },
  ttm: {
    title: "Trailing twelve months",
    what: "The latest annual report plus the quarters filed since: this year's year-to-date from the latest 10-Q, minus the same period a year earlier.",
    think: "A model built on a 10-K can be over a year stale. For a fast grower, starting from TTM revenue moves value materially.",
  },
  impliedReturn: {
    title: "Implied return",
    what: "The annual return on the shares if you pay today's price and the business delivers exactly your forecast. It is the cost of equity at which value equals price, holding the debt mix and cost of debt.",
    think:
      "Investors decide on returns, not on values. Compare it with your hurdle (the cost of equity): the gap is the excess return the model says you are being paid. A price far below value but an implied return only a point above the hurdle is a thinner edge than it looks.",
    rule: "Many investors want the implied return 3+ points above their hurdle before acting.",
  },
  burn: {
    title: "Cash and burn",
    what: "For a company with almost no revenue: the cash it holds, how long it lasts, how much must still be raised, and the revenue it would need one day to justify today's price.",
    think:
      "Past margins say nothing here, so a normal DCF gives nonsense. Ask three things: does the cash reach break-even, how much of the company will be sold to get there, and is the revenue the price needs believable?",
    rule: "Under 24 months of cash, expect new shares soon. The lower the share price, the more of the company they take.",
  },
  marginOfSafety: {
    title: "Margin of safety",
    what: "The discount to intrinsic value you demand before buying. The buy-below price is value × (1 − margin of safety).",
    think:
      "Graham's central idea: your estimate will be wrong, so buy only when the price leaves room for the error. Demand more for fragile, cyclical or hard-to-forecast businesses.",
    rule: "25% for a predictable business, 40–50% for a speculative one.",
  },
  syntheticRating: {
    title: "Synthetic credit rating",
    what: "Damodaran's method: interest coverage (operating income ÷ interest expense) maps to a bond rating and a default spread. Risk-free rate plus spread gives the pre-tax cost of debt.",
    think:
      "It ties the cost of debt to the company's actual ability to pay, rather than a guess. A firm with thin coverage pays more to borrow and is closer to distress.",
    rule: "Coverage below about 2.5× (BB or lower) is junk territory for a large company.",
  },
  macroRegime: {
    title: "Market regime",
    what: "Liquidity indicators (net liquidity, M2, fed funds, the 2-year against fed funds, real yields, credit spreads, financial conditions, the dollar) and growth indicators (jobless claims, the Sahm rule, industrial production, copper/gold) each vote on their 3-month direction. The tallies place the market in one of four quadrants.",
    think:
      "Druckenmiller's first question is liquidity: the Fed and credit move the overall market more than earnings do. The quadrant tells you which groups have tended to lead and how much risk the backdrop supports.",
    rule: "Easing liquidity with rising growth is the friendliest mix; tightening with slowing growth is when he cuts exposure.",
  },
  timingSetup: {
    title: "Timing setup",
    what: "Five yes/no checks: liquidity easing, the sector leading or favoured by the regime, the stock in an uptrend, the stock beating the market, and EPS estimates rising over 90 days.",
    think: "Valuation says what to own; the setup says when. Druckenmiller sizes up when the story, the macro and the price action agree, and stays small when they don't.",
    rule: "4–5 of 5 is a strong setup; 0–2 means wait or keep the position small.",
  },
  forward18m: {
    title: "18 months out",
    what: "Next fiscal year's EPS times the P/E you expect the market to pay in 18 months, then discounted back at the cost of equity. The P/E starts at the stock's own median.",
    think: "\"Never invest in the present.\" Markets price where earnings are heading, so picture the stock 18 months ahead and ask what it will trade at then.",
    rule: "Compare it with the DCF: far above means you are counting on the multiple, not the cash flows.",
  },
  piotroski: {
    title: "Piotroski F-score",
    what: "Nine pass/fail tests on profitability, leverage, liquidity and efficiency, comparing the latest year with the one before. One point per pass.",
    think:
      "Piotroski (2000) built it to separate improving cheap stocks from value traps. It measures direction, not level: a great business can score 5 in a flat year.",
    rule: "8–9 is strong, 0–2 weak. Treat a low score as a prompt to dig, not a verdict.",
  },
  altman: {
    title: "Altman Z-score",
    what: "A weighted sum of working capital, retained earnings, operating profit, market value and sales, each over total assets (market value over total liabilities). Built in 1968 to predict bankruptcy.",
    think: "Calibrated on manufacturers, so asset-light and financial companies score oddly. Use it as a distress screen.",
    rule: "Above 2.99 safe, 1.81–2.99 grey zone, below 1.81 distress.",
  },
  beneish: {
    title: "Beneish M-score",
    what: "Eight ratios that rise when earnings are being flattered: receivables growing faster than sales, falling gross margin, rising accruals, slower depreciation and others.",
    think:
      "Beneish (1999) caught Enron before it collapsed. A high score is not proof of fraud; fast growers and acquirers trip it too. It tells you which footnotes to read.",
    rule: "Above −1.78 looks like past manipulators. Check which index drives it.",
  },
  accruals: {
    title: "Accruals and cash conversion",
    what: "Accruals = (net income − operating cash flow) ÷ average assets. Cash conversion = operating cash flow ÷ net income.",
    think:
      "Sloan (1996) showed that earnings made of accruals rather than cash persist less and predict lower returns. Profits should turn into cash over time.",
    rule: "Cash conversion persistently below 1 deserves an explanation.",
  },
  economicProfit: {
    title: "Economic profit",
    what: "NOPAT minus a charge for the capital used: (ROIC − WACC) × invested capital. McKinsey's measure of value created each year.",
    think:
      "A company creates value only when it earns more than its cost of capital. Years of positive economic profit are what a moat looks like in numbers. If the forecast's economic profit is far above anything in the history, ask why.",
  },
  capitalAllocation: {
    title: "Capital allocation",
    what: "Where the free cash flow went over the last five years: acquisitions, dividends, buybacks, and how much new stock was issued.",
    think:
      "Management's most important job after running the business. Buybacks below intrinsic value create value; buybacks that only offset stock pay don't shrink the share count.",
  },
  incrementalRoic: {
    title: "Incremental ROIC",
    what: "The change in NOPAT over a window divided by the change in invested capital over the same window (lagged a year).",
    think: "Average ROIC tells you about the past; incremental ROIC tells you what the new money is earning, which is what growth is worth.",
  },
  rndCapitalised: {
    title: "R&D capitalised",
    what: "Damodaran's adjustment: treat R&D as an investment amortised over five years. Operating income rises by R&D minus amortisation, and invested capital gains the unamortised research asset.",
    think:
      "Accounting expenses R&D, which understates both the capital and, for growing R&D, the profits of pharma and software companies. The adjusted ROIC is closer to the economics.",
  },
  multiples: {
    title: "Relative valuation",
    what: "Today's multiples against the company's own history and its peers, and the multiples your DCF value implies.",
    think:
      "Multiples are a shortcut for a DCF with hidden assumptions. Use them as a cross-check: if your value implies 40× EBIT when the stock has never traded above 25× and peers sit at 18×, your model needs a reason.",
  },
  street: {
    title: "Street consensus",
    what: "Average analyst estimates of revenue and EPS for this and next fiscal year, and their price targets, from Yahoo Finance.",
    think:
      "Variant perception (Steinhardt, Mauboussin): you only make money where you differ from what is priced in, and you must know why. Your forecast next to consensus shows where you are taking a view.",
  },
  baseRates: {
    title: "Base rates",
    what: "How often companies of this size have grown sales at least as fast as your forecast over five years, adjusted for inflation. From Mauboussin's Base Rate Book (1950–2015).",
    think:
      "Kahneman's outside view. Forecasters anchor on the company's story (the inside view) and overestimate growth. Start from how often it has been done, then argue for the exception.",
    rule: "Below 10% means you are forecasting something rare. You need a strong reason.",
  },
  tam: {
    title: "Market size check",
    what: "Your final-year revenue as a share of the total addressable market you expect by then.",
    think: "Damodaran's narrative test: every revenue forecast is a claim about market share. If the model needs half a market against strong competitors, the story is broken.",
  },
  moat: {
    title: "Moat and qualitative view",
    what: "A short checklist: the source of any competitive advantage, the five forces, management, and the risks that would break the thesis. Saved with the model and sent with the brief.",
    think: "Numbers tell you what has happened; the moat tells you whether it will persist. Your growth, margin and terminal return assumptions should agree with what you write here.",
  },
  journal: {
    title: "Decision journal",
    what: "A dated snapshot of the price, your value and your thesis. Reopen it later to compare then with now.",
    think: "Mauboussin and Kahneman both recommend it: writing down what you expected, and why, is the only way to learn whether you were right for the right reasons.",
  },
  scorecard: {
    title: "Scorecard",
    what: "One line per question an analyst asks first: is it cheap, what return does the price offer, are the numbers trustworthy, can it pay its debts, how does the market price it, where do you differ from the Street.",
    think: "The rapid read. Each tile opens the tab with the detail.",
  },
  projection: {
    title: "Projection",
    what: "Your assumptions turned into ten years of revenue, profit, reinvestment and free cash flow.",
    think:
      "Read it like a story. Does the revenue in the final year make sense against the size of the market? Does the ROIC path look like the history you studied?",
  },
  fcfe: {
    title: "Free cash flow to equity",
    what: "Net income minus the equity the company must retain to grow: the cash that could be paid to shareholders.",
    think: "For a bank or broker, growth needs capital. Each extra dollar of revenue needs 1 ÷ sales-to-equity of new book equity, which comes out of earnings.",
  },
  fcff: {
    title: "Free cash flow to the firm",
    what: "NOPAT (after-tax operating profit) minus reinvestment: the cash available to all investors.",
    think: "This is what you are actually buying. Growth that consumes more cash than it generates lowers it today.",
  },
  bridge: {
    title: "From cash flows to equity",
    what: "Enterprise value is the value of operations. Add cash, subtract debt and other claims, and you reach the value that belongs to shareholders.",
  },
  bridgeEquity: {
    title: "From cash flows to equity",
    what: "The equity approach values shareholders' cash flows directly, so there is no enterprise value and no cash or debt to add or subtract. Only minority interests and other adjustments remain.",
    think: "For a bank or broker, deposits, customer balances and borrowings are the raw material of the business, not financing. Their cost is already in net income.",
  },
  enterpriseValue: {
    title: "Enterprise value",
    what: "The value of the operating business to all its investors, lenders and shareholders alike: the present value of free cash flow to the firm, including the terminal value.",
    think: "It is independent of how the company is financed. Shareholders get what is left after debt and other claims are paid, which is the equity value.",
  },
  equityValue: {
    title: "Equity value",
    what: "The value that belongs to shareholders: enterprise value plus cash, minus debt, minority interest and other claims. Divide it by the share count to get value per share.",
    think: "Compare it with the market cap shown below it. The gap between the two is your margin of safety in total-company terms.",
  },
  equityValueFin: {
    title: "Equity value",
    what: "The value that belongs to shareholders: the present value of cash flow to equity plus the terminal value, minus minority interest and other claims. Divide it by the share count to get value per share.",
    think: "Compare it with the market cap shown below it, and with book equity. Financials are often judged by price to book against their return on equity.",
  },
  bookEquity: {
    title: "Book equity",
    what: "Shareholders' equity on the latest balance sheet. For a financial company it is the capital that supports its lending, trading or underwriting.",
    think: "Price to book should rise with return on equity. A firm earning below its cost of equity deserves to trade below book.",
  },
  approach: {
    title: "Valuation approach",
    what: "Firm: free cash flow to the firm, discounted at WACC, then cash added and debt subtracted. Equity: cash flow to shareholders, discounted at the cost of equity, with no cash/debt bridge.",
    think:
      "For banks, brokers and insurers, debt and cash are part of operations (deposits, customer balances, funding), so the firm approach double counts or misreads them and can even produce a negative value. Damodaran values financials on equity for this reason.",
    rule: "Use Equity for banks, brokers, insurers and lenders; Firm for everything else. The app picks one from the company's industry.",
  },
  terminalShare: {
    title: "Terminal value share",
    what: "The share of total present value (before cash and debt) that comes from after the forecast period. It shows a dash when that total is zero or negative, because a share of a negative number is meaningless.",
    rule: "Above 80% means the answer rests mostly on the long-run assumptions. Check them twice.",
  },
  roeOut: {
    title: "Final-year ROE",
    what: "Net income over book equity in the last forecast year, implied by your margin and sales-to-equity assumptions.",
    think: "Compare it with the history and with the cost of equity. An ROE far above anything the company or its peers have earned means the assumptions are generous.",
  },
  roicOut: {
    title: "Final-year ROIC",
    what: "Return on invested capital in the last forecast year, implied by your margin and sales-to-capital assumptions.",
    think: "Compare it with the history and with WACC. A sudden jump means your assumptions are more heroic than they look.",
  },
  weighted: {
    title: "Probability-weighted value",
    what: "Bear, base and bull values weighted by the probabilities you assign.",
    think: "Expected value thinking: you are paid on the whole distribution, not the most likely outcome.",
  },
  scenarios: {
    title: "Scenarios",
    what: "Bear and bull cases as shifts from your base case, each with a probability. The default shifts are one standard deviation of this company's own growth and margins.",
    think:
      "Write the story first, then the numbers: what has to happen for the bull case, what breaks in the bear case? Damodaran calls this joining narrative and numbers.",
    rule: "If the bear case is a permanent loss of capital, size the position accordingly, however good the base case looks.",
  },
  sensitivity: {
    title: "Sensitivity",
    what: "Value per share as two inputs move together.",
    think: "Find out which assumptions the answer depends on, then spend your research time on those.",
  },
  implied: {
    title: "What the price implies",
    what: "A reverse DCF: the growth, margin or discount rate that would make value equal today's price.",
    think:
      "The core of expectations investing. Instead of forecasting from scratch, ask whether the bar the market has set is too high or too low. It's easier to judge.",
    rule: "If the implied growth is above anything the company or its peers have done, the stock needs a miracle.",
  },
  tornado: {
    title: "What moves the value most",
    what: "Each driver swung on its own, holding the rest fixed.",
    think: "The longest bars are where you need conviction. The short ones barely matter, so don't over-research them.",
  },
  monteCarlo: {
    title: "Range of outcomes",
    what: "Hundreds of runs with growth, margin, discount rate and reinvestment varied together.",
    think: "A reminder that value is a distribution. The share of outcomes above today's price is a rough probability that you're right.",
  },
  rappaport: {
    title: "Rappaport's seven value drivers",
    what: "Alfred Rappaport's shareholder value model (Creating Shareholder Value, 1986) reduces any DCF to seven drivers: sales growth, operating margin, cash tax rate, incremental fixed and working capital investment, value growth duration and cost of capital.",
    think:
      "Each line shows the value per share if that one driver moves a step in the company's favour. Management controls the first five through strategy and operations; the market sets the cost of capital. Mauboussin and Rappaport later built expectations investing on the same drivers.",
    rule: "Find the one or two drivers that move value most, then judge whether the price already expects them.",
  },
  fixedCapital: {
    title: "Incremental fixed capital investment",
    what: "Capital spending above depreciation, per $1 of new revenue. Rappaport's fourth driver.",
    think:
      "The default comes from the last three years of capex minus depreciation, divided by the revenue added. It moves sales to capital, so it changes value everywhere in the app.",
    rule: "Capital-intensive businesses need 30–60¢ of net capex per new dollar of sales; software needs almost none.",
  },
  workingCapital: {
    title: "Incremental working capital investment",
    what: "Receivables and inventory, net of payables, tied up by each $1 of new revenue. Rappaport's fifth driver.",
    think:
      "The default is total reinvestment less fixed capital, so it also absorbs anything else growth needs, such as acquisitions or capitalised software. Businesses paid upfront, like subscriptions or retailers that pay suppliers late, can run it near zero or below.",
  },
  valueGrowthDuration: {
    title: "Value growth duration",
    what: "How many years growth keeps adding value: Rappaport's name for the competitive advantage period.",
    think:
      "In this model it is the years at high growth; the count of years with positive shareholder value added shows how long that growth really creates value. Mauboussin's market-implied version is the period the price needs.",
  },
  thresholdMargin: {
    title: "Threshold margin",
    what: "The operating margin at which a year's growth just earns the cost of capital: shareholder value added is zero.",
    think:
      "Above the threshold, growth adds value; below it, every extra dollar of sales destroys value. The incremental threshold margin applies the same test to the new revenue alone.",
    rule: "A company growing below its threshold margin should grow slower, not faster.",
  },
  sva: {
    title: "Shareholder value added",
    what: "The value each year's growth adds: the rise in after-tax operating profit, capitalised as a no-growth perpetuity, minus the investment it took, discounted to today.",
    think:
      "Rappaport's value is today's profit as a perpetuity (pre-strategy value) plus the SVA of every forecast year. It assumes no value from growth after the forecast, so it sits below your model when the terminal return on new capital is above the cost of capital.",
  },
  brief: {
    title: "Brief for Claude",
    what: "Everything in your model, written up as a brief you can paste into Claude.",
    think:
      "Use it to argue with yourself: ask Claude to attack your assumptions, to write the bear case, and to list the metrics that would prove you wrong.",
  },
} satisfies Record<string, Lesson>;

export type LessonId = keyof typeof LESSONS;

export type TabId =
  | "model"
  | "scenarios"
  | "sensitivity"
  | "implied"
  | "multiples"
  | "ownership"
  | "history"
  | "quality"
  | "returns"
  | "drivers"
  | "macro"
  | "story"
  | "brief";

export interface TourStep {
  target?: string; // data-tour id; omitted for a centred card
  lesson?: LessonId;
  tab?: TabId;
  title: string;
  body: string;
  tryIt?: string;
  video?: string; // file name of the narrated video, see tourVideos.ts
}

/** The analyst's workflow, first input to last output. */
export const TOUR: TourStep[] = [
  {
    title: "How a professional values a business",
    body:
      "A share is a claim on future cash. A DCF estimates that cash, year by year, and discounts it back at the return investors require. This tour follows the order an analyst works in: understand the business, set the drivers, price the risk, then test your answer against the market. Use the arrows or ← and → keys. The ⓘ marks stay on every input afterwards.",
    video: "01-how-a-professional-values-a-business.mp4",
  },
  {
    target: "price",
    lesson: "price",
    title: "Start with the price",
    body:
      "Before forecasting anything, note what the market is paying. By the end you'll know which beliefs that price contains, and whether you disagree with them.",
    video: "02-start-with-the-price.mp4",
  },
  {
    target: "tab-history",
    tab: "history",
    lesson: "history",
    title: "Study the history",
    body:
      "Read 10 years of growth, margins and returns on capital. Is growth steady or lumpy? Do margins swing with the cycle? Has ROIC stayed above roughly 9–10% (a typical cost of capital)? That persistence is the signature of a moat.",
    video: "03-study-the-history.mp4",
  },
  {
    target: "revenueGrowth",
    tab: "model",
    lesson: "revenueGrowth",
    title: "Revenue growth",
    body:
      "The first driver. The default blends recent years; your job is to judge whether that pace can last given the company's size and market.",
    tryIt: "Drag it 3 points lower and watch the intrinsic value at the top move.",
    video: "04-revenue-growth.mp4",
  },
  {
    target: "highGrowthYears",
    lesson: "highGrowthYears",
    title: "How long growth lasts",
    body: "This is the competitive advantage period. After it, growth fades in a straight line to the terminal rate.",
    video: "05-how-long-growth-lasts.mp4",
  },
  {
    target: "targetMargin",
    lesson: "targetMargin",
    title: "Mature profitability",
    body:
      "Together with growth, the target margin usually drives most of the value. Anchor it to the company's history and its best peers.",
    tryIt: "Move it up 2 points. Notice it moves value more than most other inputs.",
    video: "06-mature-profitability.mp4",
  },
  {
    target: "effectiveTaxRate",
    lesson: "marginalTaxRate",
    title: "Taxes",
    body: "Today's effective rate drifts to the full statutory rate by the end of the forecast, because tax breaks rarely last forever.",
    video: "07-taxes.mp4",
  },
  {
    target: "salesToCapital",
    lesson: "salesToCapital",
    title: "The cost of growth",
    body:
      "Growth must be funded. Sales-to-capital decides how much: each extra dollar of revenue needs 1 ÷ this ratio in new investment. This is where return on capital enters the model.",
    tryIt: "Lower it and watch the reinvestment line in the projection get bigger.",
    video: "08-the-cost-of-growth.mp4",
  },
  {
    target: "costOfCapital",
    lesson: "costOfCapital",
    title: "The hurdle rate",
    body:
      "WACC is built from the risk-free rate, the equity risk premium, beta and the cost of debt. Set it once, honestly, and don't tune it to hit a price.",
    video: "09-the-hurdle-rate.mp4",
  },
  {
    target: "terminal",
    lesson: "terminalRoic",
    title: "The long run",
    body:
      "Terminal value captures everything after year 10. Two inputs: perpetual growth (at or below the risk-free rate) and the return on new capital. If that return equals WACC, growth adds no value: the moat has gone.",
    video: "10-the-long-run.mp4",
  },
  {
    target: "bridgeInputs",
    lesson: "sharesOutstanding",
    title: "From the business to the shares",
    body:
      "Add cash, subtract debt and preferred stock, and divide by diluted shares. Check for anything else with a claim: pensions, options, stakes in other companies.",
    video: "11-from-the-business-to-the-shares.mp4",
  },
  {
    target: "projection",
    tab: "model",
    lesson: "fcff",
    title: "Read the projection",
    body:
      "Your assumptions become a 10-year story. Sanity-check the final year: is that revenue plausible for the market? Is the ROIC consistent with the history you studied?",
    video: "12-read-the-projection.mp4",
  },
  {
    target: "bridge",
    tab: "model",
    lesson: "terminalShare",
    title: "Where the value comes from",
    body: "Discounted cash flows plus terminal value give enterprise value. If the terminal value is above 80%, your answer rests on the long run.",
    video: "13-where-the-value-comes-from.mp4",
  },
  {
    target: "headline",
    lesson: "upside",
    title: "Value against price",
    body:
      "The base-case value next to the price gives your margin of safety. On the rail, price is the dark line and your estimates are in orange.",
    video: "14-value-against-price.mp4",
  },
  {
    target: "scorecard",
    lesson: "scorecard",
    title: "The rapid read",
    body:
      "The scorecard asks the questions an analyst asks first: what return does the price offer, can you trust the numbers, can the company pay its debts, how is it priced against its history and the Street, and how often has anyone grown this fast. Each tile opens its tab.",
    video: "15-the-rapid-read.mp4",
  },
  {
    target: "tab-scenarios",
    tab: "scenarios",
    lesson: "scenarios",
    title: "Bear, base, bull",
    body:
      "Write each scenario as a story first, then shift the numbers. Weight them by probability. The weighted value is what an expected-value investor cares about.",
    tryIt: "Change the bear probability to 40% and watch the weighted value.",
    video: "16-bear-base-bull.mp4",
  },
  {
    target: "tab-sensitivity",
    tab: "sensitivity",
    lesson: "sensitivity",
    title: "Stress-test it",
    body: "See how value moves when two inputs change together. Green cells are above today's price, red below.",
    video: "17-stress-test-it.mp4",
  },
  {
    target: "implied",
    tab: "implied",
    lesson: "implied",
    title: "What is the market assuming?",
    body:
      "The reverse DCF: what growth, margin or discount rate does today's price imply? If the implied growth is beyond anything the company has done, the market is very optimistic. If it is below history, you may have found an opportunity.",
    video: "18-what-is-the-market-assuming.mp4",
  },
  {
    target: "tornado",
    tab: "implied",
    lesson: "tornado",
    title: "Focus your research",
    body: "The longest bars are the assumptions that matter. Spend your time on those, and get comfortable with the range of outcomes on the right.",
    video: "19-focus-your-research.mp4",
  },
  {
    target: "tab-drivers",
    tab: "drivers",
    lesson: "rappaport",
    title: "Rappaport's value drivers",
    body:
      "The same model read through Alfred Rappaport's seven value drivers. The threshold margin shows the margin growth needs to add value, and shareholder value added shows how much each forecast year contributes.",
    video: "20-rappaports-value-drivers.mp4",
  },
  {
    target: "tab-brief",
    tab: "brief",
    lesson: "brief",
    title: "Build the narrative",
    body:
      "Write your thesis in the notes, then copy the brief and paste it into Claude. Ask it to attack your weakest assumption and write the bear case. A good thesis survives that.",
    video: "21-build-the-narrative.mp4",
  },
  {
    title: "You've built a DCF like an analyst",
    body:
      "Price first, business second, drivers third, risk fourth, then test against the market. The ⓘ marks next to every input stay on, and you can restart this tour from the top bar at any time.",
    video: "22-youve-built-a-dcf-like-an-analyst.mp4",
  },
];

/** Bump when the walkthrough below changes, so the What's new button pulses again. */
export const WHATS_NEW_VERSION = "2026-12-defaults";

/** A walkthrough of the frameworks added in December 2026, in the order you'd use them. */
export const WHATS_NEW: TourStep[] = [
  {
    title: "New: defaults that fit each company",
    body:
      "Starting values now come from each company's own record. Growth starts from analysts' estimates, margins allow for the business cycle, and bear and bull move by as much as this company usually moves. Models you saved keep your numbers: use Reset all to see the new defaults.",
  },
  {
    target: "revenueGrowth",
    lesson: "revenueGrowth",
    title: "Where each default comes from",
    body: "Growth and target margin now say what they are based on. The note goes away once you type your own number.",
  },
  {
    target: "tab-model",
    tab: "model",
    lesson: "burn",
    title: "When a value means nothing, the app says so",
    body:
      "If the model never reaches a profit, the headline reads Not meaningful. Companies living off their cash also get a Cash and burn panel on the Model tab: how long the money lasts, how much they must still raise, and the revenue today's price needs.",
  },
  {
    title: "New: Macro & Timing, the Druckenmiller lens",
    body:
      "The DCF says what a business is worth. Druckenmiller asks two more questions: is liquidity with you, and what will the market pay 18 months from now? The new Macro & Timing tab answers both, then helps you size the position and set the exit. Six stops, then the earlier frameworks tour. Use ← and →.",
  },
  {
    target: "tab-macro",
    tab: "macro",
    title: "The Macro & Timing tab",
    body: "Under Timing. Market first, then this stock, then the trade, in the order he thinks.",
  },
  {
    target: "macro-regime",
    tab: "macro",
    lesson: "macroRegime",
    title: "Market regime",
    body:
      "Each liquidity and growth indicator votes on its 3-month direction. The tally places the market in a quadrant and lists the groups that tend to lead there. The cards below show every input, its source and its date.",
  },
  {
    target: "macro-stock",
    tab: "macro",
    title: "Is price confirming?",
    body:
      "Trend against the 50 and 200-day averages, relative strength against the S&P 500 and the sector ETF, and which way EPS estimates have moved in 90 days. He weighs the change in estimates more than the P/E.",
  },
  {
    target: "macro-forward",
    tab: "macro",
    lesson: "forward18m",
    title: "18 months out",
    body: "Next year's EPS times the multiple you expect then, discounted back. Compare it with the DCF to see whether you are counting on cash flows or on the multiple.",
  },
  {
    target: "macro-trade",
    tab: "macro",
    lesson: "timingSetup",
    title: "Setup, size and exit",
    body:
      "Five checks, a conviction score, a starting size scaled by volatility and setup, and the price where the thesis is wrong. Below sit rate sensitivity and the next catalysts. All of it goes into the Brief for Claude.",
  },
  {
    target: "score-timing",
    lesson: "timingSetup",
    title: "Timing on the scorecard",
    body: "The scorecard's new tile shows how many setup checks line up, with the current regime. Click it to open the tab.",
  },
  {
    title: "What's new: the frameworks around the DCF",
    body:
      "The DCF core was already strong. This update adds what professionals check around it: trailing-twelve-month data, expected return and margin of safety, earnings-quality and distress scores, a synthetic credit rating, multiples against history and peers, Street consensus, economic profit, capital allocation, base rates, and a place for your qualitative view and decisions. About 25 short stops. Use ← and →.",
  },
  {
    target: "headline",
    lesson: "ttm",
    title: "Fresher numbers: TTM",
    body:
      "The model now starts from the trailing twelve months when the company has filed 10-Qs since its annual report: revenue, margin and the latest balance sheet. The top bar says HIST 10Y + TTM when it's in use.",
  },
  {
    target: "scorecard",
    lesson: "scorecard",
    title: "The scorecard",
    body:
      "Seven tiles, one per first question. Green is good, red is a warning, orange is worth a look. Click any tile to open the tab behind it.",
  },
  {
    target: "score-return",
    lesson: "impliedReturn",
    title: "Implied return vs your hurdle",
    body:
      "The annual return you'd earn buying at today's price if your forecast comes true. The gap to your cost of equity is the excess return the model says you're being paid. It's the number to compare across ideas.",
  },
  {
    target: "mos",
    lesson: "marginOfSafety",
    title: "Buy below",
    body: "Value per share less the margin of safety you choose. It changes no value; it tells you the price at which the idea would clear your bar.",
    tryIt: "Switch the margin of safety to 35% and watch the buy-below price.",
  },
  {
    target: "dilutiveShares",
    lesson: "dilutiveShares",
    title: "RSUs and options in the share count",
    body:
      "Unvested RSUs and in-the-money options from the 10-K are now added to shares outstanding (treasury stock method). Stock pay is already a cost in operating income, so future dilution isn't projected on top: that would count it twice.",
  },
  {
    target: "nolBalance",
    lesson: "nolBalance",
    title: "Tax-loss carryforwards",
    body:
      "The model now keeps an NOL balance: past losses shelter future profits, and forecast losses add to it. It matters for companies just turning profitable. The default is the gross figure from the tax footnote, so treat it as an upper bound.",
  },
  {
    target: "tab-history",
    tab: "history",
    lesson: "ttm",
    title: "History with a TTM column",
    body: "History adds a TTM column (in orange) plus operating cash flow, R&D and interest expense rows.",
  },
  {
    target: "multiples",
    tab: "multiples",
    lesson: "multiples",
    title: "Multiples: today, history, peers, your DCF",
    body:
      "Each row puts today's multiple against the stock's own 10-year range, its percentile, the peer median, and the multiple your DCF value implies. If your value implies a multiple the stock has rarely seen and peers don't get, you need a reason.",
  },
  {
    target: "street",
    tab: "multiples",
    lesson: "street",
    title: "You vs the Street",
    body:
      "Consensus revenue and EPS for this year and next, next to your model, with the gap. A big gap is a variant view: fine, as long as you can say why. Price targets are there too.",
  },
  {
    target: "peers",
    tab: "multiples",
    lesson: "multiples",
    title: "Your peer set",
    body: "Starts from Yahoo's similar stocks. Add or remove tickers; your list is saved for this stock in this browser.",
    tryIt: "Type a ticker in Add ticker and press Enter.",
  },
  {
    target: "piotroski",
    tab: "quality",
    lesson: "piotroski",
    title: "Piotroski F-score",
    body: "Nine pass/fail tests of whether the business is getting stronger: profitability, leverage, liquidity, dilution and efficiency. Each line shows pass, fail or no data.",
  },
  {
    target: "credit",
    tab: "quality",
    lesson: "syntheticRating",
    title: "Synthetic credit rating",
    body:
      "Interest coverage maps to a rating and default spread (Damodaran, January 2026). New models use it for the pre-tax cost of debt. If you set your own, a link offers the rating-based cost.",
  },
  {
    target: "altman",
    tab: "quality",
    lesson: "altman",
    title: "Altman Z: a distress screen",
    body: "Safe, grey or distress zone. Built on manufacturers, so read it as a flag, not a forecast.",
  },
  {
    target: "beneish",
    tab: "quality",
    lesson: "beneish",
    title: "Beneish M: are earnings being flattered?",
    body: "Eight indices that rise when earnings are being pushed up. The red ones tell you which footnote to read first.",
  },
  {
    target: "accruals",
    tab: "quality",
    lesson: "accruals",
    title: "Does profit turn into cash?",
    body: "Cash conversion and accruals over six years. Profits that persistently don't turn into cash deserve an explanation.",
  },
  {
    target: "economicProfit",
    tab: "returns",
    lesson: "economicProfit",
    title: "Economic profit, past and forecast",
    body:
      "ROIC minus WACC, times capital: value created each year. Solid bars are reported, lighter bars your forecast. If the forecast towers over anything the company has done, check your margin and sales-to-capital.",
  },
  {
    target: "capitalAllocation",
    tab: "returns",
    lesson: "capitalAllocation",
    title: "Where the cash went",
    body: "Five years of free cash flow split into acquisitions, dividends and buybacks, against stock issued and stock pay, plus shareholder yield.",
  },
  {
    target: "dilution",
    tab: "returns",
    lesson: "dilutiveShares",
    title: "Share count over time",
    body: "Net change in diluted shares per year. Rising means stock pay outruns buybacks; falling means buybacks are really shrinking the count.",
  },
  {
    target: "rnd",
    tab: "returns",
    lesson: "rndCapitalised",
    title: "ROIC with R&D capitalised",
    body: "For research-heavy companies, treating R&D as an investment gives a truer ROIC. Compare it with the reported one.",
  },
  {
    target: "baseRates",
    tab: "story",
    lesson: "baseRates",
    title: "Base rates: the outside view",
    body:
      "How often companies of this size have grown as fast as your five-year forecast, from Mauboussin's Base Rate Book. Under 10% means you're forecasting something rare.",
    tryIt: "Lower revenue growth in Assumptions and watch the share rise.",
  },
  {
    target: "tam",
    tab: "story",
    lesson: "tam",
    title: "Market size check",
    body: "Enter the addressable market and its growth. You get the market share your final-year revenue needs. Above about 30% is a red flag.",
    tryIt: "Enter a market size in millions.",
  },
  {
    target: "moat",
    tab: "story",
    lesson: "moat",
    title: "Moat, five forces and thesis",
    body:
      "Tag the source and width of the moat, rate the five forces and management, and write your thesis, risks and what would prove you wrong. It's saved with the model and goes into the brief.",
  },
  {
    target: "journal",
    tab: "story",
    lesson: "journal",
    title: "Decision journal",
    body: "Save a dated snapshot of price, value, implied return and your note whenever you decide something. Later rows show how price and your value moved since.",
    tryIt: "Write a one-line note and click Save snapshot.",
  },
  {
    target: "tab-brief",
    tab: "brief",
    lesson: "brief",
    title: "All of it goes into the brief",
    body:
      "The Brief for Claude now carries the scorecard, quality and credit, multiples vs history and peers, Street gaps, base rate, economic profit, capital allocation and your story, so Claude can argue with all of it.",
  },
  {
    title: "A rapid assessment in five steps",
    body:
      "1. Read the scorecard. 2. Check Quality before trusting the base year. 3. Set your drivers, using History, Returns and base rates. 4. Test the answer against Market-implied, Multiples and the Street. 5. Write the story, save a snapshot, and send the brief to Claude. You can rerun this from What's new at the top.",
  },
];

/** Labels and tooltips that change with the valuation approach, so every view says the same thing. */
export function terms(approach: "firm" | "equity" | undefined) {
  const eq = approach === "equity";
  return {
    eq,
    rate: eq ? "Cost of equity" : "WACC",
    rateLesson: (eq ? "costOfEquity" : "costOfCapital") as LessonId,
    margin: eq ? "pre-tax margin" : "operating margin",
    marginNow: eq ? "Pre-tax margin today" : "Operating margin today",
    marginTarget: eq ? "Target pre-tax margin" : "Target operating margin",
    marginNowLesson: (eq ? "pretaxMargin" : "currentMargin") as LessonId,
    marginTargetLesson: (eq ? "targetPretaxMargin" : "targetMargin") as LessonId,
    profit: eq ? "Pre-tax income" : "EBIT",
    afterTax: eq ? "Net income" : "NOPAT",
    stc: eq ? "Sales to equity" : "Sales to capital",
    stcLesson: (eq ? "salesToEquity" : "salesToCapital") as LessonId,
    returns: eq ? "ROE" : "ROIC",
    returnsLesson: (eq ? "roeOut" : "roicOut") as LessonId,
    terminalReturn: eq ? "Return on new equity" : "Return on new capital",
    terminalReturnLesson: (eq ? "terminalRoe" : "terminalRoic") as LessonId,
    exit: eq ? "Exit P/E" : "Exit EV / EBIT",
    exitShort: eq ? "P/E" : "EV/EBIT",
    exitLesson: (eq ? "exitPE" : "exitMultiple") as LessonId,
    fcf: eq ? "Free cash flow to equity" : "Free cash flow to firm",
    fcfShort: eq ? "FCFE" : "FCFF",
    fcfLesson: (eq ? "fcfe" : "fcff") as LessonId,
    bridgeLesson: (eq ? "bridgeEquity" : "bridge") as LessonId,
    equityValueLesson: (eq ? "equityValueFin" : "equityValue") as LessonId,
  };
}
