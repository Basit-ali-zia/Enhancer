import { useRef, useState } from 'react';
import { AlertCircle, FileVideo2, LoaderCircle, UploadCloud } from 'lucide-react';
import type { UploadPhase } from '../types';
import { cn } from '../lib/cn';
import { ProgressBar } from './ui';

export function UploadZone({
  phase,
  progress,
  fileName,
  error,
  maxMb,
  disabled,
  onFile,
}: {
  phase: UploadPhase;
  progress: number;
  fileName: string | null;
  error: string | null;
  maxMb?: number;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const busy = phase === 'uploading' || phase === 'analyzing';

  const choose = () => {
    if (!disabled) inputRef.current?.click();
  };

  const accept = (files: FileList | null) => {
    const file = files?.[0];
    if (file && !disabled) onFile(file);
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept=".mp4,.mov,.avi,.webm,video/mp4,video/quicktime,video/webm,video/x-msvideo"
        className="sr-only"
        onChange={(event) => {
          accept(event.target.files);
          event.currentTarget.value = '';
        }}
      />

      {busy ? (
        <div className="relative overflow-hidden rounded-2xl border border-accent/15 bg-[radial-gradient(160%_120%_at_50%_-20%,rgba(139,124,255,0.13),rgba(6,7,10,0.25))] p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-accent/20 bg-accent/[0.1]">
            {phase === 'analyzing' ? (
              <LoaderCircle className="h-5 w-5 animate-spin text-accent-soft" />
            ) : (
              <FileVideo2 className="h-5 w-5 text-accent-soft" strokeWidth={1.7} />
            )}
          </div>
          <div className="mt-4 text-[12px] font-medium text-white/80">
            {phase === 'analyzing' ? 'Analyzing source' : 'Uploading footage'}
          </div>
          <div className="mono mt-1 truncate text-[10px] text-white/32">{fileName ?? 'video'}</div>
          <ProgressBar value={progress * 100} active className="mt-4" />
          <div className="mt-2 flex items-center justify-between text-[9.5px] text-white/28">
            <span>{phase === 'analyzing' ? 'Probing resolution, frame rate and codec' : 'Transferring to local workspace'}</span>
            <span className="mono">{Math.round(progress * 100)}%</span>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload a video"
          onClick={choose}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              choose();
            }
          }}
          onDragEnter={(event) => {
            event.preventDefault();
            dragDepth.current += 1;
            if (!disabled) setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            event.preventDefault();
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            accept(event.dataTransfer.files);
          }}
          className={cn(
            'group relative flex cursor-pointer flex-col items-center overflow-hidden rounded-2xl border border-dashed px-5 py-8 text-center outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-accent/50',
            dragging
              ? 'border-accent/55 bg-accent/[0.08]'
              : 'border-white/[0.11] bg-[linear-gradient(180deg,rgba(255,255,255,0.026),rgba(255,255,255,0.008))] hover:border-white/20 hover:bg-white/[0.035]',
            disabled && 'pointer-events-none opacity-45',
          )}
        >
          <div
            className={cn(
              'pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300',
              dragging && 'opacity-100',
            )}
            style={{
              background: 'radial-gradient(280px 180px at 50% 20%, rgba(139,124,255,0.16), transparent 70%)',
            }}
          />
          <div className="relative">
            <div className="absolute inset-0 rounded-2xl bg-accent/20 blur-xl" />
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.11] bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.025))] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-transform duration-300 group-hover:-translate-y-0.5">
              <UploadCloud className="h-5 w-5 text-white/65" strokeWidth={1.7} />
            </div>
          </div>
          <div className="mt-4 font-display text-[13px] font-semibold text-white/82">
            {dragging ? 'Release to import' : 'Drop footage here'}
          </div>
          <p className="mt-1 max-w-[210px] text-[10.5px] leading-relaxed text-white/33">
            Drag a clip into the studio, or browse from your device.
          </p>
          <span className="mt-4 inline-flex h-8 items-center rounded-lg border border-white/[0.12] bg-white/[0.055] px-3.5 text-[11px] font-medium text-white/75 transition-colors group-hover:border-white/20 group-hover:bg-white/[0.08]">
            Browse files
          </span>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
            {['MP4', 'MOV', 'AVI', 'WebM'].map((format) => (
              <span
                key={format}
                className="rounded border border-white/[0.07] bg-black/20 px-1.5 py-0.5 text-[8.5px] font-medium tracking-wide text-white/30"
              >
                {format}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[9px] text-white/20">
            {maxMb ? `Up to ${maxMb} MB` : 'Large files supported'} · stored locally
          </p>
        </div>
      )}

      {error && phase === 'error' ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-accent-rose/20 bg-accent-rose/[0.07] p-3">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-rose" strokeWidth={1.9} />
          <div>
            <div className="text-[10.5px] font-medium text-accent-rose/90">Import failed</div>
            <p className="mt-0.5 text-[9.5px] leading-relaxed text-white/38">{error}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
