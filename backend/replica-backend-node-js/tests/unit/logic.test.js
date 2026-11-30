// Unit tests for the pure logic (no database needed): node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateFill, kmeans2 } from '../../src/presentation/controllers/siloLevelController.js';
import { evaluateSnapshot } from '../../src/application/services/AlertService.js';
import { stateForTemp, isDisconnectTemp } from '../../src/infrastructure/utils/thresholds.js';
import { intList, parseTimeParam } from '../../src/infrastructure/utils/queryParams.js';
import { verifyPassword } from '../../src/infrastructure/repositories/UserRepository.js';
import { pool } from '../../src/infrastructure/database/db.js';
import { pool as optimizedPool } from '../../src/infrastructure/database/optimizedDb.js';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

test.after(async () => {
  await Promise.allSettled([pool.end(), optimizedPool.end()]);
});

test('thresholds: warn 35, critical 40, -127/null disconnected', () => {
  assert.equal(stateForTemp(34.99), 'normal');
  assert.equal(stateForTemp(35), 'warn');
  assert.equal(stateForTemp(39.9), 'warn');
  assert.equal(stateForTemp(40), 'critical');
  assert.equal(stateForTemp(-127), 'disconnect');
  assert.equal(stateForTemp(null), 'disconnect');
  assert.ok(isDisconnectTemp(undefined));
  assert.ok(!isDisconnectTemp(0));
});

test('kmeans2 splits two groups', () => {
  const { centroids } = kmeans2([20, 21, 22, 30, 31, 32]);
  assert.deepEqual(centroids.map(c => Math.round(c)), [21, 31]);
});

test('fill estimate: warm grain at the bottom, cool air on top', () => {
  // levels 0..4 are grain (warm), 5..7 air (cool)
  const est = estimateFill({ 0: 30, 1: 30.5, 2: 31, 3: 30.2, 4: 30.8, 5: 18, 6: 17.5, 7: 17 });
  assert.equal(est.fill_index_float, 4.5); // boundary flip right above level 4
  assert.equal(est.fill_percent, 56.3);
  assert.equal(est.cluster_means.material, 30.5);
});

test('fill estimate: fewer than 2 valid levels gives no value', () => {
  const est = estimateFill({ 0: 25, 1: -127, 2: null });
  assert.equal(est.fill_percent, null);
  assert.equal(est.valid_count, 1);
});

test('alert evaluation per level: max across cables, disconnected if any cable is -127', () => {
  const cables = new Map([
    [1, { 0: 22, 1: 36, 2: 41, 3: 25, 4: -127, 5: 20, 6: 20, 7: 20 }],
    [2, { 0: 23, 1: 30, 2: 30, 3: 35.5, 4: 26, 5: 20, 6: 20, 7: 20 }],
  ]);
  const { masks, maxTemp } = evaluateSnapshot(cables);
  assert.equal(masks.critical, 1 << 2);
  assert.equal(masks.warn, (1 << 1) | (1 << 3));
  assert.equal(masks.disconnect, 1 << 4);
  assert.equal(maxTemp.critical, 41);
  assert.equal(maxTemp.warn, 36);
});

test('alert evaluation: all normal gives no alerts', () => {
  const { masks } = evaluateSnapshot(new Map([[1, { 0: 20, 1: 21, 2: 22, 3: 23, 4: 24, 5: 25, 6: 26, 7: 27 }]]));
  assert.deepEqual(masks, { critical: 0, warn: 0, disconnect: 0 });
});

test('query params', () => {
  assert.deepEqual(intList(['1', '2', 'x', '2']), [1, 2]);
  assert.deepEqual(intList('3,4'), [3, 4]);
  assert.equal(parseTimeParam('2026-11-29T13:00:00Z').toISOString(), '2026-11-29T13:00:00.000Z');
  assert.equal(parseTimeParam('nonsense'), undefined);
  assert.equal(parseTimeParam(''), null);
});

test('passwords: bcrypt and Werkzeug pbkdf2 hashes from the original system', async () => {
  const b = await bcrypt.hash('secret', 4);
  assert.ok(await verifyPassword('secret', b));
  assert.ok(!(await verifyPassword('wrong', b)));

  const salt = 'abc123';
  const hex = crypto.pbkdf2Sync('secret', salt, 1000, 32, 'sha256').toString('hex');
  const werkzeug = `pbkdf2:sha256:1000$${salt}$${hex}`;
  assert.ok(await verifyPassword('secret', werkzeug));
  assert.ok(!(await verifyPassword('wrong', werkzeug)));
  assert.ok(!(await verifyPassword('secret', 'plain-text')));
});
