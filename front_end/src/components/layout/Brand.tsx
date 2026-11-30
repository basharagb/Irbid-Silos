import { motion } from 'framer-motion';
import { cn } from '@/lib/format';

/** Animated mark: two silos filling with grain. */
export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="16" style={{ fill: 'rgb(var(--raised))', stroke: 'rgb(var(--line))' }} strokeWidth="1.5" />
      <rect x="13" y="20" width="14" height="32" rx="7" fill="none" style={{ stroke: 'rgb(var(--accent))' }} strokeWidth="3" />
      <rect x="37" y="12" width="14" height="40" rx="7" fill="none" style={{ stroke: 'rgb(var(--gold))' }} strokeWidth="3" />
      <motion.rect
        x="16"
        width="8"
        rx="3"
        style={{ fill: 'rgb(var(--accent))' }}
        initial={{ y: 49, height: 0 }}
        animate={{ y: [49, 33, 37, 33], height: [0, 16, 12, 16] }}
        transition={{ duration: 3.6, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
      />
      <motion.rect
        x="40"
        width="8"
        rx="3"
        style={{ fill: 'rgb(var(--gold))' }}
        initial={{ y: 49, height: 0 }}
        animate={{ y: [49, 24, 28, 24], height: [0, 25, 21, 25] }}
        transition={{ duration: 4.2, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut', delay: 0.4 }}
      />
    </svg>
  );
}

export function BrandTitle({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn('min-w-0 leading-tight', className)}>
      <div className="flex items-center gap-2">
        <span className="truncate text-base font-black tracking-tight">Irbid Silos</span>
        {!compact && <span className="rounded-md bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold">New site</span>}
      </div>
      <div className="truncate text-xs text-ink-3" dir="rtl" lang="ar">
        صوامع إربد · نظام مراقبة الحرارة
      </div>
    </div>
  );
}

export function PartnerLogos({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="flex h-10 items-center rounded-xl bg-white px-2.5 shadow-sm ring-1 ring-black/5">
        <img src={`${import.meta.env.BASE_URL}brand/silos-company.png`} alt="Jordan Silos and Supply General Company" className="h-6 w-auto" />
      </span>
      <span className="flex h-10 items-center rounded-xl bg-white px-2 shadow-sm ring-1 ring-black/5">
        <img src={`${import.meta.env.BASE_URL}brand/idealchip.png`} alt="iDEALCHiP" className="h-8 w-auto" />
      </span>
    </div>
  );
}
