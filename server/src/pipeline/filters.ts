import type { EnhancementSettings, QualityAnalysis, VideoMetadata } from '../types.js';
import { clamp, round } from '../utils.js';

function num(value: number, digits = 3): string {
  return String(round(value, digits));
}

export function globalStrength(settings: EnhancementSettings): number {
  // Strength is a global trim, not a gain stage. Mapping it to 0.35–1.15 keeps
  // already-high per-stage values inside safe limits; the old 0.25–2.2 range
  // multiplied them into visible halos, chroma noise and clipped highlights.
  return clamp(0.35 + (settings.strength / 100) * 0.8, 0.35, 1.15);
}

export function buildDenoiseFilters(
  settings: EnhancementSettings,
  filters: Record<string, boolean> = {},
): string[] {
  if (settings.denoise <= 0.5) return [];
  const g = globalStrength(settings);
  const d = clamp((settings.denoise / 100) * g, 0, 1);
  const result: string[] = [];

  // 1. If atadenoise is supported, apply adaptive temporal averaging.
  // It averages across adjacent frames with edge thresholds, preserving sharp
  // borders while eliminating temporal crawling noise. Skipped at low denoise
  // levels: the spatial pass below is enough and atadenoise is the slowest
  // filter in the chain.
  if (filters.atadenoise && d > 0.14) {
    const threshA = num(clamp(d * 0.045, 0.008, 0.05), 3);
    const threshB = num(clamp(d * 0.03, 0.006, 0.035), 3);
    // `s` must be within FFmpeg's accepted range of 5–129. Values below 5 abort
    // the whole filter graph with "Result too large" (verified on FFmpeg 8.1.2),
    // so 5 is the cheapest legal window.
    result.push(`atadenoise=0a=${threshA}:0b=${threshB}:1a=${threshA}:1b=${threshB}:2a=${threshA}:2b=${threshB}:s=5`);
  }

  // 2. Spatial & gentle temporal pass via hqdn3d.
  // Kept below FFmpeg's defaults (4/3/6/4.5) to avoid ghostly motion trails.
  const lumaSpatial = clamp(d * 3.2, 0.2, 4.0);
  const chromaSpatial = clamp(d * 2.4, 0.1, 3.0);
  const lumaTemporal = clamp(d * 3.4, 0.2, 3.6);
  const chromaTemporal = clamp(d * 2.6, 0.1, 2.8);

  result.push(
    `hqdn3d=luma_spatial=${num(lumaSpatial)}:chroma_spatial=${num(chromaSpatial)}:luma_tmp=${num(lumaTemporal)}:chroma_tmp=${num(chromaTemporal)}`,
  );

  return result;
}

export function buildArtifactFilters(
  settings: EnhancementSettings,
  filters: Record<string, boolean> = {},
): string[] {
  if (settings.artifactRemoval <= 0.5) return [];
  const g = globalStrength(settings);
  const amount = clamp((settings.artifactRemoval / 100) * g, 0, 1);
  const result: string[] = [];

  if (filters.deband) {
    const threshold = num(0.008 + amount * 0.025, 3);
    result.push(`deband=1thr=${threshold}:2thr=${threshold}:3thr=${threshold}:range=${Math.round(16 + amount * 4)}`);
  }
  if (filters.deblock && amount > 0.6) {
    result.push(`deblock=filter=weak:block=8:alpha=${num(0.04 + amount * 0.02)}:beta=${num(0.02 + amount * 0.015)}`);
  }
  return result;
}

export function buildDetailFilters(
  settings: EnhancementSettings,
  filters: Record<string, boolean> = {},
): string[] {
  const g = globalStrength(settings);
  const detail = clamp(settings.detail / 100, 0, 1);
  const texture = clamp(settings.texture / 100, 0, 1);
  const sharpening = clamp(settings.sharpening / 100, 0, 1);
  const blur = clamp(settings.blurReduction / 100, 0, 1);

  // Detail is split across three complementary passes. CAS lifts local contrast
  // without touching noise as much as unsharp, the 3x3 pass restores micro
  // texture, and the 5x5 pass cleans contours. The previous caps (0.55/0.6/0.4)
  // left most of the slider range indistinguishable, so a "70 strength" render
  // looked barely different from the source. These ceilings are higher but still
  // stay below the range where halos and doubled edges appear.
  const casStrength = clamp(
    (texture * 0.32 + detail * 0.22 + sharpening * 0.28 + blur * 0.1) * g,
    0,
    0.7,
  );

  // Fine micro-texture pass (3x3 kernel): restores skin pores, hair strands, fabric weave.
  const microTextureAmount = clamp((texture * 0.32 + detail * 0.22) * g, 0, 0.8);

  // Clean contour clarity (5x5 kernel): edge definition without double-edge ringing.
  const edgeSharpenAmount = clamp((sharpening * 0.28 + blur * 0.18) * g, 0, 0.55);

  const result: string[] = [];
  if (filters.cas && casStrength > 0.02) {
    result.push(`cas=strength=${num(casStrength)}`);
  }
  if (filters.unsharp && microTextureAmount > 0.03) {
    result.push(`unsharp=3:3:${num(microTextureAmount)}:3:3:0`);
  }
  if (filters.unsharp && edgeSharpenAmount > 0.03) {
    result.push(`unsharp=5:5:${num(edgeSharpenAmount)}:5:5:0`);
  }

  return result;
}

