import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Load the repository-level .env first, then an optional server-level override.
dotenv.config({ path: path.join(root, '.env') });
dotenv.config({ path: path.join(root, 'server', '.env'), override: true });

const dataDir = path.resolve(root, process.env.DATA_DIR ?? path.join('server', 'data'));

export const config = {
  root,
  clientDist: path.join(root, 'client', 'dist'),
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '127.0.0.1',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  dataDir,
  uploadsDir: path.join(dataDir, 'uploads'),
  outputsDir: path.join(dataDir, 'outputs'),
  thumbsDir: path.join(dataDir, 'thumbs'),
  tmpDir: path.join(dataDir, 'tmp'),
  maxUploadBytes: Math.max(1, Number(process.env.MAX_UPLOAD_MB ?? 2048)) * 1024 * 1024,
  previewSeconds: Math.min(30, Math.max(2, Number(process.env.PREVIEW_SECONDS ?? 6))),
  maxConcurrentJobs: Math.min(4, Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS ?? 1))),
  ffmpegPath: process.env.FFMPEG_PATH ?? 'ffmpeg',
  ffprobePath: process.env.FFPROBE_PATH ?? 'ffprobe',
} as const;

export const allowedExtensions = new Set(['.mp4', '.mov', '.avi', '.webm']);

for (const dir of [config.dataDir, config.uploadsDir, config.outputsDir, config.thumbsDir, config.tmpDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

export function mediaPathFromUrl(urlPath: string): string | null {
  if (!urlPath.startsWith('/media/')) return null;
  const relative = urlPath.slice('/media/'.length);
  const resolved = path.resolve(config.dataDir, relative);
  if (!resolved.startsWith(config.dataDir + path.sep)) return null;
  return resolved;
}
