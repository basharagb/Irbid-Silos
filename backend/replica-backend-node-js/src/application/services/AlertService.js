// ==============================
// 🚨 Alerts — read side (/alerts/active) and the alert monitor
//
// /alerts/active follows the original Python endpoint: one row per active alert,
// with the silo's 8 levels as they were at the alert time (latest reading per
// sensor inside the look-back window, MAX across cables per level).
//
// The monitor turns the latest readings into rows of the `alerts` table:
// one active row per (silo, type) with a bit mask of the affected levels.
// It only touches rows it owns (sensor_id IS NULL AND level_index IS NULL),
// so per-sensor alerts written by another service are left alone.
// ==============================
import { pool } from '../../infrastructure/database/db.js';
import { usesRawTable } from '../../infrastructure/database/rawSource.js';
import { notifyReceivers } from './SmsService.js';
import { ReadingRepository } from '../../infrastructure/repositories/ReadingRepository.js';

const readingRepo = new ReadingRepository();
import { env } from '../../infrastructure/config/env.js';
import { logger } from '../../infrastructure/config/logger.js';
import { formatLevelsRow } from '../../infrastructure/utils/responseFormatters.js';
import { isDisconnectTemp, CRITICAL_TEMP, WARN_TEMP } from '../../infrastructure/utils/thresholds.js';

const iso = d => (d ? new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);

function levelsFromMask(levelIndex, levelMask) {
  if (levelIndex !== null && levelIndex !== undefined) return [Number(levelIndex)];
  const mask = Number(levelMask || 0);
  const out = [];
  for (let i = 0; i < 8; i++) if (mask & (1 << i)) out.push(i);
  return out.length ? out : null;
}

async function alertsTableExists() {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'alerts'"
  );
  return rows[0].n > 0;
}

/**
 * Levels 0..7 of each silo at each anchor time.
 * requests: [{ key, siloId, anchor: Date }]
 * Returns Map(key -> {lvl: temp|null})
 */
async function snapshotLevels(requests, windowHours) {
  const out = new Map();
  if (!requests.length) return out;
  const windowMs = windowHours * 3600_000;
  // Sensors of each silo, so every query uses the (sensor_id, time) index
  const siloIds = [...new Set(requests.map(r => r.siloId))];
  const [sensorRows] = await pool.query(
    'SELECT s.id, c.silo_id FROM sensors s JOIN cables c ON c.id = s.cable_id WHERE c.silo_id IN (?)',
    [siloIds]
  );
  const sensorsBySilo = new Map();
  for (const r of sensorRows) {
    if (!sensorsBySilo.has(r.silo_id)) sensorsBySilo.set(r.silo_id, []);
    sensorsBySilo.get(r.silo_id).push(r.id);
  }

  // Latest raw readings first (what the live view uses), hourly readings as fallback
  const sources = (await usesRawTable()) ? [{ table: 'readings_raw', ts: 'polled_at' }, { table: 'readings', ts: 'hour_start' }] : [{ table: 'readings', ts: 'hour_start' }];
  const pending = new Set(requests.map(r => r.key));

  for (const src of sources) {
    if (!pending.size) break;
    const bySilo = new Map();
    // One small indexed query per silo, limited to that silo's own alert times
    for (const siloId of siloIds) {
      const reqs = requests.filter(r => r.siloId === siloId && pending.has(r.key));
      const sensorIds = sensorsBySilo.get(siloId);
      if (!reqs.length || !sensorIds?.length) continue;
      const from = new Date(Math.min(...reqs.map(r => r.anchor.getTime())) - windowMs);
      const to = new Date(Math.max(...reqs.map(r => r.anchor.getTime())) + 1000);
      const [rows] = await pool.query(
        `SELECT r.sensor_id, r.value_c, r.${src.ts} AS ts, s.sensor_index
           FROM ${src.table} r
           JOIN sensors s ON s.id = r.sensor_id
          WHERE r.sensor_id IN (?) AND r.${src.ts} >= ? AND r.${src.ts} < ?
          ORDER BY r.${src.ts} DESC, r.id DESC`,
        [sensorIds, from, to]
      );
      bySilo.set(siloId, rows);
    }
    for (const req of requests) {
      if (!pending.has(req.key)) continue;
      const upper = req.anchor.getTime() + 1000; // anchors are stored to the second
      const lower = req.anchor.getTime() - windowMs;
      const latestPerSensor = new Map();
      for (const row of bySilo.get(req.siloId) || []) {
        const t = new Date(row.ts).getTime();
        if (t >= upper || t < lower || latestPerSensor.has(row.sensor_id)) continue;
        latestPerSensor.set(row.sensor_id, row);
      }
      if (!latestPerSensor.size) continue;
      const levels = {};
      for (const row of latestPerSensor.values()) {
        const v = row.value_c === null ? null : Math.round(Number(row.value_c) * 100) / 100;
        if (v === null) continue;
        const cur = levels[row.sensor_index];
        if (cur === undefined || v > cur) levels[row.sensor_index] = v;
      }
      const complete = {};
      for (let l = 0; l < 8; l++) complete[l] = levels[l] ?? null;
      out.set(req.key, complete);
      pending.delete(req.key);
    }
  }
  return out;
}

