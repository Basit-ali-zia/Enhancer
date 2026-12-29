import {
  ArrowUpRight,
  Cpu,
  Info,
  LockKeyhole,
  Palette,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  Wand2,
  Waves,
} from 'lucide-react';
import { useStudio } from '../store/studio';
import { cn } from '../lib/cn';
import { PRESETS, effectiveFps, motionTier, targetDimensions } from '../lib/settings';
import { formatFps, pixelLabel } from '../lib/format';
import { Accordion, Badge, Button, Panel, PanelHeader, Segmented, Select, Slider, Toggle } from './ui';

export function ControlsPanel({ onOpenEngine }: { onOpenEngine: () => void }) {
  const video = useStudio((state) => state.video);
  const capabilities = useStudio((state) => state.capabilities);
  const settings = useStudio((state) => state.settings);
  const updateSettings = useStudio((state) => state.updateSettings);
  const applyRecommended = useStudio((state) => state.applyRecommended);

  const disabled = !video || !capabilities?.ffmpeg.available;
  const faceModel = capabilities?.models.find((model) => model.kind === 'face-restoration');
  const srModel = capabilities?.models.find((model) => model.kind === 'super-resolution');
  const interpModel = capabilities?.models.find((model) => model.kind === 'frame-interpolation');
  const minterpolate = capabilities?.ffmpeg.filters.minterpolate ?? false;
  const stabilizationEngine = capabilities?.stabilizationEngine ?? null;
  const hasVideo = Boolean(video);
  const motion = motionTier(settings.motionSmoothness);
  const sourceFps = video?.metadata.fps ?? 0;
  const canInterpolate = Boolean(minterpolate || capabilities?.ffmpeg.filters.framerate);

  const outputDims = video
    ? targetDimensions(video.metadata.width, video.metadata.height, settings.resolution)
    : null;
  const isUpscale = video && outputDims ? outputDims.height > video.metadata.height + 1 : false;

  const engineOptions = [
    { value: 'builtin', label: 'Built-in · FFmpeg filters' },
    ...(capabilities?.models ?? [])
      .filter((model) => model.kind === 'super-resolution' || model.kind === 'face-restoration')
      .map((model) => ({
        value: model.id,
        label: `${model.label} — ${model.available ? 'ready' : 'unavailable'}`,
        disabled: !model.available,
      })),
  ];

  return (
    <Panel className="flex flex-col p-0 xl:sticky xl:top-[78px] xl:max-h-[calc(100vh-96px)]">
      <div className="border-b border-white/[0.055] p-4 pb-3.5">
        <PanelHeader
          step="03"
          eyebrow="Enhance"
          title="Advanced controls"
          description="Tune the pipeline per shot. Every value is applied with conservative limits."
          actions={
            <Button
              variant="soft"
              size="sm"
              icon={Sparkles}
              disabled={!hasVideo}
              onClick={applyRecommended}
              title={hasVideo ? 'Use settings derived from this clip' : 'Upload a clip first'}
            >
              Recommended
            </Button>
          }
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {!hasVideo ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] p-2.5">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/28" strokeWidth={1.8} />
            <p className="text-[9.5px] leading-relaxed text-white/32">
              Import a source to unlock the pipeline. You can inspect the controls now.
            </p>
          </div>
        ) : null}

        <div className="mt-2.5 mb-1 rounded-xl border border-white/[0.07] bg-white/[0.022] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/45">One-Click Presets</span>
            <span className="text-[9px] text-accent-soft/70">Tuned looks</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => updateSettings(preset.settings)}
                className="group flex flex-col items-start rounded-lg border border-white/[0.06] bg-black/20 p-2 text-left transition hover:border-accent-mint/50 hover:bg-accent-mint/[0.05] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-[10px] font-medium text-white/85 group-hover:text-accent-mint">
                    {preset.label}
                  </span>
                  {preset.badge ? (
                    <span className="rounded-full bg-accent-mint/15 px-1.5 py-px text-[7.5px] font-semibold uppercase tracking-wide text-accent-mint/90">
                      {preset.badge}
                    </span>
                  ) : null}
                </div>
                <span className="mt-0.5 line-clamp-1 text-[8.5px] leading-tight text-white/35">
                  {preset.tagline}
                </span>
              </button>
            ))}
          </div>
        </div>

        <Accordion
          title="Processing engine"
          icon={Cpu}
          defaultOpen
          badge={<Badge variant="violet">Built-in</Badge>}
        >
          <div className="space-y-4">
            <Select
              label="Model / engine"
              value={settings.model}
              options={engineOptions}
              onChange={(value) => updateSettings({ model: value })}
              disabled={disabled}
              description="Neural adapters are not bundled. Built-in filters run on your machine; locked entries never execute."
            />

            <Slider
              label="Enhancement strength"
              value={settings.strength}
              onChange={(value) => updateSettings({ strength: value })}
              disabled={disabled}
              hint="A global scale for restoration, detail and color intensity. It trims every stage inside its safety cap instead of multiplying them."
            />

            <div className="flex items-start gap-2 rounded-lg border border-white/[0.055] bg-white/[0.022] p-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-mint/60" strokeWidth={1.8} />
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] leading-relaxed text-white/34">
                  Local, deterministic processing. No cloud upload and no generative face reconstruction.
                </p>
                <button
                  type="button"
                  onClick={onOpenEngine}
                  className="mt-1 inline-flex items-center gap-1 text-[9px] font-medium text-accent-soft/70 transition-colors hover:text-accent-soft"
                >
                  Inspect capabilities
                  <ArrowUpRight className="h-2.5 w-2.5" />
                </button>
              </div>
            </div>
          </div>
        </Accordion>

        <Accordion
          title="Resolution & detail"
          icon={SlidersHorizontal}
          defaultOpen
          badge={<Badge variant="outline">{settings.resolution === 'source' ? 'Native' : settings.resolution.toUpperCase()}</Badge>}
        >
          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-white/62">Output resolution</span>
                <span className="mono text-[9px] text-white/28">
                  {video ? pixelLabel(video.metadata.width, video.metadata.height) : '—'}
                </span>
              </div>
              <Segmented
                label="Output resolution"
                options={[
                  { value: 'source', label: 'Source' },
                  { value: '720p', label: '720p' },
                  { value: '1080p', label: '1080p' },
                  { value: '2k', label: '2K' },
                  { value: '4k', label: '4K' },
                ]}
                value={settings.resolution}
                onChange={(value) => updateSettings({ resolution: value })}
                disabled={disabled}
              />
              <div className="mt-2 flex items-start gap-1.5 text-[9px] leading-relaxed text-white/27">
                <ScanFace className="mt-0.5 h-2.5 w-2.5 shrink-0 opacity-50" />
                <span>
                  {video && outputDims
                    ? settings.resolution === 'source'
                      ? `Keeping source dimensions · ${formatFps(video.metadata.fps)}`
                      : `${isUpscale ? 'Upscale' : 'Resample'} to ${pixelLabel(outputDims.width, outputDims.height)} with Lanczos. ${isUpscale && !srModel?.available ? 'No neural detail is invented.' : ''}`
                    : 'Source dimensions kept.'}
                </span>
              </div>
            </div>

            <Slider
              label="Detail recovery"
              value={settings.detail}
              onChange={(value) => updateSettings({ detail: value })}
              disabled={disabled}
              hint="Edge-aware CAS plus a light unsharp pass. Values stay in a halo-safe range."
            />
            <Slider
              label="Texture enhancement"
              value={settings.texture}
              onChange={(value) => updateSettings({ texture: value })}
              disabled={disabled}
              hint="Micro-contrast for fabric, foliage and hair without amplifying sensor grain."
            />
            <Slider
              label="Edge sharpening"
              value={settings.sharpening}
              onChange={(value) => updateSettings({ sharpening: value })}
              disabled={disabled}
              hint="Adds contour definition. Raise it slowly — every edge pass also amplifies noise."
            />
          </div>
        </Accordion>

        <Accordion
          title="Restoration"
          icon={Wand2}
          badge={<Badge variant="outline">D {Math.round(settings.denoise)}</Badge>}
        >
          <div className="space-y-4">
            <Slider
              label="Noise reduction"
              value={settings.denoise}
              onChange={(value) => updateSettings({ denoise: value })}
              disabled={disabled}
              hint="Spatial + temporal hqdn3d filtering. Temporal averaging reduces grain flicker but can soften fast motion."
            />
            <Slider
              label="Compression artifact removal"
              value={settings.artifactRemoval}
              onChange={(value) => updateSettings({ artifactRemoval: value })}
              disabled={disabled}
              hint="Debanding and gentle deblocking tuned for low-bitrate delivery files."
            />
            <Slider
              label="Blur reduction"
              value={settings.blurReduction}
              onChange={(value) => updateSettings({ blurReduction: value })}
              disabled={disabled}
              hint="A light edge sharpen applied before scaling. It cannot recover detail that was never captured."
            />
            <div className="flex items-start gap-2 rounded-lg border border-white/[0.05] bg-black/15 p-2.5">
              <Waves className="mt-0.5 h-3 w-3 shrink-0 text-white/25" strokeWidth={1.8} />
              <p className="text-[9px] leading-relaxed text-white/27">
                Restoration runs before scaling, so artifacts are not enlarged. Temporal consistency is favored over per-frame sharpness.
              </p>
            </div>
          </div>
        </Accordion>

        <Accordion
          title="Face restoration"
          icon={ScanFace}
          badge={
            <Badge variant={faceModel?.available ? 'mint' : 'amber'}>
              {faceModel?.available ? 'Ready' : 'Model offline'}
            </Badge>
          }
        >
          <div className="space-y-3">
            <Toggle
              checked={settings.faceEnhancement}
              onChange={(value) => updateSettings({ faceEnhancement: value })}
              label="AI face restoration"
              description={
                faceModel?.reason ??
                'Requires an identity-preserving face adapter. No face stage will run without one.'
              }
              locked={!faceModel?.available}
              badge={<Badge variant="amber">Locked</Badge>}
              icon={ScanFace}
            />
            <div className="rounded-lg border border-accent-mint/15 bg-accent-mint/[0.045] p-2.5">
              <div className="flex items-center gap-1.5 text-[9.5px] font-medium text-accent-mint/80">
                <LockKeyhole className="h-3 w-3" strokeWidth={1.8} />
                Identity guard
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-white/30">
                Face shape, age presentation and skin tone are never altered. When enabled later, restoration is limited to recovered detail.
              </p>
            </div>
          </div>
        </Accordion>

        <Accordion
          title="Color & tone"
          icon={Palette}
          badge={<Badge variant="outline">C {Math.round(settings.colorIntensity)}</Badge>}
        >
          <div className="space-y-4">
            <Toggle
              checked={settings.colorCorrection}
              onChange={(value) => updateSettings({ colorCorrection: value })}
              label="Automatic color correction"
              description="Lifts measured exposure and contrast errors with tightly bounded adjustments."
              disabled={disabled}
              icon={Palette}
            />
            <Toggle
              checked={settings.whiteBalance}
              onChange={(value) => updateSettings({ whiteBalance: value })}
              label="White balance"
              description="Neutralizes measured chroma casts in midtones, up to ±0.03. Intentional grades are preserved."
              disabled={disabled}
              icon={Waves}
            />
            <Toggle
              checked={settings.hdrTone}
              onChange={(value) => updateSettings({ hdrTone: value })}
              label="HDR-style tone shaping"
              description="A gentle SDR S-curve for highlight rolloff and shadow lift. Not true HDR or PQ output."
              disabled={disabled}
              icon={Sparkles}
              badge={<Badge variant="outline">SDR</Badge>}
            />
            <Slider
              label="Color intensity"
              value={settings.colorIntensity}
              onChange={(value) => updateSettings({ colorIntensity: value })}
              disabled={disabled}
              hint="Controls saturation, contrast and tone shaping together. The defaults are intentionally subtle."
            />
          </div>
        </Accordion>

        <Accordion
          title="Motion & stability"
          icon={Waves}
          badge={
            <Badge variant="outline">
              {settings.interpolation
                ? `Liquid · ${motion.label}`
                : settings.stabilization
                  ? 'Stabilized'
                  : 'Off'}
            </Badge>
          }
        >
          <div className="space-y-4">
            <Toggle
              checked={settings.interpolation}
              onChange={(value) => updateSettings({ interpolation: value })}
              label="Fluid frame interpolation"
              description={
                minterpolate
                  ? 'Builds new frames from real motion (bidirectional, overlapped blocks). Turns 24–30 fps footage into liquid 60 fps.'
                  : 'This FFmpeg build does not include minterpolate.'
              }
              disabled={disabled}
              locked={!minterpolate}
              badge={minterpolate ? <Badge variant="outline">Built-in</Badge> : <Badge variant="amber">Unavailable</Badge>}
              icon={Waves}
            />

            <div className={cn(!settings.interpolation && 'opacity-55')}>
              <Slider
                label="Motion smoothness"
                value={settings.motionSmoothness}
                onChange={(value) => updateSettings({ motionSmoothness: value })}
                disabled={disabled || !settings.interpolation || !canInterpolate}
                hint={`${motion.note} Search ${motion.searchRadius}px · ${motion.blockSize}px blocks.`}
              />
              <div className="mt-1.5 flex items-center justify-between text-[8.5px] text-white/25">
                <span>Faster</span>
                <span className="mono uppercase tracking-wider text-accent-mint/60">{motion.label}</span>
                <span>Liquid</span>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-white/62">Delivery frame rate</span>
                <span className="mono text-[9px] text-white/28">
                  {video ? formatFps(effectiveFps(settings, video.metadata.fps)) : '—'}
                </span>
              </div>
              <Segmented
                label="Delivery frame rate"
                options={[
                  { value: 'source', label: 'Source' },
                  { value: '30', label: '30 fps' },
                  { value: '60', label: '60 fps' },
                ]}
                value={settings.fps}
                onChange={(value) => updateSettings({ fps: value })}
                disabled={disabled}
              />
              <p className="mt-2 text-[9px] leading-relaxed text-white/26">
                {!video
                  ? '60 fps uses motion interpolation when the source is below 60 fps.'
                  : sourceFps >= 59.5
                    ? 'This source is already 60 fps — no interpolation is needed.'
                    : settings.fps === '60'
                      ? settings.interpolation
                        ? `Interpolating ${video.metadata.fps.toFixed(0)} → 60 fps with motion estimation. Previews sample a shorter window.`
                        : 'Frames will be duplicated (judder). Turn on Fluid frame interpolation for real smoothness.'
                      : 'Choosing 60 fps enables fluid interpolation automatically.'}
                {interpModel?.available ? ' Neural adapter also available.' : ''}
              </p>
            </div>

            <Toggle
              checked={settings.stabilization}
              onChange={(value) => updateSettings({ stabilization: value })}
              label="Camera stabilization"
              description={
                stabilizationEngine === 'vidstab'
                  ? 'Two-pass vid.stab with adaptive zoom to reduce shake while preserving natural motion.'
                  : stabilizationEngine === 'deshake'
                    ? 'Edge-aware deshake (this FFmpeg build lacks vid.stab). Motion is smoothed without heavy cropping.'
                    : 'No stabilization filter is available in this FFmpeg build.'
              }
              disabled={disabled}
              locked={!stabilizationEngine}
              badge={
                stabilizationEngine ? (
                  <Badge variant="outline">{stabilizationEngine === 'vidstab' ? '2-pass' : 'Deshake'}</Badge>
                ) : (
                  <Badge variant="amber">Unavailable</Badge>
                )
              }
              icon={Waves}
            />
          </div>
        </Accordion>

        <div className="mt-3 rounded-xl border border-accent/15 bg-[linear-gradient(135deg,rgba(139,124,255,0.08),rgba(94,234,212,0.03))] p-3">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-accent-mint" strokeWidth={1.8} />
            <span className="text-[10px] font-medium text-white/80">Natural by default</span>
          </div>
          <p className="mt-1 text-[9px] leading-relaxed text-white/45">
            Filters are tuned to avoid halos, clipped highlights and over-saturation. Raise Strength or use a preset for a bolder look.
          </p>
          <button
            type="button"
            onClick={onOpenEngine}
            className="mt-2 inline-flex items-center gap-1 text-[9px] font-medium text-accent-soft/75 transition-colors hover:text-accent-soft"
          >
            Pipeline & engine info
            <ArrowUpRight className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-white/[0.055] px-4 py-2.5">
        <span className="text-[8.5px] uppercase tracking-[0.15em] text-white/20">Stage order</span>
        <span className="mono truncate text-[8.5px] text-white/28">
          stabilize → restore → detail → color → motion → encode
        </span>
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', hasVideo ? 'bg-accent-mint/70' : 'bg-white/15')} />
      </div>
    </Panel>
  );
}
