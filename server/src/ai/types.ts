/**
 * Adapter interface for production AI models.
 *
 * No neural adapter ships with this repository. The pipeline exposes stable
 * stage seams so an adapter can be dropped in without touching the API or UI.
 * Register an adapter in `getModelStatuses()` and consume it in the pipeline
 * stage runner. Keep adapters frame-batched and temporally aware: processing
 * one frame at a time produces flicker and identity drift.
 */
export type ModelKind =
  | 'super-resolution'
  | 'denoising'
  | 'face-restoration'
  | 'frame-interpolation'
  | 'stabilization';

export interface AiAdapterContext {
  inputFile: string;
  outputFile: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

export interface AiModelAdapter {
  id: string;
  label: string;
  kind: ModelKind;
  /** Return true only when weights and runtime are genuinely present. */
  isAvailable: () => Promise<boolean>;
  unavailableReason: string;
  run: (context: AiAdapterContext) => Promise<void>;
}