/** Rows for GET /alerts/active (same shape as the original Python API). */
export async function getActiveAlertRows({ windowHours = 2 } = {}) {
  if (!(await alertsTableExists())) return [];
  const [alerts] = await pool.query(
    `SELECT a.id, a.silo_id, a.level_index, a.level_mask, a.limit_type, a.first_seen_at, a.last_seen_at,
            s.silo_number, sg.name AS group_name
       FROM alerts a
       JOIN silos s ON s.id = a.silo_id
       LEFT JOIN silo_groups sg ON sg.id = s.silo_group_id
      WHERE a.status = 'active'
      ORDER BY COALESCE(a.last_seen_at, a.first_seen_at) DESC, a.id DESC`
  );
  if (!alerts.length) return [];

  const requests = alerts.map(a => ({
    key: a.id,
    siloId: a.silo_id,
    anchor: new Date(a.last_seen_at || a.first_seen_at || Date.now()),
  }));
  const snapshots = await snapshotLevels(requests, windowHours);

  return alerts.map((a, i) => {
    const anchor = requests[i].anchor;
    const row = formatLevelsRow(
      { silo_number: a.silo_number, group_name: a.group_name },
      null,
      iso(anchor),
      snapshots.get(a.id) || {}
    );
    row.alert_type = a.limit_type;
    row.affected_levels = levelsFromMask(a.level_index, a.level_mask);
    row.active_since = iso(a.first_seen_at);
    return row;
  });
}

// ==============================
// 🛰️ Alert monitor
// ==============================

/**
 * Latest snapshot of every silo — the same data the live map shows
 * (/readings/latest/by-silo-number). A cable with no reading counts as disconnected.
 * Returns Map(siloId -> { ts: Date, cables: Map(cableId|key -> {lvl: value}) })
 */
async function latestSnapshots() {
  const [cableRows] = await pool.query(
    'SELECT c.id AS cable_id, c.cable_index, si.id AS silo_id, si.silo_number FROM cables c JOIN silos si ON si.id = c.silo_id'
  );
  const numbers = [...new Set(cableRows.map(r => r.silo_number))];
  if (!numbers.length) return new Map();
  const latest = await readingRepo.findLatestBySiloNumber(numbers);

  const silos = new Map();
  for (const row of latest) {
    let silo = silos.get(row.silo.id);
    if (!silo) silos.set(row.silo.id, (silo = { ts: new Date(0), cables: new Map() }));
    const ts = new Date(row.timestamp);
    if (ts > silo.ts) silo.ts = ts;
    silo.cables.set(`c${row.cable_number}`, row.levels);
  }
  // Silos with readings: every cable they own must be present, otherwise it is disconnected
  for (const c of cableRows) {
    const silo = silos.get(c.silo_id);
    if (silo && !silo.cables.has(`c${c.cable_index}`)) silo.cables.set(`c${c.cable_index}`, {});
  }
  return silos;
}

/** Which levels are critical / warn / disconnected in one snapshot. */
export function evaluateSnapshot(cables) {
  const masks = { critical: 0, warn: 0, disconnect: 0 };
  const maxTemp = { critical: null, warn: null, disconnect: null };
  for (let lvl = 0; lvl < 8; lvl++) {
    let max = null;
    let disconnected = false;
    for (const levels of cables.values()) {
      const v = levels[lvl];
      if (isDisconnectTemp(v)) disconnected = true;
      else if (max === null || v > max) max = v;
    }
    if (disconnected) masks.disconnect |= 1 << lvl;
    if (max !== null && max >= CRITICAL_TEMP) {
      masks.critical |= 1 << lvl;
      maxTemp.critical = Math.max(maxTemp.critical ?? -Infinity, max);
    } else if (max !== null && max >= WARN_TEMP) {
      masks.warn |= 1 << lvl;
      maxTemp.warn = Math.max(maxTemp.warn ?? -Infinity, max);
    }
  }
  return { masks, maxTemp };
}

