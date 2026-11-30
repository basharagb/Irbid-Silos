#!/usr/bin/env node
// Builds the data file used by the public demo (GitHub Pages).
//
// It only READS from the running Irbid API (GET requests) and saves the answers
// exactly as the API sent them, so the demo shows real readings from the database.
// Nothing is written to the database.
//
//   node scripts/make-demo-snapshot.mjs            # API on http://localhost:3000
//   API_URL=http://host:3000 HISTORY_HOURS=48 node scripts/make-demo-snapshot.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = (process.env.API_URL || 'http://localhost:3000').replace(/\/$/, '');
const HISTORY_HOURS = Number(process.env.HISTORY_HOURS || 48);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'front_end', 'demo-data', 'snapshot.json');

async function get(p, params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) (Array.isArray(v) ? v : [v]).forEach(x => qs.append(k, String(x)));
  const url = `${API}${p}${qs.size ? `?${qs}` : ''}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const round = v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const roundRow = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, round(v)]));

console.log(`Reading from ${API} …`);
const candidates = Array.from({ length: 400 }, (_, i) => i + 1);

const latestAvg = (await Promise.all(chunks(candidates, 100).map(c => get('/readings/avg/latest/by-silo-number', { silo_number: c })))).flat();
const silos = [...new Set(latestAvg.map(r => r.silo_number))].sort((a, b) => a - b);
console.log(`  latest readings: ${latestAvg.length} rows, ${silos.length} silos`);

const perCable = (await Promise.all(chunks(silos, 50).map(c => get('/readings/latest/by-silo-number', { silo_number: c })))).flat();
console.log(`  per-cable readings: ${perCable.length} rows`);

const levels = (await Promise.all(chunks(silos, 50).map(c => get('/silos/level-estimate/by-number', { silo_number: c })))).flat();
console.log(`  level estimates: ${levels.length} rows`);

const alertsRaw = await get('/alerts/active');
const alerts = Array.isArray(alertsRaw) ? alertsRaw : (alertsRaw.data ?? []);
console.log(`  active alerts: ${alerts.length}`);

const envTemp = await get('/env_temp').catch(() => []);
const health = await get('/health').catch(() => null);

// History: the last HISTORY_HOURS hours before the newest reading in the database.
const newest = Math.max(...latestAvg.map(r => new Date(r.timestamp).getTime()));
const end = new Date(newest + 60 * 60 * 1000);
const start = new Date(newest - HISTORY_HOURS * 60 * 60 * 1000);
const fmt = d => d.toISOString().slice(0, 16);
const history = (
  await Promise.all(chunks(silos, 25).map(c => get('/readings/avg/by-silo-number', { silo_number: c, start: fmt(start), end: fmt(end) })))
).flat();
console.log(`  history: ${history.length} rows (${fmt(start)} → ${fmt(end)} UTC)`);

const snapshot = {
  capturedAt: new Date().toISOString(),
  database: health?.data?.database ?? null,
  thresholds: health?.data?.thresholds ?? { warn: 35, critical: 40 },
  newestReading: new Date(newest).toISOString(),
  historyWindow: { start: start.toISOString(), end: end.toISOString() },
  latestAvg: latestAvg.map(roundRow),
  perCable: perCable.map(roundRow),
  levels: levels.map(roundRow),
  alerts: alerts.map(roundRow),
  envTemp,
  history: history.map(roundRow),
};

await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(snapshot));
const kb = Math.round(Buffer.byteLength(JSON.stringify(snapshot)) / 1024);
console.log(`Saved ${path.relative(root, out)} (${kb} KB)`);
