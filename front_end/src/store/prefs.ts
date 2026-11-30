import { createStore, useStore } from '@/store/createStore';
import { storage } from '@/lib/storage';

// Display preferences (this browser only). Changes apply at once and are saved.
export type TempUnit = 'C' | 'F';
export type TimeFormat = '24h' | '12h';
export type FontSize = 'small' | 'medium' | 'large';

export const ACCENTS = {
  teal: { label: 'Teal', rgb: '45 212 191' },
  wheat: { label: 'Wheat', rgb: '214 176 96' },
  blue: { label: 'Blue', rgb: '96 165 250' },
  violet: { label: 'Violet', rgb: '167 139 250' },
  green: { label: 'Green', rgb: '74 222 128' },
} as const;
export type Accent = keyof typeof ACCENTS;

export interface Prefs {
  tempUnit: TempUnit;
  timeFormat: TimeFormat;
  fontSize: FontSize;
  accent: Accent;
  compact: boolean;
  showTimestamps: boolean;
  reduceMotion: boolean;
  alertSound: boolean;
  desktopNotifications: boolean;
  /** Start the automatic run (every silo in order) as soon as the user is signed in. */
  autoStartRun: boolean;
  /** Sign out after this many idle minutes. 0 = never (a monitoring screen stays open). */
  sessionTimeoutMin: number;
}

export const DEFAULT_PREFS: Prefs = {
  tempUnit: 'C',
  timeFormat: '24h',
  fontSize: 'medium',
  accent: 'teal',
  compact: false,
  showTimestamps: true,
  reduceMotion: false,
  alertSound: true,
  desktopNotifications: false,
  sessionTimeoutMin: 0,
  autoStartRun: true,
};

const prefsStore = createStore<Prefs>({ ...DEFAULT_PREFS, ...storage.get<Partial<Prefs>>('prefs', {}) });

const FONT_PX: Record<FontSize, string> = { small: '14px', medium: '16px', large: '18px' };

function apply(p: Prefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.fontSize = FONT_PX[p.fontSize];
  // Only the dark/light-independent accent is overridden; teal keeps the theme's own value
  if (p.accent === 'teal') root.style.removeProperty('--accent');
  else root.style.setProperty('--accent', ACCENTS[p.accent].rgb);
  root.classList.toggle('reduce-motion', p.reduceMotion);
  root.classList.toggle('compact', p.compact);
}
apply(prefsStore.get());

export const prefs = {
  get: prefsStore.get,
  set(patch: Partial<Prefs>) {
    prefsStore.set(patch);
    storage.set('prefs', prefsStore.get());
    apply(prefsStore.get());
  },
  reset() {
    prefsStore.replace({ ...DEFAULT_PREFS });
    storage.remove('prefs');
    apply(prefsStore.get());
  },
  subscribe: prefsStore.subscribe,
};

export const usePrefs = <S,>(selector: (p: Prefs) => S) => useStore(prefsStore, selector);

/** °C -> display unit */
export const toUnit = (c: number) => (prefsStore.get().tempUnit === 'F' ? (c * 9) / 5 + 32 : c);
export const unitSuffix = () => (prefsStore.get().tempUnit === 'F' ? '°F' : '°C');
