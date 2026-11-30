import { storage } from '@/lib/storage';
import { createStore, useStore } from './createStore';
import { isRunActive, scan, scanEngine } from './scan';

// Daily automatic-reading windows (ported from the original dailyScheduler).
// Entering a window starts an automatic run; leaving it pauses the run.

export interface Schedule {
  id: string;
  name: string;
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  createdAt: number;
}

export interface SchedulesConfig {
  globalEnabled: boolean;
  schedules: Schedule[];
}

const DEFAULT_CONFIG: SchedulesConfig = {
  globalEnabled: true,
  schedules: [{ id: 'morning', name: 'Morning reading', enabled: true, startHour: 6, startMinute: 0, endHour: 7, endMinute: 0, createdAt: 0 }],
};

export const schedules = createStore<SchedulesConfig>(storage.get('schedules', DEFAULT_CONFIG));
const save = () => storage.set('schedules', schedules.get());

const toMin = (h: number, m: number) => h * 60 + m;
const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

export const formatHM = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

export function isWithin(s: Schedule, at = nowMin()): boolean {
  if (!s.enabled) return false;
  const start = toMin(s.startHour, s.startMinute);
  const end = toMin(s.endHour, s.endMinute);
  return end <= start ? at >= start || at < end : at >= start && at < end; // windows may span midnight
}

export const activeSchedules = (c: SchedulesConfig) => (c.globalEnabled ? c.schedules.filter(s => isWithin(s)) : []);

export interface NextEvent {
  active: boolean;
  type: 'start' | 'end';
  minutes: number;
  time: string;
  name: string;
}

export function nextEvent(c: SchedulesConfig): NextEvent | null {
  if (!c.globalEnabled) return null;
  const now = nowMin();
  const active = activeSchedules(c);
  if (active.length) {
    let best: NextEvent | null = null;
    for (const s of active) {
      const end = toMin(s.endHour, s.endMinute);
      const minutes = (end - now + 1440) % 1440 || 1440;
      if (!best || minutes < best.minutes) best = { active: true, type: 'end', minutes, time: formatHM(s.endHour, s.endMinute), name: s.name };
    }
    return best;
  }
  let best: NextEvent | null = null;
  for (const s of c.schedules) {
    if (!s.enabled) continue;
    const start = toMin(s.startHour, s.startMinute);
    const minutes = (start - now + 1440) % 1440 || 1440;
    if (!best || minutes < best.minutes) best = { active: false, type: 'start', minutes, time: formatHM(s.startHour, s.startMinute), name: s.name };
  }
  return best;
}

export function validateSchedule(s: Partial<Schedule>): string[] {
  const errors: string[] = [];
  if (!s.name?.trim()) errors.push('Give the schedule a name.');
  const inRange = (v: number | undefined, max: number) => v !== undefined && Number.isInteger(v) && v >= 0 && v <= max;
  if (!inRange(s.startHour, 23) || !inRange(s.startMinute, 59)) errors.push('Start time is not valid.');
  if (!inRange(s.endHour, 23) || !inRange(s.endMinute, 59)) errors.push('End time is not valid.');
  if (s.startHour === s.endHour && s.startMinute === s.endMinute) errors.push('Start and end cannot be the same time.');
  return errors;
}

/** Names of enabled schedules whose windows overlap. */
export function scheduleConflicts(c: SchedulesConfig): string[] {
  const enabled = c.schedules.filter(s => s.enabled);
  const covered = (s: Schedule) => {
    const set = new Set<number>();
    for (let m = 0; m < 1440; m++) if (isWithin(s, m)) set.add(m);
    return set;
  };
  const conflicts: string[] = [];
  for (let i = 0; i < enabled.length; i++) {
    const a = covered(enabled[i]);
    for (let j = i + 1; j < enabled.length; j++) {
      const b = covered(enabled[j]);
      for (const m of a)
        if (b.has(m)) {
          conflicts.push(`"${enabled[i].name}" overlaps "${enabled[j].name}"`);
          break;
        }
    }
  }
  return conflicts;
}

export const scheduleActions = {
  toggleGlobal() {
    schedules.set(c => ({ globalEnabled: !c.globalEnabled }));
    save();
  },
  add(s: Omit<Schedule, 'id' | 'createdAt'>) {
    const id = `schedule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    schedules.set(c => ({ schedules: [...c.schedules, { ...s, id, createdAt: Date.now() }] }));
    save();
  },
  update(id: string, patch: Partial<Schedule>) {
    schedules.set(c => ({ schedules: c.schedules.map(s => (s.id === id ? { ...s, ...patch } : s)) }));
    save();
  },
  remove(id: string) {
    schedules.set(c => ({ schedules: c.schedules.filter(s => s.id !== id) }));
    save();
  },
};

// --- ticker ---------------------------------------------------------------------
let timer: ReturnType<typeof setInterval> | null = null;
let wasInWindow = false;

function check() {
  const inWindow = activeSchedules(schedules.get()).length > 0;
  const st = scan.get();
  if (inWindow && !wasInWindow && !isRunActive(st)) scanEngine.start({ trigger: 'schedule' });
  if (!inWindow && wasInWindow && isRunActive(st)) scanEngine.pause();
  wasInWindow = inWindow;
}

export const scheduleTicker = {
  start() {
    if (timer) return;
    wasInWindow = false; // opening the app inside a window starts a run (as before)
    check();
    timer = setInterval(check, 30_000);
  },
  stop() {
    if (timer) clearInterval(timer);
    timer = null;
  },
};

export const useSchedules = <S,>(selector: (c: SchedulesConfig) => S) => useStore(schedules, selector);
