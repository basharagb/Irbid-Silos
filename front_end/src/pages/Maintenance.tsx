import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Cable, Gauge, MessageSquare, RefreshCw, Send, TestTube2, Wrench, XCircle } from 'lucide-react';
import { SILO_SHAPE, isKnownSilo } from '@/config/layout';
import { PageHeader } from '@/components/layout/AppShell';
import { SiloMap, StatusLegend } from '@/components/silo/SiloMap';
import { Button, EmptyState, Field, Modal, Panel, StatusChip } from '@/components/ui/primitives';
import { fetchCableDetails, fetchSiloAverage, sensorStatus, type AverageSensor, type CableDetails, type CableSensor } from '@/services/cables';
import { sendSms } from '@/services/sms';
import { silos, statusOf, useSilo } from '@/store/silos';
import { toast } from '@/store/toast';
import { errorMessage } from '@/lib/http';
import { STATUS } from '@/lib/status';
import { cn, formatDateTime, formatTemp } from '@/lib/format';

export default function Maintenance() {
  const [testing, setTesting] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const [input, setInput] = useState('');

  const test = (n: number) => {
    if (!isKnownSilo(n)) return;
    setTesting(n);
    setTimeout(() => {
      setTesting(null);
      setOpen(n);
      setLast(n);
    }, 900);
  };

  return (
    <>
      <PageHeader title="Maintenance" subtitle="Cable testing per silo — every cable's sensors, straight from the API." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Choose a silo to test its cables" icon={<Cable className="h-4 w-4" />} actions={<StatusLegend className="hidden md:flex" />} bodyClassName="p-3 sm:p-4">
          <SiloMap selected={last} reading={testing} onSelect={test} actionHint="Click to test cables" />
        </Panel>
        <div className="space-y-5">
          <Panel title="Manual test" icon={<Wrench className="h-4 w-4" />} delay={0.05}>
            <form
              className="flex gap-2"
              onSubmit={e => {
                e.preventDefault();
                test(Number(input));
              }}
            >
              <input className="field num" inputMode="numeric" placeholder="Silo number" value={input} onChange={e => setInput(e.target.value.replace(/\D/g, ''))} aria-label="Silo number" />
              <Button type="submit" variant="primary" icon={<TestTube2 className="h-4 w-4" />} disabled={!isKnownSilo(Number(input)) || testing !== null}>
                Test
              </Button>
            </form>
            {last !== null && <p className="mt-2 text-xs text-ink-3">Last tested: silo {last}</p>}
          </Panel>
          <SmsPanel />
        </div>
      </div>
      {open !== null && <CableModal silo={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CableModal({ silo, onClose }: { silo: number; onClose: () => void }) {
  const [details, setDetails] = useState<CableDetails | null>(null);
  const [average, setAverage] = useState<{ sensors: AverageSensor[]; timestamp: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const entry = useSilo(silo);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Cables from /readings/latest/by-silo-number; the silo average from its own endpoint
      // (/readings/avg/latest/by-silo-number), asked separately — never computed from the cables
      const [d, avg] = await Promise.all([fetchCableDetails(silo), fetchSiloAverage(silo), silos.refresh(silo, 2, 500)]);
      setDetails(d);
      setAverage(avg);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [silo]);

  useEffect(() => {
    void load();
  }, [load]);


  return (
    <Modal
      open
      wide
      onClose={onClose}
      icon={<Cable className="h-5 w-5" />}
      title={
        <span className="flex items-center gap-3">
          Silo {silo} · cable test
          <StatusChip status={statusOf(entry)} />
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon={<RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />} disabled={loading} onClick={() => void load()}>
            Test again
          </Button>
        </>
      }
    >
      {error ? (
        <EmptyState icon={<XCircle className="h-6 w-6" />} title="Could not read the cables" body={error} />
      ) : !details ? (
        <div className="grid gap-4 md:grid-cols-[1fr_260px]">
          <div className="relative h-[460px] overflow-hidden rounded-2xl border border-line/60 bg-raised/40">
            {[0, 1].map(c => (
              <motion.span key={c} className="absolute top-10 w-1 rounded-full bg-accent/40" style={{ left: `${35 + c * 30}%` }} initial={{ height: 0 }} animate={{ height: ['0%', '80%', '0%'] }} transition={{ duration: 1.6, repeat: Infinity, delay: c * 0.25 }} />
            ))}
            <span className="absolute inset-x-0 bottom-4 text-center text-xs text-ink-3">Reading the cables from the API…</span>
          </div>
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-raised" style={{ animationDelay: `${i * 80}ms` }} />
            ))}
          </div>
        </div>
      ) : (
        <CableView details={details} average={average} silo={silo} loading={loading} />
      )}
    </Modal>
  );
}

// --- Cable drawing ------------------------------------------------------------------------------

const ORDER = [7, 6, 5, 4, 3, 2, 1, 0]; // S8 at the top, S1 at the bottom

function CableView({ details, average, silo, loading }: { details: CableDetails; average: { sensors: AverageSensor[]; timestamp: string } | null; silo: number; loading: boolean }) {
  const all = details.cables.flat().filter(x => x.level !== -127);
  const max = all.length ? Math.max(...all.map(x => x.level)) : null;
  const min = all.length ? Math.min(...all.map(x => x.level)) : null;
  const activeCables = details.cables.filter(c => c.some(x => x.level !== -127)).length;
  const round = SILO_SHAPE.get(silo) !== 'square';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Max temperature" value={formatTemp(max)} tone={max !== null ? sensorStatus(max, all.find(x => x.level === max)?.color ?? '') : 'disconnected'} />
        <Stat label="Min temperature" value={formatTemp(min)} />
        <Stat label="Sensors" value={`${all.length} / ${details.cables.length * 8} working`} />
        <Stat label="Active cables" value={`${activeCables} of ${details.cableCount}`} tone={activeCables === details.cableCount ? 'normal' : 'disconnected'} />
        <Stat label="Measured" value={formatDateTime(details.timestamp)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <CableDrawing cables={details.cables} round={round} loading={loading} />
        <AverageColumn sensors={average?.sensors ?? null} timestamp={average?.timestamp ?? null} />
      </div>
      <p className="text-xs text-ink-3">Values are the API readings. 85 °C and −127 are sensor fault codes and count as disconnected. {details.group}</p>
    </div>
  );
}

function CableDrawing({ cables, round, loading }: { cables: CableSensor[][]; round: boolean; loading: boolean }) {
  const W = 520;
  const H = 470;
  const top = 70; // roof
  const bottom = H - 40;
  const step = (bottom - top - 30) / 7;
  const xs = cables.length === 1 ? [W / 2] : [W * 0.33, W * 0.67];
  const beadY = (row: number) => top + 30 + row * step;
  const reduce = useReducedMotion();

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line/60 bg-gradient-to-b from-raised/70 to-surface">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Cables and sensors">
        {/* silo body */}
        <motion.path
          d={round ? `M60 ${top} Q${W / 2} 8 ${W - 60} ${top} L${W - 60} ${bottom} Q${W / 2} ${bottom + 26} 60 ${bottom} Z` : `M60 ${top - 20} L${W - 60} ${top - 20} L${W - 60} ${bottom} L60 ${bottom} Z`}
          fill="rgba(148,163,184,0.06)"
          stroke="rgba(148,163,184,0.45)"
          strokeWidth={2}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1, ease: 'easeInOut' }}
        />
        {/* roof beam the cables hang from */}
        <motion.line x1={80} x2={W - 80} y1={top} y2={top} stroke="rgba(148,163,184,0.6)" strokeWidth={4} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, delay: 0.3 }} />

        {/* level guides */}
        {ORDER.map((i, row) => (
          <g key={`g${i}`}>
            <line x1={70} x2={W - 70} y1={beadY(row)} y2={beadY(row)} stroke="rgba(148,163,184,0.12)" strokeDasharray="3 6" />
            <text x={30} y={beadY(row) + 4} textAnchor="middle" fontSize={11} fill="rgba(148,163,184,0.85)" fontWeight={700}>
              S{i + 1}
            </text>
          </g>
        ))}

        {cables.map((cable, c) => {
          const x = xs[c];
          const dead = cable.every(s => s.level === -127);
          return (
            <g key={c}>
              <text x={x} y={top - 12} textAnchor="middle" fontSize={13} fontWeight={800} fill={dead ? '#6b7a90' : 'currentColor'} className="text-ink">
                Cable {c}
              </text>
              <motion.line
                x1={x}
                x2={x}
                y1={top}
                y2={beadY(7) + 14}
                stroke={dead ? '#6b7a90' : '#cbd5e1'}
                strokeWidth={3}
                strokeDasharray={dead ? '6 6' : undefined}
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, delay: 0.4 + c * 0.2, ease: 'easeOut' }}
              />
              {/* signal travelling down a live cable */}
              {!dead && !reduce && (
                <motion.circle r={5} cx={x} fill="#2dd4bf" initial={{ cy: top, opacity: 0 }} animate={{ cy: [top, beadY(7) + 14], opacity: [0, 1, 1, 0] }} transition={{ duration: loading ? 0.8 : 2.4, repeat: Infinity, delay: 1.2 + c * 0.6, ease: 'easeIn' }} style={{ filter: 'drop-shadow(0 0 6px #2dd4bf)' }} />
              )}
              {ORDER.map((i, row) => {
                const sensor = cable[i];
                const st = sensorStatus(sensor.level, sensor.color);
                const color = STATUS[st].fill;
                const y = beadY(row);
                const labelLeft = c === 0 && cables.length === 2;
                return (
                  <motion.g key={i} initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.9 + c * 0.2 + row * 0.06, type: 'spring', stiffness: 260, damping: 16 }} style={{ transformOrigin: `${x}px ${y}px` }}>
                    {st === 'critical' && !reduce && (
                      <motion.rect x={x - 9} y={y - 9} width={18} height={18} rx={3} fill="none" stroke={color} strokeWidth={2} animate={{ scale: [1, 1.9], opacity: [0.8, 0] }} transition={{ duration: 1.4, repeat: Infinity }} style={{ transformOrigin: `${x}px ${y}px` }} />
                    )}
                    {/* the sensor itself: a small square on the cable */}
                    <rect x={x - 8} y={y - 8} width={16} height={16} rx={3} fill={st === 'disconnected' ? 'transparent' : color} stroke={st === 'disconnected' ? color : 'rgba(0,0,0,0.35)'} strokeWidth={st === 'disconnected' ? 2 : 1.2} />
                    <g transform={`translate(${labelLeft ? x - 18 : x + 18} ${y})`}>
                      <rect x={labelLeft ? -82 : 0} y={-14} width={82} height={28} rx={7} fill={st === 'disconnected' ? '#64748b' : color} stroke="rgba(0,0,0,0.25)" />
                      <text x={labelLeft ? -41 : 41} y={5} textAnchor="middle" fontSize={14} fontWeight={800} fill="#ffffff" stroke="rgba(0,0,0,0.35)" strokeWidth={2.2} paintOrder="stroke" className="num">
                        {st === 'disconnected' ? 'no signal' : formatTemp(sensor.level)}
                      </text>
                    </g>
                  </motion.g>
                );
              })}
              {dead && (
                <text x={x} y={beadY(7) + 38} textAnchor="middle" fontSize={11} fill="#ef4562" fontWeight={700}>
                  cable disconnected
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Silo-level value per sensor (average of the cables), drawn as a thermometer column. */
function AverageColumn({ sensors, timestamp }: { sensors: AverageSensor[] | null; timestamp: string | null }) {
  return (
    <div className="flex flex-col rounded-2xl border border-line/60 bg-raised/40 p-3">
      <div className="label-caps mb-2 flex items-center gap-1.5">
        <Gauge className="h-3.5 w-3.5" /> Silo average
      </div>
      <div className="-mt-1 mb-2 text-[10px] text-ink-3" title="GET /readings/avg/latest/by-silo-number">
        From the silo-average API{timestamp ? ` · ${formatDateTime(timestamp)}` : ''}
      </div>
      <div className="flex flex-1 flex-col gap-1.5">
        {ORDER.map((i, row) => {
          const s = sensors?.[i];
          const st = !s ? 'pending' : sensorStatus(s.level, s.color);
          const v = s && s.level !== -127 ? s.level : null;
          const pct = v === null ? 0 : Math.max(6, Math.min(100, ((v - 10) / 40) * 100));
          return (
            <div key={i} className="flex flex-1 items-center gap-2">
              <span className="num w-6 text-[11px] font-semibold text-ink-3">S{i + 1}</span>
              <div className="relative h-full min-h-[1.5rem] flex-1 overflow-hidden rounded-lg bg-line/40">
                <motion.div className="absolute inset-y-0 left-0 rounded-lg" style={{ background: STATUS[st].fill }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ delay: 0.5 + row * 0.05, type: 'spring', stiffness: 80, damping: 16 }} />
                <span className="num absolute inset-0 flex items-center justify-end pr-2 text-[12px] font-extrabold text-ink">{v === null ? '—' : formatTemp(v)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: keyof typeof STATUS }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -2 }} className="rounded-xl border border-line/60 bg-raised/50 px-3 py-2.5">
      <div className="label-caps">{label}</div>
      <div className="mt-0.5 truncate text-sm font-bold" style={tone ? { color: STATUS[tone].fill } : undefined}>
        {value}
      </div>
    </motion.div>
  );
}

function SmsPanel() {
  const [phone, setPhone] = useState('+962');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const valid = /^\+\d{8,15}$/.test(phone.trim()) && message.trim().length > 0;
  return (
    <Panel title="Send SMS" icon={<MessageSquare className="h-4 w-4" />} delay={0.1}>
      <form
        className="space-y-3"
        onSubmit={async e => {
          e.preventDefault();
          setSending(true);
          const res = await sendSms(phone.trim(), message.trim());
          setSending(false);
          if (res.ok) {
            toast.push({ tone: 'ok', title: 'SMS sent', body: `The SMS service accepted the message to ${phone.trim()}.` });
            setMessage('');
          } else toast.push({ tone: 'error', title: 'SMS not sent', body: res.error });
        }}
      >
        <Field label="Recipient" hint="International format, e.g. +962790000000">
          <input className="field num" value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Message">
          <textarea className="field h-24 resize-none py-2" value={message} onChange={e => setMessage(e.target.value)} maxLength={480} />
        </Field>
        <Button type="submit" variant="primary" className="w-full" disabled={!valid} loading={sending} icon={<Send className="h-4 w-4" />}>
          Send
        </Button>
      </form>
    </Panel>
  );
}
