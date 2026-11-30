import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CloudUpload,
  Cog,
  Database,
  ExternalLink,
  KeyRound,
  Lock,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Type,
  UserRound,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/AppShell';
import { Button, Field, IconButton, Modal, Panel, Segmented, Switch, useNow } from '@/components/ui/primitives';
import { useAuth, useTheme } from '@/context/session';
import { ROLE_LABEL } from '@/services/auth';
import { formatHM, isWithin, scheduleActions, scheduleConflicts, useSchedules, validateSchedule, type Schedule } from '@/store/schedules';
import { runMainSync, syncActions, useMainSync } from '@/store/mainSync';
import { isMainSystemSyncConfigured, TIMING } from '@/config/api';
import { clearAllCaches, reloadReadingsFromApi } from '@/lib/clearCaches';
import { TEMPORARY_SENSOR_COMPENSATION } from '@/lib/compensation';
import { cn, formatClock, formatDateTime, formatTemp, timeAgo } from '@/lib/format';
import { errorMessage } from '@/lib/http';
import { playAlarm } from '@/lib/alertNotifier';
import { ACCENTS, prefs, usePrefs, type Accent } from '@/store/prefs';
import { addReceiver, changeOwnPassword, checkHealth, deleteReceiver, listReceivers, setReceiverActive, type ApiHealthInfo, type SmsReceiver } from '@/services/admin';
import { toast } from '@/store/toast';

type SectionId = 'general' | 'appearance' | 'notifications' | 'system' | 'security' | 'data' | 'network' | 'profile' | 'sms';

const SECTIONS: { id: SectionId; label: string; icon: typeof Cog; hint: string }[] = [
  { id: 'general', label: 'General', icon: Cog, hint: 'Units, time format, daily readings' },
  { id: 'appearance', label: 'Appearance', icon: Palette, hint: 'Theme, colours, size, motion' },
  { id: 'notifications', label: 'Notifications', icon: Bell, hint: 'Alarm sound, desktop alerts' },
  { id: 'system', label: 'System', icon: Monitor, hint: 'Session, reset controls, IT tools' },
  { id: 'security', label: 'Security', icon: Lock, hint: 'Change your password' },
  { id: 'data', label: 'Data', icon: Database, hint: 'Readings, caches, main-system sync' },
  { id: 'network', label: 'Network', icon: Wifi, hint: 'API and database connection' },
  { id: 'profile', label: 'Profile', icon: UserRound, hint: 'Your account' },
  { id: 'sms', label: 'SMS Receivers', icon: MessageSquare, hint: 'Who gets critical-alert SMS' },
];

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const active = (SECTIONS.find(x => x.id === params.get('section'))?.id ?? 'general') as SectionId;
  const go = (id: SectionId) => setParams(id === 'general' ? {} : { section: id }, { replace: true });

  return (
    <>
      <PageHeader title="Settings" subtitle="Preferences apply immediately and are saved in this browser. Receivers and passwords are saved on the server." />
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Phones / tablets: sections as a swipeable row of pills */}
        <nav className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-3 min-w-0 bg-gradient-to-b from-bg via-bg/95 to-bg/0 px-3 pb-3 pt-1 sm:-mx-6 sm:px-6 lg:hidden">
          <div className="map-scroll flex gap-2 overflow-x-auto pb-1">
            {SECTIONS.map(sec => (
              <button
                key={sec.id}
                type="button"
                onClick={() => go(sec.id)}
                className={cn(
                  'relative inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors active:scale-95',
                  active === sec.id ? 'border-accent/50 bg-accent/15 text-ink' : 'border-line bg-surface/80 text-ink-2',
                )}
              >
                <sec.icon className={cn('h-4 w-4', active === sec.id && 'text-accent')} />
                {sec.label}
              </button>
            ))}
          </div>
        </nav>
        <nav className="panel hidden h-max p-2 lg:sticky lg:top-6 lg:block">
          {SECTIONS.map((sec, i) => (
            <motion.button
              key={sec.id}
              type="button"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.035 }}
              onClick={() => go(sec.id)}
              className={cn('group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors', active === sec.id ? 'text-ink' : 'text-ink-2 hover:bg-raised/70 hover:text-ink')}
            >
              {active === sec.id && <motion.span layoutId="settings-active" className="absolute inset-0 rounded-xl bg-accent/10 ring-1 ring-inset ring-accent/40" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <sec.icon className={cn('relative h-4 w-4 shrink-0 transition-transform group-hover:scale-110', active === sec.id && 'text-accent')} />
              <span className="relative">
                <span className="block font-medium">{sec.label}</span>
                <span className="block text-[11px] text-ink-3">{sec.hint}</span>
              </span>
            </motion.button>
          ))}
        </nav>
        <AnimatePresence mode="wait">
          <motion.div key={active} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="min-w-0 space-y-5">
            {active === 'general' && (
              <>
                <GeneralPanel />
                <SchedulesPanel />
              </>
            )}
            {active === 'appearance' && (
              <>
                <AppearancePanel />
                <DisplayPanel />
              </>
            )}
            {active === 'notifications' && <NotificationsPanel />}
            {active === 'system' && (
              <>
                <SessionPanel />
                <ResetControlsPanel />
                <ItToolsPanel />
              </>
            )}
            {active === 'security' && <PasswordPanel />}
            {active === 'data' && (
              <>
                <DataPanel />
                <SyncPanel />
              </>
            )}
            {active === 'network' && <NetworkPanel />}
            {active === 'profile' && <AccountPanel />}
            {active === 'sms' && <SmsReceiversPanel />}
            <div className="flex justify-end">
              <Button
                variant="ghost"
                icon={<RotateCcw className="h-4 w-4" />}
                onClick={() => {
                  prefs.reset();
                  toast.push({ tone: 'ok', title: 'Preferences reset', body: 'Display and notification preferences are back to their defaults.' });
                }}
              >
                Reset preferences to defaults
              </Button>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
}

