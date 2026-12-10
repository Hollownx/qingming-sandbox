import type { CameraMode, QualitySetting, Settings } from './types';

const SETTINGS_KEY = 'qingming.settings';

export const DEFAULT_SETTINGS: Settings = {
  volume: 1,
  mouse: 1,
  quality: 'auto',
  fps: false,
  camera: 'third',
  muted: false,
};

const CAMERAS: CameraMode[] = ['third', 'shoulder', 'first'];
const QUALITIES: QualitySetting[] = ['auto', 'high', 'medium', 'low'];

/** One settings object, the way the shipped game keeps `small-magic.settings`. */
export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Settings>;
      if (typeof p.volume === 'number' && Number.isFinite(p.volume)) s.volume = Math.min(1, Math.max(0, p.volume));
      if (typeof p.mouse === 'number' && Number.isFinite(p.mouse)) s.mouse = Math.min(3, Math.max(0.1, p.mouse));
      if (typeof p.fps === 'boolean') s.fps = p.fps;
      if (typeof p.muted === 'boolean') s.muted = p.muted;
      if (p.quality && QUALITIES.includes(p.quality)) s.quality = p.quality;
      if (p.camera && CAMERAS.includes(p.camera)) s.camera = p.camera;
    }
  } catch {
    /* unreadable settings fall back to defaults */
  }
  return s;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings last for the session only */
  }
}

export function nextCamera(c: CameraMode): CameraMode {
  return CAMERAS[(CAMERAS.indexOf(c) + 1) % CAMERAS.length];
}

export function nextQuality(q: QualitySetting): QualitySetting {
  return QUALITIES[(QUALITIES.indexOf(q) + 1) % QUALITIES.length];
}
