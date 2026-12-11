import { describe, expect, it } from 'vitest';
import { BUILTIN_CAMPAIGN_LEVELS } from '../../data/campaigns';
import { solvePuzzle, synthesizeCageRescue } from '../solver';
import {
  buildTopologyGraph,
  computeSolutionHash,
  extractExactTokens,
} from '../topology';
import { propagateLineExact } from '../linePropagator';
import {
  computeDailyStreaks,
  ensureAccurateSolvedStars,
  findNextUnsolvedLevel,
  repairTimerLeakProgress,
  resolveBestRecord,
} from '../../utils/mastery';
import {
  DEFAULT_SAVE_STATE,
  buildCloudSavePayload,
  mergeSaveStates,
} from '../../storage/saveStore';
import {
  CAMPAIGN_TUTORIAL_CHAPTER_IDS,
  INTERACTIVE_TUTORIALS,
  getAllTutorialsProgress,
  getChapterTutorialKey,
  isChapterUnlocked,
} from '../../components/tutorial/interactiveTutorials';
import {
  GeneratableMode,
  generateVerifiedPuzzle,
} from '../puzzleGenerator';
import {
  ALL_PIXEL_BLUEPRINTS,
  HEX_NATIVE_BLUEPRINTS,
  SINGLE_ISLAND_BLUEPRINTS,
} from '../pixelArtBlueprints';

