import { useSyncExternalStore } from 'react';
import { ALL_SILOS } from '@/config/layout';
import { fetchLatestBatch, fetchLatestReading, type SiloReading } from '@/services/readings';
import type { SiloStatus } from '@/lib/status';
import { createStore, useStore } from './createStore';

// In-memory store of the latest API reading of every silo.
// Nothing here is ever written to disk: a reload or a cache clear starts from the API again.

export interface SiloEntry {
  reading: SiloReading | null;
  loading: boolean;
  /** Increments every time a new reading arrives (drives the "updated" animation). */
  updates: number;
}

const EMPTY: SiloEntry = { reading: null, loading: false, updates: 0 };
const entries = new Map<number, SiloEntry>();
const listeners = new Set<() => void>();
let version = 0;
/** Bumped by clear(): answers to requests started before the clear are dropped. */
let generation = 0;

const emit = () => {
  version++;
  listeners.forEach(l => l());
};

const patch = (n: number, p: Partial<SiloEntry>) => {
  entries.set(n, { ...(entries.get(n) ?? EMPTY), ...p });
  emit();
};

export interface HydrationState {
  running: boolean;
  done: number;
  total: number;
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
}

export const hydration = createStore<HydrationState>({ running: false, done: 0, total: ALL_SILOS.length, startedAt: null, finishedAt: null, error: null });

export const silos = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  version: () => version,
  entry: (n: number): SiloEntry => entries.get(n) ?? EMPTY,
  reading: (n: number): SiloReading | null => entries.get(n)?.reading ?? null,

  /** Fetch one silo from the API and store the answer. Returns null if a clear happened meanwhile. */
  async refresh(n: number, retries = 3, delayMs = 1000): Promise<SiloReading | null> {
    const gen = generation;
    patch(n, { loading: true });
    const reading = await fetchLatestReading(n, retries, delayMs);
    if (gen !== generation) return null;
    const prev = entries.get(n) ?? EMPTY;
    patch(n, { reading, loading: false, updates: prev.updates + 1 });
    return reading;
  },

  /**
   * Load the latest reading of every silo from the API: one batched request first,
   * then one request per silo for anything the batch did not return.
   */
  async hydrate(): Promise<void> {
    if (hydration.get().running) return;
    const gen = generation;
    hydration.replace({ running: true, done: 0, total: ALL_SILOS.length, startedAt: Date.now(), finishedAt: null, error: null });
    const got = new Set<number>();
    try {
      const batch = await fetchLatestBatch(ALL_SILOS);
      if (gen !== generation) return;
      batch.forEach((reading, n) => {
        const prev = entries.get(n) ?? EMPTY;
        entries.set(n, { reading, loading: false, updates: prev.updates + 1 });
        got.add(n);
      });
      emit();
      hydration.set({ done: got.size });
    } catch {
      /* batch not supported or failed → per-silo requests below */
    }

    const missing = ALL_SILOS.filter(n => !got.has(n));
    let cursor = 0;
    let failures = 0;
    const worker = async () => {
      while (cursor < missing.length) {
        const n = missing[cursor++];
        const reading = await silos.refresh(n, 2, 600);
        if (gen !== generation) return;
        if (reading?.source === 'unreachable') failures++;
        hydration.set(s => ({ done: s.done + 1 }));
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    if (gen !== generation) return;
    hydration.set({
      running: false,
      finishedAt: Date.now(),
      error: failures === missing.length && missing.length > 0 ? 'The API did not answer. Check the connection to the server.' : null,
    });
  },

  /** Forget every reading (memory only — nothing else holds them). */
  clear() {
    generation++;
    entries.clear();
    hydration.replace({ running: false, done: 0, total: ALL_SILOS.length, startedAt: null, finishedAt: null, error: null });
    emit();
  },
};

export function useSilo(n: number): SiloEntry {
  return useSyncExternalStore(silos.subscribe, () => silos.entry(n));
}

export const useHydration = <S,>(selector: (s: HydrationState) => S) => useStore(hydration, selector);

export const statusOf = (entry: SiloEntry): SiloStatus => entry.reading?.status ?? 'pending';

// Status counts, recomputed only when the store changes.
type Counts = Record<SiloStatus, number>;
let countsCache: { version: number; counts: Counts } = { version: -1, counts: { normal: 0, warning: 0, critical: 0, disconnected: 0, pending: 0 } };
const getCounts = () => {
  if (countsCache.version !== version) {
    const counts: Counts = { normal: 0, warning: 0, critical: 0, disconnected: 0, pending: 0 };
    ALL_SILOS.forEach(n => counts[statusOf(silos.entry(n))]++);
    countsCache = { version, counts };
  }
  return countsCache.counts;
};
export const useSiloCounts = () => useSyncExternalStore(silos.subscribe, getCounts);
