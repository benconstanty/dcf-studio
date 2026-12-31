/**
 * The industries a user can pick. Most map onto Yahoo's own industry classification, so the member list
 * is the whole listed industry. Themes Yahoo has no category for (SaaS, cybersecurity…) are hand-picked.
 */
export interface MacroDriver {
  /** FRED series ID. */
  id: string;
  label: string;
  /** How to read it: a level in percent, or the year-on-year change of an index or amount. */
  as: "yoy" | "pct" | "level";
  /** Whether a rise is good (+1), bad (−1) or neither (0) for the industry. */
  good: 1 | 0 | -1;
}

export interface IndustryDef {
  id: string;
  name: string;
  group: string;
  /** Yahoo industry names that define the members. Empty for a hand-picked theme. */
  yahoo: string[];
  /** Hand-picked members, or a stand-in list for when Yahoo's screener is unreachable. */
  core: string[];
  /** The ETF used for price leadership and rotation. */
  etf: string;
  /** The ETF is too broad to stand for this industry, so the overview measures its ten largest companies instead. */
  basket?: boolean;
  /** Row in Damodaran's industry table (January 2026). */
  damodaran: string;
  /** Banks, insurers and REITs: operating margin, capex and EV multiples don't apply. */
  financial?: boolean;
  /** Pre-tax operating margin at maturity, for groups that still spend ahead of revenue. */
  matureMargin?: number;
  /** Balance-sheet lines that lead this industry's sales. */
  signals?: ("inventory" | "rpo" | "deferred")[];
  drivers: MacroDriver[];
  note?: string;
}

const t = (s: string) => s.trim().split(/\s+/);
const d = (id: string, label: string, as: MacroDriver["as"], good: MacroDriver["good"]): MacroDriver => ({ id, label, as, good });

const RETAIL_SALES = d("RSAFS", "Retail sales", "yoy", 1);
const SENTIMENT = d("UMCSENT", "Consumer sentiment", "level", 1);
const CORE_CAPEX = d("NEWORDER", "Core capital goods orders", "yoy", 1);
const Y10 = d("DGS10", "10-year Treasury yield", "pct", -1);
const SOFTWARE_SPEND = d("B985RC1Q027SBEA", "US business spending on software", "yoy", 1);
const TECH_JOBS = d("CES6054150001", "Computer systems design jobs", "yoy", 1);

