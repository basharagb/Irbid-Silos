// ==============================
// 🌡️ Environment (cottage) temperatures — real readings only
//
// The environment sensors sit on their own slaves (21 = inside, 22 = outside).
// Their readings are stored in `env_readings` (slave_id, temperature_c, polled_at).
// When there are no readings the endpoints return an empty list; nothing is made up.
// ==============================
import { pool } from '../../infrastructure/database/db.js';
import { handleError } from '../../infrastructure/utils/errorHandler.js';
import { intList } from '../../infrastructure/utils/queryParams.js';

const TABLE = 'env_readings';

async function tableExists() {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
    [TABLE]
  );
  return rows[0].n > 0;
}

const toRow = r => ({
  slave_id: r.slave_id,
  temperature_c: r.temperature_c === null ? null : Number(r.temperature_c),
  timestamp: new Date(r.polled_at).toISOString(),
});

export class EnvironmentController {
  // GET /env_temp  -> [{ slave_id, temperature_c, timestamp }] latest per environment slave
  async getLatest(req, res) {
    try {
      if (!(await tableExists())) return res.json([]);
      const slaves = intList(req.query.slave_id);
      const [rows] = await pool.query(
        `SELECT e.slave_id, e.temperature_c, e.polled_at
           FROM ${TABLE} e
           JOIN (SELECT slave_id, MAX(polled_at) AS max_at FROM ${TABLE} GROUP BY slave_id) last
             ON last.slave_id = e.slave_id AND last.max_at = e.polled_at
          ${slaves.length ? 'WHERE e.slave_id IN (?)' : ''}
          ORDER BY e.slave_id`,
        slaves.length ? [slaves] : []
      );
      const seen = new Set();
      res.json(rows.filter(r => !seen.has(r.slave_id) && seen.add(r.slave_id)).map(toRow));
    } catch (err) {
      handleError(res, err);
    }
  }

  // GET /env_temp/history?slave_id=21&start=...&end=...
  async getHistory(req, res) {
    try {
      if (!(await tableExists())) return res.json([]);
      const slaves = intList(req.query.slave_id);
      const where = [];
      const params = [];
      if (slaves.length) {
        where.push('slave_id IN (?)');
        params.push(slaves);
      }
      if (req.query.start) {
        where.push('polled_at >= ?');
        params.push(req.query.start);
      }
      if (req.query.end) {
        where.push('polled_at <= ?');
        params.push(req.query.end);
      }
      const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 5000, 1), 50000);
      const [rows] = await pool.query(
        `SELECT slave_id, temperature_c, polled_at FROM ${TABLE}
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY polled_at ASC
          LIMIT ${limit}`,
        params
      );
      res.json(rows.map(toRow));
    } catch (err) {
      handleError(res, err);
    }
  }
}
