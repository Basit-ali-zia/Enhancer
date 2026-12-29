export type ResolutionTarget = 'source' | '720p' | '1080p' | '2k' | '4k';
export type FpsTarget = 'source' | '30' | '60';
export type OutputFormat = 'mp4' | 'mov' | 'webm';
export type QualityLevel = 'high' | 'balanced' | 'compact';
export type CompressionLevel = 'light' | 'balanced' | 'strong';
export type AudioMode = 'preserve' | 'remove';
export type JobMode = 'preview' | 'export';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'canceled';
export type StageStatus = 'pending' | 'active' | 'complete' | 'skipped' | 'failed';
export type Level = 'low' | 'balanced' | 'high';
export type RiskLevel = 'low' | 'medium' | 'high';

export interface EnhancementSettings {
  resolution: ResolutionTarget;
  fps: FpsTarget;
  model: string;
  strength: number;
  detail: number;
  texture: number;
  sharpening: number;
  denoise: number;
  artifactRemoval: number;
  blurReduction: number;
  faceEnhancement: boolean;
  colorCorrection: boolean;
  whiteBalance: boolean;
  hdrTone: boolean;
  colorIntensity: number;
  interpolation: boolean;
  motionSmoothness: number;
  stabilization: boolean;
  format: OutputFormat;
  quality: QualityLevel;
  compression: CompressionLevel;
  audioMode: AudioMode;
}

export interface VideoMetadata {
  width: number;
  height: number;
  codedWidth: number;
  codedHeight: number;
  fps: number;
  duration: number;
  size: number;
  codec: string;
  bitrate: number;
  pixFmt: string;
  hasAudio: boolean;
  audioCodec: string | null;
  rotation: number;
  container: string;
}

export interface QualityAnalysis {
  method: 'heuristic';
  summary: string;
  notes: string[];
  sampledFrames: number;
  signals: {
    bitsPerPixel: number;
    averageLuma: number;
    contrast: number;
    saturation: number;
    chromaU: number;
    chromaV: number;
    exposure: Level;
    contrastLevel: Level;
    saturationLevel: Level;
    compressionRisk: RiskLevel;
    noiseRisk: RiskLevel;
    fpsClass: 'cinematic' | 'standard' | 'high';
  };
  recommended: EnhancementSettings;
}

export interface PublicVideo {
  id: string;
  fileName: string;
  metadata: VideoMetadata;
  analysis: QualityAnalysis;
  createdAt: string;
  url: string;
  thumbnailUrl: string | null;
}

export interface StageState {
  key: string;
  label: string;
  status: StageStatus;
  detail?: string;
  progress: number;
  weight: number;
}

export interface JobOutput {
  url: string;
  beforeUrl: string;
  thumbnailUrl: string | null;
  fileName: string;
  format: OutputFormat;
  metadata: VideoMetadata;
  previewStart: number;
  previewDuration: number;
  processingMs: number;
  summary: string[];
}

export interface Job {
  id: string;
  videoId: string;
  mode: JobMode;
  status: JobStatus;
  progress: number;
  stages: StageState[];
  settings: EnhancementSettings;
  output?: JobOutput;
  error?: { message: string; code?: string };
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  etaSeconds?: number | null;
}

export interface ModelStatus {
  id: string;
  label: string;
  kind: 'super-resolution' | 'denoising' | 'face-restoration' | 'frame-interpolation' | 'stabilization';
  available: boolean;
  reason: string;
  builtInFallback?: string;
}

export interface Capabilities {
  engine: 'builtin';
  ffmpeg: {
    available: boolean;
    version: string | null;
    path: string;
    filters: Record<string, boolean>;
  };
  stabilizationEngine: 'vidstab' | 'deshake' | null;
  models: ModelStatus[];
  limits: {
    maxUploadMb: number;
    previewSeconds: number;
    maxConcurrentJobs: number;
  };
  notes: string[];
}

export interface CompareState {
  beforeUrl: string;
  afterUrl: string;
  label: string;
  mode: JobMode;
  fileName: string;
  format: OutputFormat;
  metadata: VideoMetadata;
  previewStart: number;
  previewDuration: number;
}

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
}

export type UploadPhase = 'idle' | 'uploading' | 'analyzing' | 'ready' | 'error';

export interface UploadState {
  phase: UploadPhase;
  progress: number;
  fileName: string | null;
  error: string | null;
}
