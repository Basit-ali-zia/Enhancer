import { create } from 'zustand';
import type {
  Capabilities,
  CompareState,
  EnhancementSettings,
  Job,
  JobMode,
  PublicVideo,
  Toast,
  ToastKind,
  UploadState,
} from '../types';
import {
  ApiClientError,
  cancelJob as apiCancelJob,
  createJob as apiCreateJob,
  deleteVideo as apiDeleteVideo,
  getCapabilities,
  getJob,
  subscribeToJob,
  uploadVideo,
} from '../lib/api';
import { defaultSettings } from '../lib/settings';

interface StudioState {
  capabilities: Capabilities | null;
  booting: boolean;
  bootError: string | null;
  video: PublicVideo | null;
  upload: UploadState;
  settings: EnhancementSettings;
  activeJob: Job | null;
  activeMode: JobMode | null;
  previewJob: Job | null;
  exportJob: Job | null;
  compare: CompareState | null;
  toasts: Toast[];

  init: () => Promise<void>;
  uploadFile: (file: File) => Promise<void>;
  removeVideo: () => Promise<void>;
  updateSettings: (patch: Partial<EnhancementSettings>) => void;
  applyRecommended: () => void;
  startJob: (mode: JobMode) => Promise<void>;
  cancelActiveJob: () => Promise<void>;
  setCompareToExport: () => void;
  clearCompare: () => void;
  dismissToast: (id: string) => void;
  pushToast: (kind: ToastKind, title: string, message?: string) => void;
}

const initialUpload: UploadState = {
  phase: 'idle',
  progress: 0,
  fileName: null,
  error: null,
};

let closeStream: (() => void) | null = null;
let pollTimer: number | null = null;
let visibilityCleanup: (() => void) | null = null;
let initPromise: Promise<void> | null = null;

function isTerminal(status: Job['status']): boolean {
  return status === 'completed' || status === 'failed' || status === 'canceled';
}

