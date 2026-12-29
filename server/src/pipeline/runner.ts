import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../config.js';
import type {
  Capabilities,
  EnhancementSettings,
  QualityAnalysis,
  VideoMetadata,
} from '../types.js';
import {
  AbortError,
  FfmpegError,
  createThumbnail,
  runFfmpeg,
  targetDimensions,
} from '../services/ffmpeg.js';
import {
  buildArtifactFilters,
  buildColorFilters,
  buildDenoiseFilters,
  buildDetailFilters,
  buildFrameDupFilter,
  buildInterpolationFilter,
  buildOutputDetailFilters,
  buildStabilizationFilter,
  buildUpscaleFilter,
} from './filters.js';
import { colorIsActive, desiredFps } from './plan.js';

export interface RunnerCallbacks {
  onStageStart: (key: string) => void;
  onStageProgress: (key: string, fraction: number) => void;
  onStageComplete: (key: string, detail?: string) => void;
}

export interface RunnerArgs {
  jobId: string;
  videoPath: string;
  metadata: VideoMetadata;
  analysis: QualityAnalysis;
  settings: EnhancementSettings;
  capabilities: Capabilities;
  mode: 'preview' | 'export';
  previewSeconds: number;
  callbacks: RunnerCallbacks;
  signal: AbortSignal;
}

export interface RunnerResult {
  outputPath: string;
  beforePath: string | null;
  thumbnailPath: string | null;
  previewStart: number;
  previewDuration: number;
  filtersApplied: string[];
}

function readMemoryLimitBytes(): number {
  const cgroupPaths = [
    '/sys/fs/cgroup/memory.max',
    '/sys/fs/cgroup/memory/memory.limit_in_bytes',
  ];
  for (const p of cgroupPaths) {
    try {
      const raw = fsSync.readFileSync(p, 'utf8').trim();
      if (!raw || raw === 'max') continue;
      const parsed = Number(raw);
      // Ignore kernel "unlimited" sentinel values near 2^63
      if (Number.isFinite(parsed) && parsed > 0 && parsed < 1e15) {
        return parsed;
      }
    } catch {
      // Not in this cgroup layout
    }
  }
  return os.totalmem();
}

function getEncodingBudget() {
  const memBytes = readMemoryLimitBytes();
  const lowMemory = memBytes <= 2.5 * 1024 * 1024 * 1024;
  const envThreads = Number(process.env.FFMPEG_THREADS);
  const cpuCount = os.cpus().length || 2;
  const threads =
    Number.isFinite(envThreads) && envThreads > 0
      ? Math.round(envThreads)
      : lowMemory
        ? Math.min(2, cpuCount)
        : Math.min(8, cpuCount);
  const lookaheadThreads = lowMemory ? 1 : Math.max(1, Math.floor(threads / 4));
  return { lowMemory, threads, lookaheadThreads };
}

// Visually-lossless ultrafast intermediate encode.
// CRF 9 is visually indistinguishable from uncompressed while capping threads
// to stay well within container memory limits.
function intermediateEncodeArgs(): string[] {
  const { lowMemory, threads, lookaheadThreads } = getEncodingBudget();
  return [
    '-threads',
    String(threads),
    ...(lowMemory ? ['-filter_threads', '1', '-filter_complex_threads', '1'] : []),
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    lowMemory ? '10' : '8',
    '-pix_fmt',
    'yuv420p',
    '-x264-params',
    `threads=${threads}:lookahead-threads=${lookaheadThreads}`,
    '-map_metadata',
    '-1',
    '-fps_mode',
    'passthrough',
  ];
}

function formatTime(seconds: number): string {
  return Math.max(0, seconds).toFixed(3);
}

function audioArgs(format: EnhancementSettings['format']): string[] {
  return format === 'webm'
    ? ['-c:a', 'libopus', '-b:a', '192k']
    : ['-c:a', 'aac', '-b:a', '256k'];
}

