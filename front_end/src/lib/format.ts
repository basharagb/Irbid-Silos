import { format, formatDistanceToNowStrict } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { prefs, toUnit, unitSuffix } from '@/store/prefs';

const is12h = () => prefs.get().timeFormat === '12h';

export const cn = (...inputs: ClassValue[]) => clsx(inputs);

/** Value in °C from the API, shown in the unit chosen in Settings. */
export const formatTemp = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${toUnit(v).toFixed(digits)}${unitSuffix()}`;

export const formatDateTime = (d: Date | string | number | null | undefined) => {
  if (d === null || d === undefined) return '—';
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? '—' : format(date, is12h() ? 'yyyy-MM-dd hh:mm:ss a' : 'yyyy-MM-dd HH:mm:ss');
};

export const formatShortDateTime = (d: Date | string | number | null | undefined) => {
  if (d === null || d === undefined) return '—';
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? '—' : format(date, is12h() ? 'MMM d, h:mm a' : 'MMM d, HH:mm');
};

export const formatClock = (d: Date) => format(d, is12h() ? 'hh:mm:ss a' : 'HH:mm:ss');

export const timeAgo = (d: Date | number | null | undefined) => {
  if (d === null || d === undefined) return 'never';
  const date = d instanceof Date ? d : new Date(d);
  const s = Math.round((Date.now() - date.getTime()) / 1000);
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${formatDistanceToNowStrict(date)} ago`;
};

export const formatDuration = (ms: number) => {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

export const formatEta = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
};
