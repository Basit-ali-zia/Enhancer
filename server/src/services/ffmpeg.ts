import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import type { VideoMetadata } from '../types.js';
import { ApiError, clamp, round } from '../utils.js';

const execFileAsync = promisify(execFile);

export class AbortError extends Error {
  constructor() {
    super('Processing canceled');
    this.name = 'AbortError';
  }
}

export class FfmpegError extends Error {
  code?: number;
  log?: string;

  constructor(message: string, code?: number, log?: string) {
    super(message);
    this.name = 'FfmpegError';
    this.code = code;
    this.log = log;
  }
}

const FILTER_PROBES = [
  'hqdn3d',
  'atadenoise',
  'deband',
  'deblock',
  'unsharp',
  'cas',
  'scale',
  'pad',
  'eq',
  'curves',
  'colorbalance',
  'vibrance',
  'framerate',
  'minterpolate',
  'vidstabdetect',
  'vidstabtransform',
  'deshake',
] as const;

export interface EngineInfo {
  available: boolean;
  version: string | null;
  filters: Record<string, boolean>;
}

let enginePromise: Promise<EngineInfo> | null = null;

export function detectEngine(): Promise<EngineInfo> {
  enginePromise ??= (async () => {
    try {
      const [{ stdout: versionOut }, { stdout: filtersOut }] = await Promise.all([
        execFileAsync(config.ffmpegPath, ['-hide_banner', '-version'], { maxBuffer: 2 * 1024 * 1024 }),
        execFileAsync(config.ffmpegPath, ['-hide_banner', '-filters'], { maxBuffer: 8 * 1024 * 1024 }),
      ]);
      const names = new Set<string>();
      for (const line of filtersOut.split('\n')) {
        const match = line.match(/^\s*[.A-Z|]{2,4}\s+([a-zA-Z0-9_]+)\s+\S+->\S+/);
        if (match) names.add(match[1]);
      }
      const filters = Object.fromEntries(FILTER_PROBES.map((name) => [name, names.has(name)]));
      const version = versionOut.split('\n')[0]?.trim() ?? null;
      return { available: true, version, filters };
    } catch {
      return { available: false, version: null, filters: Object.fromEntries(FILTER_PROBES.map((f) => [f, false])) };
    }
  })();
  return enginePromise;
}

interface FfprobeStream {
  index: number;
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  bit_rate?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  tags?: Record<string, string>;
  side_data_list?: Array<{ rotation?: number }>;
}

interface FfprobeResult {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
    size?: string;
    bit_rate?: string;
    format_name?: string;
  };
}

function parseRate(rate?: string): number {
  if (!rate) return 0;
  if (rate.includes('/')) {
    const [num, den] = rate.split('/').map(Number);
    return den ? num / den : 0;
  }
  return Number(rate) || 0;
}

export function parseFps(rate?: string): number {
  const value = parseRate(rate);
  return Number.isFinite(value) ? round(value, 3) : 0;
}

export async function probeVideo(filePath: string): Promise<VideoMetadata> {
  let parsed: FfprobeResult;
  try {
    const { stdout } = await execFileAsync(
      config.ffprobePath,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { maxBuffer: 16 * 1024 * 1024, timeout: 60_000 },
    );
    parsed = JSON.parse(stdout) as FfprobeResult;
  } catch (error) {
    throw new ApiError(
      422,
      'This file could not be decoded as a video. It may be corrupted or use an unsupported codec.',
      'INVALID_VIDEO',
      error instanceof Error ? error.message : undefined,
    );
  }

  const video = parsed.streams?.find((stream) => stream.codec_type === 'video');
  if (!video || !video.width || !video.height) {
    throw new ApiError(422, 'No video stream was found in this file.', 'NO_VIDEO_STREAM');
  }

  const audio = parsed.streams?.find((stream) => stream.codec_type === 'audio');
  const rotation = (() => {
    const sideDataRotation = video.side_data_list?.find((item) => typeof item.rotation === 'number')?.rotation;
    const tagged = Number(video.tags?.rotate);
    const raw = sideDataRotation ?? (Number.isFinite(tagged) ? tagged : 0);
    return ((Math.round(raw) % 360) + 360) % 360;
  })();

  const duration = Number(parsed.format?.duration ?? 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new ApiError(422, 'The video duration could not be determined.', 'INVALID_DURATION');
  }

  const stat = await fs.stat(filePath);
  const bitrate = Number(parsed.format?.bit_rate ?? video.bit_rate ?? 0) || 0;
  const codedWidth = video.width;
  const codedHeight = video.height;
  const swap = rotation === 90 || rotation === 270;

  return {
    width: swap ? codedHeight : codedWidth,
    height: swap ? codedWidth : codedHeight,
    codedWidth,
    codedHeight,
    fps: parseFps(video.avg_frame_rate) || parseFps(video.r_frame_rate) || 0,
    duration: round(duration, 3),
    size: Number(parsed.format?.size ?? stat.size) || stat.size,
    codec: video.codec_name ?? 'unknown',
    bitrate,
    pixFmt: video.pix_fmt ?? 'unknown',
    hasAudio: Boolean(audio),
    audioCodec: audio?.codec_name ?? null,
    rotation,
    container: (parsed.format?.format_name ?? path.extname(filePath).slice(1)).split(',')[0],
  };
}

