import { useRef } from 'react';
import {
  Activity,
  AudioLines,
  ChevronDown,
  Clock3,
  FileVideo2,
  Gauge,
  MonitorPlay,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import {
  codecLabel,
  formatBytes,
  formatDuration,
  formatFps,
  pixelLabel,
} from '../lib/format';
import { Panel, PanelHeader, Badge, Button, IconButton, ProgressBar } from './ui';
import { UploadZone } from './UploadZone';

function MetaItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[8.5px] font-medium uppercase tracking-[0.14em] text-white/25">{label}</div>
      <div className={cn('mt-1 truncate text-[11px] text-white/68', mono && 'mono text-[10.5px]')}>{value}</div>
    </div>
  );
}

type Tone = 'mint' | 'amber' | 'rose' | 'violet' | 'neutral';

const toneDot: Record<Tone, string> = {
  mint: 'bg-accent-mint',
  amber: 'bg-accent-amber',
  rose: 'bg-accent-rose',
  violet: 'bg-accent-soft',
  neutral: 'bg-white/35',
};

function SignalCell({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: Tone;
  hint: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.055] bg-white/[0.024] px-2.5 py-2">
      <div className="text-[8.5px] font-medium uppercase tracking-[0.13em] text-white/26">{label}</div>
      <div className="mt-1 flex items-center gap-1.5">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', toneDot[tone])} />
        <span className="truncate text-[10.5px] font-medium text-white/70">{value}</span>
      </div>
      <div className="mono mt-1 truncate text-[8.5px] text-white/22">{hint}</div>
    </div>
  );
}

