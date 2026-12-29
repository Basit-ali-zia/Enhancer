import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  LoaderCircle,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import { settingsEqual } from '../lib/settings';
import { formatDuration, formatDurationPrecise, formatFps, pixelLabel } from '../lib/format';
import { Badge, Button, IconButton, Panel, PanelHeader, ProgressBar } from './ui';

const ZOOM_STEPS = [1, 1.5, 2, 3];

export function CompareViewer() {
  const video = useStudio((state) => state.video);
  const compare = useStudio((state) => state.compare);
  const activeJob = useStudio((state) => state.activeJob);
  const startJob = useStudio((state) => state.startJob);
  const cancelJob = useStudio((state) => state.cancelActiveJob);
  const clearCompare = useStudio((state) => state.clearCompare);
  const previewJob = useStudio((state) => state.previewJob);
  const settings = useStudio((state) => state.settings);
  const previewReady = previewJob?.status === 'completed';
  const previewSeconds = useStudio((state) => state.capabilities?.limits.previewSeconds ?? 6);

  // A preview is rendered from a frozen settings snapshot. If the sliders moved
  // afterwards, the visible comparison no longer represents what will be exported.
  const previewStale =
    previewJob?.status === 'completed' &&
    compare?.mode === 'preview' &&
    !settingsEqual(previewJob.settings, settings);

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const beforeRef = useRef<HTMLVideoElement>(null);
  const afterRef = useRef<HTMLVideoElement>(null);
  const dragging = useRef(false);

  const [position, setPosition] = useState(52);
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(true);
  const [playbackError, setPlaybackError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        } else {
          setIsFullscreen(true);
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else {
          setIsFullscreen(false);
        }
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const previewBusy =
    activeJob?.mode === 'preview' && (activeJob.status === 'running' || activeJob.status === 'queued');
  const anyBusy = Boolean(activeJob && (activeJob.status === 'running' || activeJob.status === 'queued'));
  const exportBusy =
    activeJob?.mode === 'export' && (activeJob.status === 'running' || activeJob.status === 'queued');
  const activeStage = activeJob?.stages.find((stage) => stage.status === 'active');
  const busyLabel = previewBusy ? 'Rendering preview' : 'Exporting full video';

  const hasCompare = Boolean(compare?.afterUrl);
  const master = hasCompare ? afterRef.current : beforeRef.current;

  const pauseAll = () => {
    beforeRef.current?.pause();
    afterRef.current?.pause();
    setPlaying(false);
  };

  const playAll = async () => {
    const videos = [beforeRef.current, afterRef.current].filter(
      (element): element is HTMLVideoElement => Boolean(element),
    );
    if (!videos.length) return;
    try {
      await Promise.all(videos.map((element) => element.play()));
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  const togglePlay = () => {
    if (playing) pauseAll();
    else void playAll();
  };

  const seek = (seconds: number) => {
    const clamped = Math.max(0, Math.min(seconds, duration || seconds));
    if (beforeRef.current) beforeRef.current.currentTime = clamped;
    if (afterRef.current) afterRef.current.currentTime = clamped;
    setCurrent(clamped);
  };

  const updateDivider = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(Math.min(97, Math.max(3, ((clientX - rect.left) / rect.width) * 100)));
  };

  useEffect(() => {
    pauseAll();
    setPosition(52);
    setZoom(1);
    setOrigin({ x: 50, y: 50 });
    setCurrent(0);
    setPlaybackError(false);
    setDuration(
      compare?.previewDuration
        ? compare.previewDuration
        : video?.metadata.duration ?? 0,
    );
    setPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compare?.afterUrl, compare?.beforeUrl, video?.id]);

  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(() => {
      const primary = hasCompare ? afterRef.current : beforeRef.current;
      const secondary = hasCompare ? beforeRef.current : null;
      if (!primary) return;
      if (secondary && Math.abs(primary.currentTime - secondary.currentTime) > 0.14) {
        secondary.currentTime = primary.currentTime;
      }
      setCurrent(primary.currentTime);
    }, 500);
    return () => window.clearInterval(interval);
  }, [playing, hasCompare, compare?.afterUrl]);

  useEffect(() => {
    return () => {
      beforeRef.current?.pause();
      afterRef.current?.pause();
    };
  }, []);

  const zoomIn = () => {
    const next = ZOOM_STEPS.find((step) => step > zoom + 0.01) ?? zoom;
    setZoom(next);
  };
  const zoomOut = () => {
    const previous = [...ZOOM_STEPS].reverse().find((step) => step < zoom - 0.01) ?? zoom;
    setZoom(previous);
  };

  const canPreview = Boolean(video) && !anyBusy;

  return (
    <Panel className="flex min-w-0 flex-col p-4">
      <PanelHeader
        step="02"
        eyebrow="Preview"
        title="Before / after"
        description="A synchronized, draggable comparison of the original and the rendered section."
        actions={
          <>
            {hasCompare ? (
              <Badge variant="mint" dot>
                {compare?.mode === 'preview' ? 'Preview ready' : 'Export ready'}
              </Badge>
            ) : null}
            {previewStale ? <Badge variant="amber">Settings changed</Badge> : null}
            {hasCompare && compare?.afterUrl ? (
              <a
                href={compare.afterUrl}
                download={compare.fileName}
                className="inline-flex"
                title="Download enhanced clip"
              >
                <Button variant="primary" size="sm" icon={Download}>
                  Download
                </Button>
              </a>
            ) : null}
            {hasCompare ? (
              <IconButton icon={RotateCcw} label="Reset comparison to original" onClick={clearCompare} />
            ) : null}
            <Button
              variant="soft"
              size="sm"
              icon={Sparkles}
              onClick={() => void startJob('preview')}
              disabled={!canPreview}
              loading={previewBusy}
            >
              {previewReady ? 'Render again' : `Preview ${previewSeconds}s`}
            </Button>
          </>
        }
      />

      {!video ? (
        <div className="mt-4 flex aspect-[16/9] flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] bg-black/25 px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
            <Film className="h-5 w-5 text-white/25" strokeWidth={1.6} />
          </div>
          <div className="mt-4 font-display text-[13px] font-medium text-white/50">No source loaded</div>
          <p className="mt-1 max-w-[280px] text-[10.5px] leading-relaxed text-white/25">
            Import a clip on the left. A six-second preview unlocks the comparison canvas before you commit to a full export.
          </p>
        </div>
      ) : (
        <>
          <div
            ref={containerRef}
            className={cn(
              'relative mt-4 overflow-hidden rounded-xl border border-white/[0.075] bg-[#030405] transition-all',
              isFullscreen && 'fixed inset-0 z-50 m-0 flex h-screen w-screen flex-col justify-between rounded-none border-0 bg-[#030405]',
            )}
          >
            <div
              ref={stageRef}
              className={cn(
                'dot-grid relative aspect-video w-full select-none overflow-hidden',
                isFullscreen && 'flex-1 aspect-auto h-[calc(100vh-56px)]',
              )}
              onPointerMove={(event) => {
                if (zoom <= 1 || dragging.current) return;
                const rect = stageRef.current?.getBoundingClientRect();
                if (!rect) return;
                setOrigin({
                  x: Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100)),
                  y: Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100)),
                });
              }}
            >
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,0.022),transparent_62%)]" />

              {/* Before layer */}
              <div className="absolute inset-0">
                <div
                  className="absolute inset-0 transition-[transform] duration-150 ease-out"
                  style={{ transform: `scale(${zoom})`, transformOrigin: `${origin.x}% ${origin.y}%` }}
                >
                  <video
                    ref={beforeRef}
                    src={hasCompare && compare?.beforeUrl ? compare.beforeUrl : video.url}
                    poster={hasCompare ? undefined : (video.thumbnailUrl ?? undefined)}
                    className="pointer-events-none h-full w-full object-contain"
                    muted={hasCompare ? true : muted}
                    playsInline
                    loop
                    preload="metadata"
                    onLoadedMetadata={(event) => {
                      if (!hasCompare) setDuration(event.currentTarget.duration || video.metadata.duration);
                    }}
                    onTimeUpdate={(event) => {
                      if (!hasCompare) setCurrent(event.currentTarget.currentTime);
                    }}
                    onError={() => setPlaybackError(true)}
                  />
                </div>
              </div>

              {/* After layer */}
              {hasCompare ? (
                <div
                  className="absolute inset-0"
                  style={{ clipPath: `inset(0 0 0 ${position}%)` }}
                >
                  <div
                    className="absolute inset-0 transition-[transform] duration-150 ease-out"
                    style={{ transform: `scale(${zoom})`, transformOrigin: `${origin.x}% ${origin.y}%` }}
                  >
                    <video
                      ref={afterRef}
                      src={compare?.afterUrl}
                      className="pointer-events-none h-full w-full object-contain"
                      muted={muted}
                      playsInline
                      loop
                      preload="metadata"
                      onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || duration)}
                      onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
                      onError={() => setPlaybackError(true)}
                    />
                  </div>
                </div>
              ) : null}

              {/* Labels */}
              <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-1.5">
                <span className="mono rounded-md border border-white/15 bg-black/45 px-1.5 py-0.5 text-[8.5px] font-medium tracking-[0.12em] text-white/75 backdrop-blur-md">
                  BEFORE
                </span>
                {hasCompare ? (
                  <span className="hidden text-[9px] text-white/30 sm:inline">original</span>
                ) : null}
              </div>
              <div className="absolute right-3 top-3 z-30 flex items-center gap-2">
                {hasCompare ? (
                  <>
                    <span className="pointer-events-none hidden text-[9px] text-white/30 sm:inline">
                      {compare?.metadata ? pixelLabel(compare.metadata.width, compare.metadata.height) : 'rendered'}
                    </span>
                    <span className="mono pointer-events-none rounded-md border border-accent-mint/25 bg-accent-mint/10 px-1.5 py-0.5 text-[8.5px] font-medium tracking-[0.12em] text-accent-mint/90 backdrop-blur-md">
                      AFTER
                    </span>
                  </>
                ) : (
                  <span className="mono pointer-events-none rounded-md border border-white/15 bg-black/45 px-1.5 py-0.5 text-[8.5px] text-white/55 backdrop-blur-md">
                    {pixelLabel(video.metadata.width, video.metadata.height)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-black/60 px-2 py-0.5 text-[9px] font-medium text-white/80 backdrop-blur-md transition hover:border-white/35 hover:bg-black/80 hover:text-white"
                  title={isFullscreen ? 'Exit full size' : 'Full size comparison'}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-3 w-3 text-accent-mint" />
                      <span>Exit full size</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3 w-3 text-accent-mint" />
                      <span>Full size</span>
                    </>
                  )}
                </button>
              </div>

              {/* Comparison divider */}
              {hasCompare ? (
                <>
                  <div
                    className="pointer-events-none absolute inset-y-0 z-20 w-px bg-white/65 shadow-[0_0_12px_rgba(255,255,255,0.35)]"
                    style={{ left: `${position}%` }}
                  />
                  <div
                    className="absolute top-1/2 z-30 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${position}%` }}
                  >
                    <button
                      type="button"
                      role="slider"
                      aria-label="Before and after comparison position"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(position)}
                      tabIndex={0}
                      className="group flex h-10 w-10 cursor-ew-resize touch-none items-center justify-center rounded-full border border-white/25 bg-black/55 text-white/80 shadow-[0_8px_26px_rgba(0,0,0,0.55)] backdrop-blur-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        dragging.current = true;
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        if (dragging.current) updateDivider(event.clientX);
                      }}
                      onPointerUp={(event) => {
                        dragging.current = false;
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                          event.currentTarget.releasePointerCapture(event.pointerId);
                        }
                      }}
                      onPointerCancel={() => {
                        dragging.current = false;
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowLeft') setPosition((value) => Math.max(3, value - 2));
                        if (event.key === 'ArrowRight') setPosition((value) => Math.min(97, value + 2));
                        if (event.key === 'Home') setPosition(3);
                        if (event.key === 'End') setPosition(97);
                      }}
                    >
                      <MoveHorizontal className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </>
              ) : null}

              {!hasCompare && !previewBusy ? (
                <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-medium text-white/70">Preview the enhancement first</div>
                    <div className="mt-0.5 text-[9px] text-white/30">
                      Render {previewSeconds}s · inspect detail · then export the full clip
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={Play}
                    onClick={() => void startJob('preview')}
                    disabled={!canPreview}
                    className="shrink-0"
                  >
                    Render preview
                  </Button>
                </div>
              ) : null}

              {zoom > 1 && hasCompare ? (
                <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md border border-white/10 bg-black/45 px-1.5 py-1 text-[8px] text-white/35 backdrop-blur">
                  Move pointer to inspect
                </div>
              ) : null}

              {playbackError ? (
                <div className="absolute inset-x-4 bottom-14 z-30 flex items-center gap-2 rounded-lg border border-accent-amber/25 bg-[#151109]/95 px-3 py-2 text-[9.5px] text-accent-amber/85">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                  The rendered preview could not play in this browser. Download it from the delivery panel.
                </div>
              ) : null}

              {previewBusy || exportBusy ? (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-5 backdrop-blur-[3px]">
                  <div className="w-full max-w-[300px] rounded-xl border border-white/[0.09] bg-[#0B0E14]/95 p-4 shadow-2xl">
                    <div className="flex items-center gap-2">
                      <LoaderCircle className="h-4 w-4 animate-spin text-accent-soft" />
                      <span className="text-[11.5px] font-medium text-white/80">{busyLabel}</span>
                      <span className="mono ml-auto text-[10px] text-white/45">
                        {Math.round(activeJob?.progress ?? 0)}%
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-[9.5px] text-white/32">
                      {activeStage?.label ?? 'Preparing pipeline…'}
                    </div>
                    <ProgressBar value={activeJob?.progress ?? 0} active className="mt-3" />
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[8.5px] text-white/22">The original stays available</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={X}
                        onClick={() => void cancelJob()}
                        className="h-7 px-2 text-[9.5px]"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Transport */}
            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.055] bg-[#080A0F]/80 px-2.5 py-2">
              <IconButton
                icon={playing ? Pause : Play}
                label={playing ? 'Pause comparison' : 'Play comparison'}
                onClick={togglePlay}
                active={playing}
              />
              <span className="mono shrink-0 text-[9px] tabular-nums text-white/35">
                {formatDurationPrecise(current)} / {formatDuration(duration)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(duration, 0.01)}
                step={0.01}
                value={Math.min(current, duration || 0)}
                onChange={(event) => seek(Number(event.target.value))}
                className="range-input min-w-[70px] flex-1"
                style={
                  {
                    '--range-progress': `${duration ? (current / duration) * 100 : 0}%`,
                  } as React.CSSProperties
                }
                aria-label="Playback position"
              />
              <div className="hidden h-4 w-px bg-white/[0.07] sm:block" />
              <IconButton
                icon={muted ? VolumeX : Volume2}
                label={muted ? 'Unmute' : 'Mute'}
                onClick={() => setMuted((value) => !value)}
                active={!muted}
              />
              <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.055] bg-black/20 p-0.5">
                <IconButton
                  icon={ZoomOut}
                  label="Zoom out"
                  onClick={zoomOut}
                  disabled={zoom <= 1}
                  className="h-7 w-7"
                />
                <span className="mono w-8 text-center text-[9px] text-white/40">{zoom}×</span>
                <IconButton
                  icon={ZoomIn}
                  label="Zoom in"
                  onClick={zoomIn}
                  disabled={zoom >= 3}
                  className="h-7 w-7"
                />
              </div>
              <IconButton
                icon={isFullscreen ? Minimize2 : Maximize2}
                label={isFullscreen ? 'Exit full size' : 'Full size comparison'}
                onClick={toggleFullscreen}
                active={isFullscreen}
                className="h-7 w-7"
              />
              {zoom > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOrigin({ x: 50, y: 50 });
                  }}
                  className="text-[9px] text-white/30 transition-colors hover:text-white/65"
                >
                  Reset zoom
                </button>
              ) : null}
              {hasCompare && compare?.afterUrl ? (
                <a
                  href={compare.afterUrl}
                  download={compare.fileName}
                  className="ml-auto inline-flex"
                  title="Download enhanced video"
                >
                  <Button variant="primary" size="sm" icon={Download} className="h-7 px-2.5 text-[10px]">
                    Download
                  </Button>
                </a>
              ) : null}
              {hasCompare && !compare?.afterUrl ? (
                <span className="mono ml-auto hidden text-[8.5px] text-white/22 lg:inline">
                  {compare?.mode === 'preview'
                    ? `preview · ${formatDuration(compare?.previewDuration ?? duration)}`
                    : 'full export'}
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-0.5 text-[8.5px] text-white/22">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-1 w-1 rounded-full bg-white/30" />
                {formatFps(video.metadata.fps)} source
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1 w-1 rounded-full bg-accent-mint/60" />
                frame-synced playback
              </span>
              {exportBusy ? (
                <span className="inline-flex items-center gap-1 text-accent-soft/60">
                  <LoaderCircle className="h-2.5 w-2.5 animate-spin" />
                  export running in background
                </span>
              ) : null}
            </div>
            <span className="mono hidden sm:inline">zoom {zoom}× · drag divider</span>
          </div>
        </>
      )}
    </Panel>
  );
}
