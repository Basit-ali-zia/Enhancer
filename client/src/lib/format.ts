export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exp;
  return `${value.toFixed(exp > 1 ? 1 : 0)} ${units[exp]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDurationPrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const whole = Math.floor(seconds);
  const tenths = Math.floor((seconds - whole) * 10);
  return `${formatDuration(whole)}.${tenths}`;
}

export function formatFps(fps: number): string {
  if (!Number.isFinite(fps) || fps <= 0) return '—';
  return `${Number.isInteger(fps) ? fps.toFixed(0) : fps.toFixed(2)} fps`;
}

export function formatProcessingTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

export function pixelLabel(width: number, height: number): string {
  return `${width}×${height}`;
}

export function fpsLabel(fps: number): string {
  return Number.isInteger(fps) ? `${fps}` : fps.toFixed(2);
}

export function truncateMiddle(value: string, max = 34): string {
  if (value.length <= max) return value;
  const keep = Math.floor((max - 1) / 2);
  return `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

export function titleCase(value: string): string {
  return value.replace(/\b\w/g, (char) => char.toUpperCase());
}

export function codecLabel(codec: string): string {
  const map: Record<string, string> = {
    h264: 'H.264',
    hevc: 'HEVC',
    h265: 'H.265',
    vp9: 'VP9',
    av1: 'AV1',
    prores: 'ProRes',
    mpeg4: 'MPEG-4',
    mjpeg: 'MJPEG',
  };
  return map[codec] ?? codec.toUpperCase();
}
