import { colorRank, DISCONNECTED_COLORS } from './compensation';

/**
 * normal / warning / critical / disconnected come from the API's colors.
 * pending = no API answer received yet for this silo in this session.
 */
export type SiloStatus = 'normal' | 'warning' | 'critical' | 'disconnected' | 'pending';

/**
 * Classify an API color. Exact backend colors are matched first; anything else
 * falls back to the same prefix rules the original site used.
 */
export function statusFromApiColor(hex?: string | null): Exclude<SiloStatus, 'pending'> {
  const c = (hex ?? '').trim().toLowerCase();
  if (!c || DISCONNECTED_COLORS.has(c)) return 'disconnected';
  const rank = colorRank(c);
  if (rank === 3) return 'critical';
  if (rank === 2) return 'warning';
  if (rank === 1) return 'normal';

  // Legacy prefix rules (original convertApiColorToTemperatureColor)
  if (c.startsWith('#9ca') || c.startsWith('#6b7280') || c.startsWith('#8c')) return 'disconnected';
  if (c.startsWith('#4') || c === '#00ff00' || c.startsWith('#22c55e')) return 'normal';
  if (c.startsWith('#c7c1') || c.startsWith('#eab308') || c.startsWith('#f59e0b') || (c.startsWith('#ff') && c.includes('c'))) return 'warning';
  if (c.startsWith('#f') || c.startsWith('#d1') || c.startsWith('#ef4444') || c.startsWith('#dc2626')) return 'critical';
  return 'disconnected';
}

export const STATUS_ORDER: Record<SiloStatus, number> = { critical: 4, warning: 3, disconnected: 2, normal: 1, pending: 0 };

export interface StatusMeta {
  label: string;
  /** Concrete colors (framer-motion needs real values to interpolate). */
  fill: string;
  ink: string;
  /** Tailwind classes for chips/badges. */
  chip: string;
  dot: string;
}

export const STATUS: Record<SiloStatus, StatusMeta> = {
  normal: { label: 'Normal', fill: '#2fbf71', ink: '#04120a', chip: 'bg-ok/15 text-ok ring-ok/30', dot: 'bg-ok' },
  warning: { label: 'Warning', fill: '#f2b134', ink: '#1d1300', chip: 'bg-warn/15 text-warn ring-warn/30', dot: 'bg-warn' },
  critical: { label: 'Critical', fill: '#ef4562', ink: '#ffffff', chip: 'bg-crit/15 text-crit ring-crit/30', dot: 'bg-crit' },
  disconnected: { label: 'Disconnected', fill: '#6b7a90', ink: '#ffffff', chip: 'bg-off/20 text-ink-2 ring-off/40', dot: 'bg-off' },
  pending: { label: 'Awaiting reading', fill: '#cdb98f', ink: '#2a2110', chip: 'bg-pending/15 text-pending ring-pending/30', dot: 'bg-pending' },
};

/** Sensor value that means "no reading" (after compensation could not fill it). */
export const isMissingValue = (v: number | null | undefined) => v === null || v === undefined || !Number.isFinite(v) || v === -127 || v === 85 || v === 0;