export async function createThumbnail(input: string, output: string, seek: number): Promise<void> {
  await runFfmpeg({
    args: [
      '-hide_banner',
      '-nostdin',
      '-y',
      '-ss',
      String(Math.max(0, seek)),
      '-i',
      input,
      '-frames:v',
      '1',
      '-vf',
      'scale=720:720:force_original_aspect_ratio=decrease',
      '-q:v',
      '3',
      output,
    ],
    logLabel: 'thumbnail',
  }).catch(() => {
    // A thumbnail is nice-to-have; never fail an upload because of it.
  });
}

interface RunOptions {
  args: string[];
  duration?: number;
  onProgress?: (seconds: number) => void;
  signal?: AbortSignal;
  logLabel?: string;
}

const FFMPEG_NOISE = /^(?:frame=|size=|time=|bitrate=|speed=|progress=|out_time|dup_frames|drop_frames|fps=|stream_\d|Input #|Output #|Stream #|Metadata:|Duration:|Press \[q\])/i;

export function summarizeFfmpegError(raw: string): string {
  const clean = raw
    .replace(/\u0000/g, '')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]/g, '');
  const lines = clean
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const signals = lines.filter((line) =>
    /error|invalid|failed|not found|unsupported|unable|could not|cannot|no such|option|unrecognized|denied/i.test(line),
  );
  const picked = (signals.length ? signals : lines.filter((line) => !FFMPEG_NOISE.test(line))).slice(-6);
  return picked.join(' | ').slice(0, 900) || 'FFmpeg exited unexpectedly.';
}

export async function runFfmpeg({
  args,
  duration,
  onProgress,
  signal,
  logLabel = 'ffmpeg',
}: RunOptions): Promise<void> {
  if (signal?.aborted) throw new AbortError();

  return new Promise<void>((resolve, reject) => {
    const child = spawn(config.ffmpegPath, ['-progress', 'pipe:1', '-nostats', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';
    let stdoutBuffer = '';
    let settled = false;
    let lastReported = 0;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      fn();
    };

    const onAbort = () => {
      child.kill('SIGKILL');
      finish(() => reject(new AbortError()));
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdoutBuffer += chunk;
      const lines = stdoutBuffer.split('\n');
      stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const match = line.match(/^(?:out_time_us|out_time_ms)=(\d+)$/);
        if (!match || !duration || !onProgress) continue;
        const seconds = Number(match[1]) / 1_000_000;
        if (!Number.isFinite(seconds)) continue;
        const now = Date.now();
        if (now - lastReported < 150) continue;
        lastReported = now;
        onProgress(clamp(seconds / duration, 0, 0.999));
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-16_000);
    });

    child.on('error', (error) => {
      finish(() =>
        reject(
          new FfmpegError(
            error.message.includes('ENOENT')
              ? 'FFmpeg is not installed or could not be found. Set FFMPEG_PATH in .env.'
              : `Could not start FFmpeg: ${error.message}`,
          ),
        ),
      );
    });

    child.on('close', (code) => {
      if (settled) return;
      if (signal?.aborted) {
        finish(() => reject(new AbortError()));
        return;
      }
      if (code === 0) {
        onProgress?.(1);
        finish(resolve);
        return;
      }
      const message = summarizeFfmpegError(stderr);
      finish(() =>
        reject(new FfmpegError(`${logLabel} failed (exit ${code}). ${message}`, code ?? undefined, stderr)),
      );
    });
  });
}

const RESOLUTION_HEIGHT: Record<Exclude<EnhancementResolution, 'source'>, number> = {
  '720p': 720,
  '1080p': 1080,
  '2k': 1440,
  '4k': 2160,
};

type EnhancementResolution = 'source' | '720p' | '1080p' | '2k' | '4k';

export function targetDimensions(
  width: number,
  height: number,
  target: EnhancementResolution,
): { width: number; height: number } | null {
  if (target === 'source') return null;
  const targetDimension = RESOLUTION_HEIGHT[target];
  const isPortrait = height > width;
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

  if (isPortrait) {
    const scale = targetDimension / width;
    return { width: even(targetDimension), height: even(height * scale) };
  } else {
    const scale = targetDimension / height;
    return { width: even(width * scale), height: even(targetDimension) };
  }
}

export function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
