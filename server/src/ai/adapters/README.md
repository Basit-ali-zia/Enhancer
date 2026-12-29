# AI adapters

This directory is the integration seam for production neural models. No adapter
is bundled, so the UI reports every neural feature as unavailable.

To integrate a model:

1. Implement `AiModelAdapter` from `../types.ts` in a new file, e.g.
   `face-restoration.ts`. Use a temporally coherent pipeline (frame batches,
   optical-flow warping, or a video-native model). Per-frame independent
   restoration causes flicker and identity drift.
2. Register availability in `../registry.ts` and expose the resulting status to
   the UI. Only return `available: true` when weights and runtime are present
   and a smoke test passes.
3. Invoke the adapter from the corresponding stage in
   `../../pipeline/runner.ts`. Keep the stage contract: read `currentPath`, write
   a new video, return it, and report progress. Do not silently fall back to an
   unrelated operation while claiming the neural model ran.
4. Preserve the original audio stream by leaving intermediate stages `-an` and
   muxing audio in the final encode.

For super-resolution, prefer tiled inference with overlap to avoid seams. For
face restoration, preserve identity embeddings and cap restoration strength on
skin regions. For interpolation, carry a temporal consistency buffer and expose
artifact controls rather than blending blindly.
