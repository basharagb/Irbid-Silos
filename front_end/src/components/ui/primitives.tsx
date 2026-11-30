import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { Loader2, X } from 'lucide-react';
import { usePrefs } from '@/store/prefs';
import { cn } from '@/lib/format';
import { STATUS, type SiloStatus } from '@/lib/status';

// --- Button --------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-[#03221e] hover:brightness-110 shadow-[0_8px_24px_-10px_rgb(var(--accent)/0.8)]',
  secondary: 'bg-raised text-ink border border-line hover:border-accent/50 hover:text-ink',
  ghost: 'text-ink-2 hover:text-ink hover:bg-raised',
  danger: 'bg-crit text-white hover:brightness-110 shadow-[0_8px_24px_-12px_rgb(var(--crit)/0.9)]',
  gold: 'bg-gold text-[#241703] hover:brightness-110 shadow-[0_8px_24px_-12px_rgb(var(--gold)/0.9)]',
};

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, children, className, disabled, ...rest },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      whileTap={disabled || loading ? undefined : { scale: 0.96 }}
      whileHover={disabled || loading ? undefined : { y: -1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-[background,color,border,filter] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' && 'h-8 px-3 text-xs',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'lg' && 'h-12 px-5 text-base',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </motion.button>
  );
});

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn('inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-2 transition hover:bg-raised hover:text-ink', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

// --- Panel ---------------------------------------------------------------------

export function Panel({
  title,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  delay = 0,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={cn('panel', className)}
    >
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <span className="text-accent">{icon}</span>}
            <h2 className="truncate text-sm font-semibold tracking-tight">{title}</h2>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-4 sm:p-5', bodyClassName)}>{children}</div>
    </motion.section>
  );
}

// --- Status chip ---------------------------------------------------------------

export function StatusChip({ status, label, className }: { status: SiloStatus; label?: string; className?: string }) {
  const meta = STATUS[status];
  return (
    <motion.span
      layout
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', meta.chip, className)}
    >
      <span className={cn('relative h-1.5 w-1.5 rounded-full', meta.dot)}>
        {(status === 'critical' || status === 'warning') && <span className={cn('absolute inset-0 animate-ping rounded-full', meta.dot)} />}
      </span>
      {label ?? meta.label}
    </motion.span>
  );
}

// --- Animated number -------------------------------------------------------------

export function AnimatedNumber({ value, digits = 1, suffix = '', className, fallback = '—' }: { value: number | null | undefined; digits?: number; suffix?: string; className?: string; fallback?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const reduce = useReducedMotion();
  // Temperatures arrive in °C; show them in the unit chosen in Settings
  const unit = usePrefs(p => p.tempUnit);
  const isTemp = suffix.startsWith('°C');
  if (isTemp && unit === 'F' && value !== null && value !== undefined && Number.isFinite(value)) {
    value = (value * 9) / 5 + 32;
    suffix = suffix.replace('°C', '°F');
  } else if (isTemp && unit === 'F') suffix = suffix.replace('°C', '°F');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value === null || value === undefined || !Number.isFinite(value)) {
      el.textContent = fallback;
      prev.current = null;
      return;
    }
    const from = prev.current ?? (reduce ? value : 0);
    prev.current = value;
    const controls = animate(from, value, {
      duration: reduce ? 0 : 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: v => {
        el.textContent = `${v.toFixed(digits)}${suffix}`;
      },
    });
    return () => controls.stop();
  }, [value, digits, suffix, fallback, reduce]);
  return <span ref={ref} className={cn('num', className)} />;
}

// --- Progress ring ------------------------------------------------------------------

export function ProgressRing({ value, size = 76, stroke = 7, tone = 'accent', children }: { value: number; size?: number; stroke?: number; tone?: 'accent' | 'warn' | 'ok'; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = tone === 'warn' ? 'rgb(var(--warn))' : tone === 'ok' ? 'rgb(var(--ok))' : 'rgb(var(--accent))';
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'rgb(var(--line))' }} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - Math.min(100, Math.max(0, value)) / 100) }}
          transition={{ type: 'spring', stiffness: 60, damping: 18 }}
          style={{ stroke: color, filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

// --- Switch ----------------------------------------------------------------------

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40', checked ? 'bg-accent' : 'bg-line')}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 700, damping: 32 }}
        className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')}
      />
    </button>
  );
}

// --- Segmented control ----------------------------------------------------------------

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  const id = useId();
  return (
    <div className={cn('relative inline-flex rounded-xl border border-line bg-raised/70 p-1', className)} role="tablist">
      {options.map(o => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('relative z-10 flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors', value === o.value ? 'text-[#03221e]' : 'text-ink-2 hover:text-ink')}
        >
          {value === o.value && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 -z-10 rounded-lg bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />
          )}
          {o.label}
        </button>
      ))}
    </div>
  );
}

// --- Modal ---------------------------------------------------------------------------

export function Modal({ open, onClose, title, icon, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; icon?: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  // Portal: page transitions put a CSS filter on the page, which would trap position:fixed
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid items-end p-0 sm:place-items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 60, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 60, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={cn('panel relative mx-auto flex max-h-[88vh] w-full flex-col overflow-hidden rounded-b-none bg-surface pb-[env(safe-area-inset-bottom)] sm:max-h-[90vh] sm:rounded-b-2xl sm:pb-0', wide ? 'sm:max-w-5xl' : 'sm:max-w-md')}
          >
            <header className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
              <div className="flex items-center gap-2.5">
                {icon && <span className="text-accent">{icon}</span>}
                <h2 className="text-base font-semibold">{title}</h2>
              </div>
              <IconButton label="Close" onClick={onClose} autoFocus>
                <X className="h-4 w-4" />
              </IconButton>
            </header>
            <div className="scrollbar-thin overflow-y-auto p-5">{children}</div>
            {footer && <footer className="flex justify-end gap-2 border-t border-line/60 px-5 py-3.5">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// --- Misc ------------------------------------------------------------------------------

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="label-caps">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <motion.div
        animate={{ y: [0, -6, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        className="grid h-14 w-14 place-items-center rounded-2xl bg-raised text-ink-3 ring-1 ring-line"
      >
        {icon}
      </motion.div>
      <div className="text-sm font-semibold">{title}</div>
      {body && <div className="max-w-sm text-sm text-ink-3">{body}</div>}
      {action}
    </motion.div>
  );
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
