// ==============================
// 📡 Where "latest" readings come from
//
// The live endpoints read `readings_raw` (every poll). Some databases only have
// the hourly `readings` table (e.g. a history import). In that case — table
// missing or empty — the same queries run on `readings`, using hour_start as
// the reading time, exactly like the original Python API did.
// Only the table choice is remembered (for 30 s), never any reading.
// ==============================
import { pool } from './db.js';
import { logger } from '../config/logger.js';

const HOURLY_AS_RAW = '(SELECT id, sensor_id, value_c, hour_start AS polled_at, NULL AS poll_run_id FROM readings)';
const CHECK_EVERY_MS = 30_000;

let state = { useRaw: true, checkedAt: 0 };
let pending = null;

async function detect() {
  const [[t]] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'readings_raw'"
  );
  if (!t.n) return false;
  const [rows] = await pool.query('SELECT 1 FROM readings_raw LIMIT 1');
  return rows.length > 0;
}

export async function usesRawTable() {
  if (Date.now() - state.checkedAt < CHECK_EVERY_MS) return state.useRaw;
  if (!pending) {
    pending = detect()
      .then(useRaw => {
        if (useRaw !== state.useRaw) {
          logger.info(useRaw ? '📡 Latest readings: readings_raw' : '📡 readings_raw missing or empty — latest readings come from the hourly readings table');
        }
        state = { useRaw, checkedAt: Date.now() };
        return useRaw;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** Rewrites a query on readings_raw so it runs on the hourly table when needed. */
export async function latestSql(sql) {
  return (await usesRawTable()) ? sql : sql.replace(/\breadings_raw\b/g, HOURLY_AS_RAW);
}

/** A pool-like object whose queries on readings_raw fall back to readings. */
export const latestPool = {
  async query(sql, params) {
    return pool.query(await latestSql(sql), params);
  },
};