export function SourcePanel() {
  const video = useStudio((state) => state.video);
  const capabilities = useStudio((state) => state.capabilities);
  const upload = useStudio((state) => state.upload);
  const uploadFile = useStudio((state) => state.uploadFile);
  const removeVideo = useStudio((state) => state.removeVideo);
  const applyRecommended = useStudio((state) => state.applyRecommended);
  const inputRef = useRef<HTMLInputElement>(null);

  const busy = upload.phase === 'uploading' || upload.phase === 'analyzing';
  const signals = video?.analysis.signals;
  const exposureTone: Tone =
    signals?.exposure === 'balanced' ? 'mint' : signals?.exposure === 'low' ? 'amber' : 'amber';
  const exposureLabel =
    signals?.exposure === 'low' ? 'Under-exposed' : signals?.exposure === 'high' ? 'Bright' : 'Balanced';
  const compressionTone: Tone =
    signals?.compressionRisk === 'low'
      ? 'mint'
      : signals?.compressionRisk === 'medium'
        ? 'amber'
        : 'rose';
  const noiseTone: Tone =
    signals?.noiseRisk === 'low' ? 'mint' : signals?.noiseRisk === 'medium' ? 'amber' : 'rose';
  const motionLabel =
    signals?.fpsClass === 'cinematic'
      ? 'Cinematic'
      : signals?.fpsClass === 'high'
        ? 'High frame rate'
        : 'Standard';

  return (
    <Panel className="p-4">
      <input
        ref={inputRef}
        type="file"
        accept=".mp4,.mov,.avi,.webm"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadFile(file);
          event.currentTarget.value = '';
        }}
      />

      <PanelHeader
        step="01"
        eyebrow="Source"
        title="Original footage"
        description={video ? 'Your upload is never modified. All renders create new files.' : 'Import a clip to analyze its quality profile.'}
        actions={
          video ? (
            <>
              <IconButton
                icon={RefreshCw}
                label="Replace source"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
              />
              <IconButton icon={Trash2} label="Remove source" disabled={busy} onClick={() => void removeVideo()} />
            </>
          ) : null
        }
      />

      {!video ? (
        <div className="mt-4">
          <UploadZone
            phase={upload.phase}
            progress={upload.progress}
            fileName={upload.fileName}
            error={upload.error}
            maxMb={capabilities?.limits.maxUploadMb}
            disabled={!capabilities?.ffmpeg.available}
            onFile={(file) => void uploadFile(file)}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="relative overflow-hidden rounded-xl border border-white/[0.075] bg-black">
            <video
              key={video.id}
              src={video.url}
              poster={video.thumbnailUrl ?? undefined}
              controls
              muted
              playsInline
              preload="metadata"
              className="aspect-video w-full bg-black object-contain"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/55 to-transparent p-2.5">
              <Badge variant="outline" className="border-white/15 bg-black/30 text-white/65 backdrop-blur-md">
                <span className="h-1 w-1 rounded-full bg-accent-mint" />
                Source
              </Badge>
              <span className="mono rounded-md border border-white/10 bg-black/35 px-1.5 py-0.5 text-[9px] text-white/60 backdrop-blur-md">
                {pixelLabel(video.metadata.width, video.metadata.height)}
              </span>
            </div>
            {busy ? (
              <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/60 p-3 backdrop-blur-[2px]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10.5px] font-medium text-white/80">
                    {upload.phase === 'analyzing' ? 'Analyzing new source' : 'Uploading new source'}
                  </span>
                  <span className="mono text-[9px] text-white/45">{Math.round(upload.progress * 100)}%</span>
                </div>
                <ProgressBar value={upload.progress * 100} active />
              </div>
            ) : null}
          </div>

          <div className="flex items-start gap-2">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.035]">
              <FileVideo2 className="h-3.5 w-3.5 text-white/40" strokeWidth={1.8} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11.5px] font-medium text-white/78" title={video.fileName}>
                {video.fileName}
              </div>
              <div className="mono mt-0.5 text-[9px] text-white/28">
                {formatBytes(video.metadata.size)} · {video.metadata.container.toUpperCase()} container
              </div>
            </div>
            <Badge variant="violet" className="mt-0.5">
              Analyzed
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-white/[0.055] bg-black/15 px-3 py-3">
            <MetaItem label="Resolution" value={pixelLabel(video.metadata.width, video.metadata.height)} mono />
            <MetaItem label="Frame rate" value={formatFps(video.metadata.fps)} mono />
            <MetaItem label="Duration" value={formatDuration(video.metadata.duration)} mono />
            <MetaItem label="Codec" value={codecLabel(video.metadata.codec)} />
            <MetaItem
              label="Audio"
              value={video.metadata.hasAudio ? codecLabel(video.metadata.audioCodec ?? 'audio') : 'None'}
            />
            <MetaItem
              label="Bitrate"
              value={
                video.metadata.bitrate >= 1_000_000
                  ? `${(video.metadata.bitrate / 1_000_000).toFixed(1)} Mbps`
                  : `${Math.round(video.metadata.bitrate / 1000)} kbps`
              }
              mono
            />
          </div>

          {signals ? (
            <div className="rounded-xl border border-white/[0.06] bg-[linear-gradient(180deg,rgba(139,124,255,0.045),rgba(255,255,255,0.012))] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-accent-soft/70" strokeWidth={1.8} />
                  <span className="text-[10.5px] font-medium text-white/65">Input signals</span>
                </div>
                <Badge variant="outline" className="text-[9px]">
                  Heuristic · {video.analysis.sampledFrames} frames
                </Badge>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-white/36">{video.analysis.summary}</p>

              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <SignalCell
                  label="Exposure"
                  value={exposureLabel}
                  tone={exposureTone}
                  hint={`Y avg ${signals.averageLuma.toFixed(0)}`}
                />
                <SignalCell
                  label="Compression"
                  value={signals.compressionRisk === 'low' ? 'Low risk' : signals.compressionRisk === 'medium' ? 'Moderate' : 'High risk'}
                  tone={compressionTone}
                  hint={`${signals.bitsPerPixel.toFixed(3)} bpp/frame`}
                />
                <SignalCell
                  label="Noise risk"
                  value={signals.noiseRisk === 'low' ? 'Low' : signals.noiseRisk === 'medium' ? 'Moderate' : 'High'}
                  tone={noiseTone}
                  hint="estimated from bitrate"
                />
                <SignalCell
                  label="Motion"
                  value={motionLabel}
                  tone="violet"
                  hint={formatFps(video.metadata.fps)}
                />
              </div>

              <details className="group mt-2.5">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-[9.5px] text-white/30 transition-colors hover:text-white/55">
                  How this is measured
                  <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                </summary>
                <ul className="mt-2 space-y-1.5 border-l border-white/[0.07] pl-2.5">
                  {video.analysis.notes.map((note) => (
                    <li key={note} className="text-[9px] leading-relaxed text-white/28">
                      {note}
                    </li>
                  ))}
                </ul>
              </details>

              <Button
                variant="soft"
                size="sm"
                icon={Sparkles}
                className="mt-3 w-full"
                onClick={applyRecommended}
              >
                Apply recommended settings
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-3 gap-1.5">
            {[
              { icon: Gauge, label: 'Real filters' },
              { icon: MonitorPlay, label: 'Frame synced' },
              { icon: AudioLines, label: 'Audio kept' },
            ].map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2 py-1.5 text-[8.5px] text-white/30"
              >
                <Icon className="h-3 w-3 text-white/25" strokeWidth={1.7} />
                {label}
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
