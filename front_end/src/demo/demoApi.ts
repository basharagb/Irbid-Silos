// Public demo (GitHub Pages) only: there is no backend there, so API requests are
// answered from demo-data/snapshot.json — real API answers captured from the Irbid
// database by scripts/make-demo-snapshot.mjs. Nothing is invented: a silo or a time
// that is not in the snapshot gets the same empty answer the API would give.
// Writes (SMS, receivers, password) are refused: the demo is read-only.
// This file is only bundled when VITE_DEMO=true.

type Row = Record<string, unknown> & { silo_number: number; timestamp?: string };

export interface Snapshot {
  capturedAt: string;
  database: string | null;
  thresholds: { warn: number; critical: number };
  newestReading: string;
  historyWindow: { start: string; end: string };
  latestAvg: Row[];
  perCable: Row[];
  levels: Row[];
  alerts: Row[];
  envTemp: unknown[];
  history: Row[];
}

let snapshotPromise: Promise<Snapshot> | null = null;
export const loadSnapshot = () => (snapshotPromise ??= import('../../demo-data/snapshot.json').then(m => m.default as unknown as Snapshot));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const readOnly = () => json(403, { message: 'Not available in the demo (read-only)' });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function bySilo(rows: Row[], params: URLSearchParams) {
  const wanted = new Set(params.getAll('silo_number').map(Number));
  return wanted.size ? rows.filter(r => wanted.has(r.silo_number)) : [];
}

/** Answer one request the way the Irbid API would, from the snapshot. */
export async function demoFetch(url: string, init: RequestInit): Promise<Response> {
  const u = new URL(url, location.origin);
  const path = u.pathname.replace(/^.*?\/api(?=\/)/, '');
  const method = (init.method ?? 'GET').toUpperCase();
  const params = u.searchParams;
  const signal = init.signal;

  // A little network delay, so loading states look the way they do on site
  await sleep(120 + Math.random() * 380);
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');

  const snap = await loadSnapshot();

  if (method !== 'GET') {
    if (path === '/login') return json(200, { message: 'Demo sign-in', user: { id: 1, username: 'demo', role: 'admin' } });
    return readOnly();
  }

  switch (path) {
    case '/readings/avg/latest/by-silo-number':
      return json(200, bySilo(snap.latestAvg, params));
    case '/readings/latest/by-silo-number':
      return json(200, bySilo(snap.perCable, params));
    case '/silos/level-estimate/by-number':
      return json(200, bySilo(snap.levels, params));
    case '/readings/avg/by-silo-number': {
      const start = new Date(params.get('start') ?? 0).getTime();
      const end = new Date(params.get('end') ?? Date.now()).getTime();
      return json(
        200,
        bySilo(snap.history, params).filter(r => {
          const t = new Date(r.timestamp ?? 0).getTime();
          return t >= start && t <= end;
        }),
      );
    }
    case '/alerts/active':
      return json(200, snap.alerts);
    case '/env_temp':
      return json(200, snap.envTemp);
    case '/health':
      return json(200, {
        success: true,
        message: 'Demo snapshot',
        data: { system: 'Irbid Silos API (demo snapshot)', database: snap.database, alert_monitor: false, sms_gateway: false, thresholds: snap.thresholds },
        timestamp: snap.capturedAt,
      });
    case '/sms/receivers':
      return json(200, []);
    default:
      return json(404, { message: 'Not available in the demo' });
  }
}
