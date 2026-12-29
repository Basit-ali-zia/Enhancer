import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { allowedExtensions, config } from '../config.js';
import { analyzeVideo, recommendFor } from '../services/analysis.js';
import { createThumbnail, probeVideo } from '../services/ffmpeg.js';
import { cleanupAllJobs, cleanupJobsForVideo } from '../services/jobs.js';
import { videoStore } from '../services/store.js';
import { publicVideo, ApiError, asyncHandler } from '../utils.js';
import type { VideoRecord } from '../types.js';

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, config.uploadsDir),
  filename: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    callback(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: config.maxUploadBytes,
    files: 1,
    fields: 8,
  },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.has(ext)) {
      callback(
        new ApiError(
          415,
          'Unsupported format. Upload MP4, MOV, AVI or WebM.',
          'UNSUPPORTED_FORMAT',
        ),
      );
      return;
    }
    callback(null, true);
  },
});

const uploadSingle = upload.single('video') as unknown as RequestHandler;

export const videosRouter = Router();

// Recommendations are derived from stored signals, so re-score them on the way
// out. Libraries written by an older build keep their video and analysis but
// stop offering obsolete aggressive defaults.
function serialize(video: VideoRecord) {
  return publicVideo({
    ...video,
    analysis: {
      ...video.analysis,
      recommended: recommendFor(video.metadata, video.analysis.signals),
    },
  });
}

videosRouter.get('/', (_req, res) => {
  res.json({ videos: videoStore.list().map(serialize) });
});

videosRouter.get('/:id', (req, res) => {
  const video = videoStore.get(req.params.id);
  if (!video) throw new ApiError(404, 'Video not found.', 'VIDEO_NOT_FOUND');
  res.json({ video: serialize(video) });
});

videosRouter.post('/', uploadSingle, asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No video file was provided.', 'NO_FILE');

  const storedName = req.file.filename;
  const id = path.basename(storedName, path.extname(storedName));
  const filePath = path.join(config.uploadsDir, storedName);
  const thumbnailName = `${id}.jpg`;
  const thumbnailPath = path.join(config.thumbsDir, thumbnailName);

  try {
    // 1. Probe, analyze and thumbnail the new file *before* touching the
    // existing workspace. A corrupt upload must not wipe the current source
    // and its renders.
    const metadata = await probeVideo(filePath);
    const analysis = await analyzeVideo(filePath, metadata);
    await createThumbnail(filePath, thumbnailPath, Math.min(Math.max(metadata.duration * 0.08, 0.2), 8));

    let hasThumbnail = true;
    try {
      await fs.access(thumbnailPath);
    } catch {
      hasThumbnail = false;
    }

    // 2. The new source is valid — now swap out the old workspace.
    await cleanupAllJobs();
    await videoStore.clearAllPrevious(id);

    // 3. Purge stale outputs and temp directories from previous renders.
    try {
      const outputFiles = await fs.readdir(config.outputsDir);
      for (const file of outputFiles) {
        await fs.unlink(path.join(config.outputsDir, file)).catch(() => undefined);
      }
      const tmpDirs = await fs.readdir(config.tmpDir);
      for (const dir of tmpDirs) {
        await fs.rm(path.join(config.tmpDir, dir), { recursive: true, force: true }).catch(() => undefined);
      }
      // Job thumbnails are named by job id, so they are orphaned as soon as
      // their outputs are gone. The freshly created source thumbnail must stay.
      const thumbFiles = await fs.readdir(config.thumbsDir);
      for (const file of thumbFiles) {
        if (file === thumbnailName) continue;
        await fs.unlink(path.join(config.thumbsDir, file)).catch(() => undefined);
      }
    } catch {
      // Ignore directory clean errors
    }

    const video: VideoRecord = {
      id,
      fileName: path.basename(req.file.originalname).slice(0, 200) || `video${path.extname(storedName)}`,
      storedName,
      thumbnailName: hasThumbnail ? thumbnailName : null,
      metadata,
      analysis,
      createdAt: new Date().toISOString(),
    };

    videoStore.add(video);
    res.status(201).json({ video: serialize(video) });
  } catch (error) {
    await fs.unlink(filePath).catch(() => undefined);
    await fs.unlink(thumbnailPath).catch(() => undefined);
    throw error;
  }
}));

videosRouter.delete('/:id', asyncHandler(async (req, res) => {
  const video = videoStore.get(req.params.id);
  await cleanupJobsForVideo(req.params.id);
  if (video) {
    videoStore.remove(video.id);
  }

  // Renders are named by job id, not video id, and job records do not survive a
  // restart. Once the last source is gone there is nothing those files can be
  // attached to, so clear the workspace instead of leaking them on disk.
  if (videoStore.list().length === 0) {
    try {
      const outputFiles = await fs.readdir(config.outputsDir);
      for (const file of outputFiles) {
        await fs.unlink(path.join(config.outputsDir, file)).catch(() => undefined);
      }
      const tmpDirs = await fs.readdir(config.tmpDir);
      for (const dir of tmpDirs) {
        await fs.rm(path.join(config.tmpDir, dir), { recursive: true, force: true }).catch(() => undefined);
      }
      // Orphaned render thumbnails (named by job id, not video id) go too.
      const thumbFiles = await fs.readdir(config.thumbsDir);
      for (const file of thumbFiles) {
        await fs.unlink(path.join(config.thumbsDir, file)).catch(() => undefined);
      }
    } catch {
      // Ignore
    }
  }
  res.status(204).end();
}));

videosRouter.delete('/', asyncHandler(async (_req, res) => {
  await cleanupAllJobs();
  await videoStore.clearAll();
  try {
    const outputFiles = await fs.readdir(config.outputsDir);
    for (const file of outputFiles) {
      await fs.unlink(path.join(config.outputsDir, file)).catch(() => undefined);
    }
    const tmpDirs = await fs.readdir(config.tmpDir);
    for (const dir of tmpDirs) {
      await fs.rm(path.join(config.tmpDir, dir), { recursive: true, force: true }).catch(() => undefined);
    }
  } catch {
    // Ignore
  }
  res.status(204).end();
}));

export const uploadMiddleware = upload;
