import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Layers, Radio, RefreshCw, Thermometer } from 'lucide-react';
import { usePrefs } from '@/store/prefs';
import { TIMING } from '@/config/api';
import { SILO_SHAPE } from '@/config/layout';
import { fetchFillEstimate, levelsFromPercent } from '@/services/environment';
import { silos, statusOf, useSilo } from '@/store/silos';
import { STATUS, statusFromApiColor } from '@/lib/status';
import { cn, formatDateTime, timeAgo } from '@/lib/format';
import { AnimatedNumber, StatusChip, useNow } from '@/components/ui/primitives';

const T_MIN = 10;
const T_MAX = 50;

export function useFillPercent(silo: number, refreshKey = 0) {
  const [state, setState] = useState<{ silo: number; value: number | null; measuredAt: Date | null; loading: boolean }>({ silo, value: null, measuredAt: null, loading: true });
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const est = await fetchFillEstimate(silo);
      if (alive) setState({ silo, value: est.percent, measuredAt: est.measuredAt, loading: false });
    };
    setState(s => ({ silo, value: s.silo === silo ? s.value : null, measuredAt: s.silo === silo ? s.measuredAt : null, loading: true }));
    void load();
    const t = setInterval(load, TIMING.pollMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [silo, refreshKey]);
  return state.silo === silo ? state : { silo, value: null, measuredAt: null, loading: true };
}

export function Inspector({ silo, reading, caption }: { silo: number; reading: boolean; caption: string }) {
  const entry = useSilo(silo);
  const r = entry.reading;
  const status = statusOf(entry);
  const [refreshKey, setRefreshKey] = useState(0);
  const fill = useFillPercent(silo, refreshKey);
  const showTimes = usePrefs(p => p.showTimestamps);
  useNow(5000);
  const refresh = () => {
    setRefreshKey(k => k + 1);
    void silos.refresh(silo);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="label-caps flex items-center gap-1.5">
            {reading ? <Radio className="h-3 w-3 animate-blink text-accent" /> : null}
            {caption}
          </div>
          <AnimatePresence mode="wait">
            <motion.div
              key={silo}
              initial={{ opacity: 0, x: -12, filter: 'blur(4px)' }}
              animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, x: 12, filter: 'blur(4px)' }}
              transition={{ duration: 0.28 }}
              className="mt-1 flex items-baseline gap-2"
            >
              <span className="text-4xl font-black tracking-tight">{silo}</span>
              <span className="text-sm text-ink-3">
                {SILO_SHAPE.get(silo) === 'square' ? 'Interstice silo' : 'Round silo'}
                {r?.group ? ` · ${r.group}` : ''}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>
        <StatusChip status={status} />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Metric label="Max" value={r?.maxTemp ?? null} icon={<Thermometer className="h-3.5 w-3.5" />} tone={status} />
        <Metric label="Average" value={r?.avgTemp ?? null} />
        <Metric label="Fill" value={fill.value} suffix="%" digits={0} loading={fill.loading && fill.value === null} icon={<Layers className="h-3.5 w-3.5" />} />
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-4">
        <SensorStack sensors={r?.sensors ?? null} colors={r?.sensorColors ?? []} reading={reading} silo={silo} />
        <GrainVessel percent={fill.value} reading={reading} silo={silo} />
      </div>

      <div className="space-y-1.5 rounded-xl bg-raised/60 px-3 py-2 text-xs text-ink-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {r?.readingTime ? (showTimes ? `Sensors measured ${formatDateTime(r.readingTime)}` : 'Sensors measured') : entry.loading ? 'Loading from API…' : 'No reading yet'}
          </span>
          <button type="button" onClick={refresh} disabled={entry.loading} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-accent transition hover:bg-accent/10 disabled:opacity-50" title="Fetch the latest recorded reading for this silo">
            <RefreshCw className={cn('h-3.5 w-3.5', entry.loading && 'animate-spin')} />
            Refresh
          </button>
        </div>
        {showTimes && (
          <div className="flex items-center justify-between gap-2 text-ink-3">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              {fill.measuredAt ? `Grain level measured ${formatDateTime(fill.measuredAt)}` : fill.loading ? 'Grain level loading…' : 'No grain-level estimate'}
            </span>
            {r && <span>received {timeAgo(r.receivedAt)}</span>}
          </div>
        )}
      </div>
      {r?.source === 'unreachable' && <div className="rounded-xl bg-crit/10 px-3 py-2 text-xs text-crit">The API did not answer for this silo ({r.error}). It is shown as disconnected.</div>}
    </div>
  );
}

