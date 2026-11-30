import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CalendarClock, CheckCircle2, CloudOff, Gauge, Home, Pause, Play, RotateCcw, Sun, Zap } from 'lucide-react';
import { ALL_SILOS, isKnownSilo } from '@/config/layout';
import { TIMING } from '@/config/api';
import { isRunActive, scan, scanEngine, useScan } from '@/store/scan';

const scanEngineState = () => scan.get();
import { useSchedules, nextEvent } from '@/store/schedules';
import { useHydration, useSiloCounts } from '@/store/silos';
import { useEnv } from '@/store/polled';
import { reloadReadingsFromApi } from '@/lib/clearCaches';
import { STATUS, type SiloStatus } from '@/lib/status';
import { cn, formatClock, formatEta } from '@/lib/format';
import { AnimatedNumber, Button, ProgressRing, Segmented, Switch } from '@/components/ui/primitives';
import { useAuth } from '@/context/session';

// --- Reading controls ------------------------------------------------------------------

export function ReadingControls({ fastPage = false }: { fastPage?: boolean }) {
  const st = useScan(s => s);
  const active = isRunActive(st);
  const [siloInput, setSiloInput] = useState('');
  const [fast, setFast] = useState(fastPage);
  // Fast live reading page: the run goes at 2 s per silo while this page is open — a run that is
  // already going (e.g. the one started at sign-in) is sped up in place, otherwise a fast run starts.
  // Leaving the page puts the run back to the normal 24 s.
  useEffect(() => {
    if (!fastPage) return;
    const st = scanEngineState();
    scanEngine.setFast(true);
    if (!isRunActive(st) && st.phase !== 'paused') scanEngine.start({ fast: true });
    return () => scanEngine.setFast(false);
  }, [fastPage]);
  const { user } = useAuth();
  const schedulesCfg = useSchedules(c => c);
  const next = nextEvent(schedulesCfg);

  const total = ALL_SILOS.length;
  const mainProgress = st.phase === 'completed' ? 100 : (st.index / total) * 100;
  const retryProgress = st.disconnected.length ? ((st.retryPosition + 1) / Math.max(1, st.disconnected.length)) * 100 : 0;
  const progress = st.phase === 'retrying' ? retryProgress : mainProgress;
  const eta = st.phase === 'running' ? (total - st.index) * (st.fast ? TIMING.fastReadMs : TIMING.autoReadMs) : 0;

  const goToSilo = () => {
    const n = Number(siloInput);
    if (isKnownSilo(n)) {
      scanEngine.select(n);
      setSiloInput('');
    }
  };

  return (
    <div className="space-y-4">
      <Segmented
        className="w-full"
        value={st.mode}
        onChange={m => scanEngine.setMode(m)}
        options={[
          { value: 'manual', label: 'Manual' },
          { value: 'auto', label: 'Automatic' },
        ]}
      />

      <AnimatePresence mode="wait" initial={false}>
        {st.mode === 'manual' ? (
          <motion.div key="manual" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-3">
            <p className="text-sm text-ink-2">Click any silo on the map to read it from the API (≈{TIMING.manualReadMs / 1000} s).</p>
            <form
              className="flex gap-2"
              onSubmit={e => {
                e.preventDefault();
                goToSilo();
              }}
            >
              <input className="field num" inputMode="numeric" placeholder="Silo number" value={siloInput} onChange={e => setSiloInput(e.target.value.replace(/\D/g, ''))} aria-label="Silo number" />
              <Button type="submit" variant="primary" disabled={!isKnownSilo(Number(siloInput)) || st.manualSilo !== null}>
                Read
              </Button>
            </form>
            {siloInput && !isKnownSilo(Number(siloInput)) && <p className="text-xs text-warn">No silo {siloInput} on this site.</p>}
            <AnimatePresence>
              {st.manualSilo !== null && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <WindowBar label={`Reading silo ${st.manualSilo}`} startedAt={st.windowStartedAt} ms={st.windowMs} />
                </motion.div>
              )}
            </AnimatePresence>
            {st.phase === 'paused' && <p className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">An automatic run is paused at silo {ALL_SILOS[st.index]}. Switch to Automatic to resume it.</p>}
          </motion.div>
        ) : (
          <motion.div key="auto" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-4">
            <div className="flex items-center gap-4">
              <ProgressRing value={progress} tone={st.phase === 'retrying' ? 'warn' : st.phase === 'completed' ? 'ok' : 'accent'}>
                <div className="text-center leading-tight">
                  <div className="num text-base font-bold">{Math.round(progress)}%</div>
                  <div className="text-[9px] uppercase tracking-wider text-ink-3">{st.phase === 'retrying' ? `retry ${st.retryCycle}` : 'run'}</div>
                </div>
              </ProgressRing>
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <PhaseLine />
                {st.phase === 'running' && (
                  <div className="text-xs text-ink-3">
                    {st.index}/{total} read · ETA {formatEta(eta)}
                  </div>
                )}
                {st.phase === 'retrying' && (
                  <div className="text-xs text-ink-3">
                    Cycle {st.retryCycle}/{TIMING.maxRetryCycles} · {st.retryPosition + 1}/{st.disconnected.length} silos
                  </div>
                )}
                {st.disconnected.length > 0 && st.phase !== 'retrying' && (
                  <div className="text-xs text-warn">
                    {st.disconnected.length} disconnected{st.phase === 'completed' ? ' after retries' : ' (retried at the end)'}
                  </div>
                )}
              </div>
            </div>

            {active && st.readingSilo !== null && <WindowBar label={`Silo ${st.readingSilo}`} startedAt={st.windowStartedAt} ms={st.windowMs} />}

            <div className="flex flex-wrap gap-2">
              {active ? (
                <Button variant="secondary" icon={<Pause className="h-4 w-4" />} onClick={() => scanEngine.pause()}>
                  Pause
                </Button>
              ) : (
                <Button variant="primary" icon={<Play className="h-4 w-4" />} onClick={() => scanEngine.start({ fast })}>
                  {st.phase === 'paused' ? `Resume at silo ${ALL_SILOS[st.index]}` : st.phase === 'completed' ? 'Start new run' : 'Start automatic run'}
                </Button>
              )}
              {(active || st.phase === 'paused') && (
                <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => scanEngine.restart({ fast })}>
                  Restart
                </Button>
              )}
              {active && !st.follow && (
                <Button variant="ghost" onClick={() => scanEngine.followRun()}>
                  Follow run
                </Button>
              )}
            </div>

            {(fastPage || user?.role === 'admin') && !active && st.phase !== 'paused' && (
              <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-ink-2">
                <span className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-gold" /> IT fast run ({TIMING.fastReadMs / 1000} s per silo)
                </span>
                <Switch checked={fast} onChange={setFast} label="IT fast run" />
              </label>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-2 rounded-xl bg-raised/60 px-3 py-2 text-xs text-ink-2">
        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-accent" />
        {!next ? (
          <span>Daily schedules are off</span>
        ) : next.active ? (
          <span>
            In <b className="text-ink">{next.name}</b> window until {next.time}
          </span>
        ) : (
          <span>
            Next automatic run <b className="text-ink">{next.time}</b> ({formatEta(next.minutes * 60_000)})
          </span>
        )}
      </div>
    </div>
  );
}

function PhaseLine() {
  const st = useScan(s => s);
  const map: Record<string, { text: string; cls: string; icon: JSX.Element }> = {
    idle: { text: 'Ready', cls: 'text-ink-2', icon: <Gauge className="h-4 w-4" /> },
    running: { text: st.readingSilo ? `Reading silo ${st.readingSilo}` : 'Running', cls: 'text-accent', icon: <span className="h-2 w-2 animate-ping rounded-full bg-accent" /> },
    retrying: { text: st.readingSilo ? `Retrying silo ${st.readingSilo}` : 'Retrying disconnected silos', cls: 'text-warn', icon: <RotateCcw className="h-4 w-4 animate-spin [animation-duration:2.5s]" /> },
    paused: { text: `Paused at silo ${ALL_SILOS[st.index]}`, cls: 'text-warn', icon: <Pause className="h-4 w-4" /> },
    completed: { text: `Completed ${st.completedAt ? formatClock(new Date(st.completedAt)) : ''}`, cls: 'text-ok', icon: <CheckCircle2 className="h-4 w-4" /> },
  };
  const m = map[st.phase];
  return (
    <AnimatePresence mode="wait">
      <motion.div key={m.text} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className={cn('flex items-center gap-2 font-semibold', m.cls)}>
        {m.icon}
        <span className="truncate">{m.text}</span>
        {st.trigger === 'schedule' && (st.phase === 'running' || st.phase === 'retrying') && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent">scheduled</span>}
        {st.fast && (st.phase === 'running' || st.phase === 'retrying') && <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] text-gold">fast</span>}
      </motion.div>
    </AnimatePresence>
  );
}

/** Linear countdown of the current reading window. */
function WindowBar({ label, startedAt, ms }: { label: string; startedAt: number | null; ms: number }) {
  if (!startedAt) return null;
  const elapsed = Math.min(ms, Date.now() - startedAt);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px] text-ink-3">
        <span>{label}</span>
        <span>{Math.round(ms / 1000)} s window</span>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-line/60">
        <motion.div
          key={startedAt}
          className="absolute inset-y-0 left-0 rounded-full bg-accent"
          initial={{ width: `${(elapsed / ms) * 100}%` }}
          animate={{ width: '100%' }}
          transition={{ duration: (ms - elapsed) / 1000, ease: 'linear' }}
        />
      </div>
    </div>
  );
}

// --- Status counters ------------------------------------------------------------------------

export function StatusCounters() {
  const counts = useSiloCounts();
  const total = ALL_SILOS.length;
  const items: SiloStatus[] = ['normal', 'warning', 'critical', 'disconnected', 'pending'];
  return (
    <>
    {/* Phones: one compact strip */}
    <div className="panel grid grid-cols-5 divide-x divide-line/50 overflow-hidden sm:hidden">
      {items.map(s => (
        <div key={s} className="relative flex flex-col items-center gap-0.5 px-1 py-2.5">
          <span className="relative flex h-2 w-2">
            {counts[s] > 0 && (s === 'critical' || s === 'warning') && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-70" style={{ background: STATUS[s].fill }} />}
            <span className="relative h-2 w-2 rounded-full" style={s === 'pending' ? { border: '1.5px dashed rgba(205,185,143,0.9)' } : { background: STATUS[s].fill }} />
          </span>
          <span className="num text-xl font-black leading-tight" style={counts[s] && s !== 'normal' && s !== 'pending' ? { color: STATUS[s].fill } : undefined}>
            <AnimatedNumber value={counts[s]} digits={0} />
          </span>
          <span className="text-[9.5px] font-semibold uppercase tracking-wide text-ink-3">{SHORT_LABEL[s]}</span>
          <span className="absolute inset-x-0 bottom-0 h-0.5" style={{ background: STATUS[s].fill, opacity: counts[s] ? 0.8 : 0.15 }} />
        </div>
      ))}
    </div>
    <div className="hidden gap-3 sm:grid sm:grid-cols-3 md:grid-cols-5">
      {items.map((s, i) => (
        <motion.div
          key={s}
          initial={{ opacity: 0, y: 18, rotateX: -25 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ delay: 0.06 * i, type: 'spring', stiffness: 200, damping: 20 }}
          whileHover={{ y: -4, rotateX: 6, rotateY: -6, scale: 1.02 }}
          style={{ transformPerspective: 700 }}
          className="panel relative overflow-hidden px-4 py-3"
        >
          <motion.span
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full blur-2xl"
            style={{ background: STATUS[s].fill }}
            animate={{ opacity: counts[s] ? [0.12, 0.28, 0.12] : 0.05, scale: counts[s] ? [1, 1.25, 1] : 1 }}
            transition={{ duration: s === 'critical' ? 1.6 : 4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div className="label-caps flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span className="relative flex h-2 w-2">
              {counts[s] > 0 && (s === 'critical' || s === 'warning') && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-70" style={{ background: STATUS[s].fill }} />}
              <span className="relative h-2 w-2 rounded-full" style={s === 'pending' ? { border: '1.5px dashed rgba(205,185,143,0.9)' } : { background: STATUS[s].fill }} />
            </span>
            <span className="truncate xl:hidden">{SHORT_LABEL[s]}</span>
            <span className="hidden truncate xl:inline">{STATUS[s].label}</span>
          </div>
          <motion.div key={counts[s]} initial={{ scale: 1.25, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }} className="mt-1 origin-left text-2xl font-black">
            <AnimatedNumber value={counts[s]} digits={0} />
          </motion.div>
          <div className="absolute inset-x-0 bottom-0 h-1 bg-line/40">
            <motion.div className="h-full" style={{ background: STATUS[s].fill }} animate={{ width: `${(counts[s] / total) * 100}%` }} transition={{ type: 'spring', stiffness: 60, damping: 16 }} />
          </div>
        </motion.div>
      ))}
    </div>
    </>
  );
}

const SHORT_LABEL: Record<SiloStatus, string> = { normal: 'Normal', warning: 'Warning', critical: 'Critical', disconnected: 'Offline', pending: 'Waiting' };

// --- Environment temperatures ----------------------------------------------------------------

export function EnvTemps() {
  const env = useEnv();
  const tile = (label: string, icon: JSX.Element, r: { temperature: number; status: string } | null | undefined) => (
    <div className="flex items-center gap-2.5 rounded-xl border border-line/60 bg-raised/50 px-3 py-2">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/10 text-accent">{icon}</span>
      <div className="leading-tight">
        <div className="label-caps !text-[10px]">{label}</div>
        <div className="text-sm font-bold">
          {r ? r.status === 'disconnected' ? <span className="text-ink-3">Disconnected</span> : <AnimatedNumber value={r.temperature} suffix="°C" /> : env.loading && !env.data ? <span className="inline-block h-4 w-12 animate-pulse rounded bg-line/60" /> : <span className="text-ink-3">—</span>}
        </div>
      </div>
    </div>
  );
  return (
    <div className="flex flex-wrap gap-2" title={env.error ? `Environment API: ${env.error}` : undefined}>
      {tile('Inside', <Home className="h-4 w-4" />, env.data?.inside)}
      {tile('Outside', <Sun className="h-4 w-4" />, env.data?.outside)}
    </div>
  );
}

// --- Loading banner ----------------------------------------------------------------------

export function HydrationBar() {
  const h = useHydration(s => s);
  const show = h.running || Boolean(h.error);
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className={cn('panel flex flex-wrap items-center gap-3 px-4 py-3', h.error && 'border-crit/40')}>
            {h.error ? <CloudOff className="h-4 w-4 text-crit" /> : <span className="h-2 w-2 animate-ping rounded-full bg-accent" />}
            <span className="text-sm font-medium">{h.error ?? 'Loading the latest readings from the API'}</span>
            {!h.error && (
              <>
                <div className="relative h-1.5 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-line/60">
                  <motion.div className="absolute inset-y-0 left-0 rounded-full bg-accent" animate={{ width: `${(h.done / h.total) * 100}%` }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
                </div>
                <span className="num text-xs text-ink-3">
                  {h.done}/{h.total}
                </span>
              </>
            )}
            {h.error && (
              <Button size="sm" variant="secondary" onClick={() => void reloadReadingsFromApi()}>
                Try again
              </Button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SectionHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-3">
      <AlertTriangle className="h-3.5 w-3.5" />
      {children}
    </div>
  );
}
