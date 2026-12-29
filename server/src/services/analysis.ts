import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../config.js';
import type { EnhancementSettings, QualityAnalysis, VideoMetadata } from '../types.js';
import { clamp, round } from '../utils.js';
import { defaultSettings } from '../pipeline/settings.js';

const execFileAsync = promisify(execFile);

interface SignalSample {
  YAVG: number;
  YLOW: number;
  YHIGH: number;
  SATAVG: number;
  UAVG: number;
  VAVG: number;
}

async function sampleSignals(filePath: string, seek: number): Promise<SignalSample | null> {
  try {
    const { stdout, stderr } = await execFileAsync(
      config.ffmpegPath,
      [
        '-hide_banner',
        '-nostdin',
        '-ss',
        String(Math.max(0, seek)),
        '-i',
        filePath,
        '-an',
        '-frames:v',
        '1',
        '-vf',
        'signalstats,metadata=mode=print',
        '-f',
        'null',
        '-',
      ],
      { maxBuffer: 4 * 1024 * 1024, timeout: 20_000 },
    );
    const output = `${stdout}\n${stderr}`;
    const read = (name: string) => {
      const match = output.match(new RegExp(`lavfi\\.signalstats\\.${name}=([\\d.]+)`));
      return match ? Number(match[1]) : NaN;
    };
    const sample: SignalSample = {
      YAVG: read('YAVG'),
      YLOW: read('YLOW'),
      YHIGH: read('YHIGH'),
      SATAVG: read('SATAVG'),
      UAVG: read('UAVG'),
      VAVG: read('VAVG'),
    };
    if (Object.values(sample).some((value) => !Number.isFinite(value))) return null;
    return sample;
  } catch {
    return null;
  }
}

function classifyExposure(luma: number): 'low' | 'balanced' | 'high' {
  if (luma < 68) return 'low';
  if (luma > 192) return 'high';
  return 'balanced';
}

function classifyContrast(contrast: number): 'low' | 'balanced' | 'high' {
  if (contrast < 62) return 'low';
  if (contrast > 170) return 'high';
  return 'balanced';
}

function classifySaturation(saturation: number): 'low' | 'balanced' | 'high' {
  if (saturation < 28) return 'low';
  if (saturation > 88) return 'high';
  return 'balanced';
}

