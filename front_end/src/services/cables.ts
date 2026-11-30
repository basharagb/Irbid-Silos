import { ENDPOINTS } from '@/config/api';
import { compensateCables } from '@/lib/compensation';
import { getJson } from '@/lib/http';
import { statusFromApiColor } from '@/lib/status';
import type { LatestAvgRow, SiloReading } from './readings';

/** Row returned by /readings/latest/by-silo-number (one record, every cable). */
export interface PerCableRow {
  silo_group: string;
  silo_number: number;
  cable_count: number;
  timestamp: string;
  silo_color?: string;
  [key: `cable_${number}_level_${number}`]: number | null | undefined;
  [key: `cable_${number}_color_${number}`]: string | null | undefined;
}

export interface CableSensor {
  level: number; // -127 = disconnected
  color: string;
  estimated: boolean;
}

export interface CableDetails {
  silo: number;
  group: string;
  cableCount: number;
  timestamp: string;
  cables: CableSensor[][]; // [cable][sensor 0..7]
}

const GRAY = '#9ca3af';
const SENSORS = 8;

const readSensor = (row: PerCableRow, cable: number, i: number): { level: number; color: string } => {
  const level = row[`cable_${cable}_level_${i}`];
  const color = row[`cable_${cable}_color_${i}`];
  const hasLevel = typeof level === 'number' && Number.isFinite(level);
  // 85.0 °C is the sensors' power-on/error value: treat as disconnected (as before)
  if (!hasLevel || level === 85) return { level: -127, color: GRAY };
  return { level, color: color || GRAY };
};

export function processPerCableRow(row: PerCableRow): CableDetails {
  const cableCount = row.cable_count === 2 ? 2 : 1;
  const raw = Array.from({ length: cableCount }, (_, c) => Array.from({ length: SENSORS }, (_, i) => readSensor(row, c, i)));
  // TEMPORARY: compensate disconnected sensors/cables until physical repairs are done
  const compensated = compensateCables(raw.map(sensors => ({ levels: sensors.map(s => s.level), colors: sensors.map(s => s.color) })));
  return {
    silo: row.silo_number,
    group: row.silo_group,
    cableCount,
    timestamp: row.timestamp,
    cables: compensated.map(c => c.sensors.map((level, i) => ({ level, color: c.sensorColors[i], estimated: c.estimated[i] }))),
  };
}

export async function fetchCableDetails(silo: number): Promise<CableDetails> {
  const rows = await getJson<PerCableRow[]>(ENDPOINTS.latestPerCable, { silo_number: silo }, 15_000);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('The API has no cable data for this silo');
  return processPerCableRow(rows[0]);
}

export const sensorStatus = (level: number, color: string) => (level === -127 ? 'disconnected' : statusFromApiColor(color));

/** Silo-level S1..S8 for the maintenance view always come from the averaged readings. */
export const siloLevelSensors = (reading: SiloReading) =>
  reading.sensors.map((value, i) => {
    const disconnected = value <= 0 || value === -127 || statusFromApiColor(reading.sensorColors[i]) === 'disconnected';
    return { level: disconnected ? -127 : value, color: disconnected ? GRAY : reading.sensorColors[i] };
  });

/** One sensor level of the silo average, exactly as /readings/avg/latest/by-silo-number sends it. */
export interface AverageSensor {
  level: number; // -127 = no value
  color: string;
}

/**
 * Silo average for the maintenance view, from its own endpoint
 * (/readings/avg/latest/by-silo-number) — never computed from the per-cable answer.
 */
export async function fetchSiloAverage(silo: number): Promise<{ sensors: AverageSensor[]; timestamp: string } | null> {
  const rows = await getJson<LatestAvgRow[]>(ENDPOINTS.latestAvg, { silo_number: silo }, 15_000);
  const row = Array.isArray(rows) ? rows.find(r => r.silo_number === silo) ?? rows[0] : undefined;
  if (!row) return null;
  const sensors = Array.from({ length: SENSORS }, (_, i) => {
    const level = row[`level_${i}` as keyof LatestAvgRow] as number | null;
    const color = row[`color_${i}` as keyof LatestAvgRow] as string;
    const ok = typeof level === 'number' && Number.isFinite(level) && level > 0 && level !== 85 && level !== -127;
    return ok ? { level, color: color || GRAY } : { level: -127, color: GRAY };
  });
  return { sensors, timestamp: row.timestamp };
}
