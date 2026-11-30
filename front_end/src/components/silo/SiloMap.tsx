import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Maximize2, MoveHorizontal, ZoomIn } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { computeGeometry, type SiloPosition } from '@/config/layout';
import { useHydration, useSilo, statusOf } from '@/store/silos';
import { STATUS } from '@/lib/status';
import { cn, formatShortDateTime, formatTemp } from '@/lib/format';

const GEO = computeGeometry();
const ORIGIN = { x: GEO.width / 2, y: 0 };
const delayFor = (p: SiloPosition) => Math.hypot(p.x - ORIGIN.x, p.y - ORIGIN.y) / 2600;

interface SiloMapProps {
  selected: number | null;
  reading: number | null;
  onSelect: (n: number) => void;
  /** Extra hint shown in the tooltip, e.g. "Click to read". */
  actionHint?: string;
  maxScale?: number;
  /** True while an automatic run is active: only then does the radar sweep move across the map. */
  scanning?: boolean;
}

/** Below this the silos get too small to tap, so phones get a zoomed map that scrolls sideways. */
const TOUCH_SCALE = 0.8;
/** "Awaiting reading": a solid wheat colour, easy to see on light and dark backgrounds. */
const WHEAT = '#dcc38c';
const WHEAT_EDGE = '#a8884a';
const PHONE_QUERY = '(max-width: 767px)';

/** True on phone-sized screens (desktops and tablets always see the whole map). */
function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

