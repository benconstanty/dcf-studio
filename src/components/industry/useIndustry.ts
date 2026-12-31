"use client";
import { useEffect, useState } from "react";

export interface Loaded<T> {
  data: T | null;
  error: string;
  loading: boolean;
}

const cache = new Map<string, { at: number; data: unknown }>();
const KEEP = 30 * 60_000;

/** GET with a per-session cache and one retry: a cold start can time out and then succeed from the server's cache. */
export function useApi<T>(url: string | null): Loaded<T> {
  const [s, set] = useState<{ url: string | null } & Loaded<T>>({ url: null, data: null, error: "", loading: true });
  useEffect(() => {
    if (!url) return;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < KEEP) {
      set({ url, data: hit.data as T, error: "", loading: false });
      return;
    }
    let off = false;
    set({ url, data: null, error: "", loading: true });
    const once = async () => {
      const r = await fetch(url);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw new Error((j as { error?: string } | null)?.error ?? `The server returned ${r.status}`);
      return j as T;
    };
    (async () => {
      try {
        const data = await once().catch(async () => {
          await new Promise((r) => setTimeout(r, 2500));
          return once();
        });
        cache.set(url, { at: Date.now(), data });
        if (!off) set({ url, data, error: "", loading: false });
      } catch (e) {
        if (!off) set({ url, data: null, error: e instanceof Error ? e.message : "Lookup failed", loading: false });
      }
    })();
    return () => {
      off = true;
    };
  }, [url]);
  // Never show the last industry's numbers under a new title.
  return s.url === url ? s : { data: null, error: "", loading: true };
}