describe('Eligram 5-Tier Zero-Guess Solver & 7-Chapter Campaign Audit', () => {
  it('verifies every built-in campaign level across all 6 modes solves 100% with ZERO guessing and balanced chapter difficulty', () => {
    expect(BUILTIN_CAMPAIGN_LEVELS.length).toBe(72);

    const chapterIds = [
      'ch1_classics',
      'ch2_hex',
      'ch3_torus',
      'ch4_fog_cages',
      'ch5_island',
      'ch6_dual',
    ];
    for (const chId of chapterIds) {
      const chLevels = BUILTIN_CAMPAIGN_LEVELS.filter((l) => l.chapterId === chId);
      expect(chLevels.length, `${chId} must have 12 puzzles`).toBe(12);
      const distinctTiers = new Set(chLevels.map((l) => l.difficulty.maxTier));
      expect(
        distinctTiers.size,
        `${chId} must span all 5 difficulty tiers (T1..T5)`
      ).toBe(5);
      for (let i = 1; i < chLevels.length; i++) {
        expect(
          chLevels[i].difficulty.maxTier,
          `${chId} must be ordered smoothly from easiest to hardest (${chLevels[i - 1].id} -> ${chLevels[i].id})`
        ).toBeGreaterThanOrEqual(chLevels[i - 1].difficulty.maxTier);
      }
    }

    for (const level of BUILTIN_CAMPAIGN_LEVELS) {
      const report = solvePuzzle(level, undefined, 5);
      expect(
        report.contradiction,
        `Level ${level.id} should not contradict`
      ).toBe(false);
      expect(
        report.solved,
        `Level ${level.id} (${level.modeTag}) must be 100% zero-guess solvable`
      ).toBe(true);

      const solvedBinary = report.board.map((v) => (v === 1 ? 1 : 0));
      expect(computeSolutionHash(solvedBinary)).toBe(level.solutionHash);
      expect(
        level.difficulty,
        `Level ${level.id} precomputed difficulty must match solver`
      ).toEqual(report.humanDifficulty);

      // Chapter 1 must contain ZERO '0' rows or columns!
      if (level.chapterId === 'ch1_classics') {
        for (const line of level.lines) {
          expect(
            line.tokens?.length ?? 0,
            `Chapter 1 level ${level.id} line ${line.id} must not be a 0 clue`
          ).toBeGreaterThan(0);
        }
      }

      // Dual and Hex boards do not render cages, so they must have 0 cages!
      if (level.topology.kind === 'dual' || level.topology.kind === 'hex') {
        expect(
          level.cages.length,
          `Level ${level.id} (${level.topology.kind}) must have 0 cages`
        ).toBe(0);
      }

      // Verify all Torus puzzles wrap on BOTH X and Y axes and actively wrap across both seams!
      if (level.modeTag === 'torus') {
        expect(level.topology.kind).toBe('square');
        if (level.topology.kind === 'square') {
          expect(level.topology.wrapX, `${level.id} wrapX`).toBe(true);
          expect(level.topology.wrapY, `${level.id} wrapY`).toBe(true);
          const W = level.topology.width;
          const H = level.topology.height;
          let hasHorizWrap = false;
          let hasVertWrap = false;
          for (let r = 0; r < H; r++) {
            if (solvedBinary[r * W + 0] === 1 && solvedBinary[r * W + (W - 1)] === 1) {
              hasHorizWrap = true;
            }
          }
          for (let c = 0; c < W; c++) {
            if (solvedBinary[0 * W + c] === 1 && solvedBinary[(H - 1) * W + c] === 1) {
              hasVertWrap = true;
            }
          }
          expect(hasHorizWrap, `${level.id} must wrap left-to-right`).toBe(true);
          expect(hasVertWrap, `${level.id} must wrap bottom-to-top`).toBe(true);
        }
      }

      // Extra topological invariant check for Single Island + No 2x2 levels
      if (level.rules.singleIsland || level.rules.forbid2x2Filled) {
        const graph = buildTopologyGraph(level.topology);
        if (level.rules.forbid2x2Filled) {
          for (const quad of graph.quads2x2) {
            const ones = quad.filter((idx) => solvedBinary[idx] === 1).length;
            expect(
              ones,
              `Level ${level.id} must have zero 2x2 solid blocks`
            ).toBeLessThan(4);
          }
        }
        if (level.rules.singleIsland) {
          const filled = solvedBinary
            .map((v, i) => (v === 1 ? i : -1))
            .filter((i) => i >= 0);
          const visited = new Set<number>([filled[0]]);
          const queue = [filled[0]];
          while (queue.length > 0) {
            const cur = queue.shift()!;
            for (const nb of graph.neighbors[cur]) {
              if (solvedBinary[nb] === 1 && !visited.has(nb)) {
                visited.add(nb);
                queue.push(nb);
              }
            }
          }
          expect(
            visited.size,
            `Level ${level.id} filled squares must form 1 connected island`
          ).toBe(filled.length);
        }
      }
    }
  });

  it('extracts and propagates seam-wrapping Torus cyclic runs accurately', () => {
    // [1, 1, 0, 1, 0, 1] -> run of 1 at index 3, and wrapped run of 3 starting at index 5 (5,0,1)
    const bits = [1, 1, 0, 1, 0, 1];
    const tokens = extractExactTokens(bits, true);
    expect(tokens).toEqual([
      { type: 'exact', length: 1 },
      { type: 'exact', length: 3 },
    ]);

    // Given partial board where cell 5 and cell 0 are filled (1) and cell 3 is filled (1),
    // cyclic propagator must know cell 2 and cell 4 are crossed (2)
    const partial = new Uint8Array([1, 0, 0, 1, 0, 1]);
    const res = propagateLineExact(partial, {
      id: 'torus_test',
      axis: 'row',
      label: 'Row 1',
      coordIndex: 0,
      cells: [0, 1, 2, 3, 4, 5],
      cyclic: true,
      tokens,
    });
    expect(res.contradiction).toBe(false);
    const byCell = new Map(res.deductions.map((d) => [d.cellIndex, d.state]));
    expect(byCell.get(1)).toBe(1);
    expect(byCell.get(2)).toBe(2);
    expect(byCell.get(4)).toBe(2);

    // Rotated valid cyclic placement [x, 1, 1, 1, x, 1] (3 at 1..3, 1 at 5)
    // must ALSO satisfy ↻ 1 3 without depending on canonical index 0!
    const rotatedValid = new Uint8Array([2, 1, 1, 1, 2, 1]);
    const rotCheck = propagateLineExact(rotatedValid, {
      id: 'torus_rot_test',
      axis: 'row',
      label: 'Row 1',
      coordIndex: 0,
      cells: [0, 1, 2, 3, 4, 5],
      cyclic: true,
      tokens,
    });
    expect(rotCheck.contradiction).toBe(false);
  });

  it('rescues an ambiguous 2x2 switching-component custom pixel art with zero pixel edits', () => {
    // Classic 4x4 diagonal switching ambiguity: [1,0,0,0 / 0,1,0,0 / 0,0,1,0 / 0,0,0,1]
    const ambiguousBits = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];
    const rescue = synthesizeCageRescue(
      { kind: 'square', width: 4, height: 4 },
      ambiguousBits
    );
    expect(rescue.ambiguousBefore.length).toBe(16);
    expect(rescue.solved).toBe(true);
    expect(rescue.cages.length).toBeGreaterThan(0);
    expect(
      rescue.report.board.map((v) => (v === 1 ? 1 : 0))
    ).toEqual(ambiguousBits);
  });

  it('repairs Next-Level leaked bestSeconds (e.g. Strawberry 0:19 -> Origami Crane 3:30) and prioritizes higher-star PBs', () => {
    const corrupted = {
      ch1_strawberry: {
        status: 'solved' as const,
        cells: [],
        whatIfStack: [],
        manualClueStrikes: [],
        elapsedSeconds: 19,
        hintsUsed: 0,
        bestSeconds: 19,
        bestStars: 3 as const,
      },
      ch1_crane: {
        status: 'solved' as const,
        cells: [],
        whatIfStack: [],
        manualClueStrikes: [],
        elapsedSeconds: 210, // 3:30 actual solve time
        hintsUsed: 0,
        bestSeconds: 19, // leaked from ch1_strawberry via Next Level
        bestStars: 3 as const,
      },
      ch1_toadstool: {
        status: 'unstarted' as const,
        cells: [],
        whatIfStack: [],
        manualClueStrikes: [],
        elapsedSeconds: 0,
        bestSeconds: 210, // ghost leak on unsolved next level
        bestStars: 3 as const,
      },
    };

    const repaired = repairTimerLeakProgress(corrupted, BUILTIN_CAMPAIGN_LEVELS);
    expect(repaired.ch1_strawberry.bestSeconds).toBe(19);
    expect(repaired.ch1_crane.bestSeconds).toBe(210);
    expect(repaired.ch1_crane.bestStars).toBe(3);
    expect(repaired.ch1_toadstool.bestSeconds).toBeUndefined();
    expect(repaired.ch1_toadstool.bestStars).toBeUndefined();

    // Upgrading from a 2★ hint run (19s) to a legitimate 3★ 0-hint run (210s) replaces bestSeconds
    const upgraded = resolveBestRecord(
      {
        status: 'solved',
        cells: [],
        whatIfStack: [],
        manualClueStrikes: [],
        elapsedSeconds: 19,
        hintsUsed: 3,
        bestSeconds: 19,
        bestStars: 2,
      },
      210,
      3
    );
    expect(upgraded).toEqual({ bestSeconds: 210, bestStars: 3 });
  });

  it('merges PC and Phone campaign progress without losing solves, best times, bookmarks, or local photos', () => {
    const pcSave = {
      ...DEFAULT_SAVE_STATE,
      unlimitedBestStreak: 7,
      bookmarkedCommunityIds: ['uuid-1'],
      progressByLevel: {
        ch1_strawberry: {
          status: 'solved' as const,
          cells: [1, 2, 1],
          whatIfStack: [],
          manualClueStrikes: [],
          elapsedSeconds: 42,
          bestSeconds: 42,
          bestStars: 3 as const,
        },
        ch1_crane: {
          status: 'in_progress' as const,
          cells: [1, 0, 0, 0],
          whatIfStack: [],
          manualClueStrikes: [],
          elapsedSeconds: 30,
        },
      },
      customLevels: [
        {
          ...BUILTIN_CAMPAIGN_LEVELS[0],
          id: 'custom_1',
          reveal: {
            title: 'My Cat',
            collection: 'Custom',
            palette: ['#ffffff', '#111111'],
            colorGrid: [0, 1],
            referencePhotoDataUrl: 'data:image/jpeg;base64,LOCALPHOTO',
          },
        },
      ],
    };

    const phoneRemotePayload = buildCloudSavePayload({
      ...DEFAULT_SAVE_STATE,
      displayName: 'mr swabe',
      unlimitedBestStreak: 14,
      bookmarkedCommunityIds: ['uuid-2'],
      progressByLevel: {
        ch1_strawberry: {
          status: 'solved',
          cells: [1, 2, 1],
          whatIfStack: [],
          manualClueStrikes: [],
          elapsedSeconds: 35,
          bestSeconds: 35,
          bestStars: 3,
        },
        ch1_crane: {
          status: 'solved',
          cells: [1, 1, 2, 1],
          whatIfStack: [],
          manualClueStrikes: [],
          elapsedSeconds: 150,
          bestSeconds: 150,
          bestStars: 3,
        },
      },
      customLevels: pcSave.customLevels,
    });

    // Cloud payload strips raw base64 reference photo to prevent DB bloat
    expect(
      phoneRemotePayload.customLevels?.[0]?.reveal?.referencePhotoDataUrl
    ).toBeUndefined();

    const merged = mergeSaveStates(pcSave, phoneRemotePayload);
    expect(merged.displayName).toBe('mr swabe');
    expect(merged.unlimitedBestStreak).toBe(14);
    expect(merged.bookmarkedCommunityIds).toEqual(['uuid-1', 'uuid-2']);
    expect(merged.progressByLevel.ch1_strawberry.bestSeconds).toBe(35);
    expect(merged.progressByLevel.ch1_crane.status).toBe('solved');
    expect(merged.progressByLevel.ch1_crane.bestSeconds).toBe(150);
    // Local referencePhotoDataUrl is preserved on the device that imported it
    expect(merged.customLevels[0].reveal?.referencePhotoDataUrl).toBe(
      'data:image/jpeg;base64,LOCALPHOTO'
    );

    // Legacy pre-star solves (bestStars: undefined, hintsUsed: undefined) never degrade to 1★
    const legacyMerged = mergeSaveStates(
      {
        ...DEFAULT_SAVE_STATE,
        progressByLevel: {
          ch1_sailboat: {
            status: 'solved',
            cells: [],
            whatIfStack: [],
            manualClueStrikes: [],
            elapsedSeconds: 32,
            bestSeconds: 32,
            bestStars: 1, // corrupted by old ?? 1 fallback
          },
        },
      },
      {
        progressByLevel: {
          ch1_sailboat: {
            status: 'solved',
            cells: [],
            whatIfStack: [],
            manualClueStrikes: [],
            elapsedSeconds: 32,
            bestSeconds: 32,
          },
        },
      }
    );
    const repairedStars = ensureAccurateSolvedStars(
      legacyMerged.progressByLevel,
      BUILTIN_CAMPAIGN_LEVELS
    );
    expect(repairedStars.ch1_sailboat.bestStars).toBe(3);
  });

  it('skips already-solved puzzles on Next Puzzle and returns undefined when none remain', () => {
    const ch1 = BUILTIN_CAMPAIGN_LEVELS.filter(
      (l) => l.chapterId === 'ch1_classics'
    );
    const ch2 = BUILTIN_CAMPAIGN_LEVELS.filter(
      (l) => l.chapterId === 'ch2_hex'
    );
    const solvedEntry = {
      status: 'solved' as const,
      cells: [],
      whatIfStack: [],
      manualClueStrikes: [],
      elapsedSeconds: 30,
      bestSeconds: 30,
      bestStars: 3 as const,
    };

    // Puzzle 3 solved earlier; player finishes Puzzle 2 -> jumps straight to Puzzle 4 (skipping Puzzle 3)
    const afterSolving2 = findNextUnsolvedLevel(
      ch1[1],
      BUILTIN_CAMPAIGN_LEVELS,
      {
        [ch1[1].id]: solvedEntry,
        [ch1[2].id]: solvedEntry,
      },
      'all'
    );
    expect(afterSolving2?.id).toBe(ch1[3].id);

    // Puzzles 2..12 solved in Ch1 while Puzzle 1 is still unsolved -> wraps to Puzzle 1
    const ch1ExceptFirst = Object.fromEntries(
      ch1.slice(1).map((l) => [l.id, solvedEntry])
    );
    expect(
      findNextUnsolvedLevel(
        ch1[11],
        BUILTIN_CAMPAIGN_LEVELS,
        ch1ExceptFirst,
        'ch1_classics'
      )?.id
    ).toBe(ch1[0].id);

    // All 12 puzzles in Ch1 solved:
    // - Inside Ch1 filter: returns undefined (no Next Puzzle button)
    // - In 'all' overview: advances to Ch2 #1
    const allCh1Solved = Object.fromEntries(
      ch1.map((l) => [l.id, solvedEntry])
    );
    expect(
      findNextUnsolvedLevel(
        ch1[0],
        BUILTIN_CAMPAIGN_LEVELS,
        allCh1Solved,
        'ch1_classics'
      )
    ).toBeUndefined();
    expect(
      findNextUnsolvedLevel(
        ch1[0],
        BUILTIN_CAMPAIGN_LEVELS,
        allCh1Solved,
        'all'
      )?.id
    ).toBe(ch2[0].id);

    // All 72 campaign puzzles solved -> returns undefined everywhere
    const allSolved = Object.fromEntries(
      BUILTIN_CAMPAIGN_LEVELS.map((l) => [l.id, solvedEntry])
    );
    expect(
      findNextUnsolvedLevel(ch1[5], BUILTIN_CAMPAIGN_LEVELS, allSolved, 'all')
    ).toBeUndefined();
  });

  it('verifies every chapter #1 puzzle has a valid hands-on step-by-step tutorial and gates #2..#12', () => {
    const chapterIds = [
      'ch1_classics',
      'ch2_hex',
      'ch3_torus',
      'ch4_fog_cages',
      'ch5_island',
      'ch6_dual',
    ];

    for (const chId of chapterIds) {
      const chLevels = BUILTIN_CAMPAIGN_LEVELS.filter(
        (l) => l.chapterId === chId
      );
      const firstLevel = chLevels[0];
      const spec = INTERACTIVE_TUTORIALS[firstLevel.id];
      expect(
        spec,
        `First puzzle ${firstLevel.id} of ${chId} must have an interactive tutorial`
      ).toBeDefined();
      expect(spec.chapterId).toBe(chId);
      expect(spec.steps.length).toBeGreaterThanOrEqual(4);

      // Gatekeeping: locked initially, unlocked on solving #1 or skipping tutorial
      expect(isChapterUnlocked(chId, chLevels, {}, [])).toBe(false);
      expect(
        isChapterUnlocked(chId, chLevels, {}, [getChapterTutorialKey(chId)])
      ).toBe(true);
      expect(
        isChapterUnlocked(
          chId,
          chLevels,
          {
            [firstLevel.id]: {
              status: 'solved',
              cells: [],
              whatIfStack: [],
              manualClueStrikes: [],
              elapsedSeconds: 20,
            },
          },
          []
        )
      ).toBe(true);

      // Verify every step's targetCells and focus IDs match the true zero-guess solution!
      const solved = solvePuzzle(firstLevel, undefined, 5);
      expect(solved.solved).toBe(true);
      const lineIdSet = new Set(firstLevel.lines.map((l) => l.id));
      const cageIdSet = new Set(firstLevel.cages.map((cg) => cg.id));

      for (const step of spec.steps) {
        for (const lid of step.focusLineIds ?? []) {
          expect(
            lineIdSet.has(lid),
            `Tutorial ${firstLevel.id} step "${step.title}" references valid line ${lid}`
          ).toBe(true);
        }
        for (const cid of step.focusCageIds ?? []) {
          expect(
            cageIdSet.has(cid),
            `Tutorial ${firstLevel.id} step "${step.title}" references valid cage ${cid}`
          ).toBe(true);
        }
        if (step.kind === 'fill' || step.kind === 'cross') {
          const expectedVal = step.kind === 'fill' ? 1 : 2;
          expect(step.targetCells && step.targetCells.length > 0).toBe(true);
          for (const cellIdx of step.targetCells ?? []) {
            expect(
              solved.board[cellIdx],
              `Tutorial ${firstLevel.id} step "${step.title}" cell ${cellIdx} must match true solution`
            ).toBe(expectedVal);
          }
        }
      }
    }
  });

  it('generates deterministic zero-guess Daily puzzles across a full 7-day week and reproducible Unlimited seed codes', () => {
    const weekDates = [
      '2026-12-07', // Mon - standard
      '2026-12-08', // Tue - hex
      '2026-12-09', // Wed - torus
      '2026-12-10', // Thu - fog_cages
      '2026-12-11', // Fri - single_island
      '2026-12-12', // Sat - dual_linked
      '2026-12-13', // Sun - showcase
    ];
    const seenModes = new Set<string>();

    for (const dt of weekDates) {
      const a = generateVerifiedPuzzle({ kind: 'daily', dailyDate: dt });
      const b = generateVerifiedPuzzle({ kind: 'daily', dailyDate: dt });
      expect(a.level.solutionHash).toBe(b.level.solutionHash);
      seenModes.add(a.resolvedMode);

      const rep = solvePuzzle(a.level, undefined, 5);
      expect(rep.contradiction).toBe(false);
      expect(rep.solved, `Daily ${dt} (${a.resolvedMode}) must solve zero-guess`).toBe(true);
    }
    expect(seenModes.size).toBe(6);

    // Unlimited Mode across all 6 modes + exact seed reproduction
    const modes: GeneratableMode[] = [
      'standard',
      'hex',
      'torus',
      'fog_cages',
      'single_island',
      'dual_linked',
    ];
    for (const m of modes) {
      const generated = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: m,
        tier: 3,
      });
      const rep = solvePuzzle(generated.level, undefined, 5);
      expect(rep.solved, `Unlimited ${m} (${generated.seedCode})`).toBe(true);
      expect(generated.level.unlimitedMeta?.solutionBits).toEqual(
        rep.board.map((v) => (v === 1 ? 1 : 0))
      );
      if (m === 'hex' || m === 'dual_linked') {
        expect(generated.level.cages.length).toBe(0);
      }

      // Sharing seedCode reproduces the exact same board!
      const replayedFromSeed = generateVerifiedPuzzle({
        kind: 'unlimited',
        seedCode: generated.seedCode,
      });
      expect(replayedFromSeed.level.solutionHash).toBe(
        generated.level.solutionHash
      );
      expect(replayedFromSeed.resolvedMode).toBe(generated.resolvedMode);
    }

    // 6-Chapter Tutorial Gate + Daily Streak computation
    const fiveSeen = CAMPAIGN_TUTORIAL_CHAPTER_IDS.slice(0, 5).map((id) =>
      getChapterTutorialKey(id)
    );
    const allSixSeen = CAMPAIGN_TUTORIAL_CHAPTER_IDS.map((id) =>
      getChapterTutorialKey(id)
    );
    expect(
      getAllTutorialsProgress(BUILTIN_CAMPAIGN_LEVELS, {}, fiveSeen).allCompleted
    ).toBe(false);
    expect(
      getAllTutorialsProgress(BUILTIN_CAMPAIGN_LEVELS, {}, allSixSeen)
        .allCompleted
    ).toBe(true);

    const streaks = computeDailyStreaks(
      {
        '2026-11-28': { seconds: 45, stars: 3, hintsUsed: 0, solvedAt: '' },
        '2026-11-29': { seconds: 50, stars: 3, hintsUsed: 0, solvedAt: '' },
        '2026-11-30': { seconds: 55, stars: 3, hintsUsed: 0, solvedAt: '' },
        '2026-12-02': { seconds: 40, stars: 3, hintsUsed: 0, solvedAt: '' },
      },
      '2026-12-02'
    );
    expect(streaks.currentStreak).toBe(1);
    expect(streaks.bestStreak).toBe(3);
    expect(streaks.solvedToday).toBe(true);
  });

  it('strictly excludes disabled puzzle types and difficulty tiers in Unlimited Mode while preserving seed replay', () => {
    const excludedModes: GeneratableMode[] = [
      'hex',
      'torus',
      'fog_cages',
      'dual_linked',
    ];
    const excludedTiers: (1 | 2 | 3 | 4 | 5)[] = [1, 4, 5];

    for (let i = 0; i < 8; i++) {
      const rolled = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: 'random',
        tier: 'random',
        excludedModes,
        excludedTiers,
      });

      expect(excludedModes.includes(rolled.resolvedMode)).toBe(false);
      expect(['standard', 'single_island']).toContain(rolled.resolvedMode);
      expect(excludedTiers.includes(rolled.level.difficulty.maxTier)).toBe(
        false
      );
      expect([2, 3]).toContain(rolled.level.difficulty.maxTier);

      // Shared seed still reproduces exact same solution without needing exclusion prefs
      const replayed = generateVerifiedPuzzle({
        kind: 'unlimited',
        seedCode: rolled.seedCode,
      });
      expect(replayed.level.solutionHash).toBe(rolled.level.solutionHash);
    }

    // Extreme single-remaining tier + mode check (Dual T1 Gentle only)
    const gentleDualOnly = generateVerifiedPuzzle({
      kind: 'unlimited',
      mode: 'random',
      tier: 'random',
      excludedModes: ['standard', 'hex', 'torus', 'fog_cages', 'single_island'],
      excludedTiers: [2, 3, 4, 5],
    });
    expect(gentleDualOnly.resolvedMode).toBe('dual_linked');
    expect(gentleDualOnly.level.difficulty.maxTier).toBe(1);
  });

  it('audits all curated pixel-art, native-hex & single-island blueprints and verifies recognizable multi-color Unlimited reveals', () => {
    expect(ALL_PIXEL_BLUEPRINTS.length).toBeGreaterThanOrEqual(150);
    expect(SINGLE_ISLAND_BLUEPRINTS.length).toBeGreaterThanOrEqual(60);
    expect(HEX_NATIVE_BLUEPRINTS.length).toBeGreaterThanOrEqual(30);

    const knownBaseTitles = new Set<string>();

    const assertHighContrastColorways = (
      bpId: string,
      rows: string[],
      colorways: { palette: [string, string, string, string] }[]
    ) => {
      const usedDigits = new Set<number>();
      for (const r of rows) {
        for (const ch of r) {
          if (ch === '1' || ch === '2' || ch === '3') usedDigits.add(Number(ch));
        }
      }
      const toRgb = (hex: string): [number, number, number] => {
        const n = parseInt(hex.replace('#', ''), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      colorways.forEach((cw, cwIdx) => {
        const bgRgb = toRgb(cw.palette[0]);
        const bgLum = lum(bgRgb);
        for (const d of usedDigits) {
          const fgRgb = toRgb(cw.palette[d]);
          const fgLum = lum(fgRgb);
          const cr =
            (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
          const dist = Math.hypot(
            bgRgb[0] - fgRgb[0],
            bgRgb[1] - fgRgb[1],
            bgRgb[2] - fgRgb[2]
          );
          expect(
            cr >= 1.38 || dist >= 70,
            `Blueprint ${bpId} cw#${cwIdx} color[${d}]=${cw.palette[d]} must contrast clearly against bg=${cw.palette[0]} (cr=${cr.toFixed(2)}, dist=${dist.toFixed(0)})`
          ).toBe(true);
        }
      });
    };

    for (const hbp of HEX_NATIVE_BLUEPRINTS) {
      knownBaseTitles.add(hbp.title);
      const R = hbp.radius;
      expect(hbp.rows.length, `Hex blueprint ${hbp.id} row count`).toBe(
        2 * R - 1
      );
      let filledCount = 0;
      hbp.rows.forEach((rawRow, idx) => {
        const r = idx - (R - 1);
        const expectedLen = 2 * R - 1 - Math.abs(r);
        const stripped = rawRow.replace(/\s+/g, '');
        expect(
          stripped.length,
          `Hex blueprint ${hbp.id} row r=${r} width`
        ).toBe(expectedLen);
        for (const ch of stripped) {
          expect(['.', '1', '2', '3']).toContain(ch);
          if (ch !== '.') filledCount++;
        }
      });
      expect(
        filledCount,
        `Hex blueprint ${hbp.id} must not be empty`
      ).toBeGreaterThan(5);
      expect(hbp.colorways.length).toBeGreaterThanOrEqual(1);
      assertHighContrastColorways(hbp.id, hbp.rows, hbp.colorways);
    }

    for (const bp of ALL_PIXEL_BLUEPRINTS) {
      knownBaseTitles.add(bp.title);
      expect(bp.rows.length, `Blueprint ${bp.id} row count`).toBe(bp.size);
      let filledCount = 0;
      for (const r of bp.rows) {
        expect(r.length, `Blueprint ${bp.id} row width`).toBe(bp.size);
        for (const ch of r) {
          expect(['.', '1', '2', '3']).toContain(ch);
          if (ch !== '.') filledCount++;
        }
      }
      expect(filledCount, `Blueprint ${bp.id} must not be empty`).toBeGreaterThan(
        4
      );
      expect(bp.colorways.length).toBeGreaterThanOrEqual(1);
      assertHighContrastColorways(bp.id, bp.rows, bp.colorways);
    }

    for (const ibp of SINGLE_ISLAND_BLUEPRINTS) {
      knownBaseTitles.add(ibp.title);
      assertHighContrastColorways(ibp.id, ibp.rows, ibp.colorways);
      expect(ibp.rows.length, `Island blueprint ${ibp.id} row count`).toBe(
        ibp.size
      );
      const S = ibp.size;
      const graph = buildTopologyGraph({ kind: 'square', width: S, height: S });
      const bits: number[] = [];
      for (const r of ibp.rows) {
        expect(r.length, `Island blueprint ${ibp.id} row width`).toBe(S);
        for (const ch of r) {
          expect(['.', '1', '2', '3']).toContain(ch);
          bits.push(ch !== '.' ? 1 : 0);
        }
      }

      // Zero 2x2 solid blocks
      for (const quad of graph.quads2x2) {
        const solid =
          bits[quad[0]] === 1 &&
          bits[quad[1]] === 1 &&
          bits[quad[2]] === 1 &&
          bits[quad[3]] === 1;
        expect(
          solid,
          `Island blueprint ${ibp.id} must have zero 2x2 solid blocks`
        ).toBe(false);
      }

      // Single orthogonally connected component
      const filled = bits
        .map((v, idx) => (v === 1 ? idx : -1))
        .filter((idx) => idx >= 0);
      expect(filled.length).toBeGreaterThan(4);
      const visited = new Set<number>([filled[0]]);
      const q = [filled[0]];
      while (q.length > 0) {
        const cur = q.shift()!;
        for (const nb of graph.neighbors[cur]) {
          if (bits[nb] === 1 && !visited.has(nb)) {
            visited.add(nb);
            q.push(nb);
          }
        }
      }
      expect(
        visited.size,
        `Island blueprint ${ibp.id} must be 1 connected orthogonal island`
      ).toBe(filled.length);
    }

    // Verify generated Unlimited puzzles across all 6 modes carry curated titles & synced colorGrids
    const modes: GeneratableMode[] = [
      'standard',
      'hex',
      'torus',
      'fog_cages',
      'single_island',
      'dual_linked',
    ];
    for (const mode of modes) {
      const gen = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode,
        tier: 'random',
      });
      const reveal = gen.level.reveal!;
      expect(reveal).toBeDefined();
      const matchesCurated = Array.from(knownBaseTitles).some((t) =>
        reveal.title.endsWith(t)
      );
      expect(
        matchesCurated,
        `Generated ${mode} title "${reveal.title}" must come from curated subjects`
      ).toBe(true);

      const solvedBits = gen.level.unlimitedMeta!.solutionBits;
      if (gen.level.topology.kind === 'dual') {
        const N = gen.level.topology.width * gen.level.topology.height;
        const merged = reveal.dualMergedGrid!;
        expect(merged.length).toBe(N);
        for (let i = 0; i < N; i++) {
          const anyFilled = solvedBits[i] === 1 || solvedBits[N + i] === 1;
          expect(merged[i] > 0).toBe(anyFilled);
        }
      } else {
        expect(reveal.colorGrid.length).toBe(solvedBits.length);
        for (let i = 0; i < solvedBits.length; i++) {
          expect(reveal.colorGrid[i] > 0).toBe(solvedBits[i] === 1);
        }
      }
    }
  });

  it('never repeats Unlimited boards across consecutive runs and preserves deterministic seed replay', () => {
    const seenHashes: string[] = [];
    const seenSubjects: string[] = [];

    // Simulate 60 consecutive Unlimited boards across runs (Random Mix) — zero hash or subject repeats!
    for (let i = 0; i < 60; i++) {
      const gen = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: 'random',
        tier: 'random',
        avoidHashes: seenHashes,
        avoidSubjects: seenSubjects,
      });
      expect(seenHashes).not.toContain(gen.level.solutionHash);
      const subj = gen.level.unlimitedMeta?.subjectKey ?? '';
      expect(subj.length).toBeGreaterThan(0);
      expect(seenSubjects).not.toContain(subj);

      seenHashes.push(gen.level.solutionHash);
      seenSubjects.push(subj);

      // Replaying via shared seedCode reproduces the exact same board even with history populated
      if (i === 0 || i === 25) {
        const replayed = generateVerifiedPuzzle({
          kind: 'unlimited',
          seedCode: gen.seedCode,
          avoidHashes: seenHashes,
          avoidSubjects: seenSubjects,
        });
        expect(replayed.level.solutionHash).toBe(gen.level.solutionHash);
      }
    }

    // Verify 12 consecutive Hex T5 puzzles have intact, connected interior illustrations (not shredded dots!)
    const hexT5Hashes: string[] = [];
    const hexT5Subjects: string[] = [];
    for (let i = 0; i < 12; i++) {
      const hexT5 = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: 'hex',
        tier: 'random',
        excludedTiers: [1, 2, 3, 4],
        avoidHashes: hexT5Hashes,
        avoidSubjects: hexT5Subjects,
      });
      expect(hexT5.level.difficulty.maxTier).toBe(5);
      expect(hexT5.level.topology.kind).toBe('hex');
      if (hexT5.level.topology.kind === 'hex') {
        expect(hexT5.level.topology.radius).toBeGreaterThanOrEqual(7);
      }
      const graph = buildTopologyGraph(hexT5.level.topology);
      const bits = hexT5.level.unlimitedMeta!.solutionBits;
      const allFilled = graph.coords.filter((c) => bits[c.index] === 1);
      expect(allFilled.length).toBeGreaterThanOrEqual(18);
      const connectedAll = allFilled.filter((c) =>
        graph.neighbors[c.index].some((nb) => bits[nb] === 1)
      );
      // Across ALL filled cells (including outer rings), >=88% must connect cleanly (zero floating rim dots or Swiss-cheese shredding!)
      expect(
        connectedAll.length / allFilled.length
      ).toBeGreaterThanOrEqual(0.88);

      hexT5Hashes.push(hexT5.level.solutionHash);
      if (hexT5.level.unlimitedMeta?.subjectKey) {
        hexT5Subjects.push(hexT5.level.unlimitedMeta.subjectKey);
      }
    }
    expect(new Set(hexT5Subjects).size).toBe(12);

    // Even when locked to a single mode & higher tiers (e.g. Single Island T3..T5), 14 consecutive boards never repeat a hash
    const narrowHashes: string[] = [];
    const narrowSubjects: string[] = [];
    for (let i = 0; i < 14; i++) {
      const gen = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: 'single_island',
        tier: 'random',
        excludedTiers: [1, 2],
        avoidHashes: narrowHashes,
        avoidSubjects: narrowSubjects,
      });
      expect(narrowHashes).not.toContain(gen.level.solutionHash);
      narrowHashes.push(gen.level.solutionHash);
      if (gen.level.unlimitedMeta?.subjectKey) {
        narrowSubjects.push(gen.level.unlimitedMeta.subjectKey);
      }
    }
    expect(new Set(narrowSubjects).size).toBeGreaterThanOrEqual(10);
  });

  it('strictly honors single-tier isolation (e.g. T1-4 excluded -> only T5) across modes', () => {
    const allTiers: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];
    const allModes: GeneratableMode[] = [
      'standard',
      'hex',
      'torus',
      'fog_cages',
      'single_island',
      'dual_linked',
    ];

    // Verify 10 rolls with T1..T4 excluded (only T5 allowed!) never leak T1..T4
    for (let i = 0; i < 10; i++) {
      const gen = generateVerifiedPuzzle({
        kind: 'unlimited',
        mode: 'random',
        tier: 'random',
        excludedTiers: [1, 2, 3, 4],
      });
      expect(gen.level.difficulty.maxTier).toBe(5);
    }

    // Verify every single isolated tier (1..5) in Random Mix and per-mode T5 / T1
    for (const onlyTier of allTiers) {
      const excluded = allTiers.filter((t) => t !== onlyTier);
      for (let k = 0; k < 3; k++) {
        const gen = generateVerifiedPuzzle({
          kind: 'unlimited',
          mode: 'random',
          tier: 'random',
          excludedTiers: excluded,
        });
        expect(
          gen.level.difficulty.maxTier,
          `Random Mix with only T${onlyTier} allowed`
        ).toBe(onlyTier);
      }
    }

    // Verify ALL 30 (mode x singleAllowedTier) combinations with 4 tiers excluded!
    for (const mode of allModes) {
      for (const onlyTier of allTiers) {
        const excluded = allTiers.filter((t) => t !== onlyTier);
        const gen = generateVerifiedPuzzle({
          kind: 'unlimited',
          mode,
          tier: 'random',
          excludedTiers: excluded,
        });
        expect(
          gen.level.difficulty.maxTier,
          `Mode ${mode} with only T${onlyTier} allowed must return T${onlyTier}`
        ).toBe(onlyTier);
      }
    }
  });
});
