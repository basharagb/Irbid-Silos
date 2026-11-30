import { useEffect, useRef } from 'react';
import { useAlerts } from '@/store/polled';
import { prefs } from '@/store/prefs';

let audioCtx: AudioContext | null = null;

/** Short two-tone alarm (no audio file needed). */
export function playAlarm() {
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    [0, 0.28].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = i ? 660 : 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.26);
    });
  } catch {
    /* audio blocked until the user interacts with the page */
  }
}

/** Sound + desktop notification when a critical alert appears that was not there before. */
export function useAlertNotifier() {
  const { data } = useAlerts();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const critical = data.filter(a => a.type === 'critical');
    const ids = new Set(critical.map(a => `${a.silo}`));
    if (seen.current === null) {
      seen.current = ids; // first answer is the baseline, not "new"
      return;
    }
    const fresh = critical.filter(a => !seen.current!.has(`${a.silo}`));
    seen.current = ids;
    if (!fresh.length) return;
    const p = prefs.get();
    if (p.alertSound) playAlarm();
    if (p.desktopNotifications && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('Irbid Silos · critical temperature', {
        body: fresh.map(a => `Silo ${a.silo}${a.maxTemp !== null ? ` – ${a.maxTemp.toFixed(1)} °C` : ''}`).join(', '),
        tag: 'irbid-critical',
      });
    }
  }, [data]);
}

/** Signs out after the idle time chosen in Settings (0 = never). */
export function useIdleSignOut(onTimeout: () => void) {
  useEffect(() => {
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      const min = prefs.get().sessionTimeoutMin;
      if (min > 0 && Date.now() - last > min * 60_000) onTimeout();
    }, 15_000);
    return () => {
      events.forEach(e => window.removeEventListener(e, bump));
      clearInterval(t);
    };
  }, [onTimeout]);
}
