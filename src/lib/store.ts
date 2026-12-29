"use client";
import { create } from "zustand";
import { defaultScenarios, restoreScenarios } from "@/lib/dcf/analysis";
import { deriveAssumptions } from "@/lib/dcf/defaults";
import { dataBase, restoreAssumptions, type DataKey } from "@/lib/restore";
import type { Approach, Assumptions, CompanyData, JournalEntry, Scenario, ScenarioShifts, Story } from "@/lib/dcf/types";
import type { TabId } from "@/lib/learn";

export interface SavedModel {
  ticker: string;
  name: string;
  assumptions: Assumptions;
  scenarios: Scenario[];
  price: number | null;
  notes: string;
  savedAt: string;
  /** The data values (shares, cash, debt…) the model was built on, to tell your own entries from data. */
  base?: Partial<Pick<Assumptions, DataKey>>;
  story?: Story;
  journal?: JournalEntry[];
}

export const EMPTY_STORY: Story = { moat: [], forces: {} };

interface ModelState {
  company: CompanyData | null;
  assumptions: Assumptions | null;
  defaults: Assumptions | null;
  scenarios: Scenario[];
  price: number | null;
  /** True once you type a price: live updates then leave it alone until you go back to market. */
  priceManual: boolean;
  notes: string;
  story: Story;
  journal: JournalEntry[];
  setStory: (patch: Partial<Story>) => void;
  addJournal: (e: JournalEntry) => void;
  removeJournal: (id: string) => void;
  /** Load fresh company data. With `refresh`, a price you typed is kept. */
  load: (c: CompanyData, opts?: { refresh?: boolean }) => void;
  set: (patch: Partial<Assumptions>) => void;
  setApproach: (approach: Approach) => void;
  setScenario: (id: Scenario["id"], patch: Partial<Scenario>) => void;
  setShift: (id: Scenario["id"], key: keyof ScenarioShifts, value: number) => void;
  setPrice: (p: number | null) => void;
  setLivePrice: (p: number) => void;
  backToMarketPrice: (p: number | null) => void;
  setNotes: (n: string) => void;
  reset: () => void;
}

const KEY = (t: string) => `dcf:model:${t.toUpperCase()}`;

export function listSavedModels(): SavedModel[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("dcf:model:"))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as SavedModel)
      .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  } catch {
    return [];
  }
}

/** The model you saved for a ticker in this browser, if any. */
export function loadSavedModel(ticker: string): SavedModel | null {
  try {
    const raw = localStorage.getItem(KEY(ticker));
    return raw ? (JSON.parse(raw) as SavedModel) : null;
  } catch {
    return null;
  }
}

function persist(s: ModelState) {
  if (!s.company || !s.assumptions || !s.defaults) return;
  try {
    const m: SavedModel = {
      ticker: s.company.ticker,
      name: s.company.name,
      assumptions: s.assumptions,
      scenarios: s.scenarios,
      price: s.price,
      notes: s.notes,
      savedAt: new Date().toISOString(),
      base: dataBase(s.defaults),
      story: s.story,
      journal: s.journal,
    };
    localStorage.setItem(KEY(s.company.ticker), JSON.stringify(m));
  } catch {
    /* storage unavailable: the model still works for this session */
  }
}