// --- Small form helpers -----------------------------------------------------------------------

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/50 py-3 last:border-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        {hint && <div className="text-xs text-ink-3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

// --- General ------------------------------------------------------------------------------------

function GeneralPanel() {
  const p = usePrefs(x => x);
  const now = useNow(1000);
  return (
    <Panel title="General" icon={<Cog className="h-4 w-4" />}>
      <Row title="Temperature unit" hint="The API sends °C; °F is converted for display only.">
        <Segmented value={p.tempUnit} onChange={v => prefs.set({ tempUnit: v })} options={[{ value: 'C', label: 'Celsius (°C)' }, { value: 'F', label: 'Fahrenheit (°F)' }]} />
      </Row>
      <Row title="Time format" hint={`Now: ${formatClock(new Date(now))}`}>
        <Segmented value={p.timeFormat} onChange={v => prefs.set({ timeFormat: v })} options={[{ value: '24h', label: '24-hour' }, { value: '12h', label: '12-hour' }]} />
      </Row>
      <Row title="Start automatic run after sign-in" hint="Reads every silo in order, starting as soon as you sign in. A paused run is resumed instead, never restarted.">
        <Switch checked={p.autoStartRun} onChange={v => prefs.set({ autoStartRun: v })} label="Start automatic run after sign-in" />
      </Row>
      <Row title="Automatic reading" hint={`${TIMING.autoReadMs / 1000} s per silo, up to ${TIMING.maxRetryCycles} retry cycles for disconnected silos (same as the original site).`}>
        <span className="text-xs text-ink-3">Fixed</span>
      </Row>
      <Row title="Data retention" hint="Readings are kept by the server database; the browser stores none.">
        <span className="text-xs text-ink-3">Server</span>
      </Row>
    </Panel>
  );
}

// --- Display -------------------------------------------------------------------------------------

function DisplayPanel() {
  const p = usePrefs(x => x);
  return (
    <Panel title="Display" icon={<Type className="h-4 w-4" />} delay={0.05}>
      <Row title="Font size">
        <Segmented value={p.fontSize} onChange={v => prefs.set({ fontSize: v })} options={[{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }]} />
      </Row>
      <Row title="Accent colour">
        <div className="flex gap-2">
          {(Object.keys(ACCENTS) as Accent[]).map(a => (
            <motion.button
              key={a}
              type="button"
              title={ACCENTS[a].label}
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => prefs.set({ accent: a })}
              className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface transition', p.accent === a && 'ring-2 ring-ink')}
              style={{ background: `rgb(${ACCENTS[a].rgb})` }}
            />
          ))}
        </div>
      </Row>
      <Row title="Compact mode" hint="Less space between panels.">
        <Switch checked={p.compact} onChange={v => prefs.set({ compact: v })} label="Compact mode" />
      </Row>
      <Row title="Show timestamps" hint="Measured-at times in the silo inspector.">
        <Switch checked={p.showTimestamps} onChange={v => prefs.set({ showTimestamps: v })} label="Show timestamps" />
      </Row>
      <Row title="Reduce animations" hint="For slow screens. The system setting is also respected.">
        <Switch checked={p.reduceMotion} onChange={v => prefs.set({ reduceMotion: v })} label="Reduce animations" />
      </Row>
    </Panel>
  );
}

