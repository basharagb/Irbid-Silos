// ==============================
// 📊 Silo fill-level estimate — port of the original Python endpoint
//
// One temperature profile per silo (levels 0..7 = average across cables of the
// latest raw readings), split into two clusters with 1-D k-means (k = 2).
// The warmer cluster is the grain ("material"), the cooler one is air.
// The topmost material level gives the fill index (0..8) and percentage.
// Silos without readings are left out (no value is invented).
// ==============================
import { pool } from '../../infrastructure/database/db.js';
import { ReadingRepository } from '../../infrastructure/repositories/ReadingRepository.js';
import { handleError } from '../../infrastructure/utils/errorHandler.js';
import { intList } from '../../infrastructure/utils/queryParams.js';
import { isDisconnectTemp } from '../../infrastructure/utils/thresholds.js';

const readingRepo = new ReadingRepository();

const isValid = t => !isDisconnectTemp(t);

/** Tiny 1-D k-means for k = 2 (same as the Python version). */
export function kmeans2(values, maxIter = 50) {
  if (values.length <= 1) {
    const c = values.length ? values[0] : null;
    return { labels: values.map(() => 0), centroids: [c, c] };
  }
  let c0 = Math.min(...values);
  let c1 = Math.max(...values);
  for (let i = 0; i < maxIter; i++) {
    const g0 = [];
    const g1 = [];
    for (const v of values) (Math.abs(v - c0) <= Math.abs(v - c1) ? g0 : g1).push(v);
    const n0 = g0.length ? g0.reduce((a, b) => a + b, 0) / g0.length : c0;
    const n1 = g1.length ? g1.reduce((a, b) => a + b, 0) / g1.length : c1;
    const done = Math.abs(n0 - c0) < 1e-9 && Math.abs(n1 - c1) < 1e-9;
    c0 = n0;
    c1 = n1;
    if (done) break;
  }
  return { labels: values.map(v => (Math.abs(v - c0) <= Math.abs(v - c1) ? 0 : 1)), centroids: [c0, c1] };
}

const round = (v, d) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);

/** {0..7 -> temp|null} -> fill estimate (same rules as the Python version). */
export function estimateFill(levels) {
  const ordered = Array.from({ length: 8 }, (_, lvl) => [lvl, levels[lvl] ?? null]);
  const valid = ordered.filter(([, t]) => isValid(t)).map(([lvl, t]) => [lvl, Number(t)]);
  if (valid.length < 2) {
    const assignments = Object.fromEntries(ordered.map(([lvl, t]) => [lvl, isValid(t) ? 'material' : null]));
    return { fill_index_float: null, fill_percent: null, cluster_means: { air: null, material: null }, assignments, valid_count: valid.length };
  }
  const { labels, centroids } = kmeans2(valid.map(([, t]) => t));
  const [c0, c1] = centroids;
  const matLabel = c0 >= c1 ? 0 : 1;
  const cMat = c0 >= c1 ? c0 : c1;
  const cAir = c0 >= c1 ? c1 : c0;

  const assignments = {};
  valid.forEach(([lvl], i) => (assignments[lvl] = labels[i] === matLabel ? 'material' : 'air'));
  for (const [lvl] of ordered) if (!(lvl in assignments)) assignments[lvl] = null;

  const matLevels = Object.entries(assignments).filter(([, tag]) => tag === 'material').map(([lvl]) => Number(lvl));
  let fill = 0;
  if (matLevels.length) {
    const top = Math.max(...matLevels);
    let nextAir = null;
    for (let lv = top + 1; lv < 8; lv++) {
      if (assignments[lv] === 'air') {
        nextAir = lv;
        break;
      }
    }
    fill = nextAir === top + 1 ? top + 0.5 : top + 1;
  }
  fill = Math.max(0, Math.min(8, fill));
  return {
    fill_index_float: round(fill, 2),
    fill_percent: round((fill / 8) * 100, 1),
    cluster_means: { air: round(cAir, 2), material: round(cMat, 2) },
    assignments,
    valid_count: valid.length,
  };
}

async function allSiloNumbers() {
  const [rows] = await pool.query('SELECT silo_number FROM silos ORDER BY silo_number');
  return rows.map(r => r.silo_number);
}

async function numbersForIds(ids) {
  if (!ids.length) return [];
  const [rows] = await pool.query('SELECT silo_number FROM silos WHERE id IN (?)', [ids]);
  return rows.map(r => r.silo_number);
}

async function estimateRows(siloNumbers, { start = null, end = null, debug = false } = {}) {
  if (!siloNumbers.length) return [];
  const profiles = await readingRepo.findLatestAvgBySiloNumber(siloNumbers, start, end);
  const out = profiles.map(p => {
    const est = estimateFill(p.levels);
    const row = {
      silo_group: p.group_name ?? null,
      silo_number: p.silo_number,
      timestamp: new Date(p.timestamp).toISOString(),
    };
    for (let lvl = 0; lvl < 8; lvl++) row[`level_${lvl}`] = round(p.levels[lvl], 2);
    row.fill_index_float = est.fill_index_float;
    row.fill_percent = est.fill_percent;
    row.cluster_means = est.cluster_means;
    if (debug) {
      row.assignments = est.assignments;
      row.valid_count = est.valid_count;
    }
    return row;
  });
  return out.sort((a, b) => a.silo_number - b.silo_number);
}

const options = q => ({
  start: q.window_start ?? null,
  end: q.window_end ?? null,
  debug: ['1', 'true', 'yes'].includes(String(q.debug || '').toLowerCase()),
});

export class SiloLevelController {
  // GET /silos/level-estimate?silo_id=1&silo_id=2  (default: every silo)
  async getLevelEstimate(req, res) {
    try {
      const ids = intList(req.query.silo_id);
      const numbers = ids.length ? await numbersForIds(ids) : await allSiloNumbers();
      res.json(await estimateRows(numbers, options(req.query)));
    } catch (err) {
      handleError(res, err);
    }
  }

  // GET /silos/level-estimate/by-number?silo_number=12&silo_number=13  (default: every silo)
  async getLevelEstimateByNumber(req, res) {
    try {
      const numbers = intList(req.query.silo_number);
      res.json(await estimateRows(numbers.length ? numbers : await allSiloNumbers(), options(req.query)));
    } catch (err) {
      handleError(res, err);
    }
  }
}