function finalVideoArgs(
  settings: EnhancementSettings,
  mode: 'preview' | 'export',
  targetPixels = 0,
): string[] {
  const { lowMemory, threads, lookaheadThreads } = getEncodingBudget();
  const isHighRes = targetPixels >= 1440 * 1440;
  const qualityCrf = { high: 17, balanced: 21, compact: 25 }[settings.quality];
  const compressionOffset = { light: -2, balanced: 0, strong: 4 }[settings.compression];
  const crf = Math.max(14, qualityCrf + compressionOffset) + (mode === 'preview' ? 1 : 0);
  const preset =
    mode === 'preview'
      ? 'fast'
      : lowMemory && isHighRes
        ? 'fast'
        : { light: 'fast', balanced: 'medium', strong: 'slow' }[settings.compression];

  if (settings.format === 'webm') {
    return [
      '-c:v',
      'libvpx-vp9',
      '-crf',
      String(Math.min(45, crf + 4)),
      '-b:v',
      '0',
      '-row-mt',
      '1',
      '-threads',
      String(threads),
      '-deadline',
      'good',
      '-cpu-used',
      mode === 'preview' || lowMemory ? '4' : '2',
      '-tile-columns',
      lowMemory ? '1' : '2',
      '-pix_fmt',
      'yuv420p',
    ];
  }

  const bframes = lowMemory ? '2' : '3';
  const refs = lowMemory ? (isHighRes ? '1' : '2') : '4';
  const rcLookahead = lowMemory
    ? isHighRes
      ? '10'
      : '16'
    : mode === 'preview'
      ? '20'
      : '40';

  return [
    '-c:v',
    'libx264',
    '-preset',
    preset,
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-bf',
    bframes,
    '-refs',
    refs,
    '-rc-lookahead',
    rcLookahead,
    '-g',
    '250',
    '-aq-mode',
    '3',
    '-aq-strength',
    '0.8',
    // Keep the micro-contrast restored above instead of letting x264 smooth it
    // away, while explicitly bounding x264 threads so container RAM stays safe.
    '-x264-params',
    `psy-rd=1.0,0.15:threads=${threads}:lookahead-threads=${lookaheadThreads}`,
  ];
}