export const INDUSTRIES: IndustryDef[] = [
  // Technology
  {
    id: "semiconductors", name: "Semiconductors", group: "Technology", yahoo: ["Semiconductors", "Semiconductor Equipment & Materials"], etf: "SMH", damodaran: "Semiconductor",
    core: t("NVDA AVGO TSM ASML AMD QCOM TXN MU AMAT LRCX KLAC ADI INTC ARM MRVL NXPI MCHP ON MPWR TER ENTG SWKS QRVO STM GFS UMC ASX COHR ONTO MKSI AMKR LSCC CRUS RMBS ALAB CRDO WOLF SLAB SITM FORM"),
    signals: ["inventory"],
    drivers: [d("IPG3344S", "US chip and component output", "yoy", 1), d("A34SNO", "Computer and electronics orders", "yoy", 1), d("PCU334413334413", "Chip producer prices", "yoy", 1), CORE_CAPEX, d("TLMFGCONS", "Factory construction spending", "yoy", 0)],
  },
  {
    id: "saas", name: "SaaS", group: "Technology", yahoo: [], etf: "IGV", basket: true, damodaran: "Software (System & Application)", matureMargin: 0.25, signals: ["rpo", "deferred"],
    core: t("CRM NOW ADBE INTU WDAY SNOW DDOG TEAM HUBS VEEV MDB NET SHOP TOST DOCU ZM OKTA TWLO GTLB BILL PCTY PAYC PCOR MNDY ESTC CFLT DT BOX DBX FRSH ASAN BRZE KVYO TTAN IOT GWRE MANH APPF QTWO NCNO WK FIVN RNG BL SPSC AGYS ALKT INTA CWAN APPN DOCN BIGC SPT PEGA PD YEXT AMPL FROG PATH U AI WIX PLTR"),
    drivers: [SOFTWARE_SPEND, TECH_JOBS, CORE_CAPEX, Y10],
    note: "Hand-picked subscription software companies: Yahoo has no SaaS category.",
  },
  {
    id: "cybersecurity", name: "Cybersecurity", group: "Technology", yahoo: [], etf: "CIBR", damodaran: "Software (System & Application)", matureMargin: 0.25, signals: ["rpo", "deferred"],
    core: t("PANW CRWD FTNT ZS NET OKTA CHKP S TENB QLYS RPD VRNS GEN RBRK SAIL AKAM FFIV RDWR OSPN TLS NTCT ATEN"),
    drivers: [SOFTWARE_SPEND, TECH_JOBS, Y10],
    note: "Hand-picked: Yahoo files these companies under software infrastructure.",
  },
  {
    id: "software", name: "Software (all)", group: "Technology", yahoo: ["Software—Application", "Software—Infrastructure"], etf: "IGV", damodaran: "Software (System & Application)", matureMargin: 0.28, signals: ["rpo", "deferred"],
    core: t("MSFT ORCL CRM NOW ADBE INTU PLTR PANW CRWD SNPS CDNS WDAY SNOW ADSK FTNT DDOG TEAM ZS HUBS MDB PTC NET TYL GDDY FICO"),
    drivers: [SOFTWARE_SPEND, TECH_JOBS, CORE_CAPEX, Y10],
  },
  {
    id: "ai-infrastructure", name: "AI infrastructure", group: "Technology", yahoo: [], etf: "SMH", basket: true, damodaran: "Semiconductor", signals: ["inventory", "rpo"],
    core: t("NVDA AVGO TSM AMD MU MRVL ARM ANET VRT DELL SMCI HPE CRWV NBIS ORCL ALAB CRDO COHR LITE CIEN CLS FN GLW ETN GEV PWR DLR EQIX STX WDC SNDK PSTG NTAP IREN"),
    drivers: [d("A34SNO", "Computer and electronics orders", "yoy", 1), d("A679RC1Q027SBEA", "Business spending on tech equipment and software", "yoy", 1), d("IPG3344S", "US chip and component output", "yoy", 1), d("APU000072610", "US electricity price", "yoy", -1)],
    note: "Hand-picked across chips, servers, networking, power and data centres.",
  },
  {
    id: "internet", name: "Internet platforms", group: "Technology", yahoo: ["Internet Content & Information"], etf: "FDN", damodaran: "Information Services",
    core: t("GOOGL META NFLX SPOT DASH RDDT PINS SNAP BIDU ZG MTCH TTD CARG YELP TRIP IAC NTES KSPI GRAB"),
    drivers: [d("ECOMSA", "US online retail sales", "yoy", 1), RETAIL_SALES, SENTIMENT, Y10],
  },
  {
    id: "it-services", name: "IT services", group: "Technology", yahoo: ["Information Technology Services"], etf: "XLK", basket: true, damodaran: "Computer Services", signals: ["rpo"],
    core: t("IBM ACN INFY FI FIS CTSH IT BR LDOS CDW EPAM GLOB DXC KD JKHY SAIC CACI G WIT UIS ASGN"),
    drivers: [TECH_JOBS, SOFTWARE_SPEND, CORE_CAPEX],
  },
  {
    id: "hardware", name: "Computer hardware", group: "Technology", yahoo: ["Computer Hardware", "Consumer Electronics"], etf: "XLK", basket: true, damodaran: "Computers/Peripherals", signals: ["inventory"],
    core: t("AAPL DELL ANET HPQ SMCI WDC STX NTAP PSTG LOGI SONY SNDK GRMN SONO IONQ RGTI QBTS CRSR"),
    drivers: [d("A34SNO", "Computer and electronics orders", "yoy", 1), CORE_CAPEX, RETAIL_SALES],
  },
  // Communication
  {
    id: "telecom", name: "Telecom", group: "Communication", yahoo: ["Telecom Services"], etf: "IYZ", damodaran: "Telecom. Services",
    core: t("TMUS VZ T CMCSA CHTR AMX VOD TU BCE LBRDK LUMN ASTS TDS USM IRDM GSAT CCOI"),
    drivers: [d("WPS3721", "Wireless service prices", "yoy", 1), Y10, d("PCE", "Consumer spending", "yoy", 1)],
  },
  {
    id: "media", name: "Media and entertainment", group: "Communication", yahoo: ["Entertainment", "Broadcasting", "Publishing"], etf: "XLC", basket: true, damodaran: "Entertainment",
    core: t("NFLX DIS WBD LYV FOXA PSKY WMG TKO ROKU NWSA NYT SIRI NXST AMC IMAX CNK MSGS MSGE"),
    drivers: [d("PCE", "Consumer spending", "yoy", 1), SENTIMENT],
  },
  {
    id: "gaming", name: "Video games", group: "Communication", yahoo: ["Electronic Gaming & Multimedia"], etf: "ESPO", damodaran: "Software (Entertainment)", signals: ["deferred"],
    core: t("EA TTWO RBLX NTES BILI PLTK SKLZ GDEV"),
    drivers: [d("PCE", "Consumer spending", "yoy", 1), SENTIMENT],
  },
  // Financials
  {
    id: "banks", name: "Banks", group: "Financials", yahoo: ["Banks—Diversified", "Banks—Regional"], etf: "KBE", damodaran: "Banks (Regional)", financial: true,
    core: t("JPM BAC WFC C USB PNC TFC FITB MTB HBAN RF CFG KEY FCNCA EWBC FHN WBS ZION CMA WAL CFR BOKF PNFP SSB COLB UMBF WTFC ONB VLY CBSH"),
    drivers: [d("TOTLL", "Bank loans outstanding", "yoy", 1), d("DRTSCILM", "Banks tightening business loans (net %)", "level", -1), d("DRALACBS", "Loan delinquency rate", "pct", -1), d("T10Y3M", "Curve: 10-year minus 3-month", "pct", 1), d("DPSACBW027SBOG", "Bank deposits", "yoy", 1)],
  },
  {
    id: "insurance", name: "Insurance", group: "Financials", yahoo: ["Insurance—Property & Casualty", "Insurance—Life", "Insurance—Diversified", "Insurance—Reinsurance", "Insurance—Specialty", "Insurance Brokers"], etf: "KIE", damodaran: "Insurance (Prop/Cas.)", financial: true,
    core: t("BRK-B PGR CB MMC TRV AON ALL AJG AFL MET PRU AIG HIG ACGL WTW BRO CINF EG WRB RGA PFG L ERIE KNSL UNM GL"),
    drivers: [d("PCU5241265241261", "Motor insurance prices", "yoy", 1), d("DGS10", "10-year Treasury yield", "pct", 1)],
  },
  {
    id: "payments", name: "Payments and fintech", group: "Financials", yahoo: [], etf: "FINX", damodaran: "Information Services", matureMargin: 0.25,
    core: t("V MA PYPL AXP FI FIS GPN XYZ AFRM TOST SOFI NU HOOD COIN UPST BILL SHOP WEX CPAY EEFT WU FOUR PAYO DLO RELY MQ FLYW CHYM CRCL"),
    drivers: [d("PCE", "Consumer spending", "yoy", 1), RETAIL_SALES, d("DRCCLACBS", "Credit card delinquency rate", "pct", -1)],
    note: "Hand-picked: Yahoo splits payments and fintech across several categories.",
  },
  {
    id: "capital-markets", name: "Capital markets and exchanges", group: "Financials", yahoo: ["Capital Markets", "Financial Data & Stock Exchanges", "Asset Management"], etf: "IAI", damodaran: "Brokerage & Investment Banking", financial: true,
    core: t("GS MS SCHW BLK BX KKR APO SPGI CME ICE MCO MSCI NDAQ CBOE IBKR ARES RJF LPLA TROW AMP STT BK NTRS CG HOOD COIN FDS EVR HLI JEF"),
    drivers: [d("BAMLH0A0HYM2", "High-yield spread", "pct", -1), d("NFCI", "Financial conditions (higher is tighter)", "level", -1)],
  },
  // Health care
  {
    id: "biotech", name: "Biotech", group: "Health care", yahoo: ["Biotechnology"], etf: "XBI", damodaran: "Drugs (Biotechnology)", matureMargin: 0.25,
    core: t("VRTX REGN GILD AMGN ALNY ARGX BNTX MRNA BIIB INSM UTHR INCY NBIX BMRN EXEL ROIV IONS HALO MDGL NTRA RVMD ASND SMMT CYTK LEGN CRSP ARWR PCVX BBIO KRYS"),
    drivers: [d("DFII10", "10-year real yield", "pct", -1), d("PCU325412325412", "Drug producer prices", "yoy", 1)],
    note: "Many members have no revenue yet, so the totals describe the large profitable names.",
  },
  {
    id: "pharma", name: "Pharmaceuticals", group: "Health care", yahoo: ["Drug Manufacturers—General", "Drug Manufacturers—Specialty & Generic"], etf: "PPH", damodaran: "Drugs (Pharmaceutical)",
    core: t("LLY JNJ ABBV MRK PFE NVO AZN NVS BMY AMGN SNY GSK GILD ZTS TAK TEVA VTRS HLN JAZZ ELAN PRGO CORT RDY"),
    drivers: [d("PCU325412325412", "Drug producer prices", "yoy", 1), d("CES6562000001", "Health care jobs", "yoy", 1)],
  },
  {
    id: "medical-devices", name: "Medical devices", group: "Health care", yahoo: ["Medical Devices", "Medical Instruments & Supplies"], etf: "IHI", damodaran: "Healthcare Products", signals: ["inventory"],
    core: t("ABT ISRG SYK BSX MDT BDX EW DXCM RMD PODD STE ZBH COO WST BAX HOLX ALGN TFX PEN INSP GMED MASI NVST XRAY TNDM"),
    drivers: [d("CES6562000001", "Health care jobs", "yoy", 1), d("CPIMEDSL", "Medical care prices", "yoy", 1)],
  },
  {
    id: "managed-care", name: "Health plans and providers", group: "Health care", yahoo: ["Healthcare Plans", "Medical Care Facilities"], etf: "IHF", damodaran: "Healthcare Support Services",
    core: t("UNH ELV CVS CI HUM CNC MOH HCA THC UHS DVA ENSG EHC CHE OSCR ALHC ACHC SEM"),
    drivers: [d("CPIMEDSL", "Medical care prices", "yoy", 0), d("CES6562000001", "Health care jobs", "yoy", 1)],
  },
  // Consumer
  {
    id: "ecommerce", name: "E-commerce", group: "Consumer", yahoo: ["Internet Retail"], etf: "IBUY", damodaran: "Retail (General)", signals: ["inventory"],
    core: t("AMZN BABA MELI PDD SE JD EBAY CPNG DASH CHWY ETSY W GLBE CVNA RVLV OSTK VIPS JMIA"),
    drivers: [d("ECOMSA", "US online retail sales", "yoy", 1), d("ECOMPCTSA", "Online share of retail sales", "pct", 1), RETAIL_SALES, SENTIMENT],
  },
  {
    id: "retail", name: "Retail stores", group: "Consumer", yahoo: ["Discount Stores", "Home Improvement Retail", "Apparel Retail", "Specialty Retail", "Department Stores", "Grocery Stores"], etf: "XRT", damodaran: "Retail (Special Lines)", signals: ["inventory"],
    core: t("WMT COST HD LOW TJX TGT ROST ORLY AZO DG DLTR KR BBY ULTA TSCO WSM BURL DKS GAP M KSS ACI SFM CASY FIVE BJ ANF AEO URBN SIG"),
    drivers: [RETAIL_SALES, SENTIMENT, d("PSAVERT", "Household saving rate", "pct", 0), d("CPIAUCSL", "Consumer prices", "yoy", -1)],
  },
  {
    id: "restaurants", name: "Restaurants", group: "Consumer", yahoo: ["Restaurants"], etf: "PEJ", basket: true, damodaran: "Restaurant/Dining",
    core: t("MCD SBUX CMG YUM DRI QSR YUMC DPZ TXRH WING CAVA EAT SHAK WEN CAKE ARCO BROS PZZA JACK"),
    drivers: [d("RSFSDP", "Restaurant and bar sales", "yoy", 1), d("CUSR0000SEFV", "Restaurant prices", "yoy", 0), SENTIMENT],
  },
  {
    id: "autos", name: "Autos and EVs", group: "Consumer", yahoo: ["Auto Manufacturers", "Auto Parts"], etf: "CARZ", damodaran: "Auto & Truck", signals: ["inventory"],
    core: t("TSLA TM GM F RACE STLA HMC RIVN LCID LI XPEV NIO APTV BWA LEA ALV MGA QS MBLY GNTX DORM VC MOD GT"),
    drivers: [d("TOTALSA", "US vehicle sales (millions, annual rate)", "level", 1), d("TERMCBAUTO48NS", "New car loan rate", "pct", -1), SENTIMENT],
  },
  {
    id: "homebuilders", name: "Homebuilders", group: "Consumer", yahoo: ["Residential Construction"], etf: "ITB", damodaran: "Homebuilding", signals: ["inventory"],
    core: t("DHI LEN PHM NVR TOL KBH TMHC MTH MHO CCS GRBK TPH SKY CVCO IBP DFH LGIH BZH HOV"),
    drivers: [d("PERMIT", "Building permits", "yoy", 1), d("HOUST", "Housing starts", "yoy", 1), d("MORTGAGE30US", "30-year mortgage rate", "pct", -1), d("MSACSR", "Months of new-home supply", "level", -1), d("HSN1F", "New home sales", "yoy", 1)],
  },
  {
    id: "travel", name: "Travel and leisure", group: "Consumer", yahoo: ["Travel Services", "Lodging", "Resorts & Casinos", "Gambling"], etf: "PEJ", damodaran: "Hotel/Gaming", signals: ["deferred"],
    core: t("BKNG ABNB MAR HLT RCL CCL EXPE LVS FLUT DKNG VIK NCLH H WYNN MGM TCOM IHG CHH WH VAC CZR PENN"),
    drivers: [d("CUSR0000SEHB", "Hotel prices", "yoy", 1), d("AIRRPMTSID11", "Airline passenger miles", "yoy", 1), SENTIMENT],
  },
  {
    id: "airlines", name: "Airlines", group: "Consumer", yahoo: ["Airlines"], etf: "JETS", damodaran: "Air Transport", signals: ["deferred"],
    core: t("DAL UAL LUV AAL ALK RYAAY SKYW CPA JBLU ULCC ALGT VLRS LTM"),
    drivers: [d("AIRRPMTSID11", "Airline passenger miles", "yoy", 1), d("CUSR0000SETG01", "Air fares", "yoy", 1), d("DCOILWTICO", "WTI crude", "yoy", -1)],
  },
  {
    id: "food-beverage", name: "Food and beverages", group: "Consumer", yahoo: ["Packaged Foods", "Beverages—Non-Alcoholic", "Beverages—Brewers", "Beverages—Wineries & Distilleries", "Confectioners", "Farm Products", "Food Distribution"], etf: "PBJ", damodaran: "Food Processing", signals: ["inventory"],
    core: t("KO PEP MDLZ MNST KDP KHC GIS HSY STZ SYY ADM TSN BG HRL MKC USFD CELH CAG SJM CPB TAP POST LW BRBR"),
    drivers: [d("CUSR0000SAF11", "Grocery prices", "yoy", 1), d("WPU02", "Food producer prices", "yoy", -1), RETAIL_SALES],
  },
  // Industrials
  {
    id: "aerospace-defense", name: "Aerospace and defence", group: "Industrials", yahoo: ["Aerospace & Defense"], etf: "ITA", damodaran: "Aerospace/Defense", signals: ["rpo", "inventory"],
    core: t("GE RTX BA LMT NOC GD HON TDG HWM LHX AXON HEI RKLB TXT CW BWXT KTOS HII ESLT WWD LOAR AVAV CR MOG-A HXL SPR DRS KRMN"),
    drivers: [d("ADEFNO", "Defence capital goods orders", "yoy", 1), d("IPG3364T9S", "Aerospace output", "yoy", 1), d("AIRRPMTSID11", "Airline passenger miles", "yoy", 1)],
  },
  {
    id: "machinery", name: "Machinery and equipment", group: "Industrials", yahoo: ["Specialty Industrial Machinery", "Farm & Heavy Construction Machinery"], etf: "XLI", basket: true, damodaran: "Machinery", signals: ["inventory", "rpo"],
    core: t("CAT DE GEV ETN PH ITW EMR CMI PCAR ROK AME IR OTIS DOV XYL IEX NDSN GGG LECO CNH AGCO OSK TEX PNR FLS MIDD"),
    drivers: [CORE_CAPEX, d("INDPRO", "Industrial production", "yoy", 1), d("TLMFGCONS", "Factory construction spending", "yoy", 1)],
  },
  {
    id: "transport", name: "Freight and logistics", group: "Industrials", yahoo: ["Railroads", "Trucking", "Integrated Freight & Logistics"], etf: "IYT", damodaran: "Trucking",
    core: t("UNP UPS CSX NSC FDX CNI CP ODFL JBHT XPO EXPD CHRW LSTR KNX SAIA SNDR WERN RXO GXO HUBG ARCB"),
    drivers: [d("TSIFRGHT", "US freight shipments", "yoy", 1), d("PCU484121484121", "Truckload prices", "yoy", 1), d("INDPRO", "Industrial production", "yoy", 1)],
  },
  {
    id: "construction", name: "Engineering and construction", group: "Industrials", yahoo: ["Engineering & Construction", "Building Products & Equipment", "Building Materials"], etf: "PAVE", damodaran: "Engineering/Construction", signals: ["rpo"],
    core: t("PWR TT JCI CRH CARR EME FIX VMC MLM LII ACM J MTZ BLDR MAS STRL DY APG KBR FLR AOS CSL OC TREX AWI PRIM GVA"),
    drivers: [d("TTLCONS", "US construction spending", "yoy", 1), d("TLMFGCONS", "Factory construction spending", "yoy", 1), d("USCONS", "Construction jobs", "yoy", 1)],
  },
  // Energy
  {
    id: "oil-gas", name: "Oil and gas producers", group: "Energy", yahoo: ["Oil & Gas E&P", "Oil & Gas Integrated"], etf: "XOP", damodaran: "Oil/Gas (Production and Exploration)",
    core: t("XOM CVX SHEL TTE BP COP EOG OXY FANG EQT DVN CTRA EXE CNQ SU EQNR APA OVV PR AR RRC VNOM MTDR CHRD MUR SM CIVI NOG"),
    drivers: [d("DCOILWTICO", "WTI crude", "yoy", 1), d("DHHNGSP", "Natural gas (Henry Hub)", "yoy", 1), d("IPMINE", "Oil, gas and mining output", "yoy", 0)],
  },
  {
    id: "oil-services", name: "Oilfield services", group: "Energy", yahoo: ["Oil & Gas Equipment & Services", "Oil & Gas Drilling"], etf: "OIH", damodaran: "Oilfield Svcs/Equip.", signals: ["inventory", "rpo"],
    core: t("SLB BKR HAL FTI NOV WFRD TS RIG NE VAL OII WHD LBRT HP AROC KGS TDW PTEN"),
    drivers: [d("DCOILWTICO", "WTI crude", "yoy", 1), d("IPMINE", "Oil, gas and mining output", "yoy", 1)],
  },
  {
    id: "midstream", name: "Pipelines", group: "Energy", yahoo: ["Oil & Gas Midstream"], etf: "MLPX", damodaran: "Oil/Gas Distribution",
    core: t("ENB EPD WMB ET KMI TRP MPLX OKE LNG TRGP PBA PAA WES CQP DTM AM HESM KNTK FRO"),
    drivers: [d("DHHNGSP", "Natural gas (Henry Hub)", "yoy", 1), Y10],
  },
  {
    id: "nuclear", name: "Uranium and nuclear", group: "Energy", yahoo: [], etf: "URA", damodaran: "Power", signals: ["rpo"],
    core: t("CEG VST CCJ BWXT LEU OKLO SMR UEC NXE DNN UUUU NNE TLN GEV URG EU LTBR"),
    drivers: [d("IPUTIL", "US utility output", "yoy", 1), d("APU000072610", "US electricity price", "yoy", 1)],
    note: "Hand-picked across miners, enrichment, reactors and nuclear operators.",
  },
  {
    id: "solar", name: "Solar", group: "Energy", yahoo: ["Solar"], etf: "TAN", damodaran: "Green & Renewable Energy", signals: ["inventory"],
    core: t("FSLR NXT ENPH RUN SEDG ARRY SHLS CSIQ JKS DQ FLNC TE"),
    drivers: [Y10, d("APU000072610", "US electricity price", "yoy", 1)],
  },
  // Materials, utilities, real estate
  {
    id: "gold-miners", name: "Gold miners", group: "Materials", yahoo: ["Gold", "Silver", "Other Precious Metals & Mining"], etf: "GDX", damodaran: "Precious Metals",
    core: t("NEM AEM B WPM FNV GFI AU KGC RGLD PAAS AGI HL CDE IAG EGO OR BTG HMY SBSW SSRM NGD"),
    drivers: [d("DFII10", "10-year real yield", "pct", -1), d("DTWEXBGS", "Broad dollar index", "yoy", -1), d("CPIAUCSL", "Consumer prices", "yoy", 1)],
  },
  {
    id: "metals", name: "Copper, steel and metals", group: "Materials", yahoo: ["Copper", "Steel", "Aluminum", "Other Industrial Metals & Mining"], etf: "XME", damodaran: "Metals & Mining", signals: ["inventory"],
    core: t("BHP RIO SCCO FCX VALE NUE STLD AA TECK MT RS PKX MP CLF CMC HBM ERO CENX KALU TMQ"),
    drivers: [d("PCOPPUSDM", "Copper price", "yoy", 1), d("WPU101", "Steel producer prices", "yoy", 1), d("INDPRO", "Industrial production", "yoy", 1)],
  },
  {
    id: "chemicals", name: "Chemicals", group: "Materials", yahoo: ["Chemicals", "Specialty Chemicals", "Agricultural Inputs"], etf: "XLB", basket: true, damodaran: "Chemical (Specialty)", signals: ["inventory"],
    core: t("LIN SHW ECL APD PPG CTVA NTR DD DOW LYB IFF CF RPM ALB MOS EMN CE AXTA HUN OLN WLK SQM BCPC CBT"),
    drivers: [d("WPU06", "Chemical producer prices", "yoy", 1), d("IPG325S", "Chemical output", "yoy", 1), d("DHHNGSP", "Natural gas (Henry Hub)", "yoy", -1)],
  },
  {
    id: "utilities", name: "Utilities", group: "Utilities", yahoo: ["Utilities—Regulated Electric", "Utilities—Regulated Gas", "Utilities—Diversified", "Utilities—Independent Power Producers", "Utilities—Regulated Water", "Utilities—Renewable"], etf: "XLU", damodaran: "Utility (General)",
    core: t("NEE SO DUK CEG AEP SRE D VST EXC XEL PEG ED ETR WEC PCG EIX DTE AEE PPL FE ES CMS CNP AWK NRG ATO TLN"),
    drivers: [d("IPUTIL", "US utility output", "yoy", 1), d("APU000072610", "US electricity price", "yoy", 1), Y10],
  },
  {
    id: "reits", name: "Real estate (REITs)", group: "Real estate", financial: true, yahoo: ["REIT—Specialty", "REIT—Industrial", "REIT—Retail", "REIT—Residential", "REIT—Healthcare Facilities", "REIT—Office", "REIT—Diversified", "REIT—Hotel & Motel"], etf: "XLRE", damodaran: "R.E.I.T.",
    core: t("PLD WELL AMT EQIX SPG DLR PSA O CCI VTR EXR VICI AVB EQR IRM SBAC WY INVH ESS MAA ARE KIM SUI UDR DOC HST REG BXP CPT"),
    drivers: [Y10, d("MORTGAGE30US", "30-year mortgage rate", "pct", -1), d("CUSR0000SEHA", "Rents", "yoy", 1)],
  },
];

