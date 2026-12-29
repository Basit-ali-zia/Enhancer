<div align="center">

# ✨ Lumen

### Local-first video enhancement studio

**Real FFmpeg pipeline. Real results. Sab kuch aap ki apni machine par.**

![Node](https://img.shields.io/badge/Node.js-%E2%89%A520.19-339933?style=for-the-badge&logo=node.js&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-6%2B-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![GPU](https://img.shields.io/badge/GPU-Not%20Required-ff6f00?style=for-the-badge)

[Quick Start](#-quick-start) •
[Features](#-features) •
[Pipeline](#-how-it-works) •
[API](#-api) •
[Troubleshooting](#-troubleshooting)

</div>

---

## 🎬 What is Lumen?

Lumen runs a staged FFmpeg pipeline locally, renders a short **preview** you can compare against the original, and **exports** the full clip with the original audio preserved.

> [!IMPORTANT]
> **No simulated results.** Every stage in the UI maps to an FFmpeg filter that actually runs. Neural features (super resolution, face restoration, learned denoise/interpolation) are **not bundled** and show as *unavailable* until a genuine adapter and model weights are installed.

## 🚀 Features

| | Feature | What you get |
| :-: | --- | --- |
| 🔍 | **Smart analysis** | Recommended settings from measured video signals |
| 👀 | **Synced preview** | Original vs enhanced, side by side |
| 🧹 | **Restoration** | Denoise, deband, deblock, detail recovery |
| 🎨 | **Color & tone** | Natural, deliberately bounded adjustments |
| 📐 | **Upscaling** | Lanczos with a sharpness-preserving second pass |
| 🎞️ | **Interpolation** | Motion-compensated higher FPS |
| 🛡️ | **Safe by design** | Source file is never modified or deleted |
| 📡 | **Live progress** | Job queue with real-time updates and ETA |

---

## ⚡ Quick Start

```bash
git clone https://github.com/Basit-ali-zia/Enhancer.git
cd Enhancer
npm install
cp .env.example .env    # optional, defaults work out of the box
npm run dev
```

| Service | URL |
| --- | --- |
| 🌐 Web app | <http://localhost:5173> |
| ⚙️ API | <http://127.0.0.1:8787> |

Vite proxies `/api` and `/media` to the API during development.

### 📦 Requirements

- **Node.js ≥ 20.19** (built and tested with Node 22 / npm 10)
- **FFmpeg 6+ and FFprobe** on `PATH`, or set via `FFMPEG_PATH` / `FFPROBE_PATH` (tested with 8.1.2)
- **macOS, Linux, or Windows**
- Optional but recommended filters: `hqdn3d`, `deband`, `deblock`, `cas`, `unsharp`, `scale`, `eq`, `vibrance`, `curves`, `colorbalance`, `minterpolate`, `deshake`

Check your FFmpeg build:

```bash
ffmpeg -hide_banner -filters | grep -E 'hqdn3d|deband|deblock|cas|minterpolate|deshake'
```

The UI reads the same probe at `/api/capabilities` and locks any stage your build cannot run. `vid.stab` is used when present, otherwise Lumen falls back to `deshake`.

### 🏗️ Production & scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | API + Vite dev server with hot reload |
| `npm run build` | Build client and server |
| `npm start` | Serve the production build at `:8787` |
| `npm run typecheck` | TypeScript checks for both workspaces |
| `npm run clean` | Remove build output |

<details>
<summary><b>🔧 Environment variables</b> (all optional)</summary>

<br>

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

See `.env.example` for the annotated list.

</details>

---

## 🧠 How it works

```mermaid
flowchart LR
    A[📤 Upload] --> B[🔍 Probe & analysis] --> C[🎛️ Settings]
    C --> D[Stabilize] --> E[Restore, detail, color] --> F[Interpolate] --> G[Upscale] --> H[🎵 Encode + audio]
    H --> I[👀 Preview]
    H --> J[💾 Export]
```

**Preview** takes a matched section (starting at ~15% of the clip, capped at 30 s) from both original and enhanced video. It is about 6 s long, or 3 s with interpolation on. **Export** renders the full duration.

| Stage | Trigger | Implementation |
| --- | --- | --- |
| Source analysis | Upload | `ffprobe` metadata + sampled luminance/chroma heuristics |
| Stabilization | enabled | two-pass `vid.stab`, else `deshake` |
| Denoise | `denoise > 0.5` | `hqdn3d` (spatial + temporal, conservative caps) |
| Artifact removal | `artifactRemoval > 0.5` | `deband` (always), `deblock` (stronger settings) |
| Detail recovery | detail/texture/sharpening/blur > 0.5 | edge-aware `cas` + low-amount `unsharp` |
| Color & tone | toggles + intensity | `eq`, `vibrance`, `colorbalance`, `curves` |
| Interpolation | target fps > source | `minterpolate` MCI (aoBMC + vsBMC, scene detection) |
| Upscale | target ≠ source | Lanczos, then CAS + unsharp at delivery resolution |
| Face restoration | only with an adapter | skipped and labeled unavailable |
| Final encode | always | H.264 (MP4/MOV) or VP9/Opus (WebM) |

<details>
<summary><b>⚙️ Under the hood</b></summary>

<br>

- Intermediate stages use `libx264`, CRF 8, `yuv420p`, no audio, and `-fps_mode passthrough`. They are deleted as the pipeline advances.
- The final pass muxes the original audio with `-shortest`; `-map_metadata -1` strips stale metadata, and FFmpeg normalizes rotation.
- **Motion smoothness** maps to block size (8/16 px) and search radius (16–48 px). Runtime fallbacks: `framerate` blend, then frame duplication.
- Jobs are queued, with one render per job at a time and live SSE progress.
- Temp files live in `DATA_DIR/tmp/<jobId>` and are removed even on cancel or failure.
- Cancellation kills the FFmpeg process and removes partial output.
- Corrupt or unsupported uploads fail early with a clear `422`.
- Output resolution, FPS, duration and audio state are re-probed and shown with the download.
- Default settings come from measured signals, not a neural score.

</details>

---

## 🔌 API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Process health |
| `GET` | `/api/capabilities` | Filters, stabilization engine, models, limits |
| `POST` | `/api/videos` | Upload (`file`), probe, analyze, thumbnail |
| `GET` | `/api/videos/:id` | Video record + analysis + recommendations |
| `POST` | `/api/jobs` | `{ videoId, mode: "preview" \| "export", settings }` |
| `GET` | `/api/jobs/:id` | Job snapshot |
| `GET` | `/api/jobs/:id/events` | Server-sent progress events |
| `POST` | `/api/jobs/:id/cancel` | Cancel a job |
| `GET` | `/api/jobs/:id/download` | Download output |
| `GET` | `/media/...` | Uploads, renders, thumbnails |

Settings are validated with **Zod**. Unavailable models or face restoration are rejected with `422 MODEL_UNAVAILABLE`, never silently replaced.

---

## 🤖 Adding AI models

The adapter contract is in `server/src/ai/types.ts`, with a guide in `server/src/ai/adapters/README.md`. No adapter ships with the repo.

1. Implement `AiModelAdapter` in `server/src/ai/adapters/<kind>.ts`.
2. Point the matching `AI_*_MODEL_PATH` to real weights/runtime.
3. Register it in `server/src/ai/registry.ts` (only after a smoke test passes).
4. Call it from `server/src/pipeline/runner.ts`, writing a new file and reporting progress.
5. Keep intermediates audio-free.

> [!TIP]
> Use temporally coherent processing. Per-frame restoration causes flicker and identity drift. Tile super resolution with overlap to avoid seams.

---

## 🗂️ Project layout

```text
client/              React 18 + Vite + Tailwind + Zustand
  src/components/    Upload, source panel, comparison viewer, controls, dock
  src/store/         App state, job watching, toasts, recommendations
server/              Express + TypeScript (NodeNext)
  src/routes/        videos, jobs, capabilities
  src/services/      ffmpeg/probe/thumbnails, analysis, job queue, store
  src/pipeline/      filter builders, stage plan, runner
  src/ai/            model registry + adapter seam
  data/              runtime data (gitignored)
```

---

## 🩺 Troubleshooting

| Problem | Fix |
| --- | --- |
| `Option not found` from `hqdn3d` | FFmpeg 8 removed short aliases. Lumen uses `luma_spatial`, `chroma_spatial`, `luma_tmp`, `chroma_tmp` |
| `rx must be a multiple of 16` | FFmpeg 8 validates `deshake` ranges. Lumen only emits 16 or 32 |
| WebM output fails | Use an FFmpeg build with `libvpx-vp9` and `libopus` |
| Stabilization says "Deshake" | Your build lacks `vid.stab`. Rebuild with `--enable-libvidstab` |
| `FFMPEG_UNAVAILABLE` | Set `FFMPEG_PATH` / `FFPROBE_PATH` to absolute paths |
| Slow renders | Preview first, use `compression: "light"`, keep `MAX_CONCURRENT_JOBS=1`. 4K and interpolation cost the most |

---

## ⚖️ Honest limitations

- Scaling is **Lanczos, not super resolution**. It cannot invent missing detail.
- `minterpolate` can warp fast or complex motion. Preview before exporting.
- `deshake` is simpler than `vid.stab` and does not crop or zoom adaptively.
- HDR-style stages are tone and white-balance corrections, not true HDR.
- Face restoration needs a real identity-preserving adapter.
- WebM/VP9 encoding is much slower than H.264.

---

<div align="center">

**Made with ❤️ by [Basit Ali Zia](https://github.com/Basit-ali-zia)**

⭐ Pasand aaye to star zaroor dein!

</div>