export async function runEnhancement(args: RunnerArgs): Promise<RunnerResult> {
  const {
    jobId,
    videoPath,
    metadata,
    analysis,
    settings,
    capabilities,
    mode,
    previewSeconds,
    callbacks,
    signal,
  } = args;

  const tmp = path.join(config.tmpDir, jobId);
  await fs.mkdir(tmp, { recursive: true });

  const targetFps = desiredFps(settings, metadata);
  const fpsChanges = Math.abs(targetFps - metadata.fps) > 0.05;
  const interpolationPlanned =
    settings.interpolation &&
    fpsChanges &&
    targetFps > metadata.fps &&
    Boolean(capabilities.ffmpeg.filters.minterpolate || capabilities.ffmpeg.filters.framerate);

  // For clips under 12s, start at 0s so user sees the clip from the start.
  // For longer videos, pick a representative segment at ~15% in.
  const previewStart =
    mode === 'preview'
      ? metadata.duration <= 12
        ? 0
        : Math.min(30, Math.max(0, metadata.duration * 0.15))
      : 0;

  // Motion estimation is by far the slowest stage (~2–8 rendered fps on a
  // laptop). A 6 s preview with interpolation can take minutes, so previews
  // sample a shorter window when interpolation is on. Exports are unaffected.
  const previewBudget = interpolationPlanned ? Math.min(previewSeconds, 3) : previewSeconds;
  const previewDuration =
    mode === 'preview'
      ? Math.max(0.5, Math.min(previewBudget, metadata.duration - previewStart))
      : metadata.duration;

  const extension = settings.format === 'webm' ? 'webm' : settings.format;
  const outputPath = path.join(config.outputsDir, `${jobId}-enhanced.${extension}`);
  const beforePath = mode === 'preview' ? path.join(config.outputsDir, `${jobId}-before.mp4`) : null;
  const thumbnailPath = path.join(config.thumbsDir, `${jobId}-after.jpg`);
  const filtersApplied: string[] = [];
  let currentPath = videoPath;
  let trimPending = mode === 'preview';

  const trimArgs = (trim: boolean) =>
    trim ? ['-ss', formatTime(previewStart), '-t', formatTime(previewDuration)] : [];

  const progress = (key: string) => (fraction: number) => callbacks.onStageProgress(key, fraction);

  const intermediateEncode = intermediateEncodeArgs();
  const { lowMemory, threads } = getEncodingBudget();

  try {
    // -----------------------------------------------------------------
    // Stage 1: Prepare reference clip (for preview split-screen)
    // -----------------------------------------------------------------
    if (beforePath) {
      callbacks.onStageStart('prepare');
      await runFfmpeg({
        args: [
          '-hide_banner',
          '-nostdin',
          '-y',
          ...trimArgs(true),
          '-i',
          videoPath,
          '-map',
          '0:v:0',
          ...(metadata.hasAudio ? ['-map', '0:a:0?', ...audioArgs('mp4')] : []),
          ...intermediateEncode,
          '-movflags',
          '+faststart',
          beforePath,
        ],
        duration: previewDuration,
        onProgress: progress('prepare'),
        signal,
        logLabel: 'Preparing reference clip',
      });
      callbacks.onStageComplete('prepare');
    }

    // -----------------------------------------------------------------
    // Stage 2: Camera stabilization (if enabled)
    // -----------------------------------------------------------------
    if (settings.stabilization) {
      callbacks.onStageStart('stabilize');
      if (capabilities.stabilizationEngine === 'vidstab') {
        const trf = path.join(tmp, 'stabilize.trf');
        await runFfmpeg({
          args: [
            '-hide_banner',
            '-nostdin',
            '-y',
            ...trimArgs(trimPending),
            '-i',
            currentPath,
            '-vf',
            `vidstabdetect=shakiness=5:accuracy=15:result=${trf}`,
            '-an',
            '-f',
            'null',
            '-',
          ],
          duration: previewDuration,
          onProgress: (f) => callbacks.onStageProgress('stabilize', f * 0.45),
          signal,
          logLabel: 'Stabilization analysis',
        });

        const output = path.join(tmp, `stabilize-${Date.now()}.mp4`);
        await runFfmpeg({
          args: [
            '-hide_banner',
            '-nostdin',
            '-y',
            ...trimArgs(trimPending),
            '-i',
            currentPath,
            '-vf',
            `vidstabtransform=input=${trf}:smoothing=10:optzoom=1:zoomspeed=0.25:interpol=bicubic`,
            '-an',
            ...intermediateEncode,
            output,
          ],
          duration: previewDuration,
          onProgress: (f) => callbacks.onStageProgress('stabilize', 0.45 + f * 0.55),
          signal,
          logLabel: 'Stabilization',
        });

        const previous = currentPath;
        currentPath = output;
        trimPending = false;
        if (previous !== videoPath) await fs.unlink(previous).catch(() => undefined);
        filtersApplied.push('Vid.stab stabilization');
        callbacks.onStageComplete('stabilize');
      } else {
        const output = path.join(tmp, `deshake-${Date.now()}.mp4`);
        await runFfmpeg({
          args: [
            '-hide_banner',
            '-nostdin',
            '-y',
            ...trimArgs(trimPending),
            '-i',
            currentPath,
            '-vf',
            buildStabilizationFilter(settings),
            '-an',
            ...intermediateEncode,
            output,
          ],
          duration: previewDuration,
          onProgress: progress('stabilize'),
          signal,
          logLabel: 'Camera deshake',
        });

        const previous = currentPath;
        currentPath = output;
        trimPending = false;
        if (previous !== videoPath) await fs.unlink(previous).catch(() => undefined);
        filtersApplied.push('Camera stabilization');
        callbacks.onStageComplete('stabilize');
      }
    }

    // -----------------------------------------------------------------
    // Stage 3: Clarity, Denoise & Color Remaster (single fast pass)
    // -----------------------------------------------------------------
    const enhanceFilters: string[] = [
      ...buildDenoiseFilters(settings, capabilities.ffmpeg.filters),
      ...buildArtifactFilters(settings, capabilities.ffmpeg.filters),
      ...buildDetailFilters(settings, capabilities.ffmpeg.filters),
      ...(colorIsActive(settings) ? buildColorFilters(settings, analysis, capabilities.ffmpeg.filters) : []),
    ];

    if (enhanceFilters.length > 0) {
      callbacks.onStageStart('enhance');
      const output = path.join(tmp, `enhance-${Date.now()}.mp4`);
      await runFfmpeg({
        args: [
          '-hide_banner',
          '-nostdin',
          '-y',
          ...trimArgs(trimPending),
          '-i',
          currentPath,
          '-vf',
          enhanceFilters.join(','),
          '-an',
          ...intermediateEncode,
          output,
        ],
        duration: previewDuration,
        onProgress: progress('enhance'),
        signal,
        logLabel: 'Clarity & color enhancement',
      });

      const previous = currentPath;
      currentPath = output;
      trimPending = false;
      if (previous !== videoPath) await fs.unlink(previous).catch(() => undefined);
      filtersApplied.push('Clarity & color enhancement');
      callbacks.onStageComplete('enhance');
    } else {
      callbacks.onStageStart('enhance');
      callbacks.onStageComplete('enhance', 'No adjustment needed');
    }

    // -----------------------------------------------------------------
    // Stage 4: 60 FPS Motion Interpolation (runs at native res for speed)
    // -----------------------------------------------------------------
    const interpolationActive =
      settings.interpolation && fpsChanges && targetFps > metadata.fps;

    if (interpolationActive) {
      callbacks.onStageStart('interpolation');
      // Quality ladder: motion-compensated → blended → duplicated. A broken or
      // extremely slow motion estimator should degrade the look, never fail the
      // whole render after the enhancement work is already done.
      const candidates: Array<{ filter: string; label: string }> = [];
      const primary = buildInterpolationFilter(settings, metadata, capabilities.ffmpeg.filters);
      if (primary) candidates.push({ filter: primary, label: `${targetFps} fps motion interpolation` });
      if (capabilities.ffmpeg.filters.framerate) {
        candidates.push({
          filter: `framerate=fps=${targetFps}:interp_start=0:interp_end=255:scene=10`,
          label: `${targetFps} fps blended interpolation`,
        });
      }
      const duplicate = buildFrameDupFilter(settings);
      if (duplicate) candidates.push({ filter: duplicate, label: `${targetFps} fps frame duplication` });

      let completed: { path: string; label: string } | null = null;
      for (const candidate of candidates) {
        const output = path.join(tmp, `interp-${Date.now()}.mp4`);
        try {
          await runFfmpeg({
            args: [
              '-hide_banner',
              '-nostdin',
              '-y',
              ...trimArgs(trimPending),
              '-i',
              currentPath,
              '-vf',
              candidate.filter,
              '-an',
              ...intermediateEncode,
              output,
            ],
            duration: previewDuration,
            onProgress: progress('interpolation'),
            signal,
            logLabel: `Interpolation to ${targetFps} fps`,
          });
          completed = { path: output, label: candidate.label };
          break;
        } catch (error) {
          await fs.unlink(output).catch(() => undefined);
          if (error instanceof AbortError || signal.aborted) throw error;
          // Only an FFmpeg failure justifies falling back. Anything else
          // (I/O, disk full) should surface to the user.
          if (!(error instanceof FfmpegError)) throw error;
          if (candidates.indexOf(candidate) === candidates.length - 1) throw error;
        }
      }

      if (completed) {
        const previous = currentPath;
        currentPath = completed.path;
        trimPending = false;
        if (previous !== videoPath) await fs.unlink(previous).catch(() => undefined);
        filtersApplied.push(completed.label);
        callbacks.onStageComplete('interpolation');
      } else {
        callbacks.onStageComplete('interpolation', 'Frame rate unchanged');
      }
    } else {
      callbacks.onStageStart('interpolation');
      callbacks.onStageComplete(
        'interpolation',
        !fpsChanges ? 'Source frame rate kept' : `${targetFps} fps target`,
      );
    }

    // -----------------------------------------------------------------
    // Stage 5: Target Resolution Upscale & Master Delivery Encode
    // -----------------------------------------------------------------
    callbacks.onStageStart('encode');

    const encodeArgs: string[] = ['-hide_banner', '-nostdin', '-y'];
    encodeArgs.push('-threads', String(threads));
    if (lowMemory) {
      encodeArgs.push('-filter_threads', '1', '-filter_complex_threads', '1');
    }

    if (trimPending) {
      encodeArgs.push(...trimArgs(true));
    }
    encodeArgs.push('-i', currentPath);

    let audioInputIndex: number | null = null;
    if (settings.audioMode === 'preserve' && metadata.hasAudio) {
      if (currentPath === videoPath) {
        audioInputIndex = 0;
      } else {
        encodeArgs.push(...(mode === 'preview' ? trimArgs(true) : []), '-i', videoPath);
        audioInputIndex = 1;
      }
    }

    encodeArgs.push('-map', '0:v:0');
    if (audioInputIndex !== null) {
      encodeArgs.push('-map', `${audioInputIndex}:a:0?`, ...audioArgs(settings.format));
      // Only clamp to the shorter stream for previews. On export, trimming the
      // video because the source audio ends a fraction early is undesirable.
      if (audioInputIndex === 1 && mode === 'preview') encodeArgs.push('-shortest');
    }

    // Upscale filter in final pass
    const finalFilters: string[] = [];
    let targetPixels = metadata.width * metadata.height;
    if (settings.resolution !== 'source') {
      const dims = targetDimensions(metadata.width, metadata.height, settings.resolution);
      if (dims && (Math.abs(dims.width - metadata.width) > 1 || Math.abs(dims.height - metadata.height) > 1)) {
        targetPixels = dims.width * dims.height;
        finalFilters.push(buildUpscaleFilter(dims.width, dims.height, capabilities.ffmpeg.filters.scale, capabilities.ffmpeg.filters));
        filtersApplied.push(`Upscale to ${dims.width}×${dims.height}`);

        // Re-sharpen on the upscaled frame. Without this the Lanczos pass
        // softens the detail restored at source resolution, which is why
        // 1080p output looked "enhanced but not crisper".
        const scaleFactor = Math.max(dims.width / metadata.width, dims.height / metadata.height);
        const outputDetail = buildOutputDetailFilters(settings, capabilities.ffmpeg.filters, scaleFactor);
        if (outputDetail.length > 0) {
          finalFilters.push(...outputDetail);
          filtersApplied.push('Delivery-resolution detail restoration');
        }
      }
    }

    if (finalFilters.length > 0) {
      encodeArgs.push('-vf', finalFilters.join(','));
    }

    encodeArgs.push(...finalVideoArgs(settings, mode, targetPixels));
    encodeArgs.push('-map_metadata', '-1');
    if (settings.format !== 'webm') {
      encodeArgs.push('-movflags', '+faststart');
    }
    if (settings.fps === 'source') {
      encodeArgs.push('-fps_mode', 'passthrough');
    } else {
      encodeArgs.push('-fps_mode', 'cfr', '-r', String(desiredFps(settings, metadata)));
    }
    encodeArgs.push(outputPath);

    await runFfmpeg({
      args: encodeArgs,
      duration: previewDuration,
      onProgress: progress('encode'),
      signal,
      logLabel: 'Master delivery encode',
    });

    await createThumbnail(outputPath, thumbnailPath, Math.min(1.5, previewDuration / 2));
    callbacks.onStageComplete('encode');

    return {
      outputPath,
      beforePath,
      thumbnailPath,
      previewStart,
      previewDuration,
      filtersApplied,
    };
  } catch (error) {
    await fs.unlink(outputPath).catch(() => undefined);
    await fs.unlink(beforePath ?? '').catch(() => undefined);
    throw error;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}
