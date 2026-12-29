import { z } from 'zod';
import type { EnhancementSettings } from '../types.js';

export const defaultSettings: EnhancementSettings = {
  resolution: 'source',
  fps: 'source',
  model: 'builtin',
  strength: 66,
  detail: 64,
  texture: 58,
  sharpening: 54,
  denoise: 16,
  artifactRemoval: 14,
  blurReduction: 20,
  faceEnhancement: false,
  colorCorrection: true,
  whiteBalance: true,
  hdrTone: true,
  colorIntensity: 58,
  interpolation: false,
  motionSmoothness: 72,
  stabilization: false,
  format: 'mp4',
  quality: 'high',
  compression: 'balanced',
  audioMode: 'preserve',
};

const pct = z.number().min(0).max(100);

// Defaults mirror defaultSettings. They are only used when a client omits a
// field; keeping them in sync avoids a partial request silently re-enabling
// aggressive sharpening, 60 fps duplication or interpolation.
export const settingsSchema = z.object({
  resolution: z.enum(['source', '720p', '1080p', '2k', '4k']).default(defaultSettings.resolution),
  fps: z.enum(['source', '30', '60']).default(defaultSettings.fps),
  model: z.string().min(1).max(80).default(defaultSettings.model),
  strength: pct.default(defaultSettings.strength),
  detail: pct.default(defaultSettings.detail),
  texture: pct.default(defaultSettings.texture),
  sharpening: pct.default(defaultSettings.sharpening),
  denoise: pct.default(defaultSettings.denoise),
  artifactRemoval: pct.default(defaultSettings.artifactRemoval),
  blurReduction: pct.default(defaultSettings.blurReduction),
  faceEnhancement: z.boolean().default(defaultSettings.faceEnhancement),
  colorCorrection: z.boolean().default(defaultSettings.colorCorrection),
  whiteBalance: z.boolean().default(defaultSettings.whiteBalance),
  hdrTone: z.boolean().default(defaultSettings.hdrTone),
  colorIntensity: pct.default(defaultSettings.colorIntensity),
  interpolation: z.boolean().default(defaultSettings.interpolation),
  motionSmoothness: pct.default(defaultSettings.motionSmoothness),
  stabilization: z.boolean().default(defaultSettings.stabilization),
  format: z.enum(['mp4', 'mov', 'webm']).default(defaultSettings.format),
  quality: z.enum(['high', 'balanced', 'compact']).default(defaultSettings.quality),
  compression: z.enum(['light', 'balanced', 'strong']).default(defaultSettings.compression),
  audioMode: z.enum(['preserve', 'remove']).default(defaultSettings.audioMode),
});

export const jobRequestSchema = z.object({
  videoId: z.string().uuid(),
  mode: z.enum(['preview', 'export']),
  settings: settingsSchema,
});
