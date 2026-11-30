import { useEffect } from 'react';
import { TIMING } from '@/config/api';
import { errorMessage } from '@/lib/http';
import { fetchActiveAlerts, type SiloAlert } from '@/services/alerts';
import { fetchEnvTemps, type EnvTemps } from '@/services/environment';
import { createStore, useStore, type Store } from './createStore';

// Data that is polled from the API while at least one screen shows it.

export interface Polled<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  updatedAt: number | null;
}

function createPolled<T>(load: () => Promise<T>, intervalMs: number) {
  const store: Store<Polled<T>> = createStore<Polled<T>>({ data: null, loading: false, error: null, updatedAt: null });
  let users = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let generation = 0;

  const refresh = async () => {
    const gen = generation;
    store.set({ loading: true });
    try {
      const data = await load();
      if (gen === generation) store.set({ data, loading: false, error: null, updatedAt: Date.now() });
    } catch (err) {
      if (gen === generation) store.set({ loading: false, error: errorMessage(err) });
    }
  };

  return {
    store,
    refresh,
    acquire() {
      users++;
      if (users === 1) {
        void refresh();
        timer = setInterval(refresh, intervalMs);
      }
      return () => {
        users--;
        if (users === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    clear() {
      generation++;
      store.replace({ data: null, loading: false, error: null, updatedAt: null });
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}

export const alertsFeed = createPolled<SiloAlert[]>(fetchActiveAlerts, TIMING.pollMs);
export const envFeed = createPolled<EnvTemps>(fetchEnvTemps, TIMING.pollMs);

function usePolled<T, S>(feed: ReturnType<typeof createPolled<T>>, selector: (p: Polled<T>) => S): S {
  useEffect(() => feed.acquire(), [feed]);
  return useStore(feed.store, selector);
}

export const useAlerts = () => usePolled(alertsFeed, p => p);
export const useEnv = () => usePolled(envFeed, p => p);
