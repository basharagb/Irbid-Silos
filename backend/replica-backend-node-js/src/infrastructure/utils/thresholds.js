// ==============================
// 🌡️ One place for temperature thresholds and status colours
// Same rules as the original Python system: warn >= 35 °C, critical >= 40 °C,
// -127 (or no value) = disconnected sensor.
// ==============================
import { env } from '../config/env.js';

export const WARN_TEMP = env.WARN_TEMP;
export const CRITICAL_TEMP = env.CRITICAL_TEMP;

export const STATUS_COLORS = {
  normal: '#46d446',
  warn: '#c7c150',
  critical: '#d14141',
  disconnect: '#8c9494',
};

export const DISCONNECT_SENTINELS = new Set([-127]);

export function isDisconnectTemp(temp) {
  if (temp === null || temp === undefined || temp === '') return true;
  const t = Number(temp);
  if (!Number.isFinite(t)) return true;
  return DISCONNECT_SENTINELS.has(t);
}

/** 'disconnect' | 'critical' | 'warn' | 'normal' */
export function stateForTemp(temp, product = null) {
  if (isDisconnectTemp(temp)) return 'disconnect';
  const t = Number(temp);
  const warn = Number(product?.temp_warn) || WARN_TEMP;
  const crit = Number(product?.temp_critical) || CRITICAL_TEMP;
  if (t >= crit) return 'critical';
  if (t >= warn) return 'warn';
  return 'normal';
}

export const colorForState = state => STATUS_COLORS[state] || STATUS_COLORS.disconnect;

export const STATE_RANK = { disconnect: 4, critical: 3, warn: 2, normal: 1 };

export function worstState(states) {
  let worst = 'normal';
  for (const s of states) if ((STATE_RANK[s] || 0) > (STATE_RANK[worst] || 0)) worst = s;
  return worst;
}
