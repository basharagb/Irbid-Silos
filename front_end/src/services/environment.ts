import { ENDPOINTS } from '@/config/api';
import { getJson } from '@/lib/http';

// --- Grain level -------------------------------------------------------------

interface LevelRow {
  silo_number: number;
  timestamp: string;
  fill_percent: number;
}

/** Fill percentage from /silos/level-estimate/by-number, clamped to 0..100. null = no answer. */
export async function fetchFillPercent(silo: number): Promise<number | null> {
  return (await fetchFillEstimate(silo)).percent;
}

/** Fill percentage plus the time of the readings it was measured from. */
export async function fetchFillEstimate(silo: number): Promise<{ percent: number | null; measuredAt: Date | null }> {
  try {
    const rows = await getJson<LevelRow[]>(ENDPOINTS.levelEstimate, { silo_number: silo }, 10_000);
    const row = Array.isArray(rows) ? rows[0] : undefined;
    const v = row?.fill_percent;
    const percent = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
    const t = row?.timestamp ? new Date(row.timestamp) : null;
    return { percent, measuredAt: t && !Number.isNaN(t.getTime()) ? t : null };
  } catch {
    return { percent: null, measuredAt: null };
  }
}

/** Each of the 8 levels is 12.5 %. 8/8 only when the API says 100 %. */
export const levelsFromPercent = (p: number | null) => (p === null ? 0 : p >= 100 ? 8 : Math.max(0, Math.min(8, Math.floor(p / 12.5))));

// --- Environment (cottage) temperature ----------------------------------------

interface EnvRow {
  slave_id: number;
  temperature_c: number;
  timestamp: string;
}

export type EnvStatus = 'normal' | 'warning' | 'error' | 'disconnected';

export interface EnvReading {
  temperature: number;
  timestamp: string;
  status: EnvStatus;
}

export interface EnvTemps {
  inside: EnvReading | null; // slave_id 21
  outside: EnvReading | null; // slave_id 22
}

const envStatus = (t: number): EnvStatus => {
  if (t === -127) return 'disconnected';
  if (t < -50 || t > 60) return 'error';
  if (t < 0 || t > 50) return 'warning';
  return 'normal';
};

export async function fetchEnvTemps(): Promise<EnvTemps> {
  const rows = await getJson<EnvRow[]>(ENDPOINTS.envTemp, {}, 10_000);
  const pick = (id: number): EnvReading | null => {
    const r = Array.isArray(rows) ? rows.find(x => x.slave_id === id) : undefined;
    return r ? { temperature: r.temperature_c, timestamp: r.timestamp, status: envStatus(r.temperature_c) } : null;
  };
  return { inside: pick(21), outside: pick(22) };
}