function stopWatching() {
  closeStream?.();
  closeStream = null;
  visibilityCleanup?.();
  visibilityCleanup = null;
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function friendlyError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export const useStudio = create<StudioState>((set, get) => {
  const handleJob = (job: Job, mode: JobMode) => {
    const previous = get().activeJob;
    set({ activeJob: job });
    if (!isTerminal(job.status)) return;
    stopWatching();

    if (previous?.id === job.id && isTerminal(previous.status)) return;

    if (job.status === 'completed' && job.output) {
      const compare: CompareState = {
        beforeUrl: job.output.beforeUrl,
        afterUrl: job.output.url,
        label: mode === 'preview' ? 'Preview render' : 'Full export',
        mode,
        fileName: job.output.fileName,
        format: job.output.format,
        metadata: job.output.metadata,
        previewStart: job.output.previewStart,
        previewDuration: job.output.previewDuration,
      };
      if (mode === 'preview') {
        set({ previewJob: job, compare });
        get().pushToast(
          'success',
          'Preview ready',
          'Drag the divider to compare. Adjust settings and render again, or export the full clip.',
        );
      } else {
        set({ exportJob: job, compare });
        get().pushToast(
          'success',
          'Export complete',
          `${job.output.metadata.width}×${job.output.metadata.height} · ${job.output.fileName}`,
        );
      }
      return;
    }

    if (job.status === 'failed') {
      get().pushToast('error', 'Render failed', job.error?.message ?? 'The processing pipeline failed.');
    } else if (job.status === 'canceled') {
      get().pushToast('info', 'Render canceled', 'No output file was produced.');
    }
  };

  const watchJob = (job: Job, mode: JobMode) => {
    stopWatching();
    const syncNow = async () => {
      try {
        const next = await getJob(job.id);
        handleJob(next, mode);
      } catch {
        // Keep polling; transient mobile network hiccups recover on next tick.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    document.addEventListener('visibilitychange', onVisible);
    visibilityCleanup = () => document.removeEventListener('visibilitychange', onVisible);

    closeStream = subscribeToJob(
      job.id,
      (next) => handleJob(next, mode),
      () => {
        if (pollTimer !== null) return;
        void syncNow();
        pollTimer = window.setInterval(() => void syncNow(), 2500);
      },
    );
  };

  return {
    capabilities: null,
    booting: true,
    bootError: null,
    video: null,
    upload: initialUpload,
    settings: { ...defaultSettings },
    activeJob: null,
    activeMode: null,
    previewJob: null,
    exportJob: null,
    compare: null,
    toasts: [],

    init: async () => {
      if (get().capabilities && !get().bootError) return;
      if (initPromise) return initPromise;
      set({ booting: true, bootError: null });
      initPromise = (async () => {
        try {
          const capabilities = await getCapabilities();
          set({ capabilities, bootError: null });
          if (!capabilities.ffmpeg.available) {
            get().pushToast(
              'error',
              'FFmpeg not detected',
              'Install FFmpeg on the server or set FFMPEG_PATH, then restart.',
            );
          }
        } catch (error) {
          const message = friendlyError(error);
          set({ bootError: message });
          get().pushToast('error', 'Engine offline', message);
        } finally {
          set({ booting: false });
          initPromise = null;
        }
      })();
      return initPromise;
    },

    pushToast: (kind, title, message) => {
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const toast: Toast = { id, kind, title, message };
      set((state) => ({ toasts: [...state.toasts.slice(-3), toast] }));
      window.setTimeout(
        () => get().dismissToast(id),
        kind === 'error' ? 7500 : kind === 'success' ? 4800 : 4000,
      );
    },

    dismissToast: (id) => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    },

    uploadFile: async (file) => {
      const { capabilities } = get();
      if (!capabilities) {
        get().pushToast('error', 'Engine offline', 'The API must be reachable before uploading.');
        return;
      }
      if (!capabilities.ffmpeg.available) {
        get().pushToast('error', 'FFmpeg unavailable', capabilities.ffmpeg.path);
        return;
      }
      const maxBytes = capabilities.limits.maxUploadMb * 1024 * 1024;
      if (file.size > maxBytes) {
        get().pushToast(
          'error',
          'File is too large',
          `The configured limit is ${capabilities.limits.maxUploadMb} MB.`,
        );
        return;
      }
      if (!/\.(mp4|mov|avi|webm)$/i.test(file.name)) {
        get().pushToast('error', 'Unsupported format', 'Upload MP4, MOV, AVI or WebM.');
        return;
      }

      // Do not delete the current source here. The server swaps the workspace
      // only after the new upload passes probing, so a failed import leaves the
      // existing clip and renders intact.
      set({
        upload: { phase: 'uploading', progress: 0, fileName: file.name, error: null },
      });

      try {
        const video = await uploadVideo(
          file,
          (fraction) =>
            set((state) => ({
              upload: { ...state.upload, phase: 'uploading', progress: fraction },
            })),
          () =>
            set((state) => ({
              upload: { ...state.upload, phase: 'analyzing', progress: 1 },
            })),
        );
        stopWatching();
        set({
          video,
          settings: { ...video.analysis.recommended },
          upload: { phase: 'ready', progress: 1, fileName: file.name, error: null },
          previewJob: null,
          exportJob: null,
          compare: null,
          activeJob: null,
          activeMode: null,
        });
        get().pushToast(
          'success',
          'Source analyzed',
          video.analysis.summary,
        );
      } catch (error) {
        const message = friendlyError(error);
        set((state) => ({
          upload: { phase: 'error', progress: 0, fileName: file.name, error: message },
        }));
        get().pushToast('error', 'Upload failed', message);
      }
    },

    removeVideo: async () => {
      const { video } = get();
      stopWatching();
      set({
        video: null,
        upload: initialUpload,
        settings: { ...defaultSettings },
        activeJob: null,
        activeMode: null,
        previewJob: null,
        exportJob: null,
        compare: null,
      });
      if (!video) return;
      try {
        await apiDeleteVideo(video.id);
      } catch {
        get().pushToast('info', 'Source cleared', 'The local file could not be removed from disk.');
      }
    },

    updateSettings: (patch) => {
      const { capabilities, settings, pushToast, video } = get();
      if (patch.faceEnhancement) {
        const face = capabilities?.models.find((model) => model.kind === 'face-restoration');
        if (!face?.available) {
          pushToast(
            'info',
            'Face model unavailable',
            face?.reason ?? 'Install an identity-preserving face adapter to enable this stage.',
          );
          return;
        }
      }
      if (patch.stabilization && !capabilities?.stabilizationEngine) {
        pushToast('info', 'Stabilization unavailable', 'This FFmpeg build has no stabilization filter.');
        return;
      }
      const sourceFps = video?.metadata.fps ?? 0;
      const canInterpolate = Boolean(
        capabilities?.ffmpeg.filters.minterpolate || capabilities?.ffmpeg.filters.framerate,
      );
      if (patch.interpolation && !canInterpolate) {
        pushToast('info', 'Interpolation unavailable', 'This FFmpeg build has no interpolation filter.');
        return;
      }

      // Picking 60 fps without interpolation only duplicates frames, which looks
      // like judder rather than smoothness. Enable it automatically when the
      // source can actually benefit, and drop it when the target is no higher
      // than the source.
      const nextPatch: Partial<EnhancementSettings> = { ...patch };
      if (patch.fps !== undefined && patch.interpolation === undefined) {
        if (patch.fps === '60' && sourceFps > 0 && sourceFps >= 59.5) {
          pushToast('info', 'Already 60 fps', 'This clip is already 60 fps — no interpolation needed.');
          nextPatch.fps = 'source';
          nextPatch.interpolation = false;
        } else if (patch.fps === '60') {
          nextPatch.interpolation = canInterpolate;
        } else {
          nextPatch.interpolation = false;
        }
      }

      if (nextPatch.interpolation && (nextPatch.fps ?? settings.fps) === 'source') {
        if (sourceFps >= 59.5) {
          pushToast('info', 'Already 60 fps', 'This clip is already 60 fps — no interpolation needed.');
          set({ settings: { ...settings, ...nextPatch, fps: 'source', interpolation: false } });
          return;
        }
        set({ settings: { ...settings, ...nextPatch, fps: '60' } });
        return;
      }
      set({ settings: { ...settings, ...nextPatch } });
    },

    applyRecommended: () => {
      const { video, pushToast } = get();
      if (!video) return;
      // Merge over defaults so an analysis stored by an older build cannot
      // leave a newly added setting undefined.
      set({ settings: { ...defaultSettings, ...video.analysis.recommended } });
      pushToast(
        'success',
        'Recommended settings applied',
        `Balanced for ${video.metadata.width}×${video.metadata.height} · ${video.analysis.summary}`,
      );
    },

    startJob: async (mode) => {
      const { video, settings, capabilities, activeJob, pushToast } = get();
      if (!video) {
        pushToast('info', 'No source', 'Upload a video before rendering.');
        return;
      }
      if (!capabilities?.ffmpeg.available) {
        pushToast('error', 'Engine unavailable', 'FFmpeg must be available before rendering.');
        return;
      }
      if (activeJob && (activeJob.status === 'running' || activeJob.status === 'queued')) {
        pushToast('info', 'Render in progress', 'Wait for the current job or cancel it first.');
        return;
      }
      if (settings.faceEnhancement) {
        pushToast('error', 'Face model unavailable', 'Disable face restoration before rendering.');
        return;
      }
      try {
        const job = await apiCreateJob(video.id, mode, settings);
        set({ activeJob: job, activeMode: mode });
        watchJob(job, mode);
      } catch (error) {
        pushToast(
          'error',
          mode === 'preview' ? 'Preview could not start' : 'Export could not start',
          friendlyError(error),
        );
      }
    },

    cancelActiveJob: async () => {
      const { activeJob, pushToast } = get();
      if (!activeJob) return;
      if (activeJob.status !== 'running' && activeJob.status !== 'queued') return;
      try {
        await apiCancelJob(activeJob.id);
        get().pushToast('info', 'Canceling render', 'FFmpeg is being stopped cleanly.');
      } catch (error) {
        pushToast('error', 'Cancel failed', friendlyError(error));
      }
    },

    setCompareToExport: () => {
      const job = get().exportJob;
      if (!job?.output) return;
      set({
        compare: {
          beforeUrl: job.output.beforeUrl,
          afterUrl: job.output.url,
          label: 'Full export',
          mode: 'export',
          fileName: job.output.fileName,
          format: job.output.format,
          metadata: job.output.metadata,
          previewStart: job.output.previewStart,
          previewDuration: job.output.previewDuration,
        },
      });
    },

    clearCompare: () => set({ compare: null }),
  };
});
