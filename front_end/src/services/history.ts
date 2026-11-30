import { ENDPOINTS } from '@/config/api';
import { CRITICAL_TEMP, WARN_TEMP } from '@/lib/compensation';
import { getJson } from '@/lib/http';
import type { LatestAvgRow } from './readings';

// Reports and graphs use the stored history exactly as the API returns it:
// a missing value stays missing ("Disconnected"); nothing is generated or filled in.

export type HistoryStatus = 'Normal' | 'Warning' | 'Critical' | 'Disconnected';

export interface HistoryRecord {
  silo: number;
  timestamp: Date;
  sensors: (number | null)[];
  maxTemp: number | null;
  avgTemp: number | null;
  minTemp: number | null;
  status: HistoryStatus;
}

const isValid = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v !== -127 && v !== 85;
const round = (v: number) => Math.round(v * 100) / 100;

/** The API expects local time with minute precision. */
/** Exact instant in UTC; the backend compares it with its UTC timestamps. */
export const toApiTime = (d: Date) => d.toISOString();

function processRow(row: LatestAvgRow): HistoryRecord {
  const sensors = [row.level_0, row.level_1, row.level_2, row.level_3, row.level_4, row.level_5, row.level_6, row.level_7].map(v => (isValid(v) ? v : null));
  const valid = sensors.filter((v): v is number => v !== null);
  const maxTemp = valid.length ? round(Math.max(...valid)) : null;
  let status: HistoryStatus = 'Normal';
  if (maxTemp === null) status = 'Disconnected';
  else if (maxTemp > CRITICAL_TEMP) status = 'Critical';
  else if (maxTemp >= WARN_TEMP) status = 'Warning';
  return {
    silo: row.silo_number,
    timestamp: new Date(row.timestamp),
    sensors,
    maxTemp,
    avgTemp: valid.length ? round(valid.reduce((a, b) => a + b, 0) / valid.length) : null,
    minTemp: valid.length ? round(Math.min(...valid)) : null,
    status,
  };
}

export async function fetchHistory(silos: number[], start: Date, end: Date): Promise<HistoryRecord[]> {
  if (silos.length === 0) return [];
  const rows = await getJson<LatestAvgRow[]>(ENDPOINTS.historyAvg, { silo_number: silos, start: toApiTime(start), end: toApiTime(end) }, 90_000);
  return (Array.isArray(rows) ? rows : []).map(processRow).sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
}

export interface GraphPoint {
  time: number;
  [silo: `s${number}`]: number | null;
}

/** One point per timestamp, one series per silo (max temperature). Gaps stay gaps. */
export function toGraphSeries(records: HistoryRecord[], silos: number[]): GraphPoint[] {
  const byTime = new Map<number, GraphPoint>();
  for (const r of records) {
    const t = r.timestamp.getTime();
    const point = byTime.get(t) ?? ({ time: t } as GraphPoint);
    point[`s${r.silo}`] = r.maxTemp;
    byTime.set(t, point);
  }
  const points = [...byTime.values()].sort((a, b) => a.time - b.time);
  for (const p of points) for (const s of silos) if (!(`s${s}` in p)) p[`s${s}`] = null;
  return points;
}

/** Silos with a Warning/Critical record in the period (latest status per silo). */
export function alarmedSilos(records: HistoryRecord[]): { silo: number; status: 'Warning' | 'Critical'; at: Date }[] {
  const map = new Map<number, { silo: number; status: 'Warning' | 'Critical'; at: Date }>();
  for (const r of records) {
    if (r.status !== 'Warning' && r.status !== 'Critical') continue;
    const prev = map.get(r.silo);
    if (!prev || r.timestamp > prev.at) map.set(r.silo, { silo: r.silo, status: r.status, at: r.timestamp });
  }
  return [...map.values()].sort((a, b) => a.silo - b.silo);
}

export function downloadCsv(filename: string, header: string[], rows: (string | number | null)[][]) {
  const escape = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map(r => r.map(escape).join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