// --- Notifications -------------------------------------------------------------------------------

function NotificationsPanel() {
  const p = usePrefs(x => x);
  const [health, setHealth] = useState<ApiHealthInfo | null>(null);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  useEffect(() => {
    checkHealth().then(r => setHealth(r.info)).catch(() => setHealth(null));
  }, []);
  return (
    <Panel title="Notifications" icon={<Bell className="h-4 w-4" />}>
      <Row title="Alarm sound" hint="Plays when a new critical alert appears (checked every 30 s).">
        <div className="flex items-center gap-3">
          <Button size="sm" variant="ghost" icon={<Volume2 className="h-4 w-4" />} onClick={() => playAlarm()}>
            Test
          </Button>
          <Switch checked={p.alertSound} onChange={v => prefs.set({ alertSound: v })} label="Alarm sound" />
        </div>
      </Row>
      <Row title="Desktop notifications" hint={perm === 'denied' ? 'Blocked by the browser for this site.' : 'A system notification for new critical alerts.'}>
        <Switch
          checked={p.desktopNotifications && perm === 'granted'}
          onChange={async v => {
            if (v && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
              const r = await Notification.requestPermission();
              setPerm(r);
              if (r !== 'granted') return;
            }
            prefs.set({ desktopNotifications: v });
          }}
          label="Desktop notifications"
        />
      </Row>
      <Row title="SMS for critical alerts" hint="Sent by the server to the SMS receivers list.">
        <span className={cn('text-xs font-semibold', health?.sms_gateway ? 'text-ok' : 'text-ink-3')}>{health ? (health.sms_gateway ? 'Gateway configured' : 'No SMS gateway configured') : '—'}</span>
      </Row>
      <Row title="Alert thresholds" hint="Set on the server (WARN_TEMP / CRITICAL_TEMP) so every screen and the alert monitor agree.">
        <span className="num text-sm font-semibold">{health ? `warning ${formatTemp(health.thresholds.warn, 0)} · critical ${formatTemp(health.thresholds.critical, 0)}` : '—'}</span>
      </Row>
    </Panel>
  );
}

// --- System --------------------------------------------------------------------------------------

function SessionPanel() {
  const p = usePrefs(x => x);
  return (
    <Panel title="Session" icon={<Monitor className="h-4 w-4" />}>
      <Row title="Sign out when idle" hint="Leave on Never for a monitoring screen that stays open.">
        <Segmented
          value={String(p.sessionTimeoutMin)}
          onChange={v => prefs.set({ sessionTimeoutMin: Number(v) })}
          options={[{ value: '0', label: 'Never' }, { value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: '60', label: '1 h' }]}
        />
      </Row>
      <Row title="Login validity" hint="A login is valid for 24 hours.">
        <span className="text-xs text-ink-3">24 h</span>
      </Row>
    </Panel>
  );
}

