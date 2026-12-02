import { EligramLevel, LevelProgress } from '../../types/eligram';

export type InteractiveStepKind = 'fill' | 'cross' | 'pan_torus' | 'free_finish';

export interface InteractiveTutorialStep {
  kind: InteractiveStepKind;
  title: string;
  instruction: string;
  targetCells?: number[];
  focusLineIds?: string[];
  focusCageIds?: string[];
}

export interface InteractiveTutorialSpec {
  levelId: string;
  chapterId: string;
  modeTitle: string;
  steps: InteractiveTutorialStep[];
}

export function getChapterTutorialKey(chapterId: string): string {
  return `interactive_${chapterId}`;
}

export function isChapterUnlocked(
  chapterId: string,
  chapterLevels: EligramLevel[],
  progressByLevel: Record<string, LevelProgress>,
  seenTutorials: string[]
): boolean {
  if (chapterId === 'ch7_keepsakes' || chapterLevels.length === 0) {
    return true;
  }
  const firstLevel = chapterLevels[0];
  if (progressByLevel[firstLevel.id]?.status === 'solved') {
    return true;
  }
  return seenTutorials.includes(getChapterTutorialKey(chapterId));
}

export const CAMPAIGN_TUTORIAL_CHAPTER_IDS = [
  'ch1_classics',
  'ch2_hex',
  'ch3_torus',
  'ch4_fog_cages',
  'ch5_island',
  'ch6_dual',
] as const;

export function getAllTutorialsProgress(
  allLevels: EligramLevel[],
  progressByLevel: Record<string, LevelProgress>,
  seenTutorials: string[]
): {
  completedCount: number;
  totalCount: number;
  allCompleted: boolean;
  nextTutorialLevel?: EligramLevel;
} {
  let completedCount = 0;
  let nextTutorialLevel: EligramLevel | undefined;

  for (const chId of CAMPAIGN_TUTORIAL_CHAPTER_IDS) {
    const chLevels = allLevels.filter((l) => l.chapterId === chId);
    const done = isChapterUnlocked(
      chId,
      chLevels,
      progressByLevel,
      seenTutorials
    );
    if (done) {
      completedCount++;
    } else if (!nextTutorialLevel && chLevels[0]) {
      nextTutorialLevel = chLevels[0];
    }
  }

  return {
    completedCount,
    totalCount: CAMPAIGN_TUTORIAL_CHAPTER_IDS.length,
    allCompleted: completedCount === CAMPAIGN_TUTORIAL_CHAPTER_IDS.length,
    nextTutorialLevel,
  };
}