/**
 * Detail restoration at *delivery* resolution.
 *
 * The pre-scale detail pass works at source resolution, so after a 1.5–3x
 * Lanczos upscale the interpolation softens exactly the edges the user asked us
 * to enhance. This pass re-establishes micro-contrast on the finished frame.
 * It only runs when an upscale happened, so source-resolution renders are not
 * sharpened twice.
 */
export function buildOutputDetailFilters(
  settings: EnhancementSettings,
  filters: Record<string, boolean> = {},
  scaleFactor = 1,
): string[] {
  if (scaleFactor <= 1.01) return [];

  const g = globalStrength(settings);
  const detail = clamp(settings.detail / 100, 0, 1);
  const texture = clamp(settings.texture / 100, 0, 1);
  const sharpening = clamp(settings.sharpening / 100, 0, 1);

  // Larger upscales lose more high-frequency energy, so they earn a small
  // boost. The caps keep double-sharpening from turning into ringing.
  const boost = scaleFactor >= 2.5 ? 1.2 : scaleFactor >= 1.5 ? 1 : 0.85;
  const amount = clamp((sharpening * 0.34 + detail * 0.22 + texture * 0.14) * g * boost, 0, 0.85);

  const result: string[] = [];
  if (filters.cas && amount > 0.02) {
    result.push(`cas=strength=${num(clamp(amount * 0.7, 0, 0.5))}`);
  }
  if (filters.unsharp && amount > 0.06) {
    result.push(`unsharp=3:3:${num(clamp(amount * 0.55, 0, 0.4))}:3:3:0`);
  }
  return result;
}

export function buildUpscaleFilter(
  width: number,
  height: number,
  available: boolean,
  filters: Record<string, boolean> = {},
): string {
  if (!available) {
    return `scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1`;
  }

  // Lanczos scaling with full chroma accuracy and aspect ratio protection.
  // Pad centers the content if aspect ratio differs. No extra sharpening is
  // added here: detail is applied once, before scaling, so the upscale cannot
  // silently stack another unsharp pass on top of the user's settings.
  const steps: string[] = [
    `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp`,
  ];
  if (filters.pad) {
    steps.push(`pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`);
  }
  steps.push('setsar=1');

  return steps.join(',');
}

export function buildColorFilters(
  settings: EnhancementSettings,
  analysis: QualityAnalysis,
  filters: Record<string, boolean> = {},
): string[] {
  if (!settings.colorIntensity) return [];
  const g = globalStrength(settings);
  const intensity = clamp((settings.colorIntensity / 100) * g, 0, 1.15);
  const result: string[] = [];

  if (settings.colorCorrection) {
    const { averageLuma, contrast, exposure, contrastLevel, saturationLevel } = analysis.signals;
    const brightness = clamp(((118 - averageLuma) / 255) * 0.15 * intensity, -0.05, 0.05);
    const contrastBase =
      contrastLevel === 'low' ? 0.18 : contrastLevel === 'high' ? 0.06 : 0.15;
    // Punchier than the old 1.12/1.16 ceilings, which made graded footage look
    // flat next to its source. 1.18 contrast + 1.24 saturation still protects
    // skin tones when combined with vibrance instead of raw saturation.
    const contrastTarget = clamp(1 + contrastBase * intensity * (contrast < 40 ? 1.15 : 1), 0.95, 1.18);
    const saturationBase =
      saturationLevel === 'low' ? 0.24 : saturationLevel === 'high' ? 0.08 : 0.2;
    const saturationTarget = clamp(1 + saturationBase * intensity, 0.95, 1.24);
    const gammaTarget = clamp(1 + (exposure === 'low' ? 0.05 : -0.015) * intensity, 0.93, 1.1);

    result.push(
      `eq=brightness=${num(brightness)}:contrast=${num(contrastTarget)}:saturation=${num(saturationTarget)}:gamma=${num(gammaTarget)}`,
    );

    // Dynamic vibrance for intelligent saturation that protects skin tones.
    // The old 0.22 ceiling was invisible on most clips; 0.32 is still subtle
    // enough to avoid neon greens but gives the image real depth.
    const vibranceAmount = clamp(0.34 * intensity, 0, 0.36);
    if (filters.vibrance && vibranceAmount > 0.03) {
      result.push(`vibrance=intensity=${num(vibranceAmount)}`);
    }
  }

  if (settings.whiteBalance) {
    const { chromaU, chromaV } = analysis.signals;
    const red = clamp(((chromaV - 128) / 255) * -0.25 * intensity, -0.04, 0.04);
    const blue = clamp(((chromaU - 128) / 255) * -0.25 * intensity, -0.04, 0.04);
    if (Math.abs(red) > 0.001 || Math.abs(blue) > 0.001) {
      result.push(`colorbalance=rm=${num(red)}:bm=${num(blue)}`);
    }
  }

  if (settings.hdrTone) {
    // Gentle filmic S-curve. The old curve pulled 0.18 down to ~0.14 and pushed
    // 0.82 up to ~0.86, which crushed shadow detail and clipped highlights on
    // already-graded footage.
    const lift = clamp(0.3 * intensity, 0, 0.34);
    const shadowCut = num(0.18 - lift * 0.1);
    const highlightBoost = num(0.82 + lift * 0.13);
    result.push(
      `curves=all='0/0 0.18/${shadowCut} 0.50/0.50 0.82/${highlightBoost} 1/1'`,
    );
  }

  return result;
}