function ResetControlsPanel() {
  const [reloading, setReloading] = useState(false);
  return (
    <Panel title="System reset controls" icon={<AlertTriangle className="h-4 w-4 text-crit" />} delay={0.05}>
      <div className="grid gap-3 sm:grid-cols-2">
        <ClearCachesButton
          trigger={open => (
            <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} onClick={open} className="flex items-center gap-3 rounded-xl bg-crit px-4 py-3 text-left text-white shadow-[0_12px_30px_-16px_rgb(var(--crit))]">
              <Trash2 className="h-5 w-5" />
              <span>
                <span className="block font-semibold">Sys Reset</span>
                <span className="block text-xs opacity-85">Clear all caches & restart</span>
              </span>
            </motion.button>
          )}
        />
        <motion.button
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.98 }}
          disabled={reloading}
          onClick={async () => {
            setReloading(true);
            await reloadReadingsFromApi();
            setReloading(false);
            toast.push({ tone: 'ok', title: 'Readings reloaded', body: 'Every silo was fetched again from the API.' });
          }}
          className="flex items-center gap-3 rounded-xl border border-line bg-raised/60 px-4 py-3 text-left disabled:opacity-60"
        >
          <RefreshCw className={cn('h-5 w-5 text-accent', reloading && 'animate-spin')} />
          <span>
            <span className="block font-semibold">Reload</span>
            <span className="block text-xs text-ink-3">Forget the shown readings and load them again</span>
          </span>
        </motion.button>
      </div>
      <p className="mt-3 rounded-xl bg-gold/10 px-3 py-2 text-xs text-gold">
        <b>Sys Reset</b> stops runs, empties every cache and signs out. <b>Reload</b> keeps you signed in and fetches all silos again.
      </p>
    </Panel>
  );
}

function ItToolsPanel() {
  const navigate = useNavigate();
  return (
    <Panel title="IT tools" icon={<Zap className="h-4 w-4 text-gold" />} delay={0.1}>
      <div className="rounded-xl border border-gold/40 bg-gold/5 p-4">
        <div className="flex items-center gap-2 font-semibold">
          <Zap className="h-4 w-4 text-gold" /> Fast live reading
        </div>
        <p className="mt-1 text-sm text-ink-2">
          Reads every silo for {TIMING.fastReadMs / 1000} s instead of {TIMING.autoReadMs / 1000} s — all silos in about {Math.ceil((150 * TIMING.fastReadMs) / 60000)} minutes. Use it to check all silos quickly.
        </p>
        <Button className="mt-3" variant="gold" icon={<ExternalLink className="h-4 w-4" />} onClick={() => navigate('/fast-live-reading')}>
          Open fast live reading
        </Button>
        <p className="mt-2 text-[11px] text-ink-3">For IT testing · not shown in the sidebar</p>
      </div>
    </Panel>
  );
}

// --- Security -------------------------------------------------------------------------------------