export const INTERACTIVE_TUTORIALS: Record<string, InteractiveTutorialSpec> = {
  // =========================================================================
  // CHAPTER 1 — Classic Grids (ch1_espresso, 6×6)
  // =========================================================================
  ch1_espresso: {
    levelId: 'ch1_espresso',
    chapterId: 'ch1_classics',
    modeTitle: 'Chapter 1 • Classic Nonograms',
    steps: [
      {
        kind: 'fill',
        title: 'Step 1: Shade Full Lines (■)',
        instruction:
          "Each number shows the exact length of an unbroken shaded block. Rows 3, 4, and 6 each say '6' on a 6-wide grid—click or drag with Fill (■) to shade all three rows!",
        focusLineIds: ['row_2', 'row_3', 'row_5'],
        targetCells: [
          12, 13, 14, 15, 16, 17,
          18, 19, 20, 21, 22, 23,
          30, 31, 32, 33, 34, 35,
        ],
      },
      {
        kind: 'cross',
        title: 'Step 2: Cross Out Completed Clues (×)',
        instruction:
          "Look at Col 1 and Col 6 ('2 1'): both already have their 2-block and 1-block shaded! Switch to Cross (×) at the bottom-left (or press X) and mark their 6 remaining empty squares.",
        focusLineIds: ['col_0', 'col_5'],
        targetCells: [0, 6, 24, 5, 11, 29],
      },
      {
        kind: 'fill',
        title: 'Step 3: Fill Locked Inner Pockets',
        instruction:
          "Row 5 needs '4', and your × marks on the ends leave exactly 4 open squares in the middle! Switch back to Fill (■) (or press F) and shade them.",
        focusLineIds: ['row_4'],
        targetCells: [25, 26, 27, 28],
      },
      {
        kind: 'fill',
        title: "Step 4: Read '5' vs '1 4'",
        instruction:
          "Col 2 and Col 4 say '5' (one unbroken chain of 5), whereas Col 3 and Col 5 say '1 4' (separate groups that need at least one × gap!). Shade Row 2 in Col 2 and Col 4 to complete both 5-chains.",
        focusLineIds: ['col_1', 'col_3'],
        targetCells: [7, 9],
      },
      {
        kind: 'free_finish',
        title: 'Step 5: Your Turn — Finish the Espresso!',
        instruction:
          "Use Col 3 and Col 5's '1 4' clues (leaving a × gap above each 4-block!) to shade the last 2 steam squares in Row 1.",
        focusLineIds: ['col_2', 'col_4', 'row_0'],
      },
    ],
  },

  // =========================================================================
  // CHAPTER 2 — Honeycomb (ch2_bee, Hex R=3, 19 cells)
  // =========================================================================
  ch2_bee: {
    levelId: 'ch2_bee',
    chapterId: 'ch2_hex',
    modeTitle: 'Chapter 2 • 3-Axis Honeycomb',
    steps: [
      {
        kind: 'fill',
        title: 'Step 1: Horizontal Hex Row',
        instruction:
          "Every hex sits at the intersection of THREE clue axes (Horizontal, Top-Left ↘, and Top-Right ↙). Start on the middle horizontal row ('5' across 5 hexes)—drag with Fill (■) to shade all 5!",
        focusLineIds: ['hex_r_2'],
        targetCells: [7, 8, 9, 10, 11],
      },
      {
        kind: 'fill',
        title: "Step 2: Split Clues ('1 1') on a 3-Hex Row",
        instruction:
          "The top horizontal row has 3 hexes and clue '1 1' (two single hexes separated by an empty gap). Shade the left and right hexes of the top row!",
        focusLineIds: ['hex_r_0'],
        targetCells: [0, 2],
      },
      {
        kind: 'cross',
        title: 'Step 3: Cross the Gap Between Groups (×)',
        instruction:
          'Switch to Cross (×) and mark the center hex of the top row so those two 1-blocks stay separated.',
        focusLineIds: ['hex_r_0'],
        targetCells: [1],
      },
      {
        kind: 'fill',
        title: 'Step 4: Triangulate with Diagonal Clues (↘ & ↙)',
        instruction:
          "Check the center Top-Left (↘) and Top-Right (↙) diagonal clues—both say '4'! Switch to Fill (■) and shade the 4 highlighted hexes to connect each 4-hex diagonal chain.",
        focusLineIds: ['hex_q_2', 'hex_s_2'],
        targetCells: [4, 14, 5, 13],
      },
      {
        kind: 'free_finish',
        title: 'Step 5: Your Turn — Finish the Honeycomb Bee!',
        instruction:
          'Check the remaining horizontal and diagonal clues to place the final hexes and reveal the artwork!',
      },
    ],
  },

  // =========================================================================
  // CHAPTER 3 — Wrap-Around Torus (ch3_compass_star, 7×7)
  // =========================================================================
  ch3_compass_star: {
    levelId: 'ch3_compass_star',
    chapterId: 'ch3_torus',
    modeTitle: 'Chapter 3 • Wrap-Around Torus ↻',
    steps: [
      {
        kind: 'fill',
        title: 'Step 1: Full Torus Loops (↻ 7)',
        instruction:
          "On a Torus (↻) board, Left↔Right and Top↔Bottom edges wrap around seamlessly! Row 4 and Col 4 both say '↻ 7'—shade every square in Row 4 and Col 4 with Fill (■).",
        focusLineIds: ['row_3', 'col_3'],
        targetCells: [21, 22, 23, 24, 25, 26, 27, 3, 10, 17, 31, 38, 45],
      },
      {
        kind: 'cross',
        title: 'Step 2: Cross Satisfied Loop Lines (×)',
        instruction:
          "Row 2 and Row 6 each say '↻ 1' and already have their single shaded square in Col 4! Switch to Cross (×) and mark the remaining squares in Row 2 and Row 6.",
        focusLineIds: ['row_1', 'row_5'],
        targetCells: [7, 8, 9, 11, 12, 13, 35, 36, 37, 39, 40, 41],
      },
      {
        kind: 'fill',
        title: 'Step 3: Lock Trapped Center Runs',
        instruction:
          "Col 3 and Col 5 say '↻ 3', and your × barriers in Row 2 & Row 6 trap both 3-blocks right around Row 4! Switch to Fill (■) and shade those 4 squares.",
        focusLineIds: ['col_2', 'col_4'],
        targetCells: [16, 30, 18, 32],
      },
      {
        kind: 'pan_torus',
        title: 'Step 4: Shift the Seam (↻) to Inspect Borders',
        instruction:
          "Row 1 and Row 7 say '↻ 1 2'—meaning a '2'-block wraps across the border! Click any Shift Seam (◀ ▶ ▲ ▼) arrow at the bottom toolbar to slide the wrap-around seam.",
        focusLineIds: ['row_0', 'row_6'],
      },
      {
        kind: 'free_finish',
        title: 'Step 5: Your Turn — Wrap the Corner Starlight!',
        instruction:
          "Shade the corner squares that connect across the Left↔Right and Top↔Bottom seams to satisfy every '↻ 1 2' clue!",
        focusLineIds: ['row_0', 'row_6', 'col_0', 'col_6'],
      },
    ],
  },

  // =========================================================================
  // CHAPTER 4 — Hidden Clues: Fog + Cages (ch4_potion, 8×8)
  // =========================================================================
  ch4_potion: {
    levelId: 'ch4_potion',
    chapterId: 'ch4_fog_cages',
    modeTitle: 'Chapter 4 • Hidden Clues & Sum Cages',
    steps: [
      {
        kind: 'fill',
        title: 'Step 1: Dotted Sum Cages (0/4)',
        instruction:
          "Colored dotted cages show 'shaded/target' squares inside them. The top two '0/4' cages each hold 4 squares and need all 4 shaded—fill all 8 squares with Fill (■)!",
        focusCageIds: ['ch4_potion_cg_0', 'ch4_potion_cg_1'],
        targetCells: [3, 4, 11, 12, 26, 27, 34, 35],
      },
      {
        kind: 'cross',
        title: 'Step 2: Cross Completed Row 1 (×)',
        instruction:
          "Row 1 ('2') now has both shaded squares, and Col 1 & Col 8 say '0'! Switch to Cross (×) and cross out the 6 remaining squares in Row 1.",
        focusLineIds: ['row_0', 'col_0', 'col_7'],
        targetCells: [0, 1, 2, 5, 6, 7],
      },
      {
        kind: 'fill',
        title: "Step 3: Decode '?' and 'Σ' with Cages",
        instruction:
          "'?' hides one group's length (at least 1), while 'Σ' gives a line's total shaded squares regardless of grouping. Switch to Fill (■) and fill the remaining two '0/4' cages to anchor Col 3 ('? 5') and Col 6 ('Σ6')!",
        focusCageIds: ['ch4_potion_cg_2', 'ch4_potion_cg_3'],
        focusLineIds: ['col_2', 'col_5'],
        targetCells: [36, 37, 44, 45, 50, 51, 58, 59],
      },
      {
        kind: 'free_finish',
        title: 'Step 4: Your Turn — Brew the Starlight Elixir!',
        instruction:
          "Cross Col 1 & Col 8 ('0'), shade the '6' rows, and match Row 4's total sum ('Σ4') to finish the potion!",
        focusLineIds: ['row_3', 'row_4', 'row_5', 'row_6'],
      },
    ],
  },

  // =========================================================================
  // CHAPTER 5 — Single Island + No 2×2 (ch5_swan, 5×5)
  // =========================================================================
  ch5_swan: {
    levelId: 'ch5_swan',
    chapterId: 'ch5_island',
    modeTitle: 'Chapter 5 • Single Island & No 2×2',
    steps: [
      {
        kind: 'fill',
        title: 'Step 1: Two Global Rules — 1 Island & No 2×2',
        instruction:
          "Here ALL shaded squares must connect orthogonally into 1 single island, and NO 2×2 solid block is ever allowed! Shade Row 1 ('5') and Row 5 ('5') with Fill (■).",
        focusLineIds: ['row_0', 'row_4'],
        targetCells: [0, 1, 2, 3, 4, 20, 21, 22, 23, 24],
      },
      {
        kind: 'fill',
        title: 'Step 2: Extend the Island Neck',
        instruction:
          "Notice the status bar says '2 Separate Islands'—top and bottom must eventually connect! Col 4 says '3 1' (3 + gap + 1 = 5): shade Row 2 and Row 3 in Col 4.",
        focusLineIds: ['col_3'],
        targetCells: [8, 13],
      },
      {
        kind: 'cross',
        title: 'Step 3: Prevent Forbidden 2×2 Blocks (×)',
        instruction:
          "Shading next to Row 1 and Col 4 in Row 2 would create illegal 2×2 solid blocks (and Row 2's '1' is already done!). Switch to Cross (×) and mark the other 4 squares in Row 2.",
        focusLineIds: ['row_1'],
        targetCells: [5, 6, 7, 9],
      },
      {
        kind: 'free_finish',
        title: 'Step 4: Your Turn — Link Both Halves Into 1 Island!',
        instruction:
          "Use Col 2 ('1 3') and Row 3 ('3') to bridge the top and bottom halves into one unbroken Paper Swan!",
        focusLineIds: ['col_1', 'row_2'],
      },
    ],
  },

  // =========================================================================
  // CHAPTER 6 — Dual Grids (ch6_tea, Dual 6×6)
  // =========================================================================
  ch6_tea: {
    levelId: 'ch6_tea',
    chapterId: 'ch6_dual',
    modeTitle: 'Chapter 6 • Dual Linked Grids',
    steps: [
      {
        kind: 'cross',
        title: 'Step 1: Two Linked Grids, Zero Overlap',
        instruction:
          "Grid A and Grid B combine into one scene, so the same coordinate can NEVER be shaded on both grids! Start on Grid A: switch to Cross (×) and mark Col 5 & Col 6 ('0') in Row 2.",
        focusLineIds: ['dual_col_a_4', 'dual_col_a_5'],
        targetCells: [10, 11],
      },
      {
        kind: 'fill',
        title: 'Step 2: Mutual Exclusion Across Grids',
        instruction:
          "Grid A Row 2 needs '4' and only 4 squares remain! Switch to Fill (■) and shade them—watch how the matching squares on Grid B automatically cross out (×)!",
        focusLineIds: ['dual_row_a_1'],
        targetCells: [6, 7, 8, 9],
      },
      {
        kind: 'cross',
        title: 'Step 3: Cross Empty Columns on Grid B (×)',
        instruction:
          "Now look at Grid B on the right: Cols 1, 2, and 3 say '0'! Switch to Cross (×) and mark those 3 squares in Row 6 of Grid B.",
        focusLineIds: ['dual_col_b_0', 'dual_col_b_1', 'dual_col_b_2'],
        targetCells: [66, 67, 68],
      },
      {
        kind: 'fill',
        title: 'Step 4: Shade Grid B’s Partner Clues (■)',
        instruction:
          "Grid B Row 6 needs '3', and only 3 open squares remain! Switch to Fill (■) and shade them.",
        focusLineIds: ['dual_row_b_5'],
        targetCells: [69, 70, 71],
      },
      {
        kind: 'free_finish',
        title: 'Step 5: Your Turn — Fuse Both Grids!',
        instruction:
          'Solve the rest of Grid A and Grid B using each grid’s clues and mutual exclusion to combine the Teapot & Cup!',
      },
    ],
  },
};
