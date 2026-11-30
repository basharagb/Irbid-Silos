import { DEMO_META } from '@/config/api';
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Download, FileText, LineChart as LineIcon, Play, Printer, Siren } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format, subHours } from 'date-fns';
import { ALL_SILOS } from '@/config/layout';
import { PageHeader } from '@/components/layout/AppShell';
import { Button, EmptyState, Panel, Segmented } from '@/components/ui/primitives';
import { MultiSiloPicker, RangePicker, SiloSelect, type Range } from '@/components/reports/Pickers';
import { alarmedSilos, downloadCsv, fetchHistory, toGraphSeries, type HistoryRecord, type HistoryStatus } from '@/services/history';
import { CRITICAL_TEMP, WARN_TEMP } from '@/lib/compensation';
import { errorMessage } from '@/lib/http';
import { cn, formatDateTime, formatTemp } from '@/lib/format';
import { useTheme } from '@/context/session';

type Tab = 'graphs' | 'silo' | 'alarm';

export default function Reports() {
  const [tab, setTab] = useState<Tab>('graphs');
  return (
    <>
      <PageHeader title="Reports" subtitle="Stored readings from the API — missing values are shown as missing, never estimated.">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'graphs', label: 'Temperature graphs' },
            { value: 'silo', label: 'Silo report' },
            { value: 'alarm', label: 'Alarm report' },
          ]}
        />
      </PageHeader>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
          {tab === 'graphs' ? <Graphs /> : tab === 'silo' ? <SiloReport /> : <AlarmReport />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

// The demo's data ends at the snapshot's newest reading, so its default range ends there.
const defaultEnd = () => (DEMO_META ? new Date(new Date(DEMO_META.newestReading).getTime() + 60 * 60 * 1000) : new Date());
const defaultRange = (): Range => ({ start: subHours(defaultEnd(), 24), end: defaultEnd() });

/** Theme colors as concrete values (SVG attributes cannot use CSS variables). */
function useChartColors() {
  const { theme } = useTheme();
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => `rgb(${css.getPropertyValue(`--${name}`).trim()})`;
    return { line: v('line'), ink3: v('ink-3'), warn: v('warn'), crit: v('crit') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
}
const SERIES_COLORS = ['#2dd4bf', '#e3b55b', '#a78bfa', '#60a5fa', '#f472b6', '#34d399', '#fb923c', '#f87171', '#22d3ee', '#facc15'];

function useRun<T>() {
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: T | null }>({ loading: false, error: null, data: null });
  const run = async (fn: () => Promise<T>) => {
    setState(s => ({ ...s, loading: true, error: null }));
    try {
      setState({ loading: false, error: null, data: await fn() });
    } catch (err) {
      setState({ loading: false, error: errorMessage(err), data: null });
    }
  };
  return [state, run] as const;
}

// --- Graphs ----------------------------------------------------------------------------------

function Graphs() {
  const [silos, setSilos] = useState<number[]>([1, 112]);
  const [range, setRange] = useState<Range>(defaultRange);
  const [state, run] = useRun<{ records: HistoryRecord[]; silos: number[] }>();
  const [finding, setFinding] = useState(false);
  const valid = silos.length > 0 && range.start < range.end;
  const series = useMemo(() => (state.data ? toGraphSeries(state.data.records, state.data.silos) : []), [state.data]);
  const spanDays = (range.end.getTime() - range.start.getTime()) / 86_400_000;
  const colors = useChartColors();
  const tickFmt = (t: number) => format(new Date(t), spanDays <= 1 ? 'HH:mm' : spanDays <= 3 ? 'MMM d HH:mm' : 'MMM d');

  const pickAlarmed = async () => {
    setFinding(true);
    try {
      const records = await fetchHistory(ALL_SILOS, range.start, range.end);
      const found = alarmedSilos(records).map(a => a.silo);
      setSilos(found.slice(0, 10));
    } catch {
      /* leave selection unchanged */
    } finally {
      setFinding(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Panel title="Graph options" icon={<LineIcon className="h-4 w-4" />}>
        <div className="space-y-5">
          <MultiSiloPicker
            value={silos}
            onChange={setSilos}
            max={10}
            extra={
              <button type="button" onClick={pickAlarmed} disabled={finding} className="font-semibold text-accent hover:underline disabled:opacity-50">
                {finding ? 'Searching…' : 'Alarmed silos'}
              </button>
            }
          />
          <RangePicker value={range} onChange={setRange} />
          <Button variant="primary" className="w-full" disabled={!valid} loading={state.loading} icon={<Play className="h-4 w-4" />} onClick={() => run(async () => ({ records: await fetchHistory(silos, range.start, range.end), silos }))}>
            Draw graph
          </Button>
        </div>
      </Panel>

      <Panel title="Maximum temperature per silo" icon={<LineIcon className="h-4 w-4" />}>
        {state.error ? (
          <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="The history API returned an error" body={state.error} />
        ) : !state.data ? (
          <EmptyState icon={<LineIcon className="h-6 w-6" />} title="Choose silos and a period" body="Then press Draw graph. Up to 10 silos at once." />
        ) : series.length === 0 ? (
          <EmptyState icon={<LineIcon className="h-6 w-6" />} title="No stored readings in this period" />
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-[460px]">
            <ResponsiveContainer>
              <LineChart data={series} margin={{ top: 10, right: 16, bottom: 0, left: -10 }}>
                <CartesianGrid stroke={colors.line} strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tickFmt} stroke={colors.ink3} fontSize={11} tickLine={false} />
                <YAxis stroke={colors.ink3} fontSize={11} tickLine={false} axisLine={false} unit="°" domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12 }}
                  labelFormatter={t => formatDateTime(t as number)}
                  formatter={(v, name) => [typeof v === 'number' ? formatTemp(v) : 'no reading', String(name).replace('s', 'Silo ')]}
                />
                <Legend formatter={(name: string) => name.replace('s', 'Silo ')} wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine y={WARN_TEMP} stroke={colors.warn} strokeDasharray="6 4" label={{ value: `${WARN_TEMP}°`, fill: colors.warn, fontSize: 11, position: 'right' }} />
                <ReferenceLine y={CRITICAL_TEMP} stroke={colors.crit} strokeDasharray="6 4" label={{ value: `${CRITICAL_TEMP}°`, fill: colors.crit, fontSize: 11, position: 'right' }} />
                {state.data.silos.map((s, i) => (
                  <Line key={s} type="monotone" dataKey={`s${s}`} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={2} dot={false} connectNulls={false} animationDuration={1200} animationBegin={i * 120} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </motion.div>
        )}
      </Panel>
    </div>
  );
}

// --- Tables --------------------------------------------------------------------------------------

const STATUS_CLS: Record<HistoryStatus, string> = {
  Normal: 'bg-ok/15 text-ok',
  Warning: 'bg-warn/15 text-warn',
  Critical: 'bg-crit/15 text-crit',
  Disconnected: 'bg-off/20 text-ink-2',
};

function ReportTable({ records, withSilo }: { records: HistoryRecord[]; withSilo?: boolean }) {
  const [limit, setLimit] = useState(200);
  const shown = records.slice(0, limit);
  return (
    <div className="space-y-3">
      <div className="scrollbar-thin overflow-x-auto rounded-xl border border-line/60">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-raised/80 text-left">
            <tr className="label-caps">
              {withSilo && <th className="px-3 py-2.5">Silo</th>}
              <th className="px-3 py-2.5">Date / time</th>
              {Array.from({ length: 8 }, (_, i) => (
                <th key={i} className="px-2 py-2.5 text-right">
                  S{i + 1}
                </th>
              ))}
              <th className="px-3 py-2.5 text-right">Silo temp</th>
              <th className="px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <motion.tr key={`${r.silo}-${r.timestamp.getTime()}-${i}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 30) * 0.012 }} className="border-t border-line/50 hover:bg-raised/50">
                {withSilo && <td className="num px-3 py-2 font-semibold">{r.silo}</td>}
                <td className="num whitespace-nowrap px-3 py-2 text-ink-2">{formatDateTime(r.timestamp)}</td>
                {r.sensors.map((v, k) => (
                  <td key={k} className={cn('num px-2 py-2 text-right', v === null && 'text-ink-3', v !== null && v > CRITICAL_TEMP && 'text-crit', v !== null && v >= WARN_TEMP && v <= CRITICAL_TEMP && 'text-warn')}>
                    {v === null ? '—' : v.toFixed(1)}
                  </td>
                ))}
                <td className="num px-3 py-2 text-right font-semibold">{formatTemp(r.maxTemp)}</td>
                <td className="px-3 py-2">
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', STATUS_CLS[r.status])}>{r.status}</span>
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="no-print flex items-center justify-between text-xs text-ink-3">
        <span>
          Showing {shown.length} of {records.length} records
        </span>
        {records.length > limit && (
          <Button size="sm" variant="ghost" onClick={() => setLimit(l => l + 500)}>
            Show more
          </Button>
        )}
      </div>
    </div>
  );
}

const csvRows = (records: HistoryRecord[], withSilo: boolean) =>
  records.map(r => [...(withSilo ? [r.silo] : []), formatDateTime(r.timestamp), ...r.sensors.map(v => (v === null ? null : v.toFixed(1))), r.maxTemp === null ? null : r.maxTemp.toFixed(1), r.status]);
const csvHeader = (withSilo: boolean) => [...(withSilo ? ['Silo'] : []), 'Date time', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'Silo temp', 'Status'];

function SiloReport() {
  const [silo, setSilo] = useState<number | null>(112);
  const [range, setRange] = useState<Range>(defaultRange);
  const [state, run] = useRun<{ silo: number; records: HistoryRecord[] }>();
  const records = useMemo(() => (state.data ? [...state.data.records].reverse() : []), [state.data]);
  const valid = silo !== null && range.start < range.end;
  return (
    <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Panel title="Silo report" icon={<FileText className="h-4 w-4" />} className="no-print">
        <div className="space-y-5">
          <SiloSelect value={silo} onChange={setSilo} />
          <RangePicker value={range} onChange={setRange} />
          <Button variant="primary" className="w-full" disabled={!valid} loading={state.loading} icon={<Play className="h-4 w-4" />} onClick={() => silo !== null && run(async () => ({ silo, records: await fetchHistory([silo], range.start, range.end) }))}>
            Generate report
          </Button>
        </div>
      </Panel>
      <Panel
        title={state.data ? `Silo ${state.data.silo} · ${format(range.start, 'MMM d HH:mm')} → ${format(range.end, 'MMM d HH:mm')}` : 'Report'}
        icon={<FileText className="h-4 w-4" />}
        actions={
          state.data && records.length > 0 ? (
            <>
              <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv(`irbid-silo-${state.data!.silo}-report.csv`, csvHeader(false), csvRows(records, false))}>
                CSV
              </Button>
              <Button size="sm" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>
                Print
              </Button>
            </>
          ) : undefined
        }
      >
        {state.error ? (
          <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="The history API returned an error" body={state.error} />
        ) : !state.data ? (
          <EmptyState icon={<FileText className="h-6 w-6" />} title="Choose a silo and a period" body="Every reading stored for the silo is listed, newest first." />
        ) : records.length === 0 ? (
          <EmptyState icon={<FileText className="h-6 w-6" />} title="No stored readings in this period" />
        ) : (
          <ReportTable records={records} />
        )}
      </Panel>
    </div>
  );
}

function AlarmReport() {
  const [silos, setSilos] = useState<number[]>([]);
  const [range, setRange] = useState<Range>(defaultRange);
  const [state, run] = useRun<HistoryRecord[]>();
  const records = useMemo(() => (state.data ? state.data.filter(r => r.status === 'Warning' || r.status === 'Critical').reverse() : []), [state.data]);
  const valid = range.start < range.end;
  return (
    <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Panel title="Alarm report" icon={<Siren className="h-4 w-4" />} className="no-print">
        <div className="space-y-5">
          <MultiSiloPicker value={silos} onChange={setSilos} />
          <p className="-mt-2 text-xs text-ink-3">Leave empty to include every silo.</p>
          <RangePicker value={range} onChange={setRange} />
          <Button variant="primary" className="w-full" disabled={!valid} loading={state.loading} icon={<Play className="h-4 w-4" />} onClick={() => run(() => fetchHistory(silos.length ? silos : ALL_SILOS, range.start, range.end))}>
            Generate report
          </Button>
        </div>
      </Panel>
      <Panel
        title={state.data ? `${records.length} alarm records` : 'Alarms'}
        icon={<Siren className="h-4 w-4" />}
        actions={
          records.length > 0 ? (
            <>
              <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv('irbid-alarm-report.csv', csvHeader(true), csvRows(records, true))}>
                CSV
              </Button>
              <Button size="sm" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>
                Print
              </Button>
            </>
          ) : undefined
        }
      >
        {state.error ? (
          <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="The history API returned an error" body={state.error} />
        ) : !state.data ? (
          <EmptyState icon={<Siren className="h-6 w-6" />} title="Find warning and critical readings" body={`Records above ${WARN_TEMP} °C (warning) and ${CRITICAL_TEMP} °C (critical) in the chosen period.`} />
        ) : records.length === 0 ? (
          <EmptyState icon={<Siren className="h-6 w-6" />} title="No alarms in this period" />
        ) : (
          <ReportTable records={records} withSilo />
        )}
      </Panel>
    </div>
  );
}
