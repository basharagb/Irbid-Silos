// The only persistent storage the app uses. It holds settings and session state
// (login, theme, schedules, the position of a paused automatic run) — never
// sensor readings. Readings live in memory and always come from the API.

const PREFIX = 'irbid-silos:';
let locked = false;

export type StorageKey = 'auth' | 'theme' | 'schedules' | 'sync' | 'sync-history' | 'scan' | 'prefs';

export const storage = {
  get<T>(key: StorageKey, fallback: T): T {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set(key: StorageKey, value: unknown): void {
    if (locked) return; // a cache clear is in progress: nothing may be written back
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* storage full or disabled: settings just won't persist */
    }
  },
  remove(key: StorageKey): void {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  },
  /** Block every later write until the page reloads. */
  lock(): void {
    locked = true;
  },
  isLocked: () => locked,
};
