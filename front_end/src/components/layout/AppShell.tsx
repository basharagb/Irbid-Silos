import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, BellRing, ChevronsLeft, FileBarChart2, LogOut, Menu, Moon, Settings, Sun, Wrench, X } from 'lucide-react';
import { useAuth, useTheme } from '@/context/session';
import { ROLE_LABEL } from '@/services/auth';
import { apiHealth } from '@/lib/http';
import { DEMO_META } from '@/config/api';
import { format } from 'date-fns';
import { startServices, stopServices } from '@/lib/services';
import { cn, formatClock } from '@/lib/format';
import { useAlerts } from '@/store/polled';
import { usePrefs } from '@/store/prefs';
import { useAlertNotifier, useIdleSignOut } from '@/lib/alertNotifier';
import { isRunActive, useScan } from '@/store/scan';
import { BrandMark, BrandTitle } from './Brand';
import { IconButton, useNow } from '@/components/ui/primitives';

const NAV: { to: string; label: string; short?: string; icon: typeof Activity; end?: boolean }[] = [
  { to: '/', label: 'Live readings', short: 'Live', icon: Activity, end: true },
  { to: '/alerts', label: 'Alerts', icon: BellRing },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/maintenance', label: 'Maintenance', short: 'Cables', icon: Wrench },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { logout } = useAuth();
  // Re-render pages when the unit / time format changes
  usePrefs(p => `${p.tempUnit}|${p.timeFormat}|${p.showTimestamps}`);
  useAlertNotifier();
  const signOutIdle = useCallback(() => {
    stopServices();
    logout();
  }, [logout]);
  useIdleSignOut(signOutIdle);

  useEffect(() => startServices(), []);
  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <div className="relative min-h-screen">
      <AmbientBackdrop />

      {/* Desktop sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 84 : 227 }}
        transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        className="no-print fixed inset-y-0 left-0 z-40 hidden border-r border-line/60 bg-surface/80 backdrop-blur-xl lg:block"
      >
        <SidebarContent collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} />
      </motion.aside>

      {/* Phone / tablet: top bar + bottom tab bar + drawer */}
      <MobileTopBar onMenu={() => setMobileOpen(true)} />
      <MobileTabBar />
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-surface lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            >
              <IconButton label="Close menu" className="absolute right-3 top-4" onClick={() => setMobileOpen(false)}>
                <X className="h-5 w-5" />
              </IconButton>
              <SidebarContent collapsed={false} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className={cn('print-full relative pb-[calc(5.5rem+env(safe-area-inset-bottom))] transition-[padding] duration-300 ease-out lg:pb-0', collapsed ? 'lg:pl-[84px]' : 'lg:pl-[227px]')}>
        <div className="mx-auto max-w-[1680px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
          <DemoBanner />
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

function MobileTopBar({ onMenu }: { onMenu: () => void }) {
  const { theme, toggle } = useTheme();
  return (
    <div className="no-print sticky top-0 z-30 border-b border-line/60 bg-surface/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:hidden">
      <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
        <BrandMark size={34} />
        <div className="min-w-0 flex-1">
          <BrandTitle compact className="w-max max-w-full" />
        </div>
        <ApiStatus collapsed />
        <IconButton label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggle}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </motion.span>
          </AnimatePresence>
        </IconButton>
        <IconButton label="Open menu" onClick={onMenu}>
          <Menu className="h-5 w-5" />
        </IconButton>
      </div>
    </div>
  );
}