export const useModel = create<ModelState>((set, get) => ({
  company: null,
  assumptions: null,
  defaults: null,
  scenarios: [],
  price: null,
  priceManual: false,
  notes: "",
  story: EMPTY_STORY,
  journal: [],
  setStory: (patch) => {
    set({ story: { ...get().story, ...patch } });
    persist(get());
  },
  addJournal: (e) => {
    set({ journal: [e, ...get().journal] });
    persist(get());
  },
  removeJournal: (id) => {
    set({ journal: get().journal.filter((x) => x.id !== id) });
    persist(get());
  },
  load: (c, opts) => {
    let saved: SavedModel | null = null;
    try {
      const raw = localStorage.getItem(KEY(c.ticker));
      saved = raw ? (JSON.parse(raw) as SavedModel) : null;
    } catch {}
    // Your judgment calls and own entries come from the save; shares, cash, debt and other
    // data come from the latest filings and quotes.
    const { defaults, assumptions } = restoreAssumptions(c, saved);
    const keepPrice = opts?.refresh && get().priceManual;
    set({
      company: c,
      defaults,
      assumptions,
      scenarios: restoreScenarios(saved?.scenarios, defaults.uncertainty),
      // A live price always wins over a stale saved one, unless you typed your own.
      price: keepPrice ? get().price : (c.price ?? saved?.price ?? null),
      priceManual: !!keepPrice,
      notes: saved?.notes ?? "",
      story: { ...EMPTY_STORY, ...saved?.story },
      journal: saved?.journal ?? [],
    });
    // Rewrite the save on its new data basis so later loads tell your entries from data.
    if (saved) persist(get());
  },
  set: (patch) => {
    const a = get().assumptions;
    if (!a) return;
    set({ assumptions: { ...a, ...patch } });
    persist(get());
  },
  setApproach: (approach) => {
    const { company, assumptions: a } = get();
    if (!company || !a || a.approach === approach) return;
    // Margins, reinvestment and terminal inputs mean different things in each approach, so
    // take fresh defaults for those and keep everything else the user has set.
    const d = deriveAssumptions(company, approach);
    set({
      defaults: d,
      assumptions: {
        ...a,
        approach,
        currentMargin: d.currentMargin,
        targetMargin: d.targetMargin,
        salesToCapital: d.salesToCapital,
        terminalRoic: d.terminalRoic,
        exitMultiple: d.exitMultiple,
        uncertainty: d.uncertainty,
        waccOverride: null,
      },
    });
    persist(get());
  },
  setScenario: (id, patch) => {
    set({ scenarios: get().scenarios.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    persist(get());
  },
  setShift: (id, key, value) => {
    set({
      scenarios: get().scenarios.map((s) => (s.id === id ? { ...s, shifts: { ...s.shifts, [key]: value } } : s)),
    });
    persist(get());
  },
  setPrice: (p) => {
    set({ price: p, priceManual: true });
    persist(get());
  },
  setLivePrice: (p) => {
    // Not persisted: it changes every few seconds and a reload fetches it again.
    if (!get().priceManual && get().price !== p) set({ price: p });
  },
  backToMarketPrice: (p) => {
    set({ price: p ?? get().company?.price ?? null, priceManual: false });
    persist(get());
  },
  setNotes: (n) => {
    set({ notes: n });
    persist(get());
  },
  reset: () => {
    const { company } = get();
    if (!company) return;
    try {
      localStorage.removeItem(KEY(company.ticker));
    } catch {}
    const defaults = deriveAssumptions(company);
    set({
      defaults,
      assumptions: defaults,
      scenarios: defaultScenarios(defaults.uncertainty),
      price: company.price,
      priceManual: false,
      notes: "",
    });
    // Your qualitative view and journal are not assumptions: keep them.
    if (get().story.moat.length || get().journal.length || Object.keys(get().story).length > 2) persist(get());
  },
}));


/** UI state shared by the workbench and the guided tour. */
export const useUi = create<{
  tab: TabId;
  setTab: (t: TabId) => void;
  tourOpen: boolean;
  /** "full": the analyst's workflow. "new": a walkthrough of the latest additions. */
  tourKind: "full" | "new";
  setTourOpen: (o: boolean, kind?: "full" | "new") => void;
}>((set) => ({
  tab: "model",
  setTab: (tab) => set({ tab }),
  tourOpen: false,
  tourKind: "full",
  setTourOpen: (tourOpen, kind) => set(kind ? { tourOpen, tourKind: kind } : { tourOpen }),
}));
