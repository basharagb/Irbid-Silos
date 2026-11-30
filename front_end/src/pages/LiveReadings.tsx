import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BellRing, Gauge, Map, RefreshCw, ScanLine, Zap } from 'lucide-react';
import { TIMING } from '@/config/api';
import { CRITICAL_TEMP, WARN_TEMP } from '@/lib/compensation';
import { usePrefs } from '@/store/prefs';
import { ALL_SILOS } from '@/config/layout';
import { PageHeader } from '@/components/layout/AppShell';
import { SiloMap, StatusLegend } from '@/components/silo/SiloMap';
import { Inspector } from '@/components/silo/Inspector';
import { EnvTemps, HydrationBar, ReadingControls, StatusCounters } from '@/components/silo/LivePanels';
import { Button, Panel } from '@/components/ui/primitives';
import { inspectedSilo, isRunActive, scanEngine, useScan } from '@/store/scan';
import { useHydration } from '@/store/silos';
import { useAlerts } from '@/store/polled';
import { reloadReadingsFromApi } from '@/lib/clearCaches';
import { cn, formatDuration } from '@/lib/format';

export default function LiveReadings({ fast = false }: { fast?: boolean }) {
  const st = useScan(s => s);
  const hydrating = useHydration(h => h.running);
  const [refreshing, setRefreshing] = useState(false);
  const silo = inspectedSilo(st);
  const active = isRunActive(st);
  const reading = st.readingSilo === silo;
  const caption = st.manualSilo === silo ? 'Reading now' : active && st.follow ? (st.lastCompleted === silo ? 'Last completed in run' : 'Run starting') : 'Selected silo';

  return (
    <>
      <PageHeader
        title={fast ? 'Fast live reading' : 'Live readings'}
        subtitle={fast ? `IT test run: every silo for ${TIMING.fastReadMs / 1000} s instead of ${TIMING.autoReadMs / 1000} s — all ${ALL_SILOS.length} silos in about ${Math.ceil((ALL_SILOS.length * TIMING.fastReadMs) / 60000)} minutes` : `${ALL_SILOS.length} silos · every value comes straight from the API`}
      >
        <EnvTemps />
        <Button
          variant="secondary"
          icon={<RefreshCw className={cn('h-4 w-4', (refreshing || hydrating) && 'animate-spin')} />}
          disabled={refreshing || hydrating}
          onClick={async () => {
            setRefreshing(true);
            await reloadReadingsFromApi();
            setRefreshing(false);
          }}
        >
          Reload from API
        </Button>
      </PageHeader>

      <div className="space-y-4 sm:space-y-5">
        <HydrationBar />
        <StatusCounters />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_357px] 2xl:grid-cols-[minmax(0,1fr)_376px]">
          <div className="contents xl:block xl:min-w-0 xl:space-y-5">
            <Panel className="order-1" title="Silo map" icon={<Map className="h-4 w-4" />} actions={<StatusLegend className="hidden 2xl:flex" />} delay={0.05} bodyClassName="p-2 sm:p-3">
              <SiloMap scanning={active} selected={silo} reading={st.readingSilo} onSelect={n => scanEngine.select(n)} actionHint={active ? 'Click to view (run continues)' : 'Click to read this silo'} />
              <StatusLegend className="mt-3 2xl:hidden" />
              <TemperatureScale />
            </Panel>
            <div className="order-4 min-w-0">
              <AlertsStrip />
            </div>
          </div>

          <div className="contents xl:block xl:space-y-5">
            <Panel className="order-3" title="Silo inspector" icon={<Gauge className="h-4 w-4" />} delay={0.1}>
              <Inspector silo={silo} reading={reading} caption={caption} />
            </Panel>
            <Panel className="order-2" title={fast ? 'Fast reading (IT)' : 'Readings'} icon={fast ? <Zap className="h-4 w-4 text-gold" /> : <ScanLine className="h-4 w-4" />} delay={0.15}>
              <ReadingControls fastPage={fast} />
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}

// Colour scale of the readings with the warning / critical limits (same limits as the API)
function TemperatureScale() {
  const unit = usePrefs(p => p.tempUnit);
  const lo = 10;
  const hi = 50;
  const at = (t: number) => `${((t - lo) / (hi - lo)) * 100}%`;
  const show = (t: number) => (unit === 'F' ? `${Math.round((t * 9) / 5 + 32)}°F` : `${t}°C`);
  return (
    <div className="mt-4 px-1">
      <div className="relative h-2.5 overflow-hidden rounded-full" style={{ background: `linear-gradient(90deg, #2fbf71 0%, #2fbf71 ${at(WARN_TEMP)}, #f2b134 ${at(WARN_TEMP)}, #f2b134 ${at(CRITICAL_TEMP)}, #ef4562 ${at(CRITICAL_TEMP)}, #ef4562 100%)` }}>
        <motion.span className="absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/40 to-transparent" animate={{ left: ['-10%', '110%'] }} transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut', repeatDelay: 2 }} />
      </div>
      <div className="relative mt-1 h-4 text-[10px] text-ink-3">
        {[lo, WARN_TEMP, CRITICAL_TEMP, hi].map(t => (
          <span key={t} className="num absolute -translate-x-1/2" style={{ left: at(t) }}>
            {show(t)}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-2">
        <span>Normal &lt; {show(WARN_TEMP)}</span>
        <span>Warning {show(WARN_TEMP)} – {show(CRITICAL_TEMP)}</span>
        <span>Critical ≥ {show(CRITICAL_TEMP)}</span>
      </div>
    </div>
  );
}

function AlertsStrip() {
  const { data, error, loading } = useAlerts();
  const alerts = data ?? [];
  const tone = { critical: 'bg-crit/15 text-crit ring-crit/30', warning: 'bg-warn/15 text-warn ring-warn/30', disconnect: 'bg-off/20 text-ink-2 ring-off/40' };
  return (
    <Panel
      title={`Active alerts${data ? ` · ${alerts.length}` : ''}`}
      icon={<BellRing className="h-4 w-4" />}
      delay={0.2}
      actions={
        <div className="flex items-center gap-3">
          {data && (
            <Link to="/alerts" className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold', alerts.some(a => a.type === 'critical') ? 'animate-blink bg-crit text-white' : 'bg-ok/15 text-ok')}>
              <BellRing className="h-3 w-3" />
              {alerts.filter(a => a.type === 'critical').length ? `${alerts.filter(a => a.type === 'critical').length} critical` : 'No critical alerts'}
            </Link>
          )}
          <Link to="/alerts" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
            Open alerts <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      }
    >
      {error && !data ? (
        <p className="text-sm text-crit">Alerts API: {error}</p>
      ) : loading && !data ? (
        <div className="flex gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-14 w-40 animate-pulse rounded-xl bg-raised" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <p className="text-sm text-ink-3">No active alerts.</p>
      ) : (
        <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1">
          <AnimatePresence initial={false}>
            {alerts.slice(0, 24).map((a, i) => (
              <motion.button
                key={a.id}
                layout
                initial={{ opacity: 0, scale: 0.9, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ delay: Math.min(i, 12) * 0.03 }}
                whileHover={{ y: -2 }}
                onClick={() => scanEngine.select(a.silo)}
                className={cn('flex shrink-0 flex-col items-start rounded-xl px-3 py-2 text-left ring-1 ring-inset', tone[a.type])}
              >
                <span className="text-sm font-bold">Silo {a.silo}</span>
                <span className="text-[11px] capitalize opacity-80">
                  {a.type} · {formatDuration(Date.now() - a.activeSince.getTime())}
                </span>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      )}
    </Panel>
  );
}
