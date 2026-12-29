import type { Capabilities, EnhancementSettings, PublicVideo, Job, JobMode } from '../types';

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (!API_BASE || /^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

function normalizeVideo(video: PublicVideo): PublicVideo {
  return {
    ...video,
    url: resolveApiUrl(video.url),
    thumbnailUrl: video.thumbnailUrl ? resolveApiUrl(video.thumbnailUrl) : null,
  };
}

function normalizeJob(job: Job): Job {
  if (!job.output) return job;
  return {
    ...job,
    output: {
      ...job.output,
      url: resolveApiUrl(job.output.url),
      beforeUrl: resolveApiUrl(job.output.beforeUrl),
      thumbnailUrl: job.output.thumbnailUrl ? resolveApiUrl(job.output.thumbnailUrl) : null,
    },
  };
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status = 0, code = 'REQUEST_FAILED', details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(resolveApiUrl(path), {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiClientError(
      'The Lumen API is unreachable. Make sure the server is running on port 8787.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    let code = 'REQUEST_FAILED';
    let details: unknown;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string; code?: string; details?: unknown };
      };
      if (payload.error?.message) message = payload.error.message;
      if (payload.error?.code) code = payload.error.code;
      details = payload.error?.details;
    } catch {
      // Keep the generic message when the response is not JSON.
    }
    throw new ApiClientError(message, response.status, code, details);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function getCapabilities(): Promise<Capabilities> {
  return request<Capabilities>('/api/capabilities');
}

export function uploadVideo(
  file: File,
  onProgress: (fraction: number) => void,
  onAnalyzing: () => void,
): Promise<PublicVideo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl('/api/videos'));
    xhr.responseType = 'json';
    xhr.timeout = 0;

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const fraction = event.loaded / event.total;
      onProgress(fraction);
      if (fraction >= 0.999) onAnalyzing();
    };
    xhr.upload.onload = () => onAnalyzing();

    xhr.onload = () => {
      const payload = xhr.response as
        | { video?: PublicVideo; error?: { message?: string; code?: string } }
        | null;
      if (xhr.status >= 200 && xhr.status < 300 && payload?.video) {
        resolve(normalizeVideo(payload.video));
        return;
      }
      reject(
        new ApiClientError(
          payload?.error?.message ?? `Upload failed (${xhr.status}).`,
          xhr.status,
          payload?.error?.code ?? 'UPLOAD_FAILED',
        ),
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiClientError(
          'The upload connection failed. Check that the server is running and try again.',
          0,
          'NETWORK_ERROR',
        ),
      );
    };
    xhr.onabort = () => reject(new ApiClientError('Upload canceled.', 0, 'ABORTED'));
    xhr.ontimeout = () => reject(new ApiClientError('The upload timed out.', 0, 'TIMEOUT'));

    const data = new FormData();
    data.append('video', file);
    xhr.send(data);
  });
}

export async function deleteVideo(id: string): Promise<void> {
  await request<void>(`/api/videos/${id}`, { method: 'DELETE' });
}

export async function createJob(
  videoId: string,
  mode: JobMode,
  settings: EnhancementSettings,
): Promise<Job> {
  const payload = await request<{ job: Job }>('/api/jobs', {
    method: 'POST',
    body: JSON.stringify({ videoId, mode, settings }),
  });
  return normalizeJob(payload.job);
}

export async function getJob(id: string): Promise<Job> {
  const payload = await request<{ job: Job }>(`/api/jobs/${id}`);
  return normalizeJob(payload.job);
}

export async function cancelJob(id: string): Promise<Job> {
  const payload = await request<{ job: Job }>(`/api/jobs/${id}/cancel`, { method: 'POST' });
  return normalizeJob(payload.job);
}

export function subscribeToJob(
  id: string,
  onJob: (job: Job) => void,
  onConnectionError?: () => void,
): () => void {
  const source = new EventSource(resolveApiUrl(`/api/jobs/${id}/events`));
  source.addEventListener('job', (event) => {
    try {
      onJob(normalizeJob(JSON.parse((event as MessageEvent<string>).data) as Job));
    } catch {
      // Ignore malformed events; the next event or a poll will recover.
    }
  });
  source.onerror = () => onConnectionError?.();
  return () => source.close();
}

export function downloadUrl(jobId: string): string {
  return resolveApiUrl(`/api/jobs/${jobId}/download`);
}
