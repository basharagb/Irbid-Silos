/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SYNC_SERIAL_URL?: string;
  readonly VITE_SYNC_MAIN_URL?: string;
  /** "true" builds the public demo (GitHub Pages): API answers come from demo-data/snapshot.json. */
  readonly VITE_DEMO?: string;
}

/** true only in the public demo build (VITE_DEMO=true), replaced at build time. */
declare const __DEMO__: boolean;

/** Demo builds only: details of the bundled snapshot (see vite.config.ts). */
declare const __DEMO_META__: { capturedAt: string; newestReading: string; database: string | null } | null;

declare module '*/demo-data/snapshot.json' {
  const value: unknown;
  export default value;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
