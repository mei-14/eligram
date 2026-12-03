export type GeneratableMode =
  | 'standard'
  | 'hex'
  | 'torus'
  | 'fog_cages'
  | 'single_island'
  | 'dual_linked';

export type UnlimitedDifficultyTier = 1 | 2 | 3 | 4 | 5;
export type UnlimitedModeChoice = GeneratableMode | 'random';
export type UnlimitedTierChoice = UnlimitedDifficultyTier | 'random';

export const ALL_GENERATABLE_MODES: GeneratableMode[] = [
  'standard',
  'hex',
  'torus',
  'fog_cages',
  'single_island',
  'dual_linked',
];

export const ALL_DIFFICULTY_TIERS: UnlimitedDifficultyTier[] = [1, 2, 3, 4, 5];

export interface UnlimitedPreferences {
  mode: UnlimitedModeChoice;
  tier: UnlimitedTierChoice;
  excludedModes: GeneratableMode[];
  excludedTiers: UnlimitedDifficultyTier[];
}

export interface GeneratePuzzleOptions {
  kind: 'daily' | 'unlimited';
  /** UTC YYYY-MM-DD when kind === 'daily' */
  dailyDate?: string;
  mode?: UnlimitedModeChoice;
  tier?: UnlimitedTierChoice;
  excludedModes?: GeneratableMode[];
  excludedTiers?: UnlimitedDifficultyTier[];
  seedCode?: string;
  avoidHashes?: string[];
  avoidSubjects?: string[];
}

export const MODE_DISPLAY_LABELS: Record<GeneratableMode, string> = {
  standard: 'Classic Square',
  hex: 'Honeycomb Hex',
  torus: 'Wrap-Around ↻',
  fog_cages: 'Fog + Cages',
  single_island: 'Single Island',
  dual_linked: 'Dual Grids',
};

export function getTodayUtcDateString(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyScheduleForDate(utcDateStr: string): {
  mode: GeneratableMode;
  targetTier: 2 | 3 | 4 | 5;
  dayTheme: string;
} {
  const [y, m, d] = utcDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dow = dt.getUTCDay();
  const weekIndex = Math.floor(dt.getTime() / (86400000 * 7));

  switch (dow) {
    case 1:
      return { mode: 'standard', targetTier: 2, dayTheme: 'Classic Monday' };
    case 2:
      return { mode: 'hex', targetTier: 3, dayTheme: 'Honeycomb Tuesday' };
    case 3:
      return { mode: 'torus', targetTier: 3, dayTheme: 'Wrap-Around Wednesday' };
    case 4:
      return { mode: 'fog_cages', targetTier: 3, dayTheme: 'Hidden Clues Thursday' };
    case 5:
      return { mode: 'single_island', targetTier: 3, dayTheme: 'Archipelago Friday' };
    case 6:
      return { mode: 'dual_linked', targetTier: 4, dayTheme: 'Dual Grids Saturday' };
    default: {
      const sundayModes: GeneratableMode[] = [
        'standard',
        'hex',
        'torus',
        'fog_cages',
        'single_island',
        'dual_linked',
      ];
      const mode = sundayModes[Math.abs(weekIndex) % sundayModes.length];
      return { mode, targetTier: 4, dayTheme: 'Grand Showcase Sunday' };
    }
  }
}