/** Thumb-friendly navigation for phones and tablets. */
function MobileTabBar() {
  const alerts = useAlerts();
  const critical = alerts.data?.filter(a => a.type === 'critical').length ?? 0;
  const running = useScan(isRunActive);
  return (
    <nav
      aria-label="Main"
      className="no-print fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-between gap-1 rounded-[1.35rem] border border-line/70 bg-surface/85 p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.55)] backdrop-blur-2xl">
        {NAV.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end} className="relative flex-1 outline-none">
            {({ isActive }) => (
              <motion.div whileTap={{ scale: 0.9 }} className={cn('relative flex h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[10.5px] font-semibold transition-colors', isActive ? 'text-accent' : 'text-ink-3')}>
                {isActive && <motion.span layoutId="tab-active" className="absolute inset-0 rounded-2xl bg-accent/10 ring-1 ring-inset ring-accent/35" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className="relative">
                  <item.icon className={cn('h-[22px] w-[22px] transition-transform', isActive && '-translate-y-px scale-110')} />
                  {item.to === '/alerts' && critical > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-crit px-1 text-[9px] font-bold text-white ring-2 ring-surface">{critical}</span>
                  )}
                  {item.to === '/' && running && <span className="absolute -right-1 -top-0.5 h-2 w-2 animate-ping rounded-full bg-accent" />}
                </span>
                <span className="relative leading-none">{item.short ?? item.label}</span>
              </motion.div>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function SidebarContent({ collapsed, onToggle }: { collapsed: boolean; onToggle?: () => void }) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const alerts = useAlerts();
  const critical = alerts.data?.filter(a => a.type === 'critical').length ?? 0;
  const running = useScan(isRunActive);

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex items-center gap-2.5 px-4 pb-4 pt-5', collapsed && 'justify-center px-0')}>
        <BrandMark size={38} />
        {!collapsed && <BrandTitle compact />}
      </div>

      <nav className="mt-2 flex-1 space-y-1 px-3">
        {NAV.map((item, i) => (
          <motion.div key={item.to} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + i * 0.06, type: 'spring', stiffness: 260, damping: 24 }} whileHover={{ x: 3 }}>
          <NavLink to={item.to} end={item.end} className="group block">
            {({ isActive }) => (
              <div className={cn('relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors', isActive ? 'text-ink' : 'text-ink-2 hover:bg-raised/70 hover:text-ink', collapsed && 'justify-center px-0')} title={collapsed ? item.label : undefined}>
                {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-accent/10 ring-1 ring-inset ring-accent/40" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                {isActive && <motion.span layoutId="nav-bar" className="absolute -left-3 top-2 bottom-2 w-1 rounded-r-full bg-accent" />}
                <item.icon className={cn('relative h-5 w-5 shrink-0 transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110', isActive && 'text-accent')} />
                {!collapsed && <span className="relative flex-1">{item.label}</span>}
                {item.to === '/alerts' && critical > 0 && (
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className={cn('relative grid h-5 min-w-5 place-items-center rounded-full bg-crit px-1.5 text-[10px] font-bold text-white', collapsed && 'absolute right-2 top-1.5')}>
                    {critical}
                  </motion.span>
                )}
                {item.to === '/' && running && <span className={cn('relative h-2 w-2 animate-ping rounded-full bg-accent', collapsed && 'absolute right-3 top-3')} />}
              </div>
            )}
          </NavLink>
          </motion.div>
        ))}
      </nav>

      <div className="space-y-3 border-t border-line/60 p-3">
        <ApiStatus collapsed={collapsed} />
        {user && (
          <div className={cn('flex items-center gap-3 rounded-xl bg-raised/60 p-2.5', collapsed && 'justify-center')}>
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-accent to-gold text-sm font-black uppercase text-[#04201c]">{user.username.slice(0, 1)}</div>
            {!collapsed && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-sm font-semibold">{user.username}</div>
                <div className="text-xs text-ink-3">{ROLE_LABEL[user.role]}</div>
              </div>
            )}
          </div>
        )}
        <div className={cn('flex items-center gap-1', collapsed ? 'flex-col' : 'justify-between')}>
          <IconButton label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggle}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </motion.span>
            </AnimatePresence>
          </IconButton>
          <IconButton
            label="Sign out"
            onClick={() => {
              stopServices();
              logout();
            }}
          >
            <LogOut className="h-4 w-4" />
          </IconButton>
          {onToggle && (
            <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggle}>
              <motion.span animate={{ rotate: collapsed ? 180 : 0 }}>
                <ChevronsLeft className="h-4 w-4" />
              </motion.span>
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
}

/** Public demo only: says clearly that the data is a saved snapshot, not live. */
function DemoBanner() {
  if (!DEMO_META) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-4 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-xs text-ink-2 sm:mb-5 sm:px-4 sm:py-3 sm:text-sm"
    >
      <span className="mt-0.5 rounded-md bg-gold px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#2a2110]">Demo</span>
      <span>
        Real readings captured from the Irbid silos database (newest reading{' '}
        <span className="num font-semibold text-ink">{format(new Date(DEMO_META.newestReading), 'd MMM yyyy, HH:mm')}</span>). Read-only preview — on site every value comes live from the API.
      </span>
    </motion.div>
  );
}

function ApiStatus({ collapsed }: { collapsed: boolean }) {
  const h = useSyncExternalStore(apiHealth.subscribe, apiHealth.get);
  const now = useNow(5000);
  const state = !h.lastOk && !h.lastError ? 'waiting' : h.lastError && (!h.lastOk || h.lastError > h.lastOk) ? (h.lastOk && now - h.lastOk < 120_000 ? 'degraded' : 'offline') : 'online';
  const meta = {
    waiting: { label: 'Connecting to API…', cls: 'bg-ink-3' },
    online: { label: DEMO_META ? 'Demo data' : 'API online', cls: DEMO_META ? 'bg-gold' : 'bg-ok' },
    degraded: { label: 'API errors', cls: 'bg-warn' },
    offline: { label: 'API unreachable', cls: 'bg-crit' },
  }[state];
  return (
    <div className={cn('flex items-center gap-2.5 px-2 text-xs text-ink-2', collapsed && 'justify-center')} title={h.lastErrorMessage ?? meta.label}>
      <span className="relative flex h-2.5 w-2.5">
        <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', meta.cls)} />
        <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', meta.cls)} />
      </span>
      {!collapsed && <span>{meta.label}</span>}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  const now = useNow(1000);
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
      <div>
        <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="label-caps flex items-center gap-2">
          <span className="num">{formatClock(new Date(now))}</span>
          <span className="h-1 w-1 rounded-full bg-ink-3" />
          Irbid site
        </motion.div>
        <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl" aria-label={title}>
          {title.split(' ').map((word, i) => (
            <motion.span
              key={`${word}-${i}`}
              aria-hidden
              className="text-sheen mr-[0.25em] inline-block"
              initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ delay: 0.05 + i * 0.07, type: 'spring', stiffness: 220, damping: 22 }}
            >
              {word}
            </motion.span>
          ))}
        </h1>
        {subtitle && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }} className="mt-1 text-sm text-ink-2">
            {subtitle}
          </motion.p>
        )}
      </div>
      {children && <div className="no-print flex w-full flex-wrap items-center gap-2 sm:w-auto">{children}</div>}
    </div>
  );
}

// Slow aurora + rising grain dust behind every page (pure CSS, off with reduced motion)
const GRAINS = Array.from({ length: 22 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  size: 2 + ((i * 7) % 3),
  duration: 16 + ((i * 11) % 14),
  delay: -((i * 5) % 24),
  dx: `${((i * 13) % 60) - 30}px`,
}));

function AmbientBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      <span className="aurora aurora-a" />
      <span className="aurora aurora-b" />
      <span className="aurora aurora-c" />
      <div className="app-backdrop absolute inset-0" />
      {GRAINS.map((g, i) => (
        <span
          key={i}
          className="grain-dot"
          style={{ left: g.left, width: g.size, height: g.size, animationDuration: `${g.duration}s`, animationDelay: `${g.delay}s`, ['--dx' as string]: g.dx }}
        />
      ))}
    </div>
  );
}