function PasswordPanel() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = again.length > 0 && next !== again;
  const valid = cur.length > 0 && next.length >= 6 && next === again;
  return (
    <Panel title="Change your password" icon={<Lock className="h-4 w-4" />}>
      <form
        className="grid max-w-md gap-3"
        onSubmit={async e => {
          e.preventDefault();
          setBusy(true);
          try {
            await changeOwnPassword(cur, next);
            toast.push({ tone: 'ok', title: 'Password changed', body: 'Use the new password next time you sign in.' });
            setCur('');
            setNext('');
            setAgain('');
          } catch (err) {
            toast.push({ tone: 'error', title: 'Password not changed', body: errorMessage(err) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Current password">
          <input className="field" type="password" autoComplete="current-password" value={cur} onChange={e => setCur(e.target.value)} />
        </Field>
        <Field label="New password" hint="At least 6 characters">
          <input className="field" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
        </Field>
        <Field label="Repeat new password" hint={mismatch ? 'The passwords are not the same' : undefined}>
          <input className={cn('field', mismatch && 'border-crit')} type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" disabled={!valid} loading={busy} icon={<KeyRound className="h-4 w-4" />}>
          Change password
        </Button>
      </form>
      <p className="mt-3 text-xs text-ink-3">Passwords are stored hashed on the server. Administrators can also reset any account with <code>npm run user</code> on the server.</p>
    </Panel>
  );
}

// --- Network --------------------------------------------------------------------------------------

function NetworkPanel() {
  const [state, setState] = useState<{ loading: boolean; info: ApiHealthInfo | null; ms: number | null; error: string | null; at: Date | null }>({ loading: true, info: null, ms: null, error: null, at: null });
  const run = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const r = await checkHealth();
      setState({ loading: false, info: r.info, ms: r.ms, error: null, at: new Date() });
    } catch (err) {
      setState({ loading: false, info: null, ms: null, error: errorMessage(err), at: new Date() });
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run]);
  const ok = Boolean(state.info);
  return (
    <Panel
      title="Connection"
      icon={<Wifi className="h-4 w-4" />}
      actions={
        <Button size="sm" variant="secondary" icon={<RefreshCw className={cn('h-4 w-4', state.loading && 'animate-spin')} />} onClick={() => void run()} disabled={state.loading}>
          Test again
        </Button>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="relative flex h-3 w-3">
          {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />}
          <span className={cn('relative h-3 w-3 rounded-full', ok ? 'bg-ok' : state.loading ? 'bg-gold' : 'bg-crit')} />
        </span>
        <span className="font-semibold">{state.loading && !state.at ? 'Checking…' : ok ? 'API and database online' : 'API not reachable'}</span>
        {state.ms !== null && <span className="num text-xs text-ink-3">{state.ms} ms</span>}
      </div>
      {state.error && <p className="mb-3 rounded-xl bg-crit/10 px-3 py-2 text-xs text-crit">{state.error}</p>}
      <Row title="API address" hint="The browser calls /api on this site; the server forwards it to the backend (VITE_API_TARGET).">
        <code className="text-xs">{window.location.origin}/api</code>
      </Row>
      <Row title="Database">
        <span className="num text-sm">{state.info?.database ?? '—'}</span>
      </Row>
      <Row title="Alert monitor" hint="Keeps the alerts table up to date from the latest readings.">
        <span className="text-sm">{state.info ? (state.info.alert_monitor ? 'On' : 'Off') : '—'}</span>
      </Row>
      <Row title="SMS gateway">
        <span className="text-sm">{state.info ? (state.info.sms_gateway ? 'Configured' : 'Not configured') : '—'}</span>
      </Row>
      <Row title="Request timeouts" hint="Readings 30 s, history 90 s; failed silo readings retry with back-off.">
        <span className="text-xs text-ink-3">Fixed</span>
      </Row>
      {state.at && <p className="mt-2 text-[11px] text-ink-3">Checked {formatDateTime(state.at)}</p>}
    </Panel>
  );
}

// --- SMS receivers ----------------------------------------------------------------------------------

function SmsReceiversPanel() {
  const { user } = useAuth();
  const canEdit = user?.role === 'admin' || user?.role === 'technician';
  const [list, setList] = useState<SmsReceiver[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+962');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setList(await listReceivers());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const validPhone = /^\+?\d{8,15}$/.test(phone.replace(/[\s-]/g, ''));

  return (
    <Panel title="SMS receivers" icon={<MessageSquare className="h-4 w-4" />}>
      <p className="mb-4 text-sm text-ink-2">These people get an SMS from the server when a new critical alert opens (when the GSM gateway is configured).</p>
      {canEdit && (
        <form
          className="mb-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={async e => {
            e.preventDefault();
            setBusy(true);
            try {
              await addReceiver(name.trim(), phone.trim());
              setName('');
              setPhone('+962');
              toast.push({ tone: 'ok', title: 'Receiver added', body: `${name.trim()} will get critical-alert SMS.` });
              await load();
            } catch (err) {
              toast.push({ tone: 'error', title: 'Not added', body: errorMessage(err) });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Name">
            <input className="field" placeholder="e.g. Shift supervisor" value={name} onChange={e => setName(e.target.value)} maxLength={100} />
          </Field>
          <Field label="Phone number">
            <input className="field num" inputMode="tel" placeholder="+962790000000" value={phone} onChange={e => setPhone(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!name.trim() || !validPhone} loading={busy}>
            Add
          </Button>
        </form>
      )}
      {error ? (
        <p className="rounded-xl bg-crit/10 px-3 py-2 text-sm text-crit">{error}</p>
      ) : list === null ? (
        <div className="space-y-2">
          {[0, 1].map(i => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-raised" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-3">No receivers yet.</p>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {list.map(r => (
              <motion.li key={r.id} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="flex items-center gap-3 rounded-xl border border-line/60 bg-raised/50 px-3 py-2">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-accent/15 text-sm font-bold uppercase text-accent">{r.name.slice(0, 1)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{r.name}</div>
                  <div className="num text-xs text-ink-3">{r.phone}</div>
                </div>
                {canEdit ? (
                  <>
                    <Switch
                      checked={r.active}
                      onChange={async v => {
                        try {
                          await setReceiverActive(r.id, v);
                          await load();
                        } catch (err) {
                          toast.push({ tone: 'error', title: 'Not changed', body: errorMessage(err) });
                        }
                      }}
                      label={`SMS for ${r.name}`}
                    />
                    <IconButton
                      label={`Remove ${r.name}`}
                      onClick={async () => {
                        try {
                          await deleteReceiver(r.id);
                          await load();
                        } catch (err) {
                          toast.push({ tone: 'error', title: 'Not removed', body: errorMessage(err) });
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </>
                ) : (
                  <span className="text-xs text-ink-3">{r.active ? 'Active' : 'Paused'}</span>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {!canEdit && <p className="mt-3 text-xs text-ink-3">Only administrators and technicians can change this list.</p>}
    </Panel>
  );
}

// --- Schedules ---------------------------------------------------------------------------

type Draft = Omit<Schedule, 'id' | 'createdAt'>;
const blank: Draft = { name: '', enabled: true, startHour: 6, startMinute: 0, endHour: 7, endMinute: 0 };
const toTime = (h: number, m: number) => formatHM(h, m);
const fromTime = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return { h: h || 0, m: m || 0 };
};

function SchedulesPanel() {
  const cfg = useSchedules(c => c);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const conflicts = scheduleConflicts(cfg);
  const errors = editing ? validateSchedule(editing.draft) : [];

  return (
    <Panel
      title="Daily automatic readings"
      icon={<CalendarClock className="h-4 w-4" />}
      actions={
        <label className="flex items-center gap-2 text-xs text-ink-2">
          {cfg.globalEnabled ? 'On' : 'Off'}
          <Switch checked={cfg.globalEnabled} onChange={() => scheduleActions.toggleGlobal()} label="All schedules" />
        </label>
      }
    >
      <p className="mb-4 text-sm text-ink-2">An automatic run starts when a window opens and pauses when it closes.</p>
      <div className={cn('space-y-2', !cfg.globalEnabled && 'opacity-50')}>
        <AnimatePresence initial={false}>
          {cfg.schedules.map(s => {
            const live = cfg.globalEnabled && isWithin(s);
            return (
              <motion.div key={s.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className={cn('flex items-center gap-3 rounded-xl border px-3 py-2.5', live ? 'border-accent/50 bg-accent/5' : 'border-line/60 bg-raised/40')}>
                  <Switch checked={s.enabled} onChange={v => scheduleActions.update(s.id, { enabled: v })} label={`Enable ${s.name}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{s.name}</span>
                      {live && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent">Now</span>}
                    </div>
                    <div className="num text-xs text-ink-3">
                      {formatHM(s.startHour, s.startMinute)} → {formatHM(s.endHour, s.endMinute)}
                    </div>
                  </div>
                  <button className="rounded-lg p-2 text-ink-3 hover:bg-raised hover:text-ink" aria-label={`Edit ${s.name}`} onClick={() => setEditing({ id: s.id, draft: { name: s.name, enabled: s.enabled, startHour: s.startHour, startMinute: s.startMinute, endHour: s.endHour, endMinute: s.endMinute } })}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button className="rounded-lg p-2 text-ink-3 hover:bg-crit/10 hover:text-crit" aria-label={`Delete ${s.name}`} onClick={() => scheduleActions.remove(s.id)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {cfg.schedules.length === 0 && <p className="text-sm text-ink-3">No schedules yet.</p>}
      </div>
      {conflicts.length > 0 && <div className="mt-3 rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn">{conflicts.join(' · ')}</div>}
      <Button className="mt-4" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ id: null, draft: { ...blank, name: `Schedule ${cfg.schedules.length + 1}` } })}>
        Add schedule
      </Button>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit schedule' : 'New schedule'}
        icon={<CalendarClock className="h-5 w-5" />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={errors.length > 0}
              onClick={() => {
                if (!editing) return;
                if (editing.id) scheduleActions.update(editing.id, editing.draft);
                else scheduleActions.add(editing.draft);
                setEditing(null);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <Field label="Name">
              <input className="field" value={editing.draft.name} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start">
                <input
                  type="time"
                  className="field"
                  value={toTime(editing.draft.startHour, editing.draft.startMinute)}
                  onChange={e => {
                    const { h, m } = fromTime(e.target.value);
                    setEditing({ ...editing, draft: { ...editing.draft, startHour: h, startMinute: m } });
                  }}
                />
              </Field>
              <Field label="End">
                <input
                  type="time"
                  className="field"
                  value={toTime(editing.draft.endHour, editing.draft.endMinute)}
                  onChange={e => {
                    const { h, m } = fromTime(e.target.value);
                    setEditing({ ...editing, draft: { ...editing.draft, endHour: h, endMinute: m } });
                  }}
                />
              </Field>
            </div>
            <p className="text-xs text-ink-3">Windows may cross midnight (e.g. 23:00 → 01:00). Times use this computer's clock.</p>
            {errors.length > 0 && <p className="text-xs text-crit">{errors.join(' ')}</p>}
          </div>
        )}
      </Modal>
    </Panel>
  );
}

// --- Main system sync ---------------------------------------------------------------------------

function SyncPanel() {
  const st = useMainSync(s => s);
  const configured = isMainSystemSyncConfigured();
  return (
    <Panel
      title="Main system sync"
      icon={<CloudUpload className="h-4 w-4" />}
      delay={0.05}
      actions={configured ? <Switch checked={st.config.enabled} onChange={v => syncActions.setEnabled(v)} label="Hourly sync" /> : undefined}
    >
      {!configured ? (
        <div className="space-y-2 text-sm text-ink-2">
          <p>Off for this site. Each hour it would send every silo's average temperature and grain level to the main (ERP) system.</p>
          <p className="text-xs text-ink-3">
            To turn it on, set <code className="rounded bg-raised px-1">VITE_SYNC_SERIAL_URL</code> and <code className="rounded bg-raised px-1">VITE_SYNC_MAIN_URL</code> in <code className="rounded bg-raised px-1">.env.local</code> and restart.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-raised/50 px-3 py-2">
              <div className="label-caps">Last sync</div>
              <div className="mt-0.5 font-semibold">{st.config.lastSyncTime ? timeAgo(new Date(st.config.lastSyncTime)) : 'never'}</div>
            </div>
            <div className="rounded-xl bg-raised/50 px-3 py-2">
              <div className="label-caps">Next sync</div>
              <div className="mt-0.5 font-semibold">{st.config.enabled && st.config.nextSyncTime ? formatDateTime(st.config.nextSyncTime) : '—'}</div>
            </div>
          </div>
          <Field label="Interval">
            <select className="field" value={st.config.intervalMinutes} onChange={e => syncActions.setInterval(Number(e.target.value))}>
              {[30, 60, 120, 180, 360].map(m => (
                <option key={m} value={m}>
                  every {m >= 60 ? `${m / 60} h` : `${m} min`}
                </option>
              ))}
            </select>
          </Field>
          {st.running && (
            <div className="h-1.5 overflow-hidden rounded-full bg-line/60">
              <motion.div className="h-full bg-accent" animate={{ width: `${st.progress}%` }} />
            </div>
          )}
          <Button
            icon={<RefreshCw className={cn('h-4 w-4', st.running && 'animate-spin')} />}
            disabled={st.running}
            onClick={async () => {
              const r = await runMainSync();
              if (r) toast.push({ tone: r.failed ? 'warn' : 'ok', title: 'Sync finished', body: `${r.success} sent · ${r.failed} failed · ${r.skipped} skipped` });
            }}
          >
            Sync now
          </Button>
          {st.history.length > 0 && (
            <div className="space-y-1.5">
              <div className="label-caps">Recent</div>
              {st.history.slice(0, 5).map(h => (
                <div key={h.startedAt} className="flex justify-between rounded-lg bg-raised/40 px-3 py-1.5 text-xs">
                  <span>{formatDateTime(h.startedAt)}</span>
                  <span className="num text-ink-2">
                    <span className="text-ok">{h.success}</span> / <span className="text-crit">{h.failed}</span> / {h.skipped} · {(h.durationMs / 1000).toFixed(0)} s
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

// --- Data & cache ------------------------------------------------------------------------

function ClearCachesButton({ trigger }: { trigger: (open: () => void) => ReactNode }) {
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  return (
    <>
      {trigger(() => setConfirm(true))}
      <Modal
        open={confirm}
        onClose={() => !clearing && setConfirm(false)}
        title="Clear all caches?"
        icon={<Trash2 className="h-5 w-5 text-crit" />}
        footer={
          <>
            <Button variant="ghost" disabled={clearing} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={clearing}
              onClick={async () => {
                setClearing(true);
                await clearAllCaches();
              }}
            >
              Clear and sign out
            </Button>
          </>
        }
      >
        <ul className="list-inside list-disc space-y-1 text-sm text-ink-2">
          <li>Stops any automatic run and cancels requests in progress</li>
          <li>Forgets every reading held in memory</li>
          <li>Deletes this site's saved settings, schedules, run position and login (the light/dark theme is kept)</li>
          <li>Empties the browser's Cache Storage, service workers and IndexedDB for this site</li>
          <li>Reloads a fresh copy of the app and opens the sign-in page</li>
        </ul>
        <p className="mt-3 text-sm">After signing in again, every silo starts as awaiting reading (wheat) and gets its latest value from the API when it is read.</p>
      </Modal>
    </>
  );
}

function DataPanel() {
  const [reloading, setReloading] = useState(false);
  return (
    <Panel title="Data & cache" icon={<Database className="h-4 w-4" />}>
      <div className="space-y-3 text-sm text-ink-2">
        <p>Readings are never stored in the browser. They are kept in memory while the page is open and always come from the API, so a reload shows the API's current data.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            icon={<RefreshCw className={cn('h-4 w-4', reloading && 'animate-spin')} />}
            disabled={reloading}
            onClick={async () => {
              setReloading(true);
              await reloadReadingsFromApi();
              setReloading(false);
              toast.push({ tone: 'ok', title: 'Readings reloaded', body: 'Every silo was fetched again from the API.' });
            }}
          >
            Reload readings from API
          </Button>
          <ClearCachesButton
            trigger={open => (
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={open}>
                Clear all caches
              </Button>
            )}
          />
        </div>
        {TEMPORARY_SENSOR_COMPENSATION && (
          <p className="rounded-xl bg-gold/10 px-3 py-2 text-xs text-gold">
            Cable compensation is on: a disconnected sensor shows the nearest working sensors' API reading, and a disconnected cable shows the working cable's API readings. Turn off in <code>src/lib/compensation.ts</code> after the cable repairs.
          </p>
        )}
      </div>
    </Panel>
  );
}

// --- Appearance & account -------------------------------------------------------------------------

function AppearancePanel() {
  const { theme, setTheme } = useTheme();
  return (
    <Panel title="Appearance" icon={<Palette className="h-4 w-4" />} delay={0.05}>
      <div className="grid grid-cols-2 gap-3">
        {(['dark', 'light'] as const).map(t => (
          <motion.button
            key={t}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setTheme(t)}
            className={cn('relative overflow-hidden rounded-xl border p-3 text-left transition', theme === t ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:border-accent/50')}
          >
            <div className={cn('mb-3 flex h-16 items-end gap-1 rounded-lg p-2', t === 'dark' ? 'bg-[#0d1422]' : 'bg-[#eef2f7]')}>
              {[50, 80, 65, 95, 70].map((h, i) => (
                <span key={i} className="flex-1 rounded-t-full" style={{ height: `${h}%`, background: i === 3 ? '#e3b55b' : t === 'dark' ? '#2dd4bf' : '#0d9488', opacity: 0.85 }} />
              ))}
            </div>
            <span className="flex items-center gap-2 text-sm font-semibold capitalize">
              {t === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />} {t}
            </span>
          </motion.button>
        ))}
      </div>
    </Panel>
  );
}

function AccountPanel() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Panel title="Account" icon={<UserRound className="h-4 w-4" />} delay={0.1}>
      <div className="flex items-center gap-4">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-gold text-xl font-black uppercase text-[#04201c]">{user.username.slice(0, 1)}</div>
        <div>
          <div className="text-lg font-bold">{user.username}</div>
          <div className="flex items-center gap-1.5 text-sm text-ink-2">
            <ShieldCheck className="h-4 w-4 text-accent" /> {ROLE_LABEL[user.role]}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-3">Sessions last 24 hours. Users and passwords are managed on the server.</p>
    </Panel>
  );
}
