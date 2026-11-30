import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { toast, useToasts, type ToastTone } from '@/store/toast';
import { cn } from '@/lib/format';

const ICON: Record<ToastTone, JSX.Element> = {
  ok: <CheckCircle2 className="h-5 w-5 text-ok" />,
  warn: <AlertTriangle className="h-5 w-5 text-warn" />,
  error: <XCircle className="h-5 w-5 text-crit" />,
  info: <Info className="h-5 w-5 text-accent" />,
};

export function Toaster() {
  const items = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      <AnimatePresence initial={false}>
        {items.map(t => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className={cn('panel pointer-events-auto flex items-start gap-3 bg-surface p-3.5')}
            role="status"
          >
            {ICON[t.tone]}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{t.title}</div>
              {t.body && <div className="mt-0.5 text-xs text-ink-2">{t.body}</div>}
            </div>
            <button aria-label="Dismiss" onClick={() => toast.dismiss(t.id)} className="text-ink-3 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
