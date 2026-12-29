import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { config } from '../config.js';
import type {
  Capabilities,
  EnhancementSettings,
  Job,
  JobMode,
  JobOutput,
  StageState,
  VideoRecord,
} from '../types.js';
import { ApiError, clamp, round } from '../utils.js';
import { getCapabilities } from '../ai/registry.js';
import { AbortError, probeVideo } from '../services/ffmpeg.js';
import { createStagePlan, desiredFps } from '../pipeline/plan.js';
import { runEnhancement } from '../pipeline/runner.js';

const jobs = new Map<string, Job>();
const queue: string[] = [];
const controllers = new Map<string, AbortController>();
const bus = new EventEmitter();

let running = 0;

bus.setMaxListeners(0);

export function subscribeToJob(jobId: string, listener: (job: Job) => void): () => void {
  bus.on(jobId, listener);
  return () => bus.off(jobId, listener);
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function getJobOrThrow(id: string): Job {
  const job = jobs.get(id);
  if (!job) throw new ApiError(404, 'Processing job not found.', 'JOB_NOT_FOUND');
  return job;
}

function snapshot(job: Job): Job {
  return {
    ...job,
    stages: job.stages.map((stage) => ({ ...stage })),
    settings: { ...job.settings },
    output: job.output ? { ...job.output, metadata: { ...job.output.metadata } } : undefined,
  };
}

export function emitJob(job: Job) {
  if (job.startedAt && job.status === 'running' && job.progress > 2) {
    const elapsed = (Date.now() - new Date(job.startedAt).getTime()) / 1000;
    job.etaSeconds = Math.max(0, Math.round((elapsed * (100 - job.progress)) / job.progress));
  }
  bus.emit(job.id, snapshot(job));
}

function totalWeight(stages: StageState[]): number {
  return Math.max(1, stages.reduce((sum, stage) => sum + stage.weight, 0));
}

function recomputeProgress(job: Job) {
  const total = totalWeight(job.stages);
  const completed = job.stages
    .filter((stage) => stage.status === 'complete')
    .reduce((sum, stage) => sum + stage.weight, 0);
  const active = job.stages.find((stage) => stage.status === 'active');
  const current = active ? active.weight * active.progress : 0;
  job.progress = round(clamp(((completed + current) / total) * 100, 0, 99.7), 1);
}

function assertSupported(
  settings: EnhancementSettings,
  capabilities: Capabilities,
  metadata: VideoRecord['metadata'],
) {
  if (!capabilities.ffmpeg.available) {
    throw new ApiError(
      503,
      'FFmpeg is not available on the server. Install FFmpeg or set FFMPEG_PATH.',
      'FFMPEG_UNAVAILABLE',
    );
  }
  if (settings.model !== 'builtin') {
    const model = capabilities.models.find((item) => item.id === settings.model);
    if (!model?.available) {
      throw new ApiError(
        422,
        model?.reason ?? 'The selected neural model is not installed. Choose the built-in engine.',
        'MODEL_UNAVAILABLE',
      );
    }
  }
  if (settings.faceEnhancement) {
    const face = capabilities.models.find((item) => item.kind === 'face-restoration');
    if (!face?.available) {
      throw new ApiError(
        422,
        face?.reason ?? 'Face restoration is unavailable because no model adapter is installed.',
        'MODEL_UNAVAILABLE',
      );
    }
  }
  if (settings.stabilization && !capabilities.stabilizationEngine) {
    throw new ApiError(
      422,
      'Stabilization is unavailable in this FFmpeg build.',
      'FILTER_UNAVAILABLE',
    );
  }
  const targetFps = desiredFps(settings, metadata);
  if (
    settings.interpolation &&
    targetFps > metadata.fps &&
    !capabilities.ffmpeg.filters.framerate &&
    !capabilities.ffmpeg.filters.minterpolate
  ) {
    throw new ApiError(
      422,
      'Motion interpolation is unavailable in this FFmpeg build.',
      'FILTER_UNAVAILABLE',
    );
  }
  if (settings.format === 'webm' && !capabilities.ffmpeg.filters.scale) {
    throw new ApiError(422, 'This FFmpeg build cannot produce WebM output.', 'FORMAT_UNAVAILABLE');
  }
}

export async function createJob(
  video: VideoRecord,
  mode: JobMode,
  settings: EnhancementSettings,
): Promise<Job> {
  const capabilities = await getCapabilities();
  assertSupported(settings, capabilities, video.metadata);

  const stages = createStagePlan(settings, video.metadata, capabilities, mode);
  const job: Job = {
    id: crypto.randomUUID(),
    videoId: video.id,
    mode,
    status: 'queued',
    progress: 0,
    stages,
    settings,
    createdAt: new Date().toISOString(),
    etaSeconds: null,
  };

  jobs.set(job.id, job);
  queue.push(job.id);
  emitJob(job);
  pump();
  return job;
}

function setActiveStage(job: Job, key: string) {
  const stage = job.stages.find((item) => item.key === key);
  if (!stage) return null;
  if (stage.status === 'skipped' && stage.weight === 0) return null;
  stage.status = 'active';
  stage.detail = stage.detail ?? 'Processing';
  return stage;
}

async function executeJob(jobId: string) {
  const job = jobs.get(jobId);
  if (!job || job.status !== 'queued') return;

  const video = await findVideo(job.videoId);
  if (!video) {
    job.status = 'failed';
    job.error = { message: 'The source video is no longer available.', code: 'VIDEO_MISSING' };
    job.completedAt = new Date().toISOString();
    emitJob(job);
    return;
  }

  const controller = new AbortController();
  controllers.set(jobId, controller);
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  emitJob(job);

  const videoPath = path.join(config.uploadsDir, video.storedName);

  try {
    const capabilities = await getCapabilities();
    const result = await runEnhancement({
      jobId: job.id,
      videoPath,
      metadata: video.metadata,
      analysis: video.analysis,
      settings: job.settings,
      capabilities,
      mode: job.mode,
      previewSeconds: config.previewSeconds,
      callbacks: {
        onStageStart: (key) => {
          if (setActiveStage(job, key)) {
            recomputeProgress(job);
            emitJob(job);
          }
        },
        onStageProgress: (key, fraction) => {
          const stage = job.stages.find((item) => item.key === key);
          if (!stage || stage.status === 'skipped') return;
          if (stage.status === 'pending') stage.status = 'active';
          stage.progress = clamp(fraction, 0, 1);
          recomputeProgress(job);
          emitJob(job);
        },
        onStageComplete: (key, detail) => {
          const stage = job.stages.find((item) => item.key === key);
          if (!stage) return;
          stage.status = 'complete';
          stage.progress = 1;
          if (detail) stage.detail = detail;
          recomputeProgress(job);
          emitJob(job);
        },
      },
      signal: controller.signal,
    });

    const metadata = await probeVideo(result.outputPath);
    const beforeUrl = result.beforePath
      ? `/media/outputs/${path.basename(result.beforePath)}`
      : `/media/uploads/${video.storedName}`;
    const extension = job.settings.format === 'webm' ? 'webm' : job.settings.format;
    const baseName = path.basename(video.fileName, path.extname(video.fileName));
    const summary = [
      job.mode === 'preview'
        ? `${round(result.previewDuration, 1)}s preview · ${result.filtersApplied.length} enhancement stages`
        : `Full export · ${result.filtersApplied.length} enhancement stages`,
      `${metadata.width}×${metadata.height} · ${round(metadata.fps, 2)} fps`,
      job.settings.audioMode === 'preserve' && video.metadata.hasAudio
        ? 'Original audio preserved'
        : video.metadata.hasAudio
          ? 'Audio removed'
          : 'Source has no audio',
      'Built-in FFmpeg engine',
    ];

    const output: JobOutput = {
      url: `/media/outputs/${path.basename(result.outputPath)}`,
      beforeUrl,
      thumbnailUrl: result.thumbnailPath
        ? `/media/thumbs/${path.basename(result.thumbnailPath)}`
        : null,
      fileName: `${baseName}-enhanced.${extension}`,
      format: job.settings.format,
      metadata,
      previewStart: result.previewStart,
      previewDuration: result.previewDuration,
      processingMs: Date.now() - new Date(job.startedAt ?? Date.now()).getTime(),
      summary,
    };

    job.output = output;
    job.status = 'completed';
    job.progress = 100;
    job.etaSeconds = 0;
    job.completedAt = new Date().toISOString();
    for (const stage of job.stages) {
      if (stage.status === 'active' || stage.status === 'pending') {
        if (stage.weight > 0) {
          stage.status = 'complete';
          stage.progress = 1;
        } else {
          stage.status = 'skipped';
        }
      }
    }
    emitJob(job);
  } catch (error) {
    const aborted = error instanceof AbortError || controller.signal.aborted;
    const active = job.stages.find((stage) => stage.status === 'active');
    if (active) {
      active.status = aborted ? 'skipped' : 'failed';
      active.detail = aborted ? 'Canceled' : 'Stage failed';
    }
    job.status = aborted ? 'canceled' : 'failed';
    job.error = aborted
      ? { message: 'Processing was canceled.', code: 'CANCELED' }
      : {
          message:
            error instanceof Error
              ? error.message.slice(0, 900)
              : 'An unexpected processing error occurred.',
          code: 'PROCESSING_FAILED',
        };
    job.etaSeconds = null;
    job.completedAt = new Date().toISOString();
    emitJob(job);
  } finally {
    controllers.delete(jobId);
    running = Math.max(0, running - 1);
    pump();
  }
}

function pump() {
  while (running < config.maxConcurrentJobs) {
    const nextId = queue.shift();
    if (!nextId) return;
    const next = jobs.get(nextId);
    if (!next || next.status !== 'queued') continue;
    running += 1;
    void executeJob(nextId);
  }
}

export async function cancelJob(id: string): Promise<Job> {
  const job = getJobOrThrow(id);
  if (job.status === 'queued') {
    const queueIndex = queue.indexOf(id);
    if (queueIndex >= 0) queue.splice(queueIndex, 1);
    job.status = 'canceled';
    job.progress = 0;
    job.error = { message: 'Processing was canceled.', code: 'CANCELED' };
    job.completedAt = new Date().toISOString();
    emitJob(job);
    return job;
  }
  if (job.status === 'running') {
    controllers.get(id)?.abort();
    return job;
  }
  return job;
}

async function findVideo(id: string): Promise<VideoRecord | undefined> {
  // Imported lazily to avoid a circular import between the job runner and store.
  const { videoStore } = await import('./store.js');
  return videoStore.get(id);
}

export async function cleanupJobFiles(job: Job) {
  if (!job.output) return;
  const files = [job.output.url, job.output.beforeUrl, job.output.thumbnailUrl].filter(
    (value): value is string => Boolean(value),
  );
  for (const url of files) {
    const relative = url.replace('/media/', '');
    const absolute = path.resolve(config.dataDir, relative);
    if (!absolute.startsWith(config.dataDir + path.sep)) continue;
    // Avoid deleting original upload if beforeUrl refers to it
    if (relative.startsWith('uploads/')) continue;
    await fs.unlink(absolute).catch(() => undefined);
  }
}

export async function cleanupJobsForVideo(videoId: string) {
  for (const [id, job] of jobs.entries()) {
    if (job.videoId === videoId) {
      controllers.get(id)?.abort();
      await cleanupJobFiles(job);
      jobs.delete(id);
    }
  }
}

export async function cleanupAllJobs() {
  for (const [id, job] of jobs.entries()) {
    controllers.get(id)?.abort();
    await cleanupJobFiles(job);
    jobs.delete(id);
  }
}