function Metric({ label, value, suffix = '°C', digits = 1, icon, tone, loading }: { label: string; value: number | null; suffix?: string; digits?: number; icon?: React.ReactNode; tone?: keyof typeof STATUS; loading?: boolean }) {
  return (
    <div className="rounded-xl border border-line/60 bg-raised/50 px-3 py-2.5">
      <div className="label-caps flex items-center gap-1">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-lg font-bold" style={tone && value !== null ? { color: STATUS[tone].fill } : undefined}>
        {loading ? <span className="inline-block h-5 w-12 animate-pulse rounded bg-line/60" /> : <AnimatedNumber value={value} digits={digits} suffix={suffix} />}
      </div>
    </div>
  );
}

export function SensorStack({ sensors, colors, reading, silo }: { sensors: number[] | null; colors: string[]; reading: boolean; silo: number }) {
  // S8 at the top, S1 at the bottom (as in the original cylinder)
  const order = [7, 6, 5, 4, 3, 2, 1, 0];
  return (
    <div className="space-y-1.5">
      {order.map((i, row) => {
        const v = sensors?.[i] ?? null;
        const missing = v === null || v === -127 || v <= 0;
        const st = sensors === null ? 'pending' : missing ? 'disconnected' : statusFromApiColor(colors[i]);
        const pct = missing ? 0 : Math.max(4, Math.min(100, ((v - T_MIN) / (T_MAX - T_MIN)) * 100));
        return (
          <motion.div
            key={`${silo}-${i}`}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: row * 0.035, duration: 0.3 }}
            className="grid grid-cols-[2.2rem_1fr_4.2rem] items-center gap-2"
          >
            <span className="num text-[11px] font-semibold text-ink-3">S{i + 1}</span>
            <div className={cn('relative h-5 overflow-hidden rounded-md bg-raised ring-1 ring-inset ring-line/60', reading && 'shimmer')}>
              <motion.div
                className="absolute inset-y-0 left-0 rounded-md"
                initial={{ width: 0 }}
                animate={{ width: `${pct}%`, backgroundColor: STATUS[st].fill }}
                transition={{ width: { type: 'spring', stiffness: 80, damping: 18, delay: row * 0.04 }, backgroundColor: { duration: 0.6 } }}
                style={{ boxShadow: `0 0 12px -2px ${STATUS[st].fill}` }}
              />
              {[35, 40].map(t => (
                <span key={t} className="absolute inset-y-0 w-px bg-ink/25" style={{ left: `${((t - T_MIN) / (T_MAX - T_MIN)) * 100}%` }} title={`${t} °C`} />
              ))}
            </div>
            <span className={cn('num text-right text-xs font-semibold', missing ? 'text-ink-3' : 'text-ink')}>
              {sensors === null ? '—' : missing ? 'Off' : <AnimatedNumber value={v} suffix="°" />}
            </span>
          </motion.div>
        );
      })}
      <div className="grid grid-cols-[2.2rem_1fr_4.2rem] gap-2 pt-0.5 text-[10px] text-ink-3">
        <span />
        <div className="flex justify-between">
          <span>{T_MIN}°</span>
          <span>marks at 35° · 40°</span>
          <span>{T_MAX}°</span>
        </div>
      </div>
    </div>
  );
}

