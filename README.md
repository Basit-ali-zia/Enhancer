# Lumen

Lumen is a local-first video enhancement studio. It runs a real, staged FFmpeg
pipeline on your machine, renders a short preview you can compare against the
original, and exports the full clip with the original audio preserved.

There are no simulated results. Every stage listed in the UI maps to an FFmpeg
filter that actually runs. Neural features (super resolution, face restoration,
learned denoise/interpolation) are **not bundled** and are reported as
unavailable until a genuine adapter and model weights are installed.

---

## Requirements

- **Node.js ≥ 20.19** (built and tested with Node 22 / npm 10)
- **FFmpeg 6+ and FFprobe** on `PATH`, or configured through
  `FFMPEG_PATH` / `FFPROBE_PATH`. Tested with FFmpeg 8.1.2.
- Optional but recommended filters: `hqdn3d`, `deband`, `deblock`, `cas`,
  `unsharp`, `scale`, `eq`, `vibrance`, `curves`, `colorbalance`,
  `minterpolate`, `deshake`. `vid.stab` is used automatically when present;
  otherwise Lumen falls back to `deshake`.
- macOS, Linux, or Windows. No GPU is required.

Check what your build supports:

```bash
ffmpeg -hide_banner -filters | grep -E 'hqdn3d|deband|deblock|cas|minterpolate|deshake'
```

The UI reads the same capability probe at `/api/capabilities` and locks any
stage your build cannot run.

---

## Setup

```bash
npm install
cp .env.example .env        # optional; defaults work out of the box
npm run dev
```

- Web app: <http://localhost:5173>
- API: <http://127.0.0.1:8787>

Vite proxies `/api` and `/media` to the API during development.

### Production build

```bash
npm run build
npm start
```

`npm run build` compiles the client and server; `npm start` serves the built
client from the API at <http://127.0.0.1:8787>.

### Useful scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | API + Vite dev server with hot reload |
| `npm run build` | Build client and server |
| `npm start` | Serve the production build |
| `npm run typecheck` | TypeScript checks for both workspaces |
| `npm run clean` | Remove build output |

---

## Environment variables

All are optional. See `.env.example` for the annotated list.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8787` | API port |
| `HOST` | `127.0.0.1` | Bind address |
| `DATA_DIR` | `./server/data` | Uploads, renders, thumbnails, temp files |
| `MAX_UPLOAD_MB` | `2048` | Upload size limit |
| `PREVIEW_SECONDS` | `6` | Preview render length |
| `MAX_CONCURRENT_JOBS` | `1` | Parallel enhancement jobs |
| `FFMPEG_PATH` | `ffmpeg` | FFmpeg binary |
| `FFPROBE_PATH` | `ffprobe` | FFprobe binary |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed dev origin |
| `AI_*_MODEL_PATH` | empty | Model paths for optional adapters |

---

## How it works

```
upload ──▶ probe + quality analysis ──▶ settings
                                          │
        ┌─────────────────────────────────┘
        ▼
   preview (≈6 s, 3 s with interpolation)  export (full duration)
        │                                     │
        └───────── staged FFmpeg pipeline ────┘
   analysis → stabilize → restore/detail/color (one pass)
   → interpolation → upscale → final encode + audio mux
