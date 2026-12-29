import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import type { Capabilities, ModelStatus } from '../types.js';
import { detectEngine } from '../services/ffmpeg.js';

const adaptersDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'adapters');

function hasAdapterFile(fragment: string): boolean {
  try {
    return fs.readdirSync(adaptersDir).some((file) => file.includes(fragment) && /\.(ts|js)$/.test(file));
  } catch {
    return false;
  }
}

function configured(envValue: string | undefined): boolean {
  return Boolean(envValue && envValue.trim().length > 0);
}

/**
 * Model packs are not bundled. A status only becomes available when both an
 * adapter implementation and its weights/runtime configuration are present.
 * This prevents the UI from claiming neural processing that is not real.
 */
export function getModelStatuses(): ModelStatus[] {
  return [
    {
      id: 'neural-sr',
      label: 'Neural Super Resolution',
      kind: 'super-resolution',
      available: hasAdapterFile('super-resolution') && configured(process.env.AI_SR_MODEL_PATH),
      reason: 'No super-resolution adapter is installed. Built-in Lanczos scaling is used instead.',
      builtInFallback: 'Lanczos scaling + pre-upscale detail recovery',
    },
    {
      id: 'neural-denoise',
      label: 'Neural Denoise',
      kind: 'denoising',
      available: hasAdapterFile('denoise') && configured(process.env.AI_DENOISE_MODEL_PATH),
      reason: 'No denoising adapter is installed. Built-in temporal/spatial denoising is used instead.',
      builtInFallback: 'hqdn3d + deband',
    },
    {
      id: 'neural-face',
      label: 'Face Restoration',
      kind: 'face-restoration',
      available: hasAdapterFile('face') && configured(process.env.AI_FACE_MODEL_PATH),
      reason: 'No identity-preserving face restoration adapter is installed. Face processing is disabled.',
    },
    {
      id: 'neural-interpolation',
      label: 'Neural Frame Interpolation',
      kind: 'frame-interpolation',
      available: hasAdapterFile('interpolation') && configured(process.env.AI_INTERPOLATION_MODEL_PATH),
      reason: 'No interpolation adapter is installed. Built-in motion interpolation is used when enabled.',
      builtInFallback: 'Bidirectional aoBMC motion interpolation with scalable smoothness, or framerate blending when unavailable',
    },
    {
      id: 'neural-stabilization',
      label: 'Neural Stabilization',
      kind: 'stabilization',
      available: hasAdapterFile('stabilization') && configured(process.env.AI_STABILIZATION_MODEL_PATH),
      reason: 'No learned stabilization adapter is installed. Built-in stabilization is used when enabled.',
      builtInFallback: 'vid.stab or deshake',
    },
  ];
}

export async function getCapabilities(): Promise<Capabilities> {
  const engine = await detectEngine();
  const models = getModelStatuses();
  const f = engine.filters;
  const stabilizationEngine = f.vidstabdetect && f.vidstabtransform ? 'vidstab' : f.deshake ? 'deshake' : null;

  return {
    engine: 'builtin',
    ffmpeg: {
      available: engine.available,
      version: engine.version,
      path: config.ffmpegPath,
      filters: f,
    },
    stabilizationEngine,
    models,
    limits: {
      maxUploadMb: Math.round(config.maxUploadBytes / (1024 * 1024)),
      previewSeconds: config.previewSeconds,
      maxConcurrentJobs: config.maxConcurrentJobs,
    },
    notes: [
      'All enabled stages run real FFmpeg filters on your machine. Nothing is simulated or pre-baked.',
      'Neural models are not bundled. Locked features are unavailable until a real adapter is installed.',
      'Each stage is a separate encode at visually lossless settings; the final pass muxes the original audio.',
    ],
  };
}
