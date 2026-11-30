import { API_BASE } from '@/config/api';
import { storage } from '@/lib/storage';

/** The API token from /login (a JWT), sent with every API request. */
function authHeader(): Record<string, string> {
  const token = storage.get<{ token?: string } | null>('auth', null)?.token;
  return token && token.split('.').length === 3 ? { Authorization: `Bearer ${token}` } : {};
}

// Thin fetch wrapper used by every service:
//  - never served from the browser HTTP cache (cache: 'no-store' + a _t buster)
//  - per-request timeout
//  - every in-flight request can be aborted at once (used when caches are cleared,
//    so a late response can never repopulate cleared data)
//  - tracks API health for the status indicator

export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

type Params = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

const inFlight = new Set<AbortController>();

// --- API health -------------------------------------------------------------
export interface ApiHealth {
  lastOk: number | null;
  lastError: number | null;
  lastErrorMessage: string | null;
}
let health: ApiHealth = { lastOk: null, lastError: null, lastErrorMessage: null };
const healthListeners = new Set<() => void>();
const setHealth = (patch: Partial<ApiHealth>) => {
  health = { ...health, ...patch };
  healthListeners.forEach(l => l());
};
export const apiHealth = {
  get: () => health,
  subscribe: (l: () => void) => {
    healthListeners.add(l);
    return () => healthListeners.delete(l);
  },
};

// ---------------------------------------------------------------------------
export function buildUrl(path: string, params: Params = {}, base = API_BASE): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach(v => qs.append(key, String(v)));
    else qs.append(key, String(value));
  }
  qs.append('_t', String(Date.now()));
  return `${base}${path}?${qs.toString()}`;
}

/** The API's own error text ({message} or {error}) when it sent one. */
async function errorFromResponse(res: Response): Promise<string> {
  let text = '';
  try {
    text = await res.text();
  } catch {
    /* body unreadable */
  }
  let detail = '';
  try {
    const body = text ? JSON.parse(text) : null;
    detail = typeof body?.message === 'string' ? body.message : typeof body?.error === 'string' ? body.error : '';
  } catch {
    /* not JSON */
  }
  // The dev/preview proxy answers 500/502 with an empty body when the backend is down
  if (!detail && !text && [500, 502, 503, 504].includes(res.status)) return 'API server not reachable – is the backend running?';
  return detail ? `${detail} (HTTP ${res.status})` : `HTTP ${res.status} ${res.statusText}`.trim();
}

async function request(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  inFlight.add(controller);
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs);
  try {
    const headers = { ...authHeader(), ...(init.headers as Record<string, string> | undefined) };
    const options: RequestInit = { ...init, headers, cache: 'no-store', signal: controller.signal };
    // __DEMO__ is a build-time constant, so normal builds drop the demo module and its data entirely
    const res = __DEMO__ ? await (await import('@/demo/demoApi')).demoFetch(url, options) : await fetch(url, options);
    if (!res.ok) {
      const message = await errorFromResponse(res);
      setHealth({ lastError: Date.now(), lastErrorMessage: message });
      throw new HttpError(message, res.status);
    }
    setHealth({ lastOk: Date.now() });
    return res;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const reason = controller.signal.reason;
    const timedOut = reason instanceof DOMException && reason.name === 'TimeoutError';
    const cancelled = controller.signal.aborted && !timedOut;
    const message = timedOut
      ? `Timed out after ${Math.round(timeoutMs / 1000)}s`
      : cancelled
        ? 'Request cancelled'
        : 'Network error – the server could not be reached';
    if (!cancelled) setHealth({ lastError: Date.now(), lastErrorMessage: message });
    throw new HttpError(message, 0);
  } finally {
    clearTimeout(timer);
    inFlight.delete(controller);
  }
}

export async function getJson<T>(path: string, params?: Params, timeoutMs = 30_000): Promise<T> {
  const res = await request(buildUrl(path, params), { method: 'GET', headers: { Accept: 'application/json' } }, timeoutMs);
  return (await res.json()) as T;
}

export async function postJson<T>(url: string, body: unknown, timeoutMs = 15_000): Promise<{ status: number; data: T | null }> {
  return sendJson<T>('POST', url, body, timeoutMs);
}

export async function sendJson<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown, timeoutMs = 15_000): Promise<{ status: number; data: T | null }> {
  const res = await request(url, body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
  const text = await res.text();
  let data: T | null = null;
  try {
    data = text ? (JSON.parse(text) as T) : null;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

/** Cancel every request that is still running. */
export function abortAllRequests(): void {
  inFlight.forEach(c => c.abort());
  inFlight.clear();
}

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Unknown error');
