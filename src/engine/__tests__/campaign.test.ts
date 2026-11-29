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
  ensureAccurateSolvedStars,
  repairTimerLeakProgress,
  resolveBestRecord,
} from '../../utils/mastery';
import {
  DEFAULT_SAVE_STATE,
  buildCloudSavePayload,
  mergeSaveStates,
} from '../../storage/saveStore';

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
});
