import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { videosRouter } from './routes/videos.js';
import { jobsRouter } from './routes/jobs.js';
import { getCapabilities } from './ai/registry.js';
import { detectEngine } from './services/ffmpeg.js';
import { ApiError, asyncHandler } from './utils.js';

const app = express();

app.disable('x-powered-by');
const allowedOrigins = config.clientOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length <= 1 ? (allowedOrigins[0] ?? '*') : allowedOrigins,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['Content-Disposition'],
  }),
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', asyncHandler(async (_req, res) => {
  const engine = await detectEngine();
  res.json({
    ok: true,
    engine: engine.available ? 'ready' : 'missing-ffmpeg',
    ffmpeg: engine.version,
    uptimeSeconds: Math.round(process.uptime()),
  });
}));

app.get('/api/capabilities', asyncHandler(async (_req, res) => {
  res.json(await getCapabilities());
}));

app.use('/api/videos', videosRouter);
app.use('/api/jobs', jobsRouter);

app.use('/media/uploads', express.static(config.uploadsDir, { maxAge: '1h', fallthrough: false }));
app.use('/media/outputs', express.static(config.outputsDir, { maxAge: '1h', fallthrough: false }));
app.use('/media/thumbs', express.static(config.thumbsDir, { maxAge: '1h', fallthrough: false }));

app.use('/api', (_req, _res, next) => {
  next(new ApiError(404, 'API endpoint not found.', 'NOT_FOUND'));
});

const clientIndex = path.join(config.clientDist, 'index.html');
if (fs.existsSync(clientIndex)) {
  app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/media')) return next();
    res.sendFile(clientIndex);
  });
}

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (res.headersSent) return;

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: { message: error.message, code: error.code, details: error.details },
    });
    return;
  }

  const maybeMulter = error as { name?: string; code?: string; message?: string };
  if (maybeMulter?.name === 'MulterError') {
    const message =
      maybeMulter.code === 'LIMIT_FILE_SIZE'
        ? `The file exceeds the ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB upload limit.`
        : maybeMulter.code === 'LIMIT_FILE_COUNT'
          ? 'Upload a single video at a time.'
          : maybeMulter.message ?? 'The upload could not be completed.';
    res.status(413).json({ error: { message, code: maybeMulter.code ?? 'UPLOAD_FAILED' } });
    return;
  }

  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({ error: { message: 'Malformed JSON request.', code: 'INVALID_JSON' } });
    return;
  }

  console.error('[lumen] Unhandled error:', error);
  res.status(500).json({
    error: {
      message: 'An unexpected server error occurred. Check the server logs for details.',
      code: 'INTERNAL_ERROR',
    },
  });
});

const server = app.listen(config.port, config.host, async () => {
  // Clean up any stale job directories from previous runs
  try {
    const entries = fs.readdirSync(config.tmpDir);
    for (const entry of entries) {
      fs.rmSync(path.join(config.tmpDir, entry), { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors on startup
  }

  const engine = await detectEngine();
  console.log(`\n  Lumen Studio API  →  http://${config.host}:${config.port}`);
  console.log(`  FFmpeg            →  ${engine.available ? engine.version : 'NOT FOUND'}`);
  console.log(`  Media workspace   →  ${config.dataDir}\n`);
  if (!engine.available) {
    console.warn('  ⚠  FFmpeg is required for uploads and rendering. Set FFMPEG_PATH in .env.\n');
  }
});

function shutdown(signal: string) {
  console.log(`\n[lumen] ${signal} received, closing server.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
