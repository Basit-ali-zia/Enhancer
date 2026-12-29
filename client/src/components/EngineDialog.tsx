import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CircleSlash,
  Cpu,
  Info,
  Layers3,
  LoaderCircle,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import { Badge, Button } from './ui';
import { LogoMark } from './LogoMark';

// Listed in execution order. Enhancement runs natively, motion interpolation
// runs at native resolution, and upscaling happens inside the master encode.
const pipeline = [
  { name: 'Source analysis', impl: 'ffprobe + signalstats sampling', builtIn: true },
  { name: 'Stabilization', impl: 'vid.stab two-pass or deshake', builtIn: true },
  { name: 'Temporal denoising', impl: 'hqdn3d spatial + temporal', builtIn: true },
  { name: 'Artifact removal', impl: 'deband · deblock', builtIn: true },
  { name: 'Detail recovery', impl: 'edge-aware CAS + bounded unsharp', builtIn: true },
  { name: 'Color & tone', impl: 'measured eq + colorbalance + optional curve', builtIn: true },
  { name: 'Face restoration', impl: 'identity-preserving neural adapter required', builtIn: false },
  { name: 'Frame interpolation', impl: 'minterpolate · bidirectional aoBMC + vsBMC, scene-aware', builtIn: true },
  { name: 'Resolution upscale', impl: 'Lanczos with accurate rounding', builtIn: true },
  { name: 'Encode & mux', impl: 'H.264 / VP9 + AAC / Opus, original audio', builtIn: true },
];

function modelIcon(kind: string) {
  if (kind === 'face-restoration') return ScanFace;
  if (kind === 'denoising') return Wand2;
  if (kind === 'frame-interpolation' || kind === 'stabilization') return Waves;
  return Sparkles;
}