// The first pass after start-up only catches up with the database: no SMS for old alerts
let firstRun = true;

const THRESHOLD = { critical: () => CRITICAL_TEMP, warn: () => WARN_TEMP, disconnect: () => -127 };

export async function runAlertMonitorOnce() {
  if (!(await alertsTableExists())) return { skipped: 'no alerts table' };
  const snapshots = await latestSnapshots();
  const [activeRows] = await pool.query(
    `SELECT id, silo_id, limit_type, level_mask, last_seen_at, n_consecutive
       FROM alerts
      WHERE status = 'active' AND sensor_id IS NULL AND level_index IS NULL`
  );
  const active = new Map(activeRows.map(r => [`${r.silo_id}:${r.limit_type}`, r]));
  let opened = 0;
  let cleared = 0;
  let updated = 0;
  const newCritical = [];

  for (const [siloId, snap] of snapshots) {
    const { masks, maxTemp } = evaluateSnapshot(snap.cables);
    for (const type of ['critical', 'warn', 'disconnect']) {
      const key = `${siloId}:${type}`;
      const row = active.get(key);
      active.delete(key);
      if (masks[type]) {
        if (row) {
          if (row.last_seen_at && new Date(row.last_seen_at).getTime() >= snap.ts.getTime() - 999 && Number(row.level_mask) === masks[type]) continue;
          await pool.query(
            `UPDATE alerts SET level_mask = ?, last_seen_at = ?, last_value_c = ?, value_c = ?,
                    n_consecutive = COALESCE(n_consecutive, 0) + 1, ok_count = 0
              WHERE id = ?`,
            [masks[type], snap.ts, maxTemp[type], maxTemp[type], row.id]
          );
          updated++;
        } else {
          await pool.query(
            `INSERT INTO alerts (silo_id, level_mask, limit_type, threshold_c, n_consecutive, first_seen_at, last_seen_at,
                                 last_value_c, value_c, ok_count, status)
             VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, 0, 'active')`,
            [siloId, masks[type], type, THRESHOLD[type](), snap.ts, snap.ts, maxTemp[type], maxTemp[type]]
          );
          opened++;
          if (type === 'critical') newCritical.push({ siloId, maxTemp: maxTemp[type], ts: snap.ts });
        }
      } else if (row) {
        await pool.query(`UPDATE alerts SET status = 'cleared', cleared_at = ?, ok_count = COALESCE(ok_count, 0) + 1 WHERE id = ?`, [
          snap.ts,
          row.id,
        ]);
        cleared++;
      }
    }
  }
  // Silos that no longer have readings keep their alerts (we know nothing new about them)
  if (newCritical.length && !firstRun) {
    const [rows] = await pool.query('SELECT id, silo_number FROM silos WHERE id IN (?)', [newCritical.map(c => c.siloId)]);
    const num = new Map(rows.map(r => [r.id, r.silo_number]));
    const text = `Irbid Silos – CRITICAL: ${newCritical.map(c => `silo ${num.get(c.siloId)} ${c.maxTemp?.toFixed(1)}°C`).join(', ')}`;
    const { sent } = await notifyReceivers(text);
    if (sent) logger.info(`📱 Critical-alert SMS sent to ${sent} receiver(s)`);
  }
  firstRun = false;
  return { silos: snapshots.size, opened, updated, cleared };
}

let timer = null;
let running = false;

export function startAlertMonitor() {
  if (!env.ALERT_MONITOR || timer) return;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const res = await runAlertMonitorOnce();
      if (res.opened || res.cleared) logger.info(`🚨 Alert monitor: ${res.opened} opened, ${res.cleared} cleared (${res.silos} silos)`);
      else logger.debug(`🚨 Alert monitor: ${JSON.stringify(res)}`);
    } catch (err) {
      logger.error(`Alert monitor failed: ${err.message}`);
    } finally {
      running = false;
    }
  };
  void tick();
  timer = setInterval(tick, env.ALERT_MONITOR_INTERVAL_MS);
  timer.unref?.();
  logger.info(`🚨 Alert monitor on (every ${Math.round(env.ALERT_MONITOR_INTERVAL_MS / 1000)} s, warn ${WARN_TEMP} °C, critical ${CRITICAL_TEMP} °C)`);
}

export function stopAlertMonitor() {
  if (timer) clearInterval(timer);
  timer = null;
}
