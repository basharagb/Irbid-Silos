import { forwardRef, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertOctagon, AlertTriangle, BellOff, Clock, PlugZap, RefreshCw, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/AppShell';
import { AnimatedNumber, Button, EmptyState, Segmented } from '@/components/ui/primitives';
import { alertsFeed, useAlerts } from '@/store/polled';
import { scanEngine } from '@/store/scan';
import type { AlertType, SiloAlert } from '@/services/alerts';
import { STATUS, statusFromApiColor } from '@/lib/status';
import { cn, formatDateTime, formatDuration, formatTemp, timeAgo } from '@/lib/format';

type Filter = 'all' | AlertType;
const PAGE = 12;

const TYPE_META: Record<AlertType, { label: string; icon: JSX.Element; ring: string; text: string; bg: string }> = {
  critical: { label: 'Critical', icon: <AlertOctagon className="h-4 w-4" />, ring: 'ring-crit/40', text: 'text-crit', bg: 'bg-crit' },
  warning: { label: 'Warning', icon: <AlertTriangle className="h-4 w-4" />, ring: 'ring-warn/40', text: 'text-warn', bg: 'bg-warn' },
  disconnect: { label: 'Disconnected', icon: <PlugZap className="h-4 w-4" />, ring: 'ring-off/50', text: 'text-ink-2', bg: 'bg-off' },
};

export default function Alerts() {
  const { data, loading, error, updatedAt } = useAlerts();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const alerts = data ?? [];
  const counts = useMemo(() => ({ critical: alerts.filter(a => a.type === 'critical').length, warning: alerts.filter(a => a.type === 'warning').length, disconnect: alerts.filter(a => a.type === 'disconnect').length }), [alerts]);
  const matching = alerts.filter(a => (filter === 'all' || a.type === filter) && (!query || String(a.silo).includes(query.trim())));
  // Long lists are shown in pages, so a phone never has to render (and scroll past) every card at once
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [filter, query]);
  const shown = matching.slice(0, limit);

  return (
    <>
      <PageHeader title="Alerts monitoring" subtitle={updatedAt ? `Active alerts from the API · updated ${timeAgo(updatedAt)} · refreshes every 30 s` : 'Active alerts from the API'}>
        <Button variant="secondary" icon={<RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />} disabled={loading} onClick={() => void alertsFeed.refresh()}>
          Refresh
        </Button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:mb-5 sm:gap-3">
        {(Object.keys(TYPE_META) as AlertType[]).map((t, i) => (
          <motion.button
            key={t}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            whileHover={{ y: -2 }}
            onClick={() => setFilter(f => (f === t ? 'all' : t))}
            className={cn('panel flex min-w-0 flex-col items-start gap-1.5 px-3 py-2.5 text-left ring-1 ring-inset transition sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3', filter === t ? TYPE_META[t].ring : 'ring-transparent')}
          >
            <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-raised sm:h-10 sm:w-10', TYPE_META[t].text)}>{TYPE_META[t].icon}</span>
            <div className="min-w-0">
              <div className="label-caps truncate !text-[10px] sm:!text-xs">{TYPE_META[t].label}</div>
              <div className={cn('text-xl font-black sm:text-2xl', TYPE_META[t].text)}>
                <AnimatedNumber value={data ? counts[t] : null} digits={0} />
              </div>
            </div>
          </motion.button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-2.5 sm:mb-5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All (${alerts.length})` },
            { value: 'critical', label: 'Critical' },
            { value: 'warning', label: 'Warning' },
            { value: 'disconnect', label: 'Disconnected' },
          ]}
        />
        </div>
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input className="field pl-9" placeholder="Silo number" inputMode="numeric" value={query} onChange={e => setQuery(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>

      {error && !data ? (
        <div className="panel">
          <EmptyState icon={<BellOff className="h-6 w-6" />} title="Could not load alerts" body={error} action={<Button onClick={() => void alertsFeed.refresh()}>Try again</Button>} />
        </div>
      ) : !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="panel h-52 animate-pulse" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="panel">
          <EmptyState icon={<BellOff className="h-6 w-6" />} title={alerts.length ? 'No alerts match this filter' : 'No active alerts'} body={alerts.length ? undefined : 'Every silo is within limits right now.'} />
        </div>
      ) : (
        <motion.div layout className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
          <AnimatePresence mode="popLayout">
            {shown.map((a, i) => (
              <AlertCard
                key={a.id}
                alert={a}
                index={i}
                onOpen={() => {
                  scanEngine.select(a.silo);
                  navigate('/');
                }}
              />
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      {data && matching.length > shown.length && (
        <div className="mt-5 flex flex-col items-center gap-2">
          <Button variant="secondary" onClick={() => setLimit(l => l + PAGE)}>
            Show {Math.min(PAGE, matching.length - shown.length)} more
          </Button>
          <span className="text-xs text-ink-3">
            Showing {shown.length} of {matching.length}
          </span>
        </div>
      )}
    </>
  );
}

const AlertCard = forwardRef<HTMLElement, { alert: SiloAlert; index: number; onOpen: () => void }>(function AlertCard({ alert: a, index, onOpen }, ref) {
  const meta = TYPE_META[a.type];
  return (
    <motion.article
      ref={ref}
      layout
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ delay: Math.min(index, 16) * 0.03, type: 'spring', stiffness: 260, damping: 26 }}
      whileHover={{ y: -3 }}
      className={cn('panel relative overflow-hidden p-4 ring-1 ring-inset', meta.ring)}
    >
      <span className={cn('absolute inset-x-0 top-0 h-1', meta.bg, a.type === 'critical' && 'animate-blink')} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xl font-black">Silo {a.silo}</div>
          <div className="text-xs text-ink-3">{a.group}</div>
        </div>
        <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-raised px-2.5 py-1 text-xs font-semibold', meta.text)}>
          {meta.icon}
          {meta.label}
        </span>
      </div>

      {/* sensors S1..S8 as columns */}
      <div className="mt-3 flex h-16 items-end gap-1 sm:mt-4 sm:h-20 sm:gap-1.5">
        {a.sensors.map((v, i) => {
          const missing = v <= 0 || v === -127;
          const st = missing ? 'disconnected' : statusFromApiColor(a.sensorColors[i]);
          const affected = a.affectedLevels.includes(i);
          const h = missing ? 8 : Math.max(10, Math.min(100, ((v - 10) / 40) * 100));
          return (
            <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`S${i + 1}: ${missing ? 'disconnected' : formatTemp(v)}`}>
              <div className="relative flex h-11 w-full items-end overflow-hidden rounded-md bg-raised sm:h-14">
                <motion.div className="w-full rounded-md" initial={{ height: 0 }} animate={{ height: `${h}%` }} transition={{ delay: 0.1 + i * 0.04, type: 'spring', stiffness: 90, damping: 16 }} style={{ background: STATUS[st].fill }} />
                {affected && <span className="absolute inset-0 rounded-md ring-2 ring-inset ring-ink/70" />}
              </div>
              <span className={cn('num text-[10px]', affected ? 'font-bold text-ink' : 'text-ink-3')}>S{i + 1}</span>
            </div>
          );
        })}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
        <dt className="text-ink-3">Max temperature</dt>
        <dd className="num text-right font-semibold">{formatTemp(a.maxTemp)}</dd>
        <dt className="text-ink-3">Affected levels</dt>
        <dd className="text-right">{a.affectedLevels.length ? a.affectedLevels.map(l => `S${l + 1}`).join(', ') : '—'}</dd>
        <dt className="text-ink-3">Active since</dt>
        <dd className="text-right">{formatDateTime(a.activeSince)}</dd>
      </dl>
      <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-3 text-xs">
        <span className="flex items-center gap-1.5 text-ink-2">
          <Clock className="h-3.5 w-3.5" /> {formatDuration(Date.now() - a.activeSince.getTime())}
        </span>
        <button onClick={onOpen} className="-my-2 py-2 font-semibold text-accent hover:underline">
          Show on map →
        </button>
      </div>
    </motion.article>
  );
});
