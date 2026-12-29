import type { Capabilities, EnhancementSettings, StageState, VideoMetadata } from '../types.js';
import { targetDimensions } from '../services/ffmpeg.js';

function stage(
  key: string,
  label: string,
  weight: number,
  active: boolean,
  detail: string,
  activeDetail?: string,
): StageState {
  return {
    key,
    label,
    weight: active ? weight : 0,
    status: active ? 'pending' : 'skipped',
    detail: active ? activeDetail : detail,
    progress: 0,
  };
}

export function desiredFps(settings: EnhancementSettings, metadata: VideoMetadata): number {
  if (settings.fps === 'source') return metadata.fps;
  return Number(settings.fps);
}

export function colorIsActive(settings: EnhancementSettings): boolean {
  return (
    settings.colorIntensity > 0.5 &&
    (settings.colorCorrection || settings.whiteBalance || settings.hdrTone)
  );
}

export function createStagePlan(
  settings: EnhancementSettings,
  metadata: VideoMetadata,
  capabilities: Capabilities,
  mode: 'preview' | 'export',
): StageState[] {
  const dims = targetDimensions(metadata.width, metadata.height, settings.resolution);
  const upscaleActive = Boolean(
    dims && (Math.abs(dims.width - metadata.width) > 1 || Math.abs(dims.height - metadata.height) > 1),
  );
  const detailActive =
    settings.detail + settings.texture + settings.sharpening + settings.blurReduction > 0.5;
  const denoiseActive = settings.denoise > 0.5;
  const artifactsActive = settings.artifactRemoval > 0.5;
  const colorActive = colorIsActive(settings);
  const enhanceActive = denoiseActive || artifactsActive || detailActive || colorActive;

  const targetFps = desiredFps(settings, metadata);
  const fpsChanges = Math.abs(targetFps - metadata.fps) > 0.05;
  const interpolationActive = settings.interpolation && fpsChanges && targetFps > metadata.fps;

  return [
    {
      key: 'analyze',
      label: 'Source analysis',
      weight: 0,
      status: 'complete',
      progress: 1,
      detail: 'Quality profile ready',
    },
    stage(
      'prepare',
      'Comparison reference',
      8,
      mode === 'preview',
      'Full source used as reference',
      'Trimming reference clip',
    ),
    stage(
      'stabilize',
      'Stabilization',
      18,
      settings.stabilization,
      'Stabilization off',
      capabilities.stabilizationEngine === 'vidstab'
        ? 'Two-pass vid.stab analysis'
        : 'Edge-aware deshake',
    ),
    stage(
      'enhance',
      'Clarity & Color Enhancement',
      32,
      enhanceActive,
      'Enhancement off',
      'Denoise + Deband + CAS Sharpness + Dynamic Tone',
    ),
    stage(
      'interpolation',
      targetFps === 60 ? '60 FPS Motion Interpolation' : `Motion Interpolation (${targetFps} fps)`,
      22,
      interpolationActive,
      !fpsChanges ? 'Source frame rate kept' : `${targetFps} fps conversion`,
      'Liquid motion: bidirectional block interpolation + scene detection',
    ),
    stage(
      'encode',
      upscaleActive && dims ? `Upscale (${dims.width}×${dims.height}) & Master Encode` : 'Master Delivery Encode',
      38,
      true,
      '',
      upscaleActive && dims ? `Lanczos scale to ${dims.width}×${dims.height} + H.264 master` : 'H.264 master encode + audio mux',
    ),
  ];
}