export async function analyzeVideo(filePath: string, metadata: VideoMetadata): Promise<QualityAnalysis> {
  const duration = metadata.duration;
  const samplePoints = [0.08, 0.32, 0.58, 0.84]
    .map((ratio) => Math.min(Math.max(0.1, duration * ratio), Math.max(0, duration - 0.2)))
    .filter((value, index, list) => list.indexOf(value) === index);

  const samples = (await Promise.all(samplePoints.map((seek) => sampleSignals(filePath, seek)))).filter(
    (sample): sample is SignalSample => sample !== null,
  );

  const count = Math.max(1, samples.length);
  const average = (pick: (sample: SignalSample) => number) =>
    samples.reduce((sum, sample) => sum + pick(sample), 0) / count;

  const averageLuma = samples.length ? average((s) => s.YAVG) : 118;
  const contrast = samples.length ? average((s) => s.YHIGH - s.YLOW) : 120;
  const saturation = samples.length ? average((s) => s.SATAVG) : 48;
  const uAvg = samples.length ? average((s) => s.UAVG) : 128;
  const vAvg = samples.length ? average((s) => s.VAVG) : 128;

  const pixelRate = Math.max(1, metadata.width * metadata.height * Math.max(metadata.fps, 1));
  const bitsPerPixel = metadata.bitrate ? metadata.bitrate / pixelRate : 0;
  const compressionRisk = bitsPerPixel
    ? bitsPerPixel < 0.052
      ? 'high'
      : bitsPerPixel < 0.095
        ? 'medium'
        : 'low'
    : 'medium';
  const noiseRisk =
    compressionRisk === 'high'
      ? 'high'
      : compressionRisk === 'medium' && averageLuma < 90
        ? 'medium'
        : 'low';
  const exposure = classifyExposure(averageLuma);
  const contrastLevel = classifyContrast(contrast);
  const saturationLevel = classifySaturation(saturation);
  const fpsClass = metadata.fps < 25 ? 'cinematic' : metadata.fps < 50 ? 'standard' : 'high';

  const signals: QualityAnalysis['signals'] = {
    bitsPerPixel: round(bitsPerPixel, 4),
    averageLuma: round(averageLuma, 1),
    contrast: round(contrast, 1),
    saturation: round(saturation, 1),
    chromaU: round(uAvg, 1),
    chromaV: round(vAvg, 1),
    exposure,
    contrastLevel,
    saturationLevel,
    compressionRisk,
    noiseRisk,
    fpsClass,
  };

  const recommended = recommendFor(metadata, signals);

  const notes = [
    samples.length
      ? `Heuristic pass sampled ${samples.length} frame${samples.length > 1 ? 's' : ''} for luminance, contrast and chroma.`
      : 'Frame sampling was unavailable, so conservative defaults are shown.',
    bitsPerPixel
      ? `The source carries ${bitsPerPixel.toFixed(3)} bits per pixel per frame, which suggests ${compressionRisk} compression headroom.`
      : 'The bitrate could not be measured; denoising is kept conservative.',
    exposure === 'low'
      ? 'The image reads dark; tone correction will lift shadows gently.'
      : exposure === 'high'
        ? 'Highlights are bright; tone correction will protect them where possible.'
        : 'Exposure is in a natural range.',
    'These are measurable image signals, not a neural quality score. Neural face restoration and super-resolution are not installed.',
  ];

  const summary = [
    `${metadata.width}×${metadata.height} at ${round(metadata.fps, 2)} fps`,
    compressionRisk === 'high' ? 'compressed source' : compressionRisk === 'medium' ? 'moderate bitrate' : 'healthy bitrate',
    `${exposure} exposure`,
  ].join(' · ');

  return {
    method: 'heuristic',
    summary,
    notes,
    sampledFrames: samples.length,
    signals,
    recommended,
  };
}

/**
 * Pure recommendation pass. Kept separate from the frame sampler so a stored
 * analysis can be re-scored without re-running FFmpeg — older libraries were
 * written with the aggressive 85/88/78 defaults and would otherwise keep
 * offering them through the "Recommended" button.
 */
export function recommendFor(
  metadata: VideoMetadata,
  signals: QualityAnalysis['signals'],
): EnhancementSettings {
  const { noiseRisk, compressionRisk } = signals;
  return {
    ...defaultSettings,
    resolution: metadata.height < 1000 ? '1080p' : 'source',
    fps: 'source',
    strength: 74,
    detail: 68,
    texture: 62,
    sharpening: 58,
    denoise: noiseRisk === 'high' ? 38 : noiseRisk === 'medium' ? 24 : 12,
    artifactRemoval: compressionRisk === 'high' ? 32 : compressionRisk === 'medium' ? 22 : 12,
    blurReduction: 24,
    colorCorrection: true,
    whiteBalance: true,
    hdrTone: true,
    colorIntensity: 64,
    interpolation: false,
    motionSmoothness: defaultSettings.motionSmoothness,
    stabilization: false,
    faceEnhancement: false,
    format: 'mp4',
    quality: 'high',
    compression: 'balanced',
    audioMode: metadata.hasAudio ? 'preserve' : 'remove',
  };
}

export function suggestedUpscale(metadata: VideoMetadata): string {
  if (metadata.height >= 2160) return 'Source resolution is already 4K';
  if (metadata.height >= 1440) return 'Consider keeping source resolution';
  if (metadata.height >= 1000) return '1080p source — 4K requires a neural SR model for new detail';
  if (metadata.height >= 700) return '1080p is a sensible delivery target';
  return '1080p or 4K delivery target recommended';
}

export function qualityRiskLabel(risk: 'low' | 'medium' | 'high'): string {  return risk === 'high' ? 'High' : risk === 'medium' ? 'Moderate' : 'Low';
}

export function normalizeProgress(value: number): number {
  return clamp(value, 0, 100);
}
