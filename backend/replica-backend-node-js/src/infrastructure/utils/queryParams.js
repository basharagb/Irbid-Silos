// ==============================
// 🔧 Query-string helpers shared by every route
// ==============================
import { responseFormatter } from './responseFormatter.js';

/** ?silo_number=1&silo_number=2 or ?silo_number=1,2 -> [1, 2] (unique, valid integers only) */
export function intList(value) {
  const raw = Array.isArray(value) ? value : value === undefined || value === '' ? [] : String(value).split(',');
  return [...new Set(raw.map(v => Number.parseInt(String(v).trim(), 10)).filter(Number.isFinite))];
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a time parameter into a Date.
 * - With a zone ("...Z", "+03:00") the instant is exact.
 * - Without one ("2026-11-29T16:00") it is read as the server's local time,
 *   which is the site's local time.
 * The database pool then writes the Date in the database time zone (UTC).
 */
export function parseTimeParam(value) {
  if (value === undefined || value === null || value === '') return null;
  let s = String(value).trim().replace(' ', 'T');
  if (DATE_ONLY.test(s)) s += 'T00:00';
  // With a zone the instant is exact; without one JS reads "YYYY-MM-DDTHH:mm" as local time
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const TIME_KEYS = ['start', 'end', 'window_start', 'window_end', 'start_date', 'end_date'];

/** Express middleware: turns time query params into Date objects, 400 on garbage. */
export function timeParams(req, res, next) {
  for (const key of TIME_KEYS) {
    if (!(key in req.query)) continue;
    const parsed = parseTimeParam(Array.isArray(req.query[key]) ? req.query[key][0] : req.query[key]);
    if (parsed === undefined) {
      return res.status(400).json(responseFormatter.error(`Invalid "${key}" date/time: ${req.query[key]}`, 400));
    }
    req.query[key] = parsed;
  }
  next();
}