/** Every Yahoo industry, so any of them can be opened even without a hand-written entry above. */
const YAHOO_SECTORS: Record<string, { etf: string; list: string }> = {
  Technology: { etf: "XLK", list: "Communication Equipment|Computer Hardware|Consumer Electronics|Electronic Components|Electronics & Computer Distribution|Information Technology Services|Scientific & Technical Instruments|Semiconductor Equipment & Materials|Semiconductors|Software—Application|Software—Infrastructure|Solar" },
  Communication: { etf: "XLC", list: "Advertising Agencies|Broadcasting|Electronic Gaming & Multimedia|Entertainment|Internet Content & Information|Publishing|Telecom Services" },
  Financials: { etf: "XLF", list: "Asset Management|Banks—Diversified|Banks—Regional|Capital Markets|Credit Services|Financial Conglomerates|Financial Data & Stock Exchanges|Insurance Brokers|Insurance—Diversified|Insurance—Life|Insurance—Property & Casualty|Insurance—Reinsurance|Insurance—Specialty|Mortgage Finance" },
  "Health care": { etf: "XLV", list: "Biotechnology|Diagnostics & Research|Drug Manufacturers—General|Drug Manufacturers—Specialty & Generic|Health Information Services|Healthcare Plans|Medical Care Facilities|Medical Devices|Medical Distribution|Medical Instruments & Supplies|Pharmaceutical Retailers" },
  Consumer: { etf: "XLY", list: "Apparel Manufacturing|Apparel Retail|Auto & Truck Dealerships|Auto Manufacturers|Auto Parts|Department Stores|Footwear & Accessories|Furnishings, Fixtures & Appliances|Gambling|Home Improvement Retail|Internet Retail|Leisure|Lodging|Luxury Goods|Packaging & Containers|Personal Services|Recreational Vehicles|Residential Construction|Resorts & Casinos|Restaurants|Specialty Retail|Travel Services" },
  Staples: { etf: "XLP", list: "Beverages—Brewers|Beverages—Non-Alcoholic|Beverages—Wineries & Distilleries|Confectioners|Discount Stores|Education & Training Services|Farm Products|Food Distribution|Grocery Stores|Household & Personal Products|Packaged Foods|Tobacco" },
  Industrials: { etf: "XLI", list: "Aerospace & Defense|Airlines|Airports & Air Services|Building Products & Equipment|Business Equipment & Supplies|Conglomerates|Consulting Services|Electrical Equipment & Parts|Engineering & Construction|Farm & Heavy Construction Machinery|Industrial Distribution|Integrated Freight & Logistics|Marine Shipping|Metal Fabrication|Pollution & Treatment Controls|Railroads|Rental & Leasing Services|Security & Protection Services|Specialty Business Services|Specialty Industrial Machinery|Staffing & Employment Services|Tools & Accessories|Trucking|Waste Management" },
  Energy: { etf: "XLE", list: "Oil & Gas Drilling|Oil & Gas E&P|Oil & Gas Equipment & Services|Oil & Gas Integrated|Oil & Gas Midstream|Oil & Gas Refining & Marketing|Thermal Coal|Uranium" },
  Materials: { etf: "XLB", list: "Agricultural Inputs|Aluminum|Building Materials|Chemicals|Coking Coal|Copper|Gold|Lumber & Wood Production|Other Industrial Metals & Mining|Other Precious Metals & Mining|Paper & Paper Products|Silver|Specialty Chemicals|Steel" },
  Utilities: { etf: "XLU", list: "Utilities—Diversified|Utilities—Independent Power Producers|Utilities—Regulated Electric|Utilities—Regulated Gas|Utilities—Regulated Water|Utilities—Renewable" },
  "Real estate": { etf: "XLRE", list: "REIT—Diversified|REIT—Healthcare Facilities|REIT—Hotel & Motel|REIT—Industrial|REIT—Mortgage|REIT—Office|REIT—Residential|REIT—Retail|REIT—Specialty|Real Estate Services|Real Estate—Development|Real Estate—Diversified" },
};

