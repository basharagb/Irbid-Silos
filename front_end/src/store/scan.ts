import { ALL_SILOS, DEFAULT_SELECTED_SILO, isKnownSilo } from '@/config/layout';
import { TIMING } from '@/config/api';
import { storage } from '@/lib/storage';
import { needsRetry } from '@/services/readings';
import { createStore, useStore } from './createStore';
import { silos } from './silos';
import { toast } from './toast';

// Reading engine (replaces the old useSiloSystem hook).
// It is a single controller outside React, so changing pages never stops or
// duplicates a run. Logic carried over from the original site:
//  - Manual: clicking a silo reads it (fresh API request, at least 3 s of animation).
//  - Automatic: every silo in ascending order, 24 s per silo (2 s in IT fast mode).
//    Disconnected silos are retried afterwards, up to 6 cycles, 12 s per silo.
//  - A paused run resumes where it stopped (position kept across reloads).
//  - Daily schedules start/stop automatic runs (see schedules.ts).

export type ScanMode = 'manual' | 'auto';
export type ScanPhase = 'idle' | 'running' | 'retrying' | 'paused' | 'completed';

export interface ScanState {
  mode: ScanMode;
  phase: ScanPhase;
  fast: boolean;
  trigger: 'user' | 'schedule' | null;
  /** Silo chosen by the user. */
  selected: number;
  /** While a run is active, the inspector follows the run instead of `selected`. */
  follow: boolean;
  /** Silo currently showing the reading animation. */
  readingSilo: number | null;
  /** Manual reading in progress. */
  manualSilo: number | null;
  /** Last silo whose reading window finished in the current run. */
  lastCompleted: number | null;
  /** Index (in ALL_SILOS) of the silo being / to be read. */
  index: number;
  disconnected: number[];
  retryCycle: number;
  retryPosition: number;
  windowStartedAt: number | null;
  windowMs: number;
  startedAt: number | null;
  completedAt: number | null;
}

interface PersistedRun {
  phase: 'running' | 'retrying' | 'paused';
  pausedFrom?: 'running' | 'retrying';
  index: number;
  disconnected: number[];
  retryCycle: number;
  trigger: 'user' | 'schedule' | null;
  startedAt: number | null;
}

const initial: ScanState = {
  mode: 'manual',
  phase: 'idle',
  fast: false,
  trigger: null,
  selected: DEFAULT_SELECTED_SILO,
  follow: true,
  readingSilo: null,
  manualSilo: null,
  lastCompleted: null,
  index: 0,
  disconnected: [],
  retryCycle: 0,
  retryPosition: 0,
  windowStartedAt: null,
  windowMs: TIMING.autoReadMs,
  startedAt: null,
  completedAt: null,
};

export const scan = createStore<ScanState>(initial);
const s = () => scan.get();

// --- cancellable timers --------------------------------------------------------
let runId = 0;
const waiters = new Set<{ timer: ReturnType<typeof setTimeout>; resolve: (ok: boolean) => void }>();

function wait(ms: number, id: number): Promise<boolean> {
  return new Promise(resolve => {
    const w = {
      timer: setTimeout(() => {
        waiters.delete(w);
        resolve(id === runId);
      }, ms),
      resolve,
    };
    waiters.add(w);
  });
}

function cancelRun() {
  runId++;
  waiters.forEach(w => {
    clearTimeout(w.timer);
    w.resolve(false);
  });
  waiters.clear();
}

// --- persistence (position only, never readings) ---------------------------------
let pausedFrom: 'running' | 'retrying' = 'running';

function persist() {
  const st = s();
  if (st.fast) {
    storage.remove('scan'); // IT fast runs are not resumed after a reload
    return;
  }
  if (st.phase !== 'running' && st.phase !== 'retrying' && st.phase !== 'paused') {
    storage.remove('scan');
    return;
  }
  const data: PersistedRun = {
    phase: st.phase,
    pausedFrom: st.phase === 'paused' ? pausedFrom : undefined,
    index: st.index,
    disconnected: st.disconnected,
    retryCycle: st.retryCycle,
    trigger: st.trigger,
    startedAt: st.startedAt,
  };
  storage.set('scan', data);
}