export function EngineDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const capabilities = useStudio((state) => state.capabilities);
  const booting = useStudio((state) => state.booting);
  const bootError = useStudio((state) => state.bootError);
  const init = useStudio((state) => state.init);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <div className="pointer-events-none fixed inset-0 z-[61] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.99 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="engine-dialog-title"
              className="pointer-events-auto flex max-h-[86vh] w-full max-w-[820px] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0A0C12] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] p-5">
                <div className="flex items-start gap-3">
                  <LogoMark className="mt-0.5 h-9 w-9" />
                  <div>
                    <h2 id="engine-dialog-title" className="font-display text-[16px] font-semibold text-white/90">
                      Engine & model capabilities
                    </h2>
                    <p className="mt-1 max-w-[560px] text-[10.5px] leading-relaxed text-white/34">
                      Exactly what runs, what is locked, and where production neural adapters plug in. No feature is simulated.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.035] p-1.5 text-white/35 transition-colors hover:bg-white/[0.07] hover:text-white/80"
                  aria-label="Close engine details"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {!capabilities ? (
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                    <div className="flex items-center gap-2 text-[11px] text-white/60">
                      {booting ? (
                        <LoaderCircle className="h-4 w-4 animate-spin text-accent-soft" />
                      ) : (
                        <CircleSlash className="h-4 w-4 text-accent-rose/70" />
                      )}
                      {booting ? 'Connecting to the engine…' : 'The engine is unreachable.'}
                    </div>
                    {bootError ? <p className="mt-2 text-[10px] text-white/32">{bootError}</p> : null}
                    <Button variant="secondary" size="sm" className="mt-3" onClick={() => void init()}>
                      Retry connection
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 sm:col-span-2">
                        <div className="flex items-center gap-1.5">
                          <Cpu className="h-3.5 w-3.5 text-accent-soft/70" strokeWidth={1.8} />
                          <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-white/28">
                            FFmpeg runtime
                          </span>
                          <Badge variant={capabilities.ffmpeg.available ? 'mint' : 'rose'} className="ml-auto">
                            {capabilities.ffmpeg.available ? 'Ready' : 'Missing'}
                          </Badge>
                        </div>
                        <div className="mono mt-2 truncate text-[10.5px] text-white/65" title={capabilities.ffmpeg.version ?? ''}>
                          {capabilities.ffmpeg.version ?? 'FFmpeg not detected'}
                        </div>
                        <div className="mono mt-1 truncate text-[8.5px] text-white/25">{capabilities.ffmpeg.path}</div>
                      </div>
                      <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                        <div className="text-[9px] font-medium uppercase tracking-[0.14em] text-white/28">Limits</div>
                        <div className="mt-2 space-y-1 text-[9px] text-white/40">
                          <div className="flex justify-between">
                            <span>Upload</span>
                            <span className="mono">{capabilities.limits.maxUploadMb} MB</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Preview</span>
                            <span className="mono">{capabilities.limits.previewSeconds}s</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Workers</span>
                            <span className="mono">{capabilities.limits.maxConcurrentJobs}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="mb-2 flex items-center gap-1.5">
                        <Layers3 className="h-3.5 w-3.5 text-white/30" strokeWidth={1.8} />
                        <h3 className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/35">
                          Neural model adapters
                        </h3>
                        <Badge variant="amber" className="ml-auto">
                          None installed
                        </Badge>
                      </div>
                      <div className="overflow-hidden rounded-xl border border-white/[0.06]">
                        {capabilities.models.map((model, index) => {
                          const Icon = modelIcon(model.kind);
                          return (
                            <div
                              key={model.id}
                              className={cn(
                                'flex items-start gap-3 px-3 py-2.5',
                                index !== 0 && 'border-t border-white/[0.05]',
                              )}
                            >
                              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.025]">
                                <Icon className="h-3.5 w-3.5 text-white/35" strokeWidth={1.8} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10.5px] font-medium text-white/65">{model.label}</span>
                                  <Badge variant={model.available ? 'mint' : 'outline'} className="text-[8.5px]">
                                    {model.available ? 'Available' : 'Not installed'}
                                  </Badge>
                                </div>
                                <p className="mt-0.5 text-[9px] leading-relaxed text-white/28">{model.reason}</p>
                                {model.builtInFallback ? (
                                  <p className="mono mt-0.5 text-[8px] text-accent-mint/45">
                                    fallback · {model.builtInFallback}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <div className="flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-accent-mint/60" strokeWidth={1.8} />
                          <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
                            What is real
                          </span>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {[
                            'Every enhancement stage is a real FFmpeg filter execution.',
                            'Preview and export share the same graph and settings.',
                            'Original audio is remuxed in the final pass.',
                            'Original files are never overwritten.',
                          ].map((item) => (
                            <li key={item} className="flex gap-1.5 text-[9px] leading-relaxed text-white/32">
                              <Check className="mt-0.5 h-2.5 w-2.5 shrink-0 text-accent-mint/55" strokeWidth={2.4} />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <div className="flex items-center gap-1.5">
                          <Info className="h-3.5 w-3.5 text-accent-amber/60" strokeWidth={1.8} />
                          <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
                            Limits
                          </span>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {[
                            'No neural faces, super-resolution or learned interpolation.',
                            'HDR sources are decoded into an 8-bit SDR working space.',
                            'Each stage re-encodes at CRF 8; large 4K exports take time.',
                            'The API is local-only and unauthenticated by default.',
                          ].map((item) => (
                            <li key={item} className="flex gap-1.5 text-[9px] leading-relaxed text-white/32">
                              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent-amber/50" />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="mb-2 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-white/30" strokeWidth={1.8} />
                        <h3 className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/35">
                          Pipeline order
                        </h3>
                      </div>
                      <div className="grid gap-1 sm:grid-cols-2">
                        {pipeline.map((stage, index) => (
                          <div
                            key={stage.name}
                            className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.018] px-2.5 py-1.5"
                          >
                            <span className="mono flex h-5 w-5 shrink-0 items-center justify-center rounded border border-white/[0.07] text-[8px] text-white/30">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[9.5px] text-white/55">{stage.name}</span>
                                {!stage.builtIn ? (
                                  <Badge variant="amber" className="h-[16px] px-1 text-[7px]">
                                    Locked
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="mono truncate text-[7.5px] text-white/22">{stage.impl}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(capabilities.ffmpeg.filters).map(([name, available]) => (
                          <span
                            key={name}
                            className={cn(
                              'mono rounded-md border px-1.5 py-0.5 text-[8px]',
                              available
                                ? 'border-accent-mint/15 bg-accent-mint/[0.04] text-accent-mint/55'
                                : 'border-white/[0.05] bg-white/[0.015] text-white/18',
                            )}
                          >
                            {available ? '✓' : '×'} {name}
                          </span>
                        ))}
                      </div>
                      <div className="mt-3 space-y-1">
                        {capabilities.notes.map((note) => (
                          <p key={note} className="flex gap-1.5 text-[8.5px] leading-relaxed text-white/22">
                            <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-white/15" />
                            {note}
                          </p>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-black/20 px-5 py-3">
                <span className="inline-flex items-center gap-1.5 text-[8.5px] text-white/22">
                  <ShieldCheck className="h-3 w-3 text-accent-mint/40" strokeWidth={1.8} />
                  Adapters live in server/src/ai/adapters · see README
                </span>
                <Button variant="secondary" size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            </motion.div>
          </div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
