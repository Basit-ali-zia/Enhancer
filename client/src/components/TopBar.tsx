import { CircleHelp, Cpu, Lock, ShieldCheck } from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import { LogoMark } from './LogoMark';
import { IconButton } from './ui';

export function TopBar({ onOpenEngine }: { onOpenEngine: () => void }) {
  const capabilities = useStudio((state) => state.capabilities);
  const booting = useStudio((state) => state.booting);
  const bootError = useStudio((state) => state.bootError);
  const init = useStudio((state) => state.init);

  const ready = Boolean(capabilities?.ffmpeg.available);
  const status = booting ? 'Connecting' : ready ? 'Engine ready' : 'Engine offline';
  const dotClass = booting
    ? 'bg-white/40 animate-pulse-soft'
    : ready
      ? 'bg-accent-mint'
      : 'bg-accent-rose';

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#06070A]/72 backdrop-blur-2xl">
      <div className="mx-auto flex h-[62px] max-w-[1840px] items-center justify-between gap-4 px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LogoMark className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <div className="font-display text-[13px] font-bold tracking-[0.17em] text-white/92">LUMEN</div>
            <div className="hidden text-[8.5px] font-medium uppercase tracking-[0.22em] text-white/28 sm:block">
              Video enhancement studio
            </div>
          </div>
          <div className="mx-2 hidden h-6 w-px bg-white/[0.07] sm:block" />
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="rounded-md border border-white/[0.07] bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-white/60">
              Studio
            </span>
            <span className="hidden text-[10px] text-white/22 lg:inline">Built-in pipeline</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {bootError ? (
            <button
              type="button"
              onClick={() => void init()}
              className="hidden rounded-full border border-accent-rose/20 bg-accent-rose/[0.08] px-2.5 py-1 text-[10px] text-accent-rose/85 transition-colors hover:bg-accent-rose/[0.13] sm:inline-flex"
              title={bootError}
            >
              Retry connection
            </button>
          ) : null}

          <div className="hidden h-[30px] items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.035] px-2.5 md:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-mint/70" strokeWidth={1.8} />
            <span className="text-[10px] font-medium text-white/45">Local processing</span>
          </div>

          <button
            type="button"
            onClick={onOpenEngine}
            className="flex h-[30px] items-center gap-2 rounded-full border border-white/[0.075] bg-white/[0.035] px-2.5 text-[10.5px] text-white/55 transition-colors hover:border-white/15 hover:bg-white/[0.06] hover:text-white/80"
            title={bootError ?? capabilities?.ffmpeg.path ?? 'Engine status'}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />
              {ready ? (
                <span className="absolute inset-0 h-1.5 w-1.5 animate-ping rounded-full bg-accent-mint/40" />
              ) : null}
            </span>
            <span className="hidden sm:inline">{status}</span>
            {capabilities?.ffmpeg.version ? (
              <span className="mono hidden max-w-[85px] truncate text-[9px] text-white/24 lg:inline">
                {capabilities.ffmpeg.version.replace('ffmpeg version ', '').split(' ')[0]}
              </span>
            ) : (
              <Cpu className="hidden h-3 w-3 text-white/20 sm:block" />
            )}
          </button>

          <IconButton icon={CircleHelp} label="Engine and model details" onClick={onOpenEngine} />
        </div>
      </div>
    </header>
  );
}