// --- run loops -------------------------------------------------------------------
async function runMain(id: number) {
  while (s().index < ALL_SILOS.length) {
    const st = s();
    const silo = ALL_SILOS[st.index];
    const windowMs = st.fast ? TIMING.fastReadMs : TIMING.autoReadMs;
    scan.set({ readingSilo: silo, windowStartedAt: Date.now(), windowMs });
    // The window starts with the request, so a silo takes exactly windowMs (2 s in fast mode),
    // not windowMs plus the time the API needs to answer
    const windowDone = wait(windowMs, id);
    const reading = await silos.refresh(silo, st.fast ? 1 : 3, st.fast ? 0 : 1000);
    if (id !== runId) return;
    if (reading && needsRetry(reading) && !s().disconnected.includes(silo)) {
      scan.set(p => ({ disconnected: [...p.disconnected, silo] }));
    }
    if (!(await windowDone)) return;
    scan.set(p => ({ index: p.index + 1, lastCompleted: silo }));
    persist();
  }

  scan.set({ readingSilo: null, windowStartedAt: null });
  if (s().disconnected.length === 0) return complete();
  scan.set({ phase: 'retrying', retryCycle: 1, retryPosition: 0 });
  persist();
  if (!(await wait(2000, id))) return;
  await runRetries(id);
}

async function runRetries(id: number) {
  while (s().retryCycle <= TIMING.maxRetryCycles && s().disconnected.length > 0) {
    const list = [...s().disconnected];
    const still: number[] = [];
    const windowMs = s().fast ? TIMING.fastReadMs : TIMING.retryReadMs;
    for (let i = 0; i < list.length; i++) {
      const silo = list[i];
      scan.set({ readingSilo: silo, retryPosition: i, windowStartedAt: Date.now(), windowMs });
      const windowDone = wait(windowMs, id);
      const reading = await silos.refresh(silo, s().fast ? 1 : 2, s().fast ? 0 : 500);
      if (id !== runId) return;
      if (!reading || needsRetry(reading)) still.push(silo);
      if (!(await windowDone)) return;
      scan.set({ lastCompleted: silo });
    }
    scan.set({ disconnected: still, readingSilo: null, windowStartedAt: null });
    if (still.length === 0) break;
    if (s().retryCycle >= TIMING.maxRetryCycles) break;
    scan.set(p => ({ retryCycle: p.retryCycle + 1, retryPosition: 0 }));
    persist();
    if (!(await wait(TIMING.retryCyclePauseMs, id))) return;
  }
  complete();
}

function complete() {
  const remaining = s().disconnected.length;
  scan.set({ phase: 'completed', readingSilo: null, windowStartedAt: null, completedAt: Date.now(), index: 0, trigger: null, retryPosition: 0 });
  storage.remove('scan');
  toast.push({
    tone: remaining ? 'warn' : 'ok',
    title: 'Automatic readings completed',
    body: remaining ? `${remaining} silo${remaining > 1 ? 's' : ''} still disconnected after ${s().retryCycle} retry cycle(s).` : `All ${ALL_SILOS.length} silos were read.`,
  });
}

function launch(from: 'running' | 'retrying') {
  cancelRun();
  const id = runId;
  scan.set({ mode: 'auto', phase: from, follow: true });
  persist();
  void (from === 'running' ? runMain(id) : runRetries(id));
}

// --- public API --------------------------------------------------------------------
let manualToken = 0;