export function SiloMap({ selected, reading, onSelect, actionHint = 'Click to read this silo', maxScale = 1.35, scanning = false }: SiloMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  // Whole site by default on every screen; phones can zoom in with the button
  const [zoomed, setZoomed] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const phone = usePhone();

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setFitScale(Math.min(maxScale, e.contentRect.width / GEO.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxScale]);

  const canZoom = phone && fitScale < TOUCH_SCALE;
  const scale = canZoom && zoomed ? TOUCH_SCALE : fitScale;

  // On a zoomed (phone) map keep the silo being read — or the one just chosen — in view
  const focus = reading ?? selected;
  useEffect(() => {
    const el = scrollRef.current;
    const p = focus !== null ? GEO.positions.get(focus) : undefined;
    if (!el || !p || el.scrollWidth <= el.clientWidth) return;
    const x = p.x * scale;
    if (x > el.scrollLeft + 40 && x < el.scrollLeft + el.clientWidth - 40) return;
    el.scrollTo({ left: x - el.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
  }, [focus, scale, reduce]);

  const selPos = selected !== null ? GEO.positions.get(selected) : undefined;
  const readPos = reading !== null ? GEO.positions.get(reading) : undefined;
  const hovPos = hovered !== null ? GEO.positions.get(hovered) : undefined;
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 170, damping: 22, mass: 0.8 };

  return (
    <div ref={wrapRef} className="relative w-full min-w-0">
      {canZoom && (
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-ink-3">
          <span className="flex items-center gap-1.5">{zoomed ? <><MoveHorizontal className="h-3.5 w-3.5" /> Swipe to see every block</> : 'Whole site'}</span>
          <button
            type="button"
            onClick={() => setZoomed(z => !z)}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised/70 px-3 py-1.5 font-semibold text-ink-2 active:scale-95"
          >
            {zoomed ? <Maximize2 className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? 'Fit' : 'Zoom'}
          </button>
        </div>
      )}
      <div ref={scrollRef} className={cn('relative w-full', canZoom && zoomed && 'map-scroll -mx-1 overflow-x-auto overscroll-x-contain px-1 pb-2')}>
      <div className="relative" style={{ width: GEO.width * scale, height: GEO.height * scale, transition: 'width 0.35s, height 0.35s' }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: GEO.width, height: GEO.height, transform: `scale(${scale})`, transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)' }} onMouseLeave={() => setHovered(null)}>
        {/* Radar sweep behind the silos of each block — only while a run is reading them */}
        {!reduce &&
          scanning &&
          GEO.sections.map((s, i) => (
            <div key={`scan-${s.id}`} aria-hidden className="pointer-events-none absolute overflow-hidden rounded-2xl" style={{ left: 6, right: 6, top: s.y - 6, height: s.height + 14, zIndex: 1 }}>
              <span className="map-scan" style={{ animationDelay: `${i * 1.2}s` }} />
            </div>
          ))}
        {/* Section frames */}
        {GEO.sections.map((s, i) => (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 + i * 0.12 }}
            className="absolute rounded-2xl border border-line bg-raised/80 shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]"
            style={{ left: 6, right: 6, top: s.y - 6, height: s.height + 14 }}
          >
            <div className="absolute left-4 top-2 flex items-baseline gap-2">
              <span className="text-[14px] font-extrabold tracking-tight text-ink">{s.title}</span>
              <span className="label-caps !text-[10px]">{s.range}</span>
            </div>
            {s.dividers.map(x => (
              <motion.div
                key={x}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.6, delay: 0.3 + i * 0.12 }}
                className="absolute origin-top border-l border-dashed border-line"
                style={{ left: x - 6, top: 34, bottom: 10 }}
              />
            ))}
          </motion.div>
        ))}

        {/* Silos */}
        {[...GEO.positions.values()].map(p => (
          <SiloNode key={p.n} pos={p} isSelected={p.n === selected} isReading={p.n === reading} onSelect={onSelect} onHover={setHovered} />
        ))}

        {/* Selection ring glides between silos */}
        <AnimatePresence>
          {selPos && (
            <motion.div
              key="sel"
              className="pointer-events-none absolute left-0 top-0"
              initial={{ opacity: 0, x: selPos.x, y: selPos.y }}
              animate={{ opacity: 1, x: selPos.x, y: selPos.y }}
              exit={{ opacity: 0 }}
              transition={spring}
            >
              <motion.div
                className={cn('absolute border-2 border-ink/90 shadow-[0_0_0_3px_rgb(var(--bg)),0_0_18px_rgb(var(--accent)/0.6)]', selPos.shape === 'circle' ? 'rounded-full' : 'rounded-[7px]')}
                animate={{ width: selPos.size + 10, height: selPos.size + 10, left: -(selPos.size + 10) / 2, top: -(selPos.size + 10) / 2 }}
                transition={spring}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Reading head */}
        <AnimatePresence>
          {readPos && (
            <motion.div
              key="reader"
              className="pointer-events-none absolute left-0 top-0"
              initial={{ opacity: 0, scale: 0.6, x: readPos.x, y: readPos.y }}
              animate={{ opacity: 1, scale: 1, x: readPos.x, y: readPos.y }}
              exit={{ opacity: 0, scale: 1.4 }}
              transition={spring}
            >
              <div className="sweep-ring absolute animate-sweep rounded-full" style={{ width: readPos.size + 22, height: readPos.size + 22, left: -(readPos.size + 22) / 2, top: -(readPos.size + 22) / 2 }} />
              <motion.div
                className="absolute rounded-full bg-accent/10"
                style={{ width: readPos.size + 22, height: readPos.size + 22, left: -(readPos.size + 22) / 2, top: -(readPos.size + 22) / 2 }}
                animate={{ scale: [1, 1.35, 1], opacity: [0.6, 0, 0.6] }}
                transition={{ duration: 1.8, repeat: Infinity }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tooltip */}
        <AnimatePresence>{hovPos && <SiloTooltip key={hovPos.n} pos={hovPos} hint={actionHint} />}</AnimatePresence>
      </div>
      </div>
      </div>
    </div>
  );
}

const SiloNode = memo(function SiloNode({
  pos,
  isSelected,
  isReading,
  onSelect,
  onHover,
}: {
  pos: SiloPosition;
  isSelected: boolean;
  isReading: boolean;
  onSelect: (n: number) => void;
  onHover: (n: number | null) => void;
}) {
  const entry = useSilo(pos.n);
  const status = statusOf(entry);
  const meta = STATUS[status];
  const pending = status === 'pending';
  const reduce = useReducedMotion();
  const hydrating = useHydration(h => h.running);
  // While a silo is being fetched it fills with grain and a light ring runs around it.
  // Each silo starts a little later than its neighbour, so a full load travels across the map as a wave.
  const busy = !reduce && (entry.loading || isReading || (pending && hydrating));
  const wave = ((pos.x + pos.y * 0.35) % 900) / 900;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <motion.button
      type="button"
      aria-label={`Silo ${pos.n}: ${meta.label}${entry.reading?.maxTemp != null ? `, ${formatTemp(entry.reading.maxTemp)}` : ''}`}
      aria-pressed={isSelected}
      onClick={() => onSelect(pos.n)}
      onPointerEnter={e => e.pointerType === 'mouse' && onHover(pos.n)}
      onFocus={e => e.currentTarget.matches(':focus-visible') && onHover(pos.n)}
      onBlur={() => onHover(null)}
      className={cn('absolute grid place-items-center font-extrabold leading-none outline-none', pos.shape === 'circle' ? 'rounded-full text-[15px]' : 'rounded-[5px] text-[11.5px]')}
      style={{
        left: pos.x - pos.size / 2,
        top: pos.y - pos.size / 2,
        width: pos.size,
        height: pos.size,
        // A solid, darker outline on every silo so each one stands out from the map background
        borderWidth: 1.5,
        borderStyle: 'solid',
        zIndex: isSelected || isReading ? 3 : 1,
        color: pending ? 'rgb(var(--ink-2))' : meta.ink,
        transition: 'color 0.7s',
      }}
      initial={mounted || reduce ? false : { opacity: 0, scale: 0.3 }}
      animate={{
        opacity: 1,
        scale: isReading ? [1.06, 1.12, 1.06] : busy ? [1, 1.05, 1] : 1,
        backgroundColor: pending ? WHEAT : meta.fill,
        borderColor: pending ? WHEAT_EDGE : 'rgba(0,0,0,0.28)',
        boxShadow:
          // Critical keeps its alarm pulse; everything else is still unless a run is reading it
          status === 'critical'
            ? ['0 0 0px rgba(239,69,98,0)', '0 0 16px rgba(239,69,98,0.85)', '0 0 0px rgba(239,69,98,0)']
            : status === 'warning'
              ? '0 0 10px rgba(242,177,52,0.45)'
              : '0 2px 4px rgba(0,0,0,0.22)',
      }}
      transition={{
        opacity: { duration: 0.35, delay: mounted ? 0 : delayFor(pos) },
        scale: busy || isReading
          ? { duration: isReading ? 1.4 : 1.6, repeat: Infinity, ease: 'easeInOut', delay: isReading ? 0 : wave * 1.6 }
          : { type: 'spring', stiffness: 300, damping: 18, delay: mounted ? 0 : delayFor(pos) },
        backgroundColor: { duration: 0.7 },
        borderColor: { duration: 0.7 },
        boxShadow: status === 'critical' ? { duration: 1.8, repeat: Infinity } : { duration: 0.7 },
      }}
      whileHover={{ scale: 1.14 }}
      whileTap={{ scale: 0.94 }}
    >
      {/* Loading: grain rising inside the silo + a light running around its edge */}
      <AnimatePresence>
        {busy && (
          <motion.span
            key="loading"
            aria-hidden
            className={cn('silo-loading pointer-events-none absolute inset-0 rounded-[inherit]', isReading && 'is-reading')}
            style={{ ['--silo-delay' as string]: `${isReading ? 0 : -(wave * 1.8).toFixed(2)}s` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.5 } }}
          >
            <span className="silo-loading-fill" />
            <span className="silo-loading-ring" />
          </motion.span>
        )}
      </AnimatePresence>
      <span className="relative z-[1] num">{pos.n}</span>
      <AnimatePresence>
        {entry.updates > 0 && (
          <motion.span
            key={entry.updates}
            className="pointer-events-none absolute rounded-[inherit] border-2"
            style={{ borderColor: meta.fill, inset: -2 }}
            initial={{ opacity: 0.9, scale: 1 }}
            animate={{ opacity: 0, scale: 1.8 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>
    </motion.button>
  );
});

function SiloTooltip({ pos, hint }: { pos: SiloPosition; hint: string }) {
  const entry = useSilo(pos.n);
  const r = entry.reading;
  const status = statusOf(entry);
  const above = pos.y > 120;
  return (
    <motion.div
      className="pointer-events-none absolute z-20 w-52"
      style={{ left: Math.min(Math.max(pos.x - 104, 4), GEO.width - 212), top: above ? pos.y - pos.size / 2 - 10 : pos.y + pos.size / 2 + 10 }}
      initial={{ opacity: 0, y: above ? 6 : -6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.16 }}
    >
      <div className={cn('panel bg-surface/95 p-3 text-xs', above && '-translate-y-full')}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Silo {pos.n}</span>
          <span className="flex items-center gap-1.5 font-semibold" style={{ color: STATUS[status].fill }}>
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS[status].fill }} />
            {STATUS[status].label}
          </span>
        </div>
        {r ? (
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-ink-2">
            <dt>Max temp</dt>
            <dd className="num text-right font-semibold text-ink">{formatTemp(r.maxTemp)}</dd>
            <dt>Average</dt>
            <dd className="num text-right text-ink">{formatTemp(r.avgTemp)}</dd>
            <dt>Reading at</dt>
            <dd className="text-right text-ink">{formatShortDateTime(r.readingTime)}</dd>
            {r.group && (
              <>
                <dt>Group</dt>
                <dd className="text-right text-ink">{r.group}</dd>
              </>
            )}
            {r.source === 'unreachable' && <dd className="col-span-2 pt-1 text-crit">No answer from the API</dd>}
          </dl>
        ) : (
          <div className="mt-2 text-ink-3">{entry.loading ? 'Loading from API…' : 'No reading received yet'}</div>
        )}
        <div className="mt-2 border-t border-line/60 pt-2 text-[11px] text-accent">{hint}</div>
      </div>
    </motion.div>
  );
}

export function StatusLegend({ className }: { className?: string }) {
  const items = ['normal', 'warning', 'critical', 'disconnected', 'pending'] as const;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-2', className)}>
      {items.map(s => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-full"
            style={s === 'pending' ? { background: WHEAT, border: `1.5px solid ${WHEAT_EDGE}` } : { background: STATUS[s].fill }}
          />
          {STATUS[s].label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-[3px] border border-line bg-raised" /> Square = interstice silo
      </span>
    </div>
  );
}
