// ==============================
// 📱 SMS gateway + receivers list
// ==============================
import { pool } from '../../infrastructure/database/db.js';
import { env } from '../../infrastructure/config/env.js';
import { logger } from '../../infrastructure/config/logger.js';

export const PHONE = /^\+?\d{8,15}$/;
export const cleanPhone = p => String(p || '').replace(/[\s-]/g, '');

export async function callGateway(path, init = {}) {
  if (!env.SMS_GATEWAY_URL) {
    const err = new Error('SMS gateway is not configured (set SMS_GATEWAY_URL in the backend .env)');
    err.status = 503;
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${env.SMS_GATEWAY_URL}${path}`, { ...init, signal: ctrl.signal });
    const text = await res.text();
    let body = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* plain text answer */
    }
    return { status: res.status, ok: res.ok, body };
  } catch (cause) {
    const err = new Error(ctrl.signal.aborted ? 'SMS gateway did not answer in 15 s' : `SMS gateway unreachable: ${cause.message}`);
    err.status = 502;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendSms(to, message) {
  const r = await callGateway('/sms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: cleanPhone(to), message }),
  });
  if (!r.ok) {
    const err = new Error(`SMS gateway answered HTTP ${r.status}`);
    err.status = 502;
    throw err;
  }
  return r.body;
}

export async function ensureReceiversTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sms_receivers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      phone VARCHAR(20) NOT NULL UNIQUE,
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

export async function listReceivers({ activeOnly = false } = {}) {
  await ensureReceiversTable();
  const [rows] = await pool.query(`SELECT id, name, phone, active, created_at FROM sms_receivers ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY name`);
  return rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, active: Boolean(r.active), created_at: r.created_at }));
}

/** Texts every active receiver; never throws (alerts must not fail because of SMS). */
export async function notifyReceivers(message) {
  if (!env.SMS_GATEWAY_URL || !env.SMS_ALERTS) return { sent: 0, skipped: true };
  let sent = 0;
  for (const r of await listReceivers({ activeOnly: true })) {
    try {
      await sendSms(r.phone, message);
      sent++;
    } catch (err) {
      logger.error(`SMS to ${r.name} failed: ${err.message}`);
    }
  }
  return { sent };
}