export const scanEngine = {
  /** Resume a run that was active (or paused) before the page was reloaded. */
  restore() {
    const saved = storage.get<PersistedRun | null>('scan', null);
    if (!saved || !Number.isInteger(saved.index) || saved.index < 0 || saved.index >= ALL_SILOS.length) {
      if (saved) storage.remove('scan');
      return;
    }
    const disconnected = (saved.disconnected ?? []).filter(isKnownSilo);
    scan.set({
      index: saved.index,
      disconnected,
      retryCycle: saved.retryCycle || 0,
      trigger: saved.trigger ?? 'user',
      startedAt: saved.startedAt ?? Date.now(),
      lastCompleted: saved.index > 0 ? ALL_SILOS[saved.index - 1] : null,
    });
    if (saved.phase === 'paused') {
      pausedFrom = saved.pausedFrom ?? 'running';
      scan.set({ mode: 'auto', phase: 'paused' });
    } else {
      launch(saved.phase === 'retrying' && disconnected.length ? 'retrying' : 'running');
    }
  },

  /** Start a new run, or resume a paused one. */
  start(opts: { trigger?: 'user' | 'schedule'; fast?: boolean } = {}) {
    const st = s();
    if (st.phase === 'running' || st.phase === 'retrying') return;
    if (st.phase === 'paused') {
      scan.set({ trigger: opts.trigger ?? st.trigger ?? 'user' });
      launch(pausedFrom);
      return;
    }
    scan.set({
      fast: Boolean(opts.fast),
      trigger: opts.trigger ?? 'user',
      index: 0,
      disconnected: [],
      retryCycle: 0,
      retryPosition: 0,
      lastCompleted: null,
      startedAt: Date.now(),
      completedAt: null,
    });
    launch('running');
  },

  /** Pause the run; it resumes at the same silo. */
  pause() {
    const st = s();
    if (st.phase !== 'running' && st.phase !== 'retrying') return;
    pausedFrom = st.phase;
    cancelRun();
    scan.set({ phase: 'paused', readingSilo: null, windowStartedAt: null });
    persist();
  },

  /**
   * Switch between normal (24 s) and IT fast (2 s per silo) speed. A run in progress keeps its
   * position and continues at the new speed from the silo it is on.
   */
  setFast(fast: boolean) {
    const st = s();
    if (st.fast === fast) return;
    scan.set({ fast });
    if (st.phase === 'running' || st.phase === 'retrying') launch(st.phase);
    else persist();
  },

  /** Drop the current/paused run and start again from the first silo. */
  restart(opts: { fast?: boolean } = {}) {
    cancelRun();
    scan.set({ phase: 'idle', readingSilo: null });
    storage.remove('scan');
    scanEngine.start({ trigger: 'user', fast: opts.fast });
  },

  setMode(mode: ScanMode) {
    const st = s();
    if (mode === st.mode) return;
    if (mode === 'manual' && (st.phase === 'running' || st.phase === 'retrying')) {
      scanEngine.pause();
      toast.push({ tone: 'info', title: 'Automatic run paused', body: `It will resume at silo ${ALL_SILOS[s().index]} when you switch back.` });
    }
    scan.set({ mode });
  },

  /** Click on a silo. */
  select(n: number) {
    if (!isKnownSilo(n)) return;
    const st = s();
    if (st.phase === 'running' || st.phase === 'retrying') {
      // The run continues; the clicked silo is refreshed in the background.
      scan.set({ selected: n, follow: false });
      void silos.refresh(n, 2, 500);
      return;
    }
    scan.set({ selected: n, follow: false });
    void scanEngine.manualRead(n);
  },

  followRun() {
    scan.set({ follow: true });
  },

  /** Manual reading: fresh API request, at least 3 s of reading animation. */
  async manualRead(n: number) {
    if (s().manualSilo !== null) return;
    const token = ++manualToken;
    scan.set({ manualSilo: n, readingSilo: n, selected: n, windowStartedAt: Date.now(), windowMs: TIMING.manualReadMs });
    await Promise.all([silos.refresh(n, 3, 1000), new Promise(r => setTimeout(r, TIMING.manualReadMs))]);
    if (token !== manualToken) return;
    const st = s();
    scan.set({
      manualSilo: null,
      readingSilo: st.phase === 'running' || st.phase === 'retrying' ? st.readingSilo : null,
      windowStartedAt: st.phase === 'running' || st.phase === 'retrying' ? st.windowStartedAt : null,
    });
  },

  /** Stop everything immediately (used by the cache clear). */
  dispose() {
    cancelRun();
    manualToken++;
    scan.replace({ ...initial });
  },
};

export const useScan = <S,>(selector: (st: ScanState) => S) => useStore(scan, selector);

export const isRunActive = (st: ScanState) => st.phase === 'running' || st.phase === 'retrying';

/** Silo shown in the inspector. During a run it follows the last completed silo (as before). */
export const inspectedSilo = (st: ScanState) =>
  isRunActive(st) && st.follow ? (st.lastCompleted ?? st.readingSilo ?? st.selected) : st.selected;
