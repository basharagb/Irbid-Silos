import { ENDPOINTS } from '@/config/api';
import { compensateSensors, compensatedSiloColor } from '@/lib/compensation';
import { getJson, HttpError, sleep } from '@/lib/http';
import { statusFromApiColor, type SiloStatus } from '@/lib/status';

/** Row returned by /readings/avg/latest/by-silo-number */
export interface LatestAvgRow {
  silo_group: string | null;
  silo_number: number;
  cable_number: number | null;
  level_0: number | null;
  color_0: string;
  level_1: number | null;
  color_1: string;
  level_2: number | null;
  color_2: string;
  level_3: number | null;
  color_3: string;
  level_4: number | null;
  color_4: string;
  level_5: number | null;
  color_5: string;
  level_6: number | null;
  color_6: string;
  level_7: number | null;
  color_7: string;
  silo_color: string;
  timestamp: string;
}

export type ReadingSource =
  | 'api' // the API returned a reading
  | 'empty' // the API answered with no reading → silo disconnected
  | 'unreachable'; // every attempt failed → shown as disconnected, retried by the scan

export interface SiloReading {
  silo: number;
  group: string | null;
  /** S1..S8 after the temporary cable compensation. -127 = still disconnected. */
  sensors: number[];
  sensorColors: string[];
  /** True where a value was filled in by the compensation. */
  estimated: boolean[];
  /** S1..S8 exactly as the API sent them. */
  rawSensors: (number | null)[];
  siloColor: string;
  apiSiloColor: string;
  status: Exclude<SiloStatus, 'pending'>;
  maxTemp: number | null;
  avgTemp: number | null;
  /** Timestamp of the reading, from the API. */
  readingTime: string | null;
  /** When this browser received it. */
  receivedAt: number;
  source: ReadingSource;
  error?: string;
}

const GRAY = '#9ca3af';

export function processLatestRow(row: LatestAvgRow): SiloReading {
  const rawSensors = [row.level_0, row.level_1, row.level_2, row.level_3, row.level_4, row.level_5, row.level_6, row.level_7];
  const rawColors = [row.color_0, row.color_1, row.color_2, row.color_3, row.color_4, row.color_5, row.color_6, row.color_7];
  const { sensors, sensorColors, estimated } = compensateSensors(
    rawSensors.map(v => v ?? 0),
    rawColors,
  );
  const valid = sensors.filter(t => Number.isFinite(t) && t > 0 && t !== 85);
  const maxTemp = valid.length ? Math.max(...valid) : null;
  const avgTemp = valid.length ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100 : null;
  const siloColor = compensatedSiloColor(sensors, sensorColors, row.silo_color);
  return {
    silo: row.silo_number,
    group: row.silo_group ?? null,
    sensors,
    sensorColors,
    estimated,
    rawSensors,
    siloColor,
    apiSiloColor: row.silo_color,
    status: statusFromApiColor(siloColor),
    maxTemp,
    avgTemp,
    readingTime: row.timestamp ?? null,
    receivedAt: Date.now(),
    source: 'api',
  };
}

export function disconnectedReading(silo: number, source: Exclude<ReadingSource, 'api'>, error?: string): SiloReading {
  return {
    silo,
    group: null,
    sensors: Array(8).fill(-127),
    sensorColors: Array(8).fill(GRAY),
    estimated: Array(8).fill(false),
    rawSensors: Array(8).fill(null),
    siloColor: GRAY,
    apiSiloColor: GRAY,
    status: 'disconnected',
    maxTemp: null,
    avgTemp: null,
    readingTime: null,
    receivedAt: Date.now(),
    source,
    error,
  };
}

const newest = (rows: LatestAvgRow[]) =>
  rows.reduce((best, r) => (!best || new Date(r.timestamp).getTime() > new Date(best.timestamp).getTime() ? r : best), undefined as LatestAvgRow | undefined);

/** One request for one silo. An empty answer means the silo is disconnected. */
async function fetchOnce(silo: number): Promise<SiloReading> {
  const rows = await getJson<LatestAvgRow[]>(ENDPOINTS.latestAvg, { silo_number: silo });
  const row = Array.isArray(rows) ? newest(rows.filter(r => r.silo_number === silo || rows.length === 1)) : undefined;
  return row ? processLatestRow({ ...row, silo_number: silo }) : disconnectedReading(silo, 'empty');
}

/**
 * Latest reading for one silo, with retries and exponential backoff (as before).
 * Never throws: after the last failed attempt the silo is reported as unreachable.
 */
export async function fetchLatestReading(silo: number, retries = 3, delayMs = 1000): Promise<SiloReading> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fetchOnce(silo);
    } catch (err) {
      lastError = err;
      if (err instanceof HttpError && err.message === 'Request cancelled') break;
      if (attempt < retries) await sleep(delayMs * 2 ** (attempt - 1));
    }
  }
  return disconnectedReading(silo, 'unreachable', lastError instanceof Error ? lastError.message : 'Request failed');
}

/**
 * Ask for many silos in one request (silo_number repeated, like the history endpoint).
 * Returns only what the API sent back; callers fetch anything missing one by one.
 */
export async function fetchLatestBatch(silos: number[]): Promise<Map<number, SiloReading>> {
  const rows = await getJson<LatestAvgRow[]>(ENDPOINTS.latestAvg, { silo_number: silos }, 45_000);
  const bySilo = new Map<number, LatestAvgRow[]>();
  (Array.isArray(rows) ? rows : []).forEach(r => {
    if (!silos.includes(r.silo_number)) return;
    bySilo.set(r.silo_number, [...(bySilo.get(r.silo_number) ?? []), r]);
  });
  const result = new Map<number, SiloReading>();
  bySilo.forEach((list, silo) => {
    const row = newest(list);
    if (row) result.set(silo, processLatestRow(row));
  });
  return result;
}

/** A silo that should be retried by the automatic run. */
export const needsRetry = (r: SiloReading) => r.status === 'disconnected' || r.sensors.every(t => t === 0);
