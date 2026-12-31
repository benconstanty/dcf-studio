"use client";
import { useSyncExternalStore } from "react";
import type { SavedInsight } from "@/lib/industry/claude";

/** Groups the user built and insights they saved, kept in this browser. */
export interface Basket {
  name: string;
  symbols: string;
}
const EVENT = "dcf:industry-store";
const memo = new Map<string, { raw: string | null; val: unknown[] }>();
const NONE: never[] = [];

function read<T>(key: string): T[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return NONE;
  }
  const hit = memo.get(key);
  if (hit && hit.raw === raw) return hit.val as T[];
  let val: T[] = NONE;
  try {
    const j = raw ? JSON.parse(raw) : [];
    if (Array.isArray(j)) val = j;
  } catch {
    /* unreadable: treat as empty */
  }
  memo.set(key, { raw, val });
  return val;
}
/** False when the browser refused to store it. */
function write<T>(key: string, val: T[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(EVENT));
  return true;
}
const subscribe = (f: () => void) => {
  window.addEventListener(EVENT, f);
  window.addEventListener("storage", f);
  return () => {
    window.removeEventListener(EVENT, f);
    window.removeEventListener("storage", f);
  };
};
const useStored = <T,>(key: string): T[] => useSyncExternalStore(subscribe, () => read<T>(key), () => NONE);

const BASKETS = "dcf:industry-groups";
export const useSavedBaskets = () => useStored<Basket>(BASKETS);
export const saveBasket = (b: Basket) => write(BASKETS, [b, ...read<Basket>(BASKETS).filter((x) => x.symbols !== b.symbols && x.name !== b.name)].slice(0, 20));
export const removeBasket = (symbols: string) => write(BASKETS, read<Basket>(BASKETS).filter((x) => x.symbols !== symbols));

const insightKey = (industry: string) => `dcf:industry-insights:${industry}`;
export const useSavedInsights = (industry: string) => useStored<SavedInsight>(insightKey(industry));
export const addInsights = (industry: string, xs: SavedInsight[]) => write(insightKey(industry), [...xs, ...read<SavedInsight>(insightKey(industry))].slice(0, 60));
export const removeInsight = (industry: string, id: string) => write(insightKey(industry), read<SavedInsight>(insightKey(industry)).filter((x) => x.id !== id));
