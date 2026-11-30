// Every URL the app calls. The browser always talks to same-origin paths; the
// dev/preview server proxies them to the backend (see vite.config.ts).

export const API_BASE = '/api';

/** Public demo build (GitHub Pages): no backend, answers come from a real data snapshot. */
export const IS_DEMO = __DEMO__;
export const DEMO_META = IS_DEMO ? __DEMO_META__ : null;
/** SMS goes through the backend, which forwards it to the site's GSM gateway. */
export const SMS_URL = `${API_BASE}/sms`;

export const ENDPOINTS = {
  login: '/login',
  alertsActive: '/alerts/active',
  /** Latest reading per silo, averaged over its cables (S1–S8 + colors). */
  latestAvg: '/readings/avg/latest/by-silo-number',
  /** Latest reading per silo with every cable's sensors (maintenance view). */
  latestPerCable: '/readings/latest/by-silo-number',
  /** Historical averaged readings: ?silo_number=..&start=..&end=.. */
  historyAvg: '/readings/avg/by-silo-number',
  envTemp: '/env_temp',
  levelEstimate: '/silos/level-estimate/by-number',
} as const;

/** Optional push of readings to the main (ERP) system; off when either URL is empty. */
export const MAIN_SYSTEM_SYNC = {
  serialUrl: (import.meta.env.VITE_SYNC_SERIAL_URL as string | undefined)?.trim() ?? '',
  mainUrl: (import.meta.env.VITE_SYNC_MAIN_URL as string | undefined)?.trim() ?? '',
};
export const isMainSystemSyncConfigured = () => Boolean(MAIN_SYSTEM_SYNC.serialUrl && MAIN_SYSTEM_SYNC.mainUrl);

// Timings carried over from the original site.
export const TIMING = {
  /** Time a silo stays "being read" during an automatic run. */
  autoReadMs: 24_000,
  /** Same, for the IT fast run. */
  fastReadMs: 2_000,
  /** Minimum duration of a manual reading (animation). */
  manualReadMs: 3_000,
  /** Time per silo while retrying disconnected silos. */
  retryReadMs: 12_000,
  /** Pause between retry cycles. */
  retryCyclePauseMs: 5_000,
  /** Maximum retry cycles for disconnected silos. */
  maxRetryCycles: 6,
  /** Refresh of alerts, environment temperature and grain level. */
  pollMs: 30_000,
} as const;
