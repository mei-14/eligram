export type CellVal = 0 | 1 | 2; // 0 = empty, 1 = filled (■), 2 = crossed (×)

export type AssistProfile = 'cozy' | 'classic' | 'pure';

export type ModeTag =
  | 'standard'
  | 'hex'
  | 'torus'
  | 'fog_cages'
  | 'single_island'
  | 'dual_linked'
  | 'custom_keepsake'
  | 'hybrid_remix';

export type TopologySpec =
  | { kind: 'square'; width: number; height: number; wrapX?: boolean; wrapY?: boolean }
  | { kind: 'hex'; radius: number }
  | { kind: 'dual'; width: number; height: number; linkMode: 'exclusive' | 'combined_sum' };

export interface CellCoord {
  index: number;
  grid?: 'A' | 'B';
  r: number;
  c: number;
  q?: number;
  s?: number;
}

export type ClueToken =
  | { type: 'exact'; length: number }
  | { type: 'mystery_one' } // '?' (>= 1 filled cell)
  | { type: 'mystery_any' }; // '*' (0 or more runs)

export type LineAxis =
  | 'row'
  | 'col'
  | 'hex_r'
  | 'hex_q'
  | 'hex_s'
  | 'dual_row_a'
  | 'dual_col_a'
  | 'dual_row_b'
  | 'dual_col_b'
  | 'dual_shared_row';

export interface LineConstraint {
  id: string;
  axis: LineAxis;
  label: string;
  coordIndex: number;
  cells: number[];
  cyclic?: boolean;
  tokens?: ClueToken[];
  totalSum?: number;
}

export interface CageConstraint {
  id: string;
  cells: number[];
  operator: 'eq' | 'gte' | 'lte' | 'even' | 'odd';
  value?: number;
  colorIndex: 0 | 1 | 2 | 3;
}

export interface GlobalRules {
  singleIsland?: boolean;
  forbid2x2Filled?: boolean;
  mutuallyExclusivePairs?: [number, number][];
}

export interface PixelArtReveal {
  title: string;
  collection: string;
  subtitle?: string;
  note?: string;
  date?: string;
  location?: string;
  palette: string[];
  colorGrid: number[];
  dualMergedPalette?: string[];
  dualMergedGrid?: number[];
  referencePhotoDataUrl?: string;
}

export interface EncryptedPayload {
  saltHex: string;
  ivHex: string;
  cipherTextBase64: string;
  checkHash: string;
}

export interface CommunityLevelMeta {
  dbId: string;
  shortCode: string;
  publicTitle: string;
  creatorName: string;
  isVerified?: boolean;
  creatorClearSeconds: number;
  parSeconds: number;
  playsCount: number;
  clearsCount: number;
  likesCount: number;
  commentsCount?: number;
  fastestClearSeconds: number | null;
  fastestPlayerName: string | null;
}

export interface EligramLevel {
  id: string;
  chapterId: string;
  order: number;
  titlePreview?: string;
  modeTag: ModeTag;
  topology: TopologySpec;
  cellCount: number;
  lines: LineConstraint[];
  cages: CageConstraint[];
  rules: GlobalRules;
  difficulty: {
    maxTier: 1 | 2 | 3 | 4 | 5;
    label: 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster';
  };
  parSeconds?: number;
  creatorVerifiedSeconds?: number;
  communityMeta?: CommunityLevelMeta;
  dailyMeta?: {
    dailyDate: string;
    dayTheme: string;
  };
  unlimitedMeta?: {
    seedCode: string;
    mode: string;
    solutionBits: number[];
    subjectKey?: string;
  };
  solutionHash: string;
  reveal?: PixelArtReveal;
  encryptedReveal?: EncryptedPayload;
}

export interface EligramChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  modeBadge: string;
  accentColor: string;
  isPersonalChapter?: boolean;
}

export interface DeductionHint {
  tier: 1 | 2 | 3 | 4 | 5;
  title: string;
  explanation: string;
  focusLineIds: string[];
  focusCageIds: string[];
  deductions: { cell: number; state: 1 | 2 }[];
}

export interface SolverReport {
  solved: boolean;
  contradiction: boolean;
  contradictionSource?: string;
  board: number[];
  maxTierUsed: 0 | 1 | 2 | 3 | 4 | 5;
  tierCounts: Record<number, number>;
  waves: number;
  openingCells: number;
  humanDifficulty: {
    maxTier: 1 | 2 | 3 | 4 | 5;
    label: 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster';
  };
  firstHint?: DeductionHint;
}

export interface BoardAssistTelemetry {
  playableLineIds: string[];
  playableCageIds: string[];
  satisfiedLineIds: string[];
  satisfiedCageIds: string[];
  nextHint?: DeductionHint;
  islandsCount: number;
  violations2x2: [number, number, number, number][];
  threats2x2: number[];
}

export interface WhatIfLayer {
  id: number;
  label: string;
  seedCell: number;
  seedState: 1 | 2;
  snapshotCells: number[];
}

export interface LevelProgress {
  status: 'unstarted' | 'in_progress' | 'solved';
  cells: number[];
  whatIfStack: WhatIfLayer[];
  manualClueStrikes: string[];
  elapsedSeconds: number;
  hintsUsed?: number;
  bestSeconds?: number;
  bestStars?: 1 | 2 | 3;
  solvedAt?: string;
  unlockedReveal?: PixelArtReveal;
}

export interface DailyHistoryEntry {
  seconds: number;
  stars: 1 | 2 | 3;
  hintsUsed: number;
  solvedAt: string;
}

export interface EligramSaveState {
  version: 1;
  assistProfile: AssistProfile;
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  giftMode: boolean;
  seenTutorials?: string[];
  torusV2ResetDone?: boolean;
  timerLeakRepairV1Done?: boolean;
  customDifficultyCalibrated?: boolean;
  clientFingerprint?: string;
  syncSecret?: string;
  deviceLinkCode?: string;
  displayName?: string;
  bookmarkedCommunityIds?: string[];
  dailyHistory?: Record<string, DailyHistoryEntry>;
  unlimitedSolvedCount?: number;
  unlimitedBestStreak?: number;
  recentUnlimitedHashes?: string[];
  recentUnlimitedSubjects?: string[];
  unlimitedPrefs?: {
    mode:
      | 'standard'
      | 'hex'
      | 'torus'
      | 'fog_cages'
      | 'single_island'
      | 'dual_linked'
      | 'random';
    tier: 1 | 2 | 3 | 4 | 5 | 'random';
    excludedModes: (
      | 'standard'
      | 'hex'
      | 'torus'
      | 'fog_cages'
      | 'single_island'
      | 'dual_linked'
    )[];
    excludedTiers: (1 | 2 | 3 | 4 | 5)[];
  };
  activeUnlimitedSession?: {
    level: EligramLevel;
    progress: LevelProgress;
    heartsLeft: 1 | 2 | 3;
    runScore: number;
    mistakeCells?: number[];
    awaitingNextBoard?: boolean;
  };
  progressByLevel: Record<string, LevelProgress>;
  customLevels: EligramLevel[];
}
