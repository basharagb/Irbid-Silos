import dotenv from 'dotenv';

// ✅ تحميل متغيرات البيئة من .env
dotenv.config();

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const bool = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  // 5000 is taken by macOS AirPlay Receiver, so the default is 3000
  PORT: num(process.env.PORT, 3000),
  HOST: process.env.HOST || '0.0.0.0',

  // 🗄️ إعدادات قاعدة البيانات
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_USER: process.env.DB_USER || 'root',
  // Both spellings are accepted (.env uses DB_PASS, older code used DB_PASSWORD)
  DB_PASSWORD: process.env.DB_PASSWORD ?? process.env.DB_PASS ?? '',
  DB_NAME: process.env.DB_NAME || 'silos_irbid_lite',
  DB_PORT: num(process.env.DB_PORT, 3306),
  // Timestamps in the database are UTC (what the poller writes)
  DB_TIMEZONE: process.env.DB_TIMEZONE || '+00:00',

  // 🌡️ Temperature thresholds (same as the original system: warn 35 °C, critical 40 °C)
  WARN_TEMP: num(process.env.WARN_TEMP, 35),
  CRITICAL_TEMP: num(process.env.CRITICAL_TEMP, 40),

  // 🚨 Alert monitor: turns the latest readings into rows of the `alerts` table.
  // Turn it off if another service (e.g. the poller) already writes alerts.
  ALERT_MONITOR: bool(process.env.ALERT_MONITOR, true),
  ALERT_MONITOR_INTERVAL_MS: num(process.env.ALERT_MONITOR_INTERVAL_MS, 60_000),

  // 📱 GSM/SMS gateway (requests to /sms are forwarded here). Empty = not configured.
  SMS_GATEWAY_URL: (process.env.SMS_GATEWAY_URL || '').replace(/\/+$/, ''),
  // Text the SMS receivers when a new critical alert opens (needs SMS_GATEWAY_URL)
  SMS_ALERTS: bool(process.env.SMS_ALERTS, true),

  // 🔐 Auth
  JWT_SECRET: process.env.JWT_SECRET || 'irbid-silos-change-me',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',

  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
};
