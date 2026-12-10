import type { QualityName, QualityProfile, QualitySetting } from './types';

/**
 * The preset table as it ships in the game bundle (`Sd`), field for field.
 * `lowest` is only ever reached by auto; Settings offers auto/high/medium/low.
 */
export const QUALITY_PRESETS: Record<QualityName, QualityProfile> = {
  high: {
    name: 'high', ratio: 1.5, scale: 1, samples: 4, leaves: 1, leafSize: 1, leafShadow: 1,
    shadow: 4096, shadowEvery: 1, grass: 1, grassWide: 1, buildings: 1,
  },
  medium: {
    name: 'medium', ratio: 1, scale: 1, samples: 4, leaves: 0.45, leafSize: 1.3, leafShadow: 1,
    shadow: 2048, shadowEvery: 2, grass: 0.5, grassWide: 1.35, buildings: 1,
  },
  low: {
    name: 'low', ratio: 1, scale: 0.75, samples: 2, leaves: 0.3, leafSize: 1.5, leafShadow: 1,
    shadow: 1024, shadowEvery: 3, grass: 0.3, grassWide: 1.6, buildings: 1,
  },
  lowest: {
    name: 'lowest', ratio: 1, scale: 0.75, samples: 2, leaves: 0.3, leafSize: 1.5, leafShadow: 1,
    shadow: 1024, shadowEvery: 3, grass: 0.3, grassWide: 1.6, buildings: 0,
  },
};

export const QUALITY_ORDER: QualityName[] = ['high', 'medium', 'low', 'lowest'];

const GRADE_KEY = 'qingming.quality.grade';

export interface ResolvedQuality {
  profile: QualityProfile;
  /** Nothing fixed it: the game picked, and keeps picking. */
  auto: boolean;
}

/** What auto settled on last time, so a reload starts where it left off. */
export function loadGrade(): QualityName | null {
  try {
    const raw = localStorage.getItem(GRADE_KEY);
    return raw && raw in QUALITY_PRESETS ? (raw as QualityName) : null;
  } catch {
    return null;
  }
}

export function saveGrade(name: QualityName): void {
  try {
    localStorage.setItem(GRADE_KEY, name);
  } catch {
    /* storage unavailable: auto re-measures next load */
  }
}

/**
 * `?q=` wins, then the saved setting, then last time's auto grade, then high —
 * the same order the bundle resolves in.
 */
export function resolveQuality(
  urlQuality: string | null,
  setting: QualitySetting,
  grade: QualityName | null,
): ResolvedQuality {
  if (urlQuality && urlQuality in QUALITY_PRESETS) {
    return { profile: QUALITY_PRESETS[urlQuality as QualityName], auto: false };
  }
  if (setting !== 'auto') return { profile: QUALITY_PRESETS[setting], auto: false };
  return { profile: QUALITY_PRESETS[grade ?? 'high'], auto: true };
}

/**
 * Auto's verdict from the average frame time measured while loading. The bundle
 * starts shedding quality past ~25 ms and stops raising it below ~20 ms.
 */
export function gradeFromFrameMs(ms: number): QualityName {
  if (ms <= 20) return 'high';
  if (ms <= 28) return 'medium';
  if (ms <= 40) return 'low';
  return 'lowest';
}
