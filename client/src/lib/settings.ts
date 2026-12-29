import type { EnhancementSettings } from '../types';

export const defaultSettings: EnhancementSettings = {
  resolution: 'source',
  fps: 'source',
  model: 'builtin',
  strength: 60,
  detail: 60,
  texture: 52,
  sharpening: 48,
  denoise: 16,
  artifactRemoval: 14,
  blurReduction: 16,
  faceEnhancement: false,
  colorCorrection: true,
  whiteBalance: true,
  hdrTone: true,
  colorIntensity: 52,
  interpolation: false,
  motionSmoothness: 72,
  stabilization: false,
  format: 'mp4',
  quality: 'high',
  compression: 'balanced',
  audioMode: 'preserve',
};

export const resolutionOptions = [
  { value: 'source', label: 'Source' },
  { value: '720p', label: '720p' },
  { value: '1080p', label: '1080p' },
  { value: '2k', label: '2K' },
  { value: '4k', label: '4K' },
] as const;

export const fpsOptions = [
  { value: 'source', label: 'Source' },
  { value: '30', label: '30 fps' },
  { value: '60', label: '60 fps' },
] as const;

export const formatOptions = [
  { value: 'mp4', label: 'MP4' },
  { value: 'mov', label: 'MOV' },
  { value: 'webm', label: 'WebM' },
] as const;

export const qualityOptions = [
  { value: 'high', label: 'High' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'compact', label: 'Compact' },
] as const;

export const compressionOptions = [
  { value: 'light', label: 'Light' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'strong', label: 'Strong' },
] as const;

export function resolutionHeight(target: EnhancementSettings['resolution']): number | null {
  return target === 'source'
    ? null
    : { '720p': 720, '1080p': 1080, '2k': 1440, '4k': 2160 }[target];
}

export function targetDimensions(
  width: number,
  height: number,
  target: EnhancementSettings['resolution'],
): { width: number; height: number } {
  const targetDimension = resolutionHeight(target);
  if (!targetDimension) return { width, height };
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  const isPortrait = height > width;

  if (isPortrait) {
    const scale = targetDimension / width;
    return { width: even(targetDimension), height: even(height * scale) };
  } else {
    const scale = targetDimension / height;
    return { width: even(width * scale), height: even(targetDimension) };
  }
}

export interface PresetDefinition {
  id: string;
  label: string;
  tagline: string;
  badge?: string;
  settings: Partial<EnhancementSettings>;
}

export const PRESETS: PresetDefinition[] = [
  {
    id: 'vivid',
    label: 'Vivid Pop',
    tagline: 'Richer color and crisp edges without halos or clipped highlights',
    settings: {
      resolution: '1080p',
      fps: 'source',
      interpolation: false,
      strength: 78,
      detail: 68,
      texture: 60,
      sharpening: 58,
      denoise: 18,
      artifactRemoval: 16,
      blurReduction: 20,
      colorCorrection: true,
      whiteBalance: true,
      hdrTone: true,
      colorIntensity: 80,
      quality: 'high',
      compression: 'balanced',
    },
  },
  {
    id: 'fluid',
    label: 'Fluid Motion',
    tagline: 'Liquid 60 fps motion, gentle cleanup and natural color',
    badge: 'Signature',
    settings: {
      // Smoothness is the point here, so restoration stays low enough that it
      // does not fight the motion estimator (grain makes motion vectors noisy).
      resolution: 'source',
      fps: '60',
      interpolation: true,
      motionSmoothness: 82,
      strength: 52,
      detail: 48,
      texture: 38,
      sharpening: 34,
      denoise: 26,
      artifactRemoval: 16,
      blurReduction: 12,
      colorCorrection: true,
      whiteBalance: true,
      hdrTone: true,
      colorIntensity: 42,
      quality: 'high',
      compression: 'balanced',
    },
  },
  {
    id: 'cinema',
    label: 'Cinema Natural',
    tagline: 'Subtle clarity and a gentle filmic grade; keeps skin tones natural',
    settings: {
      resolution: 'source',
      fps: 'source',
      interpolation: false,
      strength: 45,
      detail: 50,
      texture: 40,
      sharpening: 35,
      denoise: 12,
      artifactRemoval: 10,
      colorCorrection: true,
      whiteBalance: true,
      hdrTone: true,
      colorIntensity: 35,
      quality: 'high',
      compression: 'balanced',
    },
  },
];

/** Mirrors the server's motion-tuning cost model for honest UI hints. */
export function motionTier(smoothness: number): {
  label: string;
  searchRadius: number;
  blockSize: number;
  note: string;
} {
  const s = Math.max(0, Math.min(100, smoothness)) / 100;
  const blockSize = s >= 0.35 ? 8 : 16;
  const searchRadius = Math.round(16 + s * 32);
  if (s >= 0.72) {
    return {
      label: 'Liquid',
      searchRadius,
      blockSize,
      note: 'Finer motion blocks and a wide search. Best smoothness, slowest render.',
    };
  }
  if (s >= 0.35) {
    return {
      label: 'Balanced',
      searchRadius,
      blockSize,
      note: 'Good smoothness on most motion without a long render.',
    };
  }
  return {
    label: 'Fast',
    searchRadius,
    blockSize,
    note: 'Coarser motion field. Fastest, but quick or complex motion can shimmer.',
  };
}

export function settingsEqual(a: EnhancementSettings, b: EnhancementSettings): boolean {
  return (Object.keys(a) as Array<keyof EnhancementSettings>).every((key) => a[key] === b[key]);
}

export function effectiveFps(
  settings: EnhancementSettings,
  sourceFps: number,
): number {
  return settings.fps === 'source' ? sourceFps : Number(settings.fps);
}
