import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, X } from 'lucide-react';
import { format, subDays, subHours } from 'date-fns';
import { ALL_SILOS } from '@/config/layout';
import { cn } from '@/lib/format';

export interface Range {
  start: Date;
  end: Date;
}

const toInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

export const PRESETS = [
  { id: '24h', label: '24 h', make: () => ({ start: subHours(new Date(), 24), end: new Date() }) },
  { id: '3d', label: '3 days', make: () => ({ start: subDays(new Date(), 3), end: new Date() }) },
  { id: '7d', label: '7 days', make: () => ({ start: subDays(new Date(), 7), end: new Date() }) },
  { id: '30d', label: '30 days', make: () => ({ start: subDays(new Date(), 30), end: new Date() }) },
];

export function RangePicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="space-y-2">
      <span className="label-caps">Period</span>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map(p => (
          <button key={p.id} type="button" onClick={() => onChange(p.make())} className="rounded-lg border border-line bg-raised/60 px-2.5 py-1 text-xs font-medium text-ink-2 transition hover:border-accent/60 hover:text-ink">
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid gap-2">
        <label className="grid grid-cols-[3rem_1fr] items-center gap-2 text-xs text-ink-3">
          From
          <input type="datetime-local" className="field" value={toInput(value.start)} max={toInput(value.end)} onChange={e => e.target.value && onChange({ ...value, start: new Date(e.target.value) })} />
        </label>
        <label className="grid grid-cols-[3rem_1fr] items-center gap-2 text-xs text-ink-3">
          To
          <input type="datetime-local" className="field" value={toInput(value.end)} min={toInput(value.start)} onChange={e => e.target.value && onChange({ ...value, end: new Date(e.target.value) })} />
        </label>
      </div>
      {value.start >= value.end && <p className="text-xs text-crit">The start must be before the end.</p>}
    </div>
  );
}

export function SiloSelect({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="label-caps">Silo</span>
      <div className="relative">
        <select className="field appearance-none pr-9" value={value ?? ''} onChange={e => onChange(Number(e.target.value))}>
          <option value="" disabled>
            Choose a silo…
          </option>
          {ALL_SILOS.map(n => (
            <option key={n} value={n}>
              Silo {n}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
      </div>
    </label>
  );
}

export function MultiSiloPicker({ value, onChange, max, extra }: { value: number[]; onChange: (v: number[]) => void; max?: number; extra?: React.ReactNode }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const options = useMemo(() => ALL_SILOS.filter(n => !query || String(n).startsWith(query)), [query]);
  const toggle = (n: number) => {
    if (value.includes(n)) onChange(value.filter(v => v !== n));
    else if (!max || value.length < max) onChange([...value, n].sort((a, b) => a - b));
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="label-caps">Silos {max ? `(max ${max})` : ''}</span>
        <div className="flex items-center gap-2 text-xs">
          {extra}
          {value.length > 0 && (
            <button type="button" className="text-ink-3 hover:text-ink" onClick={() => onChange([])}>
              Clear
            </button>
          )}
        </div>
      </div>
      <div className="relative">
        <input className="field" placeholder="Type a silo number…" inputMode="numeric" value={query} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={e => setQuery(e.target.value.replace(/\D/g, ''))} />
        <AnimatePresence>
          {open && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="panel scrollbar-thin absolute z-30 mt-1 grid max-h-56 w-full grid-cols-5 gap-1 overflow-y-auto bg-surface p-2">
              {options.map(n => (
                <button
                  key={n}
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => toggle(n)}
                  className={cn('num flex items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-xs font-semibold transition', value.includes(n) ? 'bg-accent text-[#03221e]' : 'text-ink-2 hover:bg-raised')}
                >
                  {value.includes(n) && <Check className="h-3 w-3" />}
                  {n}
                </button>
              ))}
              {options.length === 0 && <span className="col-span-5 p-2 text-xs text-ink-3">No silo matches.</span>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="flex min-h-8 flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {value.map(n => (
            <motion.span key={n} layout initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} className="num inline-flex items-center gap-1 rounded-lg bg-accent/15 py-1 pl-2 pr-1 text-xs font-semibold text-accent">
              {n}
              <button type="button" aria-label={`Remove silo ${n}`} onClick={() => toggle(n)} className="rounded p-0.5 hover:bg-accent/20">
                <X className="h-3 w-3" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
        {value.length === 0 && <span className="text-xs text-ink-3">No silo selected</span>}
      </div>
    </div>
  );
}