```

- **Preview** trims a matched section (starting at ~15% of the clip, capped at
  30 s) from both the original and the enhanced render so the comparison is
  synchronized. When motion interpolation is on, the preview window is capped
  at 3 s because motion estimation is the slowest stage by a wide margin.
- Each enhancement stage writes an intermediate MP4 with `libx264`, CRF 8,
  `-pix_fmt yuv420p`, and no audio. Intermediate files are deleted as the
  pipeline advances.
- The final pass re-encodes at your chosen quality/compression and muxes the
  original audio stream with `-shortest`. `-map_metadata -1` strips stale
  container metadata; rotation is normalized by FFmpeg.
- Only one render runs per job at a time. Jobs are queued and expose live SSE
  progress plus an ETA.
- Temp files live under `DATA_DIR/tmp/<jobId>` and are removed in `finally`,
  including on cancel or failure.

### Stages and filters

| Stage | Trigger | Implementation |
| --- | --- | --- |
| Source analysis | Upload | `ffprobe` metadata + sampled luminance/chroma heuristics |
| Denoise | `denoise > 0.5` | `hqdn3d` (spatial + temporal, conservative caps) |
| Artifact removal | `artifactRemoval > 0.5` | `deband` (always), `deblock` (stronger settings) |
| Detail recovery | detail/texture/sharpening/blur > 0.5 | edge-aware `cas` + low-amount `unsharp` |
| Face restoration | never, unless adapter installed | intentionally skipped and labeled unavailable |
| Upscale | target ≠ source | Lanczos with `accurate_rnd`/`full_chroma_int`, followed by a delivery-resolution CAS + unsharp pass so the upscale does not soften the restored detail |
| Color & tone | color toggles + intensity | `eq`, `vibrance`, `colorbalance` (midtone), `curves` (HDR-style lift) |
| Stabilization | enabled | two-pass `vid.stab` when available, else `deshake` |
| Interpolation | target fps > source | `minterpolate` MCI with bidirectional aoBMC + vsBMC and scene detection; the **Motion smoothness** slider maps to block size (8/16 px) and search radius (16–48 px); `framerate` blend then frame duplication are runtime fallbacks |
| Final encode | always | H.264 (MP4/MOV) or VP9/Opus (WebM), audio mux |

Color strengths, sharpening, and denoise are deliberately bounded. The goal is
a natural result: no halos, no plastic skin, no clipped highlights, no
oversaturation.

### Quality and safety choices

- Default recommended settings come from measured signals, not a neural score.
- `-fps_mode passthrough` is used on intermediate passes so frame timing is not
  duplicated or dropped unexpectedly.
- The source video is never modified or deleted by a render.
- Corrupt or unsupported uploads fail at probe time with a clear 422 error.
- Cancellation kills the active FFmpeg child process and removes partial output.
- Output metadata (resolution, fps, duration, audio state) is re-probed after
  encoding and shown with the download.

---

## API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Process health |
| `GET` | `/api/capabilities` | FFmpeg filters, stabilization engine, model availability, limits |
| `POST` | `/api/videos` | Multipart upload (`file`); probes, analyzes, creates thumbnail |
| `GET` | `/api/videos/:id` | Video record + analysis + recommendations |
| `POST` | `/api/jobs` | `{ videoId, mode: "preview" \| "export", settings }` |
| `GET` | `/api/jobs/:id` | Job snapshot |
| `GET` | `/api/jobs/:id/events` | Server-sent progress events |
| `POST` | `/api/jobs/:id/cancel` | Cancel queued or running job |
| `GET` | `/api/jobs/:id/download` | Download completed output |
| `GET` | `/media/...` | Static uploads, renders, thumbnails |

Settings are validated with Zod. Requests for unavailable neural models or
face restoration are rejected with `422 MODEL_UNAVAILABLE` rather than silently
falling back.

---

## Integrating production AI models

The adapter contract lives in `server/src/ai/types.ts`; a short guide is in
`server/src/ai/adapters/README.md`. No adapter ships with the repository.

1. Implement `AiModelAdapter` in `server/src/ai/adapters/<kind>.ts`.
2. Set the matching `AI_*_MODEL_PATH` to real weights/runtime.
3. Register availability in `server/src/ai/registry.ts` (only after a smoke
   test passes).
4. Call the adapter from the corresponding stage in
   `server/src/pipeline/runner.ts`, writing a new file and reporting progress.
5. Keep intermediates audio-free; the final pass muxes the original audio.

Use temporally coherent processing. Per-frame restoration causes flicker and
identity drift; tile super-resolution with overlap to avoid seams.

---

## Project layout

```
client/                 React 18 + Vite + Tailwind + Zustand
  src/components/       Upload, source panel, comparison viewer, controls, dock
  src/store/studio.ts   App state, job watching, toasts, recommendations
server/                 Express + TypeScript (NodeNext)
  src/routes/           videos, jobs, capabilities
  src/services/         ffmpeg/probe/thumbnails, analysis, job queue, store
  src/pipeline/         filter builders, stage plan, runner
  src/ai/               model registry + adapter seam
  data/                 uploads/, outputs/, thumbs/, tmp/ (gitignored runtime data)
```

---

## Troubleshooting

**`Option not found` from `hqdn3d`** — FFmpeg 8 removed the short option aliases.
Lumen uses the canonical `luma_spatial` / `chroma_spatial` / `luma_tmp` /
`chroma_tmp` names.

**`rx must be a multiple of 16`** — FFmpeg 8 validates `deshake` search ranges.
Lumen only emits 16 or 32.

**WebM output fails** — ensure your FFmpeg build includes `libvpx-vp9` and
`libopus`.

**Stabilization says "Deshake"** — your build lacks `vid.stab`; Lumen uses the
built-in `deshake` filter and says so. Rebuild FFmpeg with `--enable-libvidstab`
for two-pass stabilization.

**`FFMPEG_UNAVAILABLE`** — set `FFMPEG_PATH` / `FFPROBE_PATH` to absolute paths
if the binaries are not on the server's `PATH`.

**Renders are slow** — every stage is a separate lossless-ish encode by design.
Use preview first, prefer `compression: "light"`, and keep
`MAX_CONCURRENT_JOBS=1` on laptops. `minterpolate` and 4K output are the most
expensive options. With interpolation on, a 6 s preview is sampled from 3 s
instead, and the **Motion smoothness** slider trades render time for motion
accuracy (higher = finer blocks and a wider search).

---

## Honest limitations

- Built-in scaling is Lanczos, not super resolution. It cannot invent detail
  that was never captured.
- `minterpolate` can warp fast/complex motion. Preview before exporting.
- `deshake` is geometry-aware but simpler than `vid.stab`; it does not crop or
  zoom adaptively.
- Color/HDR-style stages are tone and white-balance corrections, not true HDR
  remastering.
- Face restoration requires a real identity-preserving adapter.
- WebM/VP9 encoding is much slower than H.264.