/** Silo-shaped vessel showing the grain level from the API, 8 levels of 12.5 %. */
export function GrainVessel({ percent, reading, silo }: { percent: number | null; reading: boolean; silo: number }) {
  const W = 84;
  const H = 214;
  const bodyTop = 26;
  const bodyBottom = H - 22;
  const bodyH = bodyBottom - bodyTop;
  const levels = levelsFromPercent(percent);
  const target = percent ?? 0;
  const [shown, setShown] = useState(target);

  // While a silo is being read, pour from empty up to the API value (as the original did).
  useEffect(() => {
    if (!reading) {
      setShown(target);
      return;
    }
    setShown(0);
    const t = setTimeout(() => setShown(target), 350);
    return () => clearTimeout(t);
  }, [reading, target, silo]);

  const fillY = bodyBottom - (bodyH * shown) / 100;

  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={W + 26} height={H} viewBox={`-4 0 ${W + 26} ${H}`} aria-label={`Grain level ${percent === null ? 'unknown' : `${percent.toFixed(0)}%`}`}>
        <defs>
          <clipPath id={`vessel-${silo}`}>
            <path d={`M6 ${bodyTop + 10} Q6 ${bodyTop} 16 ${bodyTop - 4} L${W / 2} 6 L${W - 16} ${bodyTop - 4} Q${W - 6} ${bodyTop} ${W - 6} ${bodyTop + 10} L${W - 6} ${bodyBottom} L6 ${bodyBottom} Z`} />
          </clipPath>
          <linearGradient id={`grain-${silo}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'rgb(var(--gold))', stopOpacity: 0.95 }} />
            <stop offset="100%" style={{ stopColor: 'rgb(var(--gold))', stopOpacity: 0.55 }} />
          </linearGradient>
        </defs>
        {/* body */}
        <path
          d={`M6 ${bodyTop + 10} Q6 ${bodyTop} 16 ${bodyTop - 4} L${W / 2} 6 L${W - 16} ${bodyTop - 4} Q${W - 6} ${bodyTop} ${W - 6} ${bodyTop + 10} L${W - 6} ${bodyBottom} L6 ${bodyBottom} Z`}
          style={{ fill: 'rgb(var(--raised))', stroke: 'rgb(var(--line))' }}
          strokeWidth="1.5"
        />
        <g clipPath={`url(#vessel-${silo})`}>
          <motion.g initial={false} animate={{ y: fillY - bodyTop }} transition={{ type: 'spring', stiffness: 40, damping: 14 }}>
            <motion.path
              d={`M-60 ${bodyTop} Q-45 ${bodyTop - 5} -30 ${bodyTop} T0 ${bodyTop} T30 ${bodyTop} T60 ${bodyTop} T90 ${bodyTop} T120 ${bodyTop} T150 ${bodyTop} L150 ${H} L-60 ${H} Z`}
              fill={`url(#grain-${silo})`}
              animate={{ x: [0, 30] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}
            />
          </motion.g>
          {reading &&
            Array.from({ length: 9 }, (_, i) => (
              <motion.circle
                key={i}
                r={1.6}
                cx={W / 2 + (i % 3) * 4 - 4}
                style={{ fill: 'rgb(var(--gold))' }}
                initial={{ cy: 10, opacity: 0 }}
                animate={{ cy: [10, fillY - 2], opacity: [0, 1, 0] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.1, ease: 'easeIn' }}
              />
            ))}
        </g>
        {/* level ticks L1..L8 */}
        {Array.from({ length: 8 }, (_, i) => {
          const y = bodyBottom - (bodyH * (i + 1)) / 8;
          const filled = i < levels;
          return (
            <g key={i}>
              <line x1={W - 6} x2={W + 2} y1={y} y2={y} style={{ stroke: 'rgb(var(--line))' }} strokeWidth="1" />
              <text
                x={W + 5}
                y={y + bodyH / 16 + 3}
                fontSize="9"
                fontWeight="700"
                style={{ fill: filled ? 'rgb(var(--gold))' : 'rgb(var(--ink-3))', transition: 'fill 0.5s' }}
              >
                L{i + 1}
              </text>
            </g>
          );
        })}
        <rect x={10} y={bodyBottom} width={8} height={14} rx={2} style={{ fill: 'rgb(var(--line))' }} />
        <rect x={W - 18} y={bodyBottom} width={8} height={14} rx={2} style={{ fill: 'rgb(var(--line))' }} />
      </svg>
      <div className="text-center">
        <div className="text-sm font-bold text-gold">
          <AnimatedNumber value={percent} digits={0} suffix="%" />
        </div>
        <div className="label-caps !text-[10px]">Level {levels}/8</div>
      </div>
    </div>
  );
}
