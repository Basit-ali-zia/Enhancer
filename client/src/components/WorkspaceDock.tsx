import {
  Activity,
  AudioLines,
  CheckCircle2,
  Circle,
  Clapperboard,
  Download,
  FileVideo2,
  Film,
  LoaderCircle,
  MinusCircle,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import { downloadUrl } from '../lib/api';
import {
  formatBytes,
  formatDuration,
  formatFps,
  formatProcessingTime,
  pixelLabel,
} from '../lib/format';
import {
  compressionOptions,
  effectiveFps,
  formatOptions,
  qualityOptions,
  targetDimensions,
} from '../lib/settings';
import type { StageState, AudioMode, OutputFormat, CompressionLevel, QualityLevel } from '../types';
import { Badge, Button, Panel, ProgressBar, Select } from './ui';

const statusTone: Record<string, 'neutral' | 'violet' | 'mint' | 'rose' | 'amber'> = {
  queued: 'neutral',
  running: 'violet',
  completed: 'mint',
  failed: 'rose',
  canceled: 'neutral',
};

function stageIcon(stage: StageState) {
  switch (stage.status) {
    case 'complete':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent-mint/80" strokeWidth={1.8} />;
    case 'active':
      return <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-accent-soft" strokeWidth={2} />;
    case 'failed':
      return <XCircle className="h-3.5 w-3.5 shrink-0 text-accent-rose" strokeWidth={1.8} />;
    case 'skipped':
      return <MinusCircle className="h-3.5 w-3.5 shrink-0 text-white/16" strokeWidth={1.8} />;
    default:
      return <Circle className="h-3.5 w-3.5 shrink-0 text-white/14" strokeWidth={1.6} />;
  }
}

function Minimap({ stages }: { stages: StageState[] }) {
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-0.5 sm:grid-cols-2">
      {stages.map((stage) => (
        <div
          key={stage.key}
          className={cn(
            'flex min-w-0 items-center gap-1.5 rounded-md px-1 py-[3px]',
            stage.status === 'active' && 'bg-accent/[0.06]',
          )}
          title={stage.detail}
        >
          {stageIcon(stage)}
          <span
            className={cn(
              'truncate text-[9.5px]',
              stage.status === 'active'
                ? 'font-medium text-white/72'
                : stage.status === 'complete'
                  ? 'text-white/42'
                  : stage.status === 'failed'
                    ? 'text-accent-rose/80'
                    : 'text-white/22',
            )}
          >
            {stage.label}
          </span>
          {stage.status === 'skipped' ? (
            <span className="ml-auto shrink-0 text-[7.5px] uppercase tracking-wider text-white/16">skip</span>
          ) : null}
          {stage.status === 'active' ? (
            <span className="mono ml-auto shrink-0 text-[8px] text-accent-soft/55">
              {Math.round(stage.progress * 100)}%
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function WorkspaceDock() {
  const video = useStudio((state) => state.video);
  const capabilities = useStudio((state) => state.capabilities);
  const settings = useStudio((state) => state.settings);
  const activeJob = useStudio((state) => state.activeJob);
  const activeMode = useStudio((state) => state.activeMode);
  const previewJob = useStudio((state) => state.previewJob);
  const exportJob = useStudio((state) => state.exportJob);
  const updateSettings = useStudio((state) => state.updateSettings);
  const startJob = useStudio((state) => state.startJob);
  const cancelActiveJob = useStudio((state) => state.cancelActiveJob);
  const setCompareToExport = useStudio((state) => state.setCompareToExport);

  const busy = Boolean(activeJob && (activeJob.status === 'running' || activeJob.status === 'queued'));
  const previewBusy = busy && activeMode === 'preview';
  const exportBusy = busy && activeMode === 'export';
  const activeStage = activeJob?.stages.find((stage) => stage.status === 'active');
  const output = exportJob?.status === 'completed' ? exportJob.output : undefined;
  const previewReady = previewJob?.status === 'completed';
  const previewSeconds = capabilities?.limits.previewSeconds ?? 6;

  const outputDims = video
    ? targetDimensions(video.metadata.width, video.metadata.height, settings.resolution)
    : null;
  const outputFps = video ? effectiveFps(settings, video.metadata.fps) : 0;
  const canRender = Boolean(video) && Boolean(capabilities?.ffmpeg.available) && !busy;

  const statusLabel =
    activeJob?.status === 'running'
      ? 'Processing'
      : activeJob?.status === 'queued'
        ? 'Queued'
        : activeJob?.status === 'completed'
          ? activeMode === 'preview'
            ? 'Preview complete'
            : 'Export complete'
          : activeJob?.status === 'failed'
            ? 'Failed'
            : activeJob?.status === 'canceled'
              ? 'Canceled'
              : 'Idle';

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1.12fr_0.88fr]">
      {/* Processing monitor */}
      <Panel className="flex min-h-[248px] flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-accent-soft/65" strokeWidth={1.8} />
              <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/30">
                Render monitor
              </span>
            </div>
            <h2 className="mt-1 font-display text-[13px] font-semibold text-white/80">Processing pipeline</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {busy ? (
              <Button variant="danger" size="sm" icon={X} onClick={() => void cancelActiveJob()}>
                Cancel
              </Button>
            ) : null}
            <Badge variant={statusTone[activeJob?.status ?? 'idle'] ?? 'neutral'} dot={activeJob?.status === 'running'}>
              {statusLabel}
            </Badge>
          </div>
        </div>

        {!activeJob ? (
          <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03]">
                <div className="absolute inset-0 rounded-xl bg-accent/[0.06] blur-md" />
                <Activity className="relative h-4 w-4 text-white/35" strokeWidth={1.7} />
              </div>
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium text-white/68">Pipeline armed</div>
                <p className="mt-1 max-w-[520px] text-[10px] leading-relaxed text-white/30">
                  Preview renders a matched {previewSeconds}-second section for inspection. Export runs the same stage graph over the full source and remuxes the original audio.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {['Analyze', 'Denoise', 'Artifacts', 'Detail', 'Upscale', 'Color', 'Motion', 'Encode'].map(
                    (stage, index) => (
                      <span key={stage} className="flex items-center gap-1.5">
                        <span className="rounded-md border border-white/[0.055] bg-white/[0.022] px-1.5 py-0.5 text-[8.5px] text-white/32">
                          {stage}
                        </span>
                        {index < 7 ? <span className="text-[8px] text-white/13">→</span> : null}
                      </span>
                    ),
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2.5">
              <span className="inline-flex items-center gap-1.5 text-[8.5px] text-white/22">
                <ShieldCheck className="h-3 w-3 text-accent-mint/45" strokeWidth={1.8} />
                Local FFmpeg execution · intermediate stages are visually lossless
              </span>
              <span className="mono text-[8.5px] text-white/18">
                {video ? `${video.metadata.width}×${video.metadata.height} → ${outputDims ? pixelLabel(outputDims.width, outputDims.height) : 'source'}` : 'awaiting source'}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[30px] font-semibold leading-none tracking-[-0.04em] text-white/88">
                    {Math.round(activeJob.progress)}
                  </span>
                  <span className="text-[12px] text-white/28">%</span>
                </div>
                <div className="mt-1.5 truncate text-[10.5px] text-white/42">
                  {activeJob.status === 'completed'
                    ? activeMode === 'preview'
                      ? 'Preview render complete'
                      : 'Full export complete'
                    : activeJob.status === 'failed'
                      ? 'Pipeline stopped'
                      : activeStage?.label ?? 'Preparing render'}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[8.5px] uppercase tracking-[0.14em] text-white/22">
                  {activeJob.status === 'running' ? 'Remaining' : activeJob.status === 'queued' ? 'Queue' : 'Mode'}
                </div>
                <div className="mono mt-1 text-[10px] text-white/42">
                  {activeJob.status === 'running'
                    ? activeJob.etaSeconds != null
                      ? `~ ${formatDuration(activeJob.etaSeconds)}`
                      : 'estimating…'
                    : activeJob.status === 'queued'
                      ? 'waiting for worker'
                      : activeMode === 'preview'
                        ? `${previewSeconds}s preview`
                        : 'full source'}
                </div>
              </div>
            </div>

            <ProgressBar
              value={activeJob.progress}
              active={activeJob.status === 'running' || activeJob.status === 'queued'}
              tone={activeJob.status === 'failed' ? 'rose' : activeJob.status === 'completed' ? 'mint' : 'violet'}
              className="mt-3"
            />

            {activeStage?.detail ? (
              <div className="mt-1.5 truncate text-[9px] text-white/25">{activeStage.detail}</div>
            ) : null}

            <div className="mt-3 border-t border-white/[0.05] pt-2.5">
              <Minimap stages={activeJob.stages} />
            </div>

            {activeJob.error ? (
              <div className="mt-2.5 max-h-20 overflow-y-auto rounded-lg border border-accent-rose/20 bg-accent-rose/[0.06] px-2.5 py-2">
                <div className="flex items-center gap-1.5 text-[9.5px] font-medium text-accent-rose/85">
                  <XCircle className="h-3 w-3" strokeWidth={1.9} />
                  {activeJob.status === 'canceled' ? 'Render canceled' : 'Render failed'}
                </div>
                <p className="mono mt-1 whitespace-pre-wrap text-[8.5px] leading-relaxed text-white/32">
                  {activeJob.error.message}
                </p>
              </div>
            ) : activeJob.status === 'completed' && activeJob.output ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-accent-mint/18 bg-accent-mint/[0.045] px-2.5 py-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[9.5px] font-medium text-accent-mint/85">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                  <span className="truncate">{activeJob.output.fileName}</span>
                </span>
                <span className="mono text-[8.5px] text-white/35">
                  {pixelLabel(activeJob.output.metadata.width, activeJob.output.metadata.height)} ·{' '}
                  {formatFps(activeJob.output.metadata.fps)} · {formatBytes(activeJob.output.metadata.size)}
                </span>
                <div className="ml-auto flex items-center gap-2">
                  <span className="mono text-[8.5px] text-white/28">
                    {formatProcessingTime(activeJob.output.processingMs)}
                  </span>
                  {activeMode === 'export' ? (
                    <a
                      href={downloadUrl(activeJob.id)}
                      download={activeJob.output.fileName}
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1.5 rounded-md bg-accent-mint px-2.5 text-[9.5px] font-semibold text-[#071412] transition hover:brightness-110"
                    >
                      <Download className="h-3 w-3" strokeWidth={2.2} />
                      Download
                    </a>
                  ) : null}
                </div>
              </div>
            ) : previewReady && activeJob.status !== 'running' ? (
              <div className="mt-2.5 text-[8.5px] text-white/24">
                Preview finished. Inspect fine detail above, then export the full clip.
              </div>
            ) : null}
          </div>
        )}
      </Panel>

      {/* Delivery */}
      <Panel className="flex min-h-[248px] flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="step-chip">04</span>
              <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/30">Delivery</span>
            </div>
            <h2 className="mt-1 font-display text-[13px] font-semibold text-white/80">Export</h2>
          </div>
          <Badge variant="outline">
            {settings.format.toUpperCase()} · {settings.quality}
          </Badge>
        </div>

        {output ? (
          <div className="mt-3 rounded-xl border border-accent-mint/18 bg-[linear-gradient(150deg,rgba(94,234,212,0.075),rgba(139,124,255,0.04))] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent-mint" strokeWidth={2} />
                <span className="truncate text-[10.5px] font-medium text-white/78">Export ready</span>
              </div>
              <span className="mono shrink-0 text-[8.5px] text-white/28">{formatBytes(output.metadata.size)}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
              {[
                ['Resolution', pixelLabel(output.metadata.width, output.metadata.height)],
                ['Frame rate', formatFps(output.metadata.fps)],
                ['Duration', formatDuration(output.metadata.duration)],
                ['Format', output.format.toUpperCase()],
                ['Audio', output.metadata.hasAudio ? 'Preserved' : 'None'],
                ['Processed', formatProcessingTime(output.processingMs)],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <div className="text-[7.5px] uppercase tracking-[0.12em] text-white/22">{label}</div>
                  <div className="mono mt-0.5 truncate text-[9px] text-white/52">{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-1.5 sm:flex-row">
              <a
                href={downloadUrl(exportJob!.id)}
                className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-[9px] bg-[linear-gradient(135deg,#9B8DFF_0%,#7C6CFF_55%,#5EEAD4_160%)] px-3 text-[11px] font-semibold text-[#0A0714] shadow-[0_10px_28px_-14px_rgba(124,108,255,0.8)] transition-all hover:brightness-110"
                download={output.fileName}
                rel="noopener noreferrer"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2} />
                Download enhanced video
              </a>
              <Button
                variant="secondary"
                size="sm"
                icon={Film}
                onClick={setCompareToExport}
                className="h-9 shrink-0"
              >
                Compare
              </Button>
            </div>
          </div>
        ) : null}

        <div className={cn('grid grid-cols-2 gap-3', output ? 'mt-3' : 'mt-4')}>
          <Select
            label="Container"
            value={settings.format}
            options={formatOptions.map((option) => ({ ...option }))}
            onChange={(value) => updateSettings({ format: value as OutputFormat })}
            disabled={busy}
          />
          <Select
            label="Quality"
            value={settings.quality}
            options={qualityOptions.map((option) => ({ ...option }))}
            onChange={(value) => updateSettings({ quality: value as QualityLevel })}
            disabled={busy}
          />
          <Select
            label="Compression"
            value={settings.compression}
            options={compressionOptions.map((option) => ({ ...option }))}
            onChange={(value) => updateSettings({ compression: value as CompressionLevel })}
            disabled={busy}
          />
          <Select
            label="Audio"
            value={settings.audioMode}
            options={[
              { value: 'preserve', label: video?.metadata.hasAudio ? 'Preserve original' : 'No audio stream' },
              { value: 'remove', label: 'Remove audio' },
            ]}
            onChange={(value) => updateSettings({ audioMode: value as AudioMode })}
            disabled={busy || !video?.metadata.hasAudio}
          />
        </div>

        <div className="mt-2.5 flex items-center gap-1.5 text-[8.5px] text-white/24">
          <FileVideo2 className="h-3 w-3 shrink-0 text-white/22" strokeWidth={1.8} />
          <span className="truncate">
            {outputDims ? `${pixelLabel(outputDims.width, outputDims.height)} target` : 'Source resolution'} ·{' '}
            {formatFps(outputFps)} · {settings.format.toUpperCase()}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1">
            <AudioLines className="h-3 w-3 text-white/20" strokeWidth={1.8} />
            {settings.audioMode === 'preserve' ? 'AAC / Opus' : 'Muted'}
          </span>
        </div>

        <div className="mt-auto flex flex-col gap-1.5 pt-3 sm:flex-row">
          <Button
            variant="secondary"
            size="md"
            icon={Clapperboard}
            onClick={() => void startJob('preview')}
            disabled={!canRender}
            loading={previewBusy}
            className="flex-1"
          >
            {previewReady ? `Preview ${previewSeconds}s again` : `Preview ${previewSeconds}s`}
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={Download}
            onClick={() => void startJob('export')}
            disabled={!canRender}
            loading={exportBusy}
            className="flex-1"
          >
            {exportBusy ? 'Exporting…' : 'Export full video'}
          </Button>
        </div>

        {!video ? (
          <p className="mt-2 text-center text-[8.5px] text-white/22">Import a source to enable delivery.</p>
        ) : !capabilities?.ffmpeg.available ? (
          <p className="mt-2 text-center text-[8.5px] text-accent-rose/55">FFmpeg is required to render.</p>
        ) : null}
      </Panel>
    </div>
  );
}
