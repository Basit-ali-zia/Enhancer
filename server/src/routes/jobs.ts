import fs from 'node:fs';
import { Router } from 'express';
import { jobRequestSchema } from '../pipeline/settings.js';
import { videoStore } from '../services/store.js';
import {
  cancelJob,
  createJob,
  getJobOrThrow,
  subscribeToJob,
} from '../services/jobs.js';
import { mediaPathFromUrl } from '../config.js';
import { ApiError, asyncHandler } from '../utils.js';

export const jobsRouter = Router();

jobsRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = jobRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, 'Invalid enhancement settings.', 'INVALID_SETTINGS', parsed.error.flatten());
  }
  const video = videoStore.get(parsed.data.videoId);
  if (!video) throw new ApiError(404, 'Upload a video before starting a render.', 'VIDEO_NOT_FOUND');

  const job = await createJob(video, parsed.data.mode, parsed.data.settings);
  res.status(202).json({ job });
}));

jobsRouter.get('/:id', (req, res) => {
  res.json({ job: getJobOrThrow(req.params.id) });
});

jobsRouter.post('/:id/cancel', asyncHandler(async (req, res) => {
  const job = await cancelJob(req.params.id);
  res.json({ job });
}));

jobsRouter.get('/:id/download', (req, res) => {
  const job = getJobOrThrow(req.params.id);
  if (!job.output) throw new ApiError(409, 'This job has no completed output yet.', 'OUTPUT_NOT_READY');
  const filePath = mediaPathFromUrl(job.output.url);
  if (!filePath || !fs.existsSync(filePath)) {
    throw new ApiError(404, 'The rendered file is no longer available.', 'OUTPUT_MISSING');
  }
  res.download(filePath, job.output.fileName);
});

jobsRouter.get('/:id/events', (req, res) => {
  const job = getJobOrThrow(req.params.id);
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (payload: unknown) => {
    res.write(`event: job\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  // Subscribe before the first snapshot: a job can finish between the route
  // lookup and the subscription, and that terminal event would otherwise be lost.
  const unsubscribe = subscribeToJob(job.id, (next) => send(next));
  send(getJobOrThrow(job.id));
  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 15_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});
