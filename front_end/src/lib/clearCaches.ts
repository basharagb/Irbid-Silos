import { abortAllRequests } from './http';
import { storage } from './storage';
import { silos } from '@/store/silos';
import { scanEngine } from '@/store/scan';
import { scheduleTicker } from '@/store/schedules';
import { syncTicker } from '@/store/mainSync';
import { alertsFeed, envFeed } from '@/store/polled';

/**
 * Set by clearAllCaches(), read once by the next startServices(): after a clear the app starts
 * with every silo "awaiting reading" (wheat) instead of loading all of them at once, so each silo
 * only gets a color when a run or a click reads its latest value from the API.
 * sessionStorage survives the navigation to /login in the same tab and is gone when the tab closes.
 */
const FRESH_START_KEY = 'irbid-silos:fresh-start';

export function consumeFreshStart(): boolean {
  try {
    const set = sessionStorage.getItem(FRESH_START_KEY) !== null;
    sessionStorage.removeItem(FRESH_START_KEY);
    return set;
  } catch {
    return false;
  }
}

/**
 * Soft refresh: forget every reading in memory and load all silos again from the API.
 * Settings, schedules and the login are kept.
 */
export async function reloadReadingsFromApi() {
  silos.clear();
  alertsFeed.clear();
  envFeed.clear();
  await Promise.all([silos.hydrate(), alertsFeed.refresh(), envFeed.refresh()]);
}

/**
 * Full clear. Order matters so nothing can write data back afterwards:
 *  1. block storage writes, stop every timer and run, cancel in-flight requests
 *  2. drop all in-memory data
 *  3. wipe localStorage, sessionStorage, Cache Storage, service workers, IndexedDB
 *  4. mark a fresh start, so silos stay wheat after signing in until they are read again
 *  5. hard-navigate to the login page with a fresh URL (no bfcache, no stale bundle)
 */
export async function clearAllCaches(): Promise<void> {
  storage.lock();
  scanEngine.dispose();
  scheduleTicker.stop();
  syncTicker.stop();
  alertsFeed.stop();
  envFeed.stop();
  abortAllRequests();

  silos.clear();
  alertsFeed.clear();
  envFeed.clear();

  // The chosen light/dark theme is a display choice, not cached data: keep it.
  let theme: string | null = null;
  try {
    theme = localStorage.getItem('irbid-silos:theme');
    localStorage.clear();
    sessionStorage.clear();
    if (theme !== null) localStorage.setItem('irbid-silos:theme', theme);
  } catch {
    /* ignore */
  }
  try {
    if ('caches' in window) await Promise.all((await caches.keys()).map(k => caches.delete(k)));
  } catch {
    /* ignore */
  }
  try {
    if ('serviceWorker' in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister()));
  } catch {
    /* ignore */
  }
  try {
    if ('indexedDB' in window && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs.map(
          db =>
            new Promise<void>(resolve => {
              if (!db.name) return resolve();
              const req = indexedDB.deleteDatabase(db.name);
              req.onsuccess = req.onerror = req.onblocked = () => resolve();
            }),
        ),
      );
    }
  } catch {
    /* ignore */
  }

  try {
    sessionStorage.setItem(FRESH_START_KEY, String(Date.now()));
  } catch {
    /* storage disabled: the next start loads every silo instead */
  }

  window.location.replace(`${import.meta.env.BASE_URL}login?fresh=${Date.now()}`);
}
