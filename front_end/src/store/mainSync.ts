import { MAIN_SYSTEM_SYNC, isMainSystemSyncConfigured } from '@/config/api';
import { ALL_SILOS } from '@/config/layout';
import { errorMessage, postJson, sleep } from '@/lib/http';
import { storage } from '@/lib/storage';
import { fetchFillPercent } from '@/services/environment';
import { createStore, useStore } from './createStore';
import { silos } from './silos';

// Hourly push of every silo's temperature and grain level to the main (ERP) system,
// ported from the original externalSyncService / hourlySyncScheduler.
// Only active when VITE_SYNC_SERIAL_URL and VITE_SYNC_MAIN_URL are set.

export interface SyncConfig {
  enabled: boolean;
  intervalMinutes: number;
  lastSyncTime: string | null;
  nextSyncTime: string | null;
}

export interface SyncSummary {
  startedAt: string;
  durationMs: number;
  total: number;
  success: number;
  failed: number;
  skipped: number;
  errors: { silo: number; error: string }[];
}

interface State {
  config: SyncConfig;
  history: SyncSummary[];
  running: boolean;
  progress: number;
}

const DEFAULT_CONFIG: SyncConfig = { enabled: true, intervalMinutes: 60, lastSyncTime: null, nextSyncTime: null };

export const mainSync = createStore<State>({
  config: { ...DEFAULT_CONFIG, ...storage.get<Partial<SyncConfig>>('sync', {}) },
  history: storage.get<SyncSummary[]>('sync-history', []),
  running: false,
  progress: 0,
});

const saveConfig = () => storage.set('sync', mainSync.get().config);

/** Next sync at the top of the hour after `intervalMinutes`. */
export function nextSyncTime(intervalMinutes: number, from = new Date()): Date {
  const next = new Date(from.getTime() + intervalMinutes * 60_000);
  next.setMinutes(0, 0, 0);
  if (next <= from) next.setHours(next.getHours() + 1);
  return next;
}

async function fetchSerial(silo: number): Promise<string | null> {
  const { data } = await postJson<{ silo_serial?: string; silo_serial_1?: string }>(MAIN_SYSTEM_SYNC.serialUrl, { silo_number: silo }, 10_000);
  return data?.silo_serial || data?.silo_serial_1 || null;
}

async function syncOne(silo: number): Promise<'ok' | 'skipped' | { error: string }> {
  // Temperature: average of the silo's current sensor readings (from the API)
  const reading = silos.reading(silo);
  const valid = reading?.sensors.filter(t => t > 0 && t !== 85 && t !== -127) ?? [];
  const temperature = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
  const grainLevel = (await fetchFillPercent(silo)) ?? 0;
  if (temperature <= 0 && grainLevel <= 0) return 'skipped';
  try {
    const serial = await fetchSerial(silo);
    if (!serial) return { error: 'No serial number for this silo' };
    await postJson(
      MAIN_SYSTEM_SYNC.mainUrl,
      { SILOS_ID: serial, TEMPRATURE: temperature.toFixed(1), ON_OFF_FLAG: '1', RADAR_LEVEL: grainLevel.toFixed(0) },
      10_000,
    );
    return 'ok';
  } catch (err) {
    return { error: errorMessage(err) };
  }
}

export async function runMainSync(): Promise<SyncSummary | null> {
  if (!isMainSystemSyncConfigured() || mainSync.get().running) return null;
  const started = Date.now();
  mainSync.set({ running: true, progress: 0 });
  const summary: SyncSummary = { startedAt: new Date(started).toISOString(), durationMs: 0, total: ALL_SILOS.length, success: 0, failed: 0, skipped: 0, errors: [] };
  for (let i = 0; i < ALL_SILOS.length; i += 10) {
    const batch = ALL_SILOS.slice(i, i + 10);
    const results = await Promise.all(batch.map(syncOne));
    results.forEach((r, k) => {
      if (r === 'ok') summary.success++;
      else if (r === 'skipped') summary.skipped++;
      else {
        summary.failed++;
        summary.errors.push({ silo: batch[k], error: r.error });
      }
    });
    mainSync.set({ progress: Math.round(((i + batch.length) / ALL_SILOS.length) * 100) });
    if (i + 10 < ALL_SILOS.length) await sleep(1000);
  }
  summary.durationMs = Date.now() - started;
  const config = { ...mainSync.get().config, lastSyncTime: new Date().toISOString(), nextSyncTime: nextSyncTime(mainSync.get().config.intervalMinutes).toISOString() };
  const history = [summary, ...mainSync.get().history].slice(0, 10);
  mainSync.set({ running: false, progress: 100, config, history });
  saveConfig();
  storage.set('sync-history', history);
  return summary;
}

export const syncActions = {
  setEnabled(enabled: boolean) {
    mainSync.set(s => ({ config: { ...s.config, enabled, nextSyncTime: enabled ? nextSyncTime(s.config.intervalMinutes).toISOString() : null } }));
    saveConfig();
  },
  setInterval(intervalMinutes: number) {
    mainSync.set(s => ({ config: { ...s.config, intervalMinutes, nextSyncTime: nextSyncTime(intervalMinutes).toISOString() } }));
    saveConfig();
  },
};

let timer: ReturnType<typeof setInterval> | null = null;
const due = () => {
  const { config, running } = mainSync.get();
  if (!config.enabled || running || !isMainSystemSyncConfigured()) return;
  if (!config.nextSyncTime || Date.now() >= new Date(config.nextSyncTime).getTime()) void runMainSync();
};

export const syncTicker = {
  start() {
    if (timer || !isMainSystemSyncConfigured()) return;
    due();
    timer = setInterval(due, 60_000);
  },
  stop() {
    if (timer) clearInterval(timer);
    timer = null;
  },
};

export const useMainSync = <S,>(selector: (s: State) => S) => useStore(mainSync, selector);
