import { scan, scanEngine } from '@/store/scan';
import { scheduleTicker } from '@/store/schedules';
import { syncTicker } from '@/store/mainSync';
import { silos } from '@/store/silos';
import { prefs } from '@/store/prefs';
import { consumeFreshStart } from './clearCaches';

// Background work that runs for the whole signed-in session, independent of the page shown.
let started = false;

export function startServices() {
  if (started) return;
  started = true;
  // Every silo's latest reading, straight from the API — except right after "Clear all caches":
  // then every silo stays wheat (awaiting reading) until a run or a click reads it.
  if (!consumeFreshStart()) void silos.hydrate();
  scanEngine.restore(); // resume an automatic run interrupted by a reload (a paused run stays paused)
  // Nothing to resume → start a new automatic run right after sign-in; every silo is read
  // in order with a fresh request for its latest reading.
  if (scan.get().phase === 'idle' && prefs.get().autoStartRun) scanEngine.start({ trigger: 'user' });
  scheduleTicker.start();
  syncTicker.start();
}

export function stopServices() {
  if (!started) return;
  started = false;
  scanEngine.dispose();
  scheduleTicker.stop();
  syncTicker.stop();
  silos.clear();
}