const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const YAHOO_INDUSTRIES: IndustryDef[] = Object.entries(YAHOO_SECTORS).flatMap(([group, { etf, list }]) =>
  list.split("|").map((name) => ({
    id: `y-${slug(name)}`,
    name: name.replace("—", ": "),
    group,
    yahoo: [name],
    core: [],
    etf,
    damodaran: "Total Market (without financials)",
    financial: group === "Financials" || group === "Real estate",
    drivers: [Y10, d("PCE", "Consumer spending", "yoy", 1), d("INDPRO", "Industrial production", "yoy", 1)],
  })),
);

const TICKER = /^[A-Z0-9][A-Z0-9.\-]{0,9}$/;
export const MAX_BASKET = 60;
export const parseSymbols = (raw: string | null | undefined) =>
  [...new Set((raw ?? "").toUpperCase().split(/[\s,;]+/).map((s) => s.replace(".", "-")).filter((s) => TICKER.test(s)))].slice(0, MAX_BASKET);

export function customIndustry(symbols: string[], name = "Your list"): IndustryDef {
  return { id: "custom", name, group: "Custom", yahoo: [], core: symbols, etf: "SPY", damodaran: "Total Market (without financials)", drivers: [Y10, d("PCE", "Consumer spending", "yoy", 1), d("INDPRO", "Industrial production", "yoy", 1)] };
}

