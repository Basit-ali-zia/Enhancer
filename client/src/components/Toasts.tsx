import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';

const icons = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info,
};

const tones = {
  success: 'text-accent-mint',
  error: 'text-accent-rose',
  info: 'text-accent-soft',
};

export function Toasts() {
  const toasts = useStudio((state) => state.toasts);
  const dismiss = useStudio((state) => state.dismissToast);

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:w-[360px]">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = icons[toast.kind];
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto relative w-full overflow-hidden rounded-xl border border-white/[0.09] bg-[#0C0F15]/95 p-3 pl-3.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] backdrop-blur-xl"
              role={toast.kind === 'error' ? 'alert' : 'status'}
            >
              <div className="flex items-start gap-2.5">
                <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tones[toast.kind])} strokeWidth={1.9} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-medium text-white/85">{toast.title}</div>
                  {toast.message ? (
                    <p className="mt-0.5 line-clamp-3 text-[10.5px] leading-relaxed text-white/40">
                      {toast.message}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  className="rounded-md p-1 text-white/25 transition-colors hover:bg-white/[0.06] hover:text-white/70"
                  aria-label="Dismiss notification"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div
                className={cn(
                  'absolute inset-y-0 left-0 w-[2px]',
                  toast.kind === 'success'
                    ? 'bg-accent-mint/70'
                    : toast.kind === 'error'
                      ? 'bg-accent-rose/70'
                      : 'bg-accent/60',
                )}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
