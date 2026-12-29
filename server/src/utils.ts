import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { PublicVideo, VideoRecord } from './types.js';

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'REQUEST_FAILED', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function publicVideo(video: VideoRecord): PublicVideo {
  return {
    id: video.id,
    fileName: video.fileName,
    metadata: video.metadata,
    analysis: video.analysis,
    createdAt: video.createdAt,
    url: `/media/uploads/${video.storedName}`,
    thumbnailUrl: video.thumbnailName ? `/media/thumbs/${video.thumbnailName}` : null,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** exp).toFixed(exp > 1 ? 1 : 0)} ${units[exp]}`;
}