export function findIndustry(id: string, symbols?: string | null, name?: string | null): IndustryDef | null {
  if (id === "custom") {
    const list = parseSymbols(symbols);
    return list.length ? customIndustry(list, name?.slice(0, 60) || undefined) : null;
  }
  return INDUSTRIES.find((i) => i.id === id) ?? YAHOO_INDUSTRIES.find((i) => i.id === id) ?? null;
}

/** The dashboard for a company, from the industry name Yahoo gives it ("Software - Application" or with a dash). */
export function industryForYahoo(name?: string | null): IndustryDef | null {
  if (!name) return null;
  const k = slug(name);
  return INDUSTRIES.find((i) => i.yahoo.some((y) => slug(y) === k)) ?? YAHOO_INDUSTRIES.find((i) => i.yahoo.some((y) => slug(y) === k)) ?? null;
}

/** Damodaran, cost of capital by US industry, January 2026 (pages.stern.nyu.edu/~adamodar, wacc.html). */
export const COST_OF_CAPITAL: Record<string, number> = {
  "Aerospace/Defense": 0.076, "Air Transport": 0.0672, "Auto & Truck": 0.0938, "Banks (Regional)": 0.0498, "Brokerage & Investment Banking": 0.0608,
  "Chemical (Specialty)": 0.0725, "Computer Services": 0.0783, "Computers/Peripherals": 0.0971, "Drugs (Biotechnology)": 0.0849, "Drugs (Pharmaceutical)": 0.0785,
  "Engineering/Construction": 0.0869, Entertainment: 0.0713, "Food Processing": 0.0579, "Green & Renewable Energy": 0.0604, "Healthcare Products": 0.0754,
  "Healthcare Support Services": 0.0683, Homebuilding: 0.0727, "Hotel/Gaming": 0.0736, "Information Services": 0.07, "Insurance (Prop/Cas.)": 0.0578,
  Machinery: 0.077, "Metals & Mining": 0.082, "Oil/Gas (Production and Exploration)": 0.0625, "Oil/Gas Distribution": 0.0578, "Oilfield Svcs/Equip.": 0.0704,
  Power: 0.0501, "Precious Metals": 0.0747, "R.E.I.T.": 0.0532, "Restaurant/Dining": 0.0716, "Retail (General)": 0.0727, "Retail (Special Lines)": 0.0801,
  Semiconductor: 0.1055, "Software (Entertainment)": 0.0844, "Software (System & Application)": 0.0934, "Telecom. Services": 0.0539, Trucking: 0.0752,
  "Utility (General)": 0.0436, "Total Market (without financials)": 0.0772,
};
/** Cost of equity from the same table, for groups valued on equity. */
export const COST_OF_EQUITY: Record<string, number> = { "Banks (Regional)": 0.0573, "Brokerage & Investment Banking": 0.0917, "Insurance (Prop/Cas.)": 0.0611, "R.E.I.T.": 0.0681, "Total Market (without financials)": 0.0837 };
export const waccFor = (i: IndustryDef) => COST_OF_CAPITAL[i.damodaran] ?? 0.0772;