export interface MotionTuning {
  /** Macroblock size used for motion estimation. Smaller = finer motion field. */
  blockSize: number;
  /** Motion search radius in pixels. Wider = survives faster motion. */
  searchRadius: number;
  /** Scene-change threshold; lower detects cuts earlier and avoids morphing. */
  sceneThreshold: number;
  /** Doubles as a rough compute-cost estimate for the UI/ETA. */
  cost: 'light' | 'balanced' | 'heavy';
}

/**
 * Translate the user-facing "Motion smoothness" slider into minterpolate
 * parameters. The slider is a real quality/cost trade-off, not a cosmetic
 * multiplier: block size and search radius directly change how much of the
 * frame's motion the estimator can follow.
 *
 * Indicative cost on a 960×960 / 30 fps clip (3 s, mid-motion segment, one run
 * each — laptop timings vary by ±30%):
 *   mb 16, search 32 → 84 s      mb 8, search 32 → 56 s
 *   mb 8,  search 48 → 110 s     blend mode → 0.9 s (ghosting, fallback only)
 * Motion estimation, not macroblock size, dominates the runtime.
 */
export function motionTuning(smoothness: number): MotionTuning {
  const s = clamp(smoothness, 0, 100) / 100;
  const blockSize = s >= 0.35 ? 8 : 16;
  const searchRadius = Math.round(16 + s * 32); // 16–48 px
  // Higher threshold = scene cuts must be more obvious before interpolation
  // gives up and duplicates a frame. Defaults near FFmpeg's own value of 10.
  const sceneThreshold = clamp(6 + s * 6, 6, 12);
  const cost: MotionTuning['cost'] = s >= 0.72 ? 'heavy' : s >= 0.35 ? 'balanced' : 'light';
  return { blockSize, searchRadius, sceneThreshold, cost };
}

export function buildInterpolationFilter(
  settings: EnhancementSettings,
  metadata: VideoMetadata,
  filters: Record<string, boolean> = {},
): string | null {
  if (settings.fps === 'source') return null;
  const target = Number(settings.fps);
  if (!Number.isFinite(target) || Math.abs(target - metadata.fps) < 0.05) return null;

  if (settings.interpolation && target > metadata.fps) {
    // Motion-compensated interpolation first. `minterpolate` with bidirectional
    // + overlapped block motion estimation creates new frames from motion,
    // whereas `framerate` merely cross-fades neighbours (ghosting).
    if (filters.minterpolate) {
      const { blockSize, searchRadius, sceneThreshold } = motionTuning(settings.motionSmoothness);
      // aobmc + vsbmc remove the block grid that plain obmc leaves behind;
      // scd=fdiff stops the estimator from morphing across hard cuts.
      return [
        `minterpolate=fps=${target}`,
        'mi_mode=mci',
        'mc_mode=aobmc',
        'me_mode=bidir',
        'vsbmc=1',
        'scd=fdiff',
        `scd_threshold=${num(sceneThreshold, 2)}`,
        `mb_size=${blockSize}`,
        `search_param=${searchRadius}`,
      ].join(':');
    }

    // Fallback for builds without minterpolate. Blended frames are softer than
    // true motion interpolation, but this is still better than duplicated ones.
    if (filters.framerate) {
      return `framerate=fps=${target}:interp_start=0:interp_end=255:scene=10`;
    }
  }

  return `fps=${target}`;
}

/** Duplication-only fallback used when motion estimation fails at runtime. */
export function buildFrameDupFilter(settings: EnhancementSettings): string | null {
  if (settings.fps === 'source') return null;
  const target = Number(settings.fps);
  return Number.isFinite(target) ? `fps=${target}` : null;
}

export function buildStabilizationFilter(settings: EnhancementSettings): string {
  const g = globalStrength(settings);
  // FFmpeg 8 rejects search ranges that are not multiples of 16.
  const radius = g >= 1.1 ? 32 : 16;
  return `deshake=rx=${radius}:ry=${radius}:edge=mirror:blocksize=8`;
}
