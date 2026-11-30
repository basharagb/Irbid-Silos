import { ENDPOINTS } from '@/config/api';
import { compensateSensors, compensatedSiloColor } from '@/lib/compensation';
import { getJson } from '@/lib/http';

export type AlertType = 'critical' | 'warning' | 'disconnect';

interface AlertRow {
  silo_group: string;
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
  alert_type: 'critical' | 'warn' | 'disconnect';
  affected_levels: number[];
  active_since: string;
}

export interface SiloAlert {
  id: string;
  silo: number;
  group: string;
  type: AlertType;
  affectedLevels: number[];
  sensors: number[];
  sensorColors: string[];
  siloColor: string;
  maxTemp: number | null;
  timestamp: Date;
  activeSince: Date;
}

const SEVERITY: Record<AlertType, number> = { critical: 3, warning: 2, disconnect: 1 };

function processAlertRow(row: AlertRow): SiloAlert {
  const raw = [row.level_0, row.level_1, row.level_2, row.level_3, row.level_4, row.level_5, row.level_6, row.level_7].map(v => v ?? 0);
  const rawColors = [row.color_0, row.color_1, row.color_2, row.color_3, row.color_4, row.color_5, row.color_6, row.color_7];
  const { sensors, sensorColors } = compensateSensors(raw, rawColors);
  const valid = sensors.filter(t => t > 0 && t !== 85);
  const type: AlertType = row.alert_type === 'warn' ? 'warning' : row.alert_type;
  const affectedLevels = [...(row.affected_levels ?? [])].sort((a, b) => a - b);
  return {
    id: `${row.silo_number}-${type}-${affectedLevels.join(',')}`,
    silo: row.silo_number,
    group: row.silo_group,
    type,
    affectedLevels,
    sensors,
    sensorColors,
    siloColor: compensatedSiloColor(sensors, sensorColors, row.silo_color),
    maxTemp: valid.length ? Math.max(...valid) : null,
    timestamp: new Date(row.timestamp),
    activeSince: new Date(row.active_since),
  };
}

/** Merge alerts with the same silo and type: union of affected levels, newest sensor data. */
function consolidate(alerts: SiloAlert[]): SiloAlert[] {
  const map = new Map<string, SiloAlert>();
  for (const alert of alerts) {
    const key = `${alert.silo}-${alert.type}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, alert);
      continue;
    }
    const levels = [...new Set([...existing.affectedLevels, ...alert.affectedLevels])].sort((a, b) => a - b);
    const base = alert.timestamp.getTime() > existing.timestamp.getTime() ? alert : existing;
    const activeSince = existing.activeSince < alert.activeSince ? existing.activeSince : alert.activeSince;
    map.set(key, { ...base, affectedLevels: levels, activeSince, id: `${base.silo}-${base.type}-${levels.join(',')}` });
  }
  return [...map.values()];
}

let inFlight: Promise<SiloAlert[]> | null = null;

/** Always asks the API (no time-based cache); concurrent callers share one request. */
export function fetchActiveAlerts(): Promise<SiloAlert[]> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const body = await getJson<AlertRow[] | { data?: AlertRow[] }>(ENDPOINTS.alertsActive, {}, 60_000);
      const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
      const alerts = consolidate(rows.map(processAlertRow));
      return alerts.sort((a, b) => SEVERITY[b.type] - SEVERITY[a.type] || b.activeSince.getTime() - a.activeSince.getTime());
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
