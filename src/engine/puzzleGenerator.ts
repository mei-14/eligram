import {
  CageConstraint,
  EligramLevel,
  GlobalRules,
  LineConstraint,
  PixelArtReveal,
  TopologySpec,
} from '../types/eligram';
import {
  TopologyGraph,
  buildTopologyGraph,
  colorCagesPlanar,
  computeSolutionHash,
  deriveStandardLines,
} from './topology';
import { solvePuzzle } from './solver';
import { getLevelParSeconds } from '../utils/mastery';
import {
  ALL_DIFFICULTY_TIERS,
  ALL_GENERATABLE_MODES,
  GeneratableMode,
  GeneratePuzzleOptions,
  MODE_DISPLAY_LABELS,
  UnlimitedDifficultyTier,
  UnlimitedModeChoice,
  UnlimitedTierChoice,
  getDailyScheduleForDate,
  getTodayUtcDateString,
} from './arenaMeta';
import {
  pickNativeHexBlueprint,
  pickSquareBlueprintForSize,
  rasterizeDualBlueprint,
  rasterizeHexBlueprint,
  rasterizeNativeHexBlueprint,
  rasterizeSingleIslandBlueprint,
  rasterizeSquareBlueprint,
  rasterizeTorusBlueprint,
} from './pixelArtBlueprints';

export type {
  GeneratableMode,
  GeneratePuzzleOptions,
  UnlimitedDifficultyTier,
  UnlimitedModeChoice,
  UnlimitedTierChoice,
};
export {
  ALL_DIFFICULTY_TIERS,
  ALL_GENERATABLE_MODES,
  MODE_DISPLAY_LABELS,
  getDailyScheduleForDate,
  getTodayUtcDateString,
};

interface CandidateArtMeta {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  /** Per-cell palette index (0..3) for square/hex, or merged W*H grid for dual */
  colorGrid: number[];
}

interface BuiltCandidate {
  level: EligramLevel;
  bits: number[];
  art: CandidateArtMeta;
}

const MODE_SHORT_CODES: Record<GeneratableMode, string> = {
  standard: 'STD',
  hex: 'HEX',
  torus: 'TOR',
  fog_cages: 'FOG',
  single_island: 'ISL',
  dual_linked: 'DUA',
};

const SHORT_CODE_TO_MODE: Record<string, GeneratableMode> = {
  STD: 'standard',
  HEX: 'hex',
  TOR: 'torus',
  FOG: 'fog_cages',
  ISL: 'single_island',
  DUA: 'dual_linked',
};

export function hashSeedString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getPreviousUtcDateString(utcDateStr: string): string {
  const [y, m, d] = utcDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return getTodayUtcDateString(dt);
}

export function randomSeedToken(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    const buf = new Uint32Array(7);
    crypto.getRandomValues(buf);
    for (let i = 0; i < 7; i++) {
      out += alphabet[buf[i] % alphabet.length];
    }
    return out;
  }
  for (let i = 0; i < 7; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function formatUnlimitedSeedCode(
  mode: GeneratableMode,
  tier: 1 | 2 | 3 | 4 | 5,
  token: string
): string {
  const cleanToken =
    token
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 10) || 'ELG001';
  return `ELG-U-${MODE_SHORT_CODES[mode]}-T${tier}-${cleanToken}`;
}

export function parseUnlimitedSeedCode(raw: string): {
  mode?: GeneratableMode;
  tier?: 1 | 2 | 3 | 4 | 5;
  token: string;
} {
  const upper = raw.trim().toUpperCase();
  const match = /^ELG-U-(STD|HEX|TOR|FOG|ISL|DUA)-T([1-5])-([A-Z0-9]{1,16})$/.exec(
    upper
  );
  if (match) {
    return {
      mode: SHORT_CODE_TO_MODE[match[1]],
      tier: Number(match[2]) as 1 | 2 | 3 | 4 | 5,
      token: match[3],
    };
  }
  return {
    token: upper.replace(/[^A-Z0-9_-]/g, '').slice(0, 20) || randomSeedToken(),
  };
}

/**
 * Ensures Standard square boards have no empty '0' rows or columns by adding
 * symmetric subtle pedestal / corner frame accents rather than random glitch dots.
 */
function ensureNoZeroSquareLinesWithColor(
  bits: number[],
  colorGrid: number[],
  W: number,
  H: number
): void {
  const midC = Math.floor(W / 2);
  for (let r = 0; r < H; r++) {
    let any = false;
    for (let c = 0; c < W; c++) {
      if (bits[r * W + c] === 1) {
        any = true;
        break;
      }
    }
    if (!any) {
      if (r >= Math.floor(H / 2)) {
        // Subtle centered ground shadow bar (2 cells)
        const cA = Math.max(0, midC - 1);
        const cB = Math.min(W - 1, midC);
        bits[r * W + cA] = 1;
        colorGrid[r * W + cA] = 2;
        bits[r * W + cB] = 1;
        colorGrid[r * W + cB] = 2;
      } else {
        // Symmetric outer corner star ticks
        bits[r * W + 0] = 1;
        colorGrid[r * W + 0] = 3;
        bits[r * W + (W - 1)] = 1;
        colorGrid[r * W + (W - 1)] = 3;
      }
    }
  }
  for (let c = 0; c < W; c++) {
    let any = false;
    for (let r = 0; r < H; r++) {
      if (bits[r * W + c] === 1) {
        any = true;
        break;
      }
    }
    if (!any) {
      // Place at bottom ground corner so it reads as a base frame tick
      const r = H - 1;
      bits[r * W + c] = 1;
      colorGrid[r * W + c] = 2;
    }
  }
}

function isSingleConnectedIsland(bits: number[], graph: TopologyGraph): boolean {
  const filled: number[] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === 1) filled.push(i);
  }
  if (filled.length === 0) return false;
  const vis = new Set<number>([filled[0]]);
  const q = [filled[0]];
  while (q.length > 0) {
    const cur = q.shift()!;
    for (const nb of graph.neighbors[cur]) {
      if (bits[nb] === 1 && !vis.has(nb)) {
        vis.add(nb);
        q.push(nb);
      }
    }
  }
  return vis.size === filled.length;
}

function hasAny2x2Block(bits: number[], graph: TopologyGraph): boolean {
  for (const quad of graph.quads2x2) {
    if (
      bits[quad[0]] === 1 &&
      bits[quad[1]] === 1 &&
      bits[quad[2]] === 1 &&
      bits[quad[3]] === 1
    ) {
      return true;
    }
  }
  return false;
}

function hasBothTorusWraps(bits: number[], W: number, H: number): boolean {
  let hx = false;
  let hy = false;
  for (let r = 0; r < H; r++) {
    if (bits[r * W] === 1 && bits[r * W + (W - 1)] === 1) hx = true;
  }
  for (let c = 0; c < W; c++) {
    if (bits[c] === 1 && bits[(H - 1) * W + c] === 1) hy = true;
  }
  return hx && hy;
}

function syncColorGridWithBits(
  topology: TopologySpec,
  bits: number[],
  colorGrid: number[],
  graph: TopologyGraph
): number[] {
  if (topology.kind === 'dual') {
    const N = topology.width * topology.height;
    const out = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      if (bits[i] === 1) {
        out[i] = colorGrid[i] === 1 ? 1 : 1;
      } else if (bits[N + i] === 1) {
        out[i] = colorGrid[i] >= 2 ? colorGrid[i] : 2;
      } else {
        out[i] = 0;
      }
    }
    return out;
  }

  const out = new Array(bits.length).fill(0);
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== 1) {
      out[i] = 0;
    } else if (colorGrid[i] && colorGrid[i] > 0) {
      out[i] = colorGrid[i];
    } else {
      const nbFilled = graph.neighbors[i]?.find(
        (nb) => bits[nb] === 1 && colorGrid[nb] > 0
      );
      out[i] = nbFilled !== undefined ? colorGrid[nbFilled] : 3;
    }
  }
  return out;
}

function pickOuterPreferredCell(
  unkn: number[],
  topology: TopologySpec,
  graph: TopologyGraph,
  rng: () => number
): number {
  if (unkn.length <= 2) {
    return unkn[Math.floor(rng() * unkn.length)];
  }
  const scored = unkn.map((idx) => {
    const c = graph.coords[idx];
    if (!c) return { idx, dist: 0 };
    if (topology.kind === 'hex') {
      const dist = Math.max(Math.abs(c.q ?? 0), Math.abs(c.r), Math.abs(c.s ?? 0));
      return { idx, dist };
    }
    const cx = (topology.width - 1) / 2;
    const cy = (topology.height - 1) / 2;
    const dist = Math.max(Math.abs(c.c - cx), Math.abs(c.r - cy));
    return { idx, dist };
  });
  scored.sort((a, b) => b.dist - a.dist);
  const poolLen = Math.max(2, Math.ceil(scored.length * 0.55));
  return scored[Math.floor(rng() * poolLen)].idx;
}

function buildStandardCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): {
  topology: TopologySpec;
  bits: number[];
  rules: GlobalRules;
  art: CandidateArtMeta;
} {
  const sizePairs: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
    1: [5, 6],
    2: [8, 8],
    3: [10, 10],
    4: [12, 14],
    5: [18, 20],
  };
  const [sMin, sMax] = sizePairs[tier];
  const S = rng() < 0.5 ? sMin : sMax;

  // On T5 (18x18..20x20), center a full 14x14 or 16x16 masterpiece inside a clean 1px cameo border!
  // On T1..T4, pick an exact-fit blueprint (5x5..14x14) so 100% of the canvas portrays the subject!
  const useMedallion = tier === 5 && S >= 18;
  const maxBp = useMedallion ? S - 4 : Math.min(16, S);
  const minBp = useMedallion
    ? Math.max(12, S - 6)
    : S >= 14
    ? 14
    : S >= 12
    ? 12
    : S >= 10
    ? 10
    : S >= 8
    ? 8
    : S;
  const bp = pickSquareBlueprintForSize(maxBp, minBp, rng);
  const art = rasterizeSquareBlueprint(bp, S, rng, {
    medallionFrame: useMedallion,
  });
  ensureNoZeroSquareLinesWithColor(art.bits, art.colorGrid, S, S);

  return {
    topology: { kind: 'square', width: S, height: S },
    bits: art.bits,
    rules: {},
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: art.colorGrid,
    },
  };
}

function buildHexCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): {
  topology: TopologySpec;
  bits: number[];
  rules: GlobalRules;
  art: CandidateArtMeta;
} {
  // On T5, mix 1:1 native R=7 (127-cell) honeycomb masterpieces AND spacious R=8 (169-cell)
  // cameo-framed high-res pixel art so every sprite fits cleanly with zero pixel distortion!
  const useNativeT5 = tier === 5 && rng() < 0.55;
  const radii: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 3,
    2: 4,
    3: 5,
    4: 6,
    5: useNativeT5 ? 7 : 8,
  };
  const radius = radii[tier];
  const topology: TopologySpec = { kind: 'hex', radius };
  const graph = buildTopologyGraph(topology);

  const nativeBp =
    useNativeT5 || (tier <= 4 && rng() < 0.35)
      ? pickNativeHexBlueprint(radius, rng)
      : null;

  let art: {
    subjectId: string;
    title: string;
    palette: [string, string, string, string];
    bits: number[];
    colorGrid: number[];
  };

  if (nativeBp) {
    art = rasterizeNativeHexBlueprint(nativeBp, graph.coords, rng);
  } else {
    const maxBp =
      radius === 3
        ? 6
        : radius === 4
        ? 8
        : radius === 5
        ? 10
        : radius === 6
        ? 12
        : 14;
    const minBp =
      radius === 3
        ? 5
        : radius === 4
        ? 6
        : radius === 5
        ? 8
        : 10;
    const bp = pickSquareBlueprintForSize(maxBp, minBp, rng);
    art = rasterizeHexBlueprint(bp, radius, graph.coords, rng, {
      medallionRim: tier === 5,
      cornerBrackets: tier === 4,
    });
  }

  if (!art.bits.includes(1)) {
    const mid = Math.floor(graph.cellCount / 2);
    art.bits[mid] = 1;
    art.colorGrid[mid] = 1;
  }

  return {
    topology,
    bits: art.bits,
    rules: {},
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: art.colorGrid,
    },
  };
}

function buildTorusCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): {
  topology: TopologySpec;
  bits: number[];
  rules: GlobalRules;
  art: CandidateArtMeta;
} {
  const sizePairs: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
    1: [5, 6],
    2: [7, 8],
    3: [8, 9],
    4: [10, 10],
    5: [11, 12],
  };
  const [sMin, sMax] = sizePairs[tier];
  const S = rng() < 0.5 ? sMin : sMax;
  const art = rasterizeTorusBlueprint(S, tier, rng);

  return {
    topology: { kind: 'square', width: S, height: S, wrapX: true, wrapY: true },
    bits: art.bits,
    rules: {},
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: art.colorGrid,
    },
  };
}

function buildSingleIslandCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): {
  topology: TopologySpec;
  bits: number[];
  rules: GlobalRules;
  art: CandidateArtMeta;
} {
  const sizePairs: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
    1: [5, 5],
    2: [6, 7],
    3: [8, 9],
    4: [10, 11],
    5: [15, 16],
  };
  const [sMin, sMax] = sizePairs[tier];
  const S = rng() < 0.5 ? sMin : sMax;
  const topology: TopologySpec = { kind: 'square', width: S, height: S };
  const graph = buildTopologyGraph(topology);
  const art = rasterizeSingleIslandBlueprint(
    S,
    graph.neighbors,
    graph.quads2x2,
    rng
  );

  return {
    topology,
    bits: art.bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: art.colorGrid,
    },
  };
}

function buildDualCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): {
  topology: TopologySpec;
  bits: number[];
  rules: GlobalRules;
  art: CandidateArtMeta;
} {
  const sizePairs: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
    1: [5, 6],
    2: [6, 8],
    3: [8, 9],
    4: [10, 11],
    5: [12, 14],
  };
  const [sMin, sMax] = sizePairs[tier];
  const S = rng() < 0.5 ? sMin : sMax;
  const N = S * S;
  const linkMode: 'exclusive' | 'combined_sum' =
    tier === 5
      ? 'combined_sum'
      : tier >= 3 && rng() < 0.45
      ? 'combined_sum'
      : 'exclusive';

  const art = rasterizeDualBlueprint(S, tier, rng);

  const rules: GlobalRules =
    linkMode === 'combined_sum'
      ? {
          mutuallyExclusivePairs: Array.from({ length: N }, (_, i) => [
            i,
            i + N,
          ]),
        }
      : {};

  return {
    topology: { kind: 'dual', width: S, height: S, linkMode },
    bits: art.bits,
    rules,
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: art.mergedColorGrid,
    },
  };
}

function buildFogCagesLevel(
  id: string,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): BuiltCandidate | null {
  const sizePairs: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
    1: [5, 6],
    2: [8, 8],
    3: [10, 10],
    4: [12, 12],
    5: [14, 16],
  };
  const [sMin, sMax] = sizePairs[tier];
  const S = rng() < 0.5 ? sMin : sMax;
  const topology: TopologySpec = { kind: 'square', width: S, height: S };
  const graph = buildTopologyGraph(topology);

  const minBp = S >= 14 ? 14 : S >= 12 ? 12 : S >= 10 ? 10 : S >= 8 ? 8 : S;
  const bp = pickSquareBlueprintForSize(Math.min(16, S), minBp, rng);
  const art = rasterizeSquareBlueprint(bp, S, rng);
  const bits = art.bits;
  const colorGrid = art.colorGrid;
  ensureNoZeroSquareLinesWithColor(bits, colorGrid, S, S);

  let lines: LineConstraint[] = deriveStandardLines(topology, bits);
  const preCheck = solvePuzzle(
    {
      id,
      chapterId: 'generated',
      order: 1,
      modeTag: 'fog_cages',
      topology,
      cellCount: S * S,
      lines,
      cages: [],
      rules: {},
      difficulty: { maxTier: tier, label: 'Tricky' },
      solutionHash: computeSolutionHash(bits),
    },
    undefined,
    4,
    graph
  );

  // Place non-overlapping 2x2 cages, prioritizing 2x2 windows that break line-only ambiguities without editing pixels!
  const usedCells = new Set<number>();
  const rawCages: { cells: number[]; value: number }[] = [];
  const targetCages =
    tier === 1 ? 2 : tier === 2 ? 3 : tier === 3 ? 4 : tier === 4 ? 5 : 6;

  if (!preCheck.solved) {
    for (let r = 0; r < S - 1 && rawCages.length < 2; r++) {
      for (let c = 0; c < S - 1 && rawCages.length < 2; c++) {
        const quad = [
          r * S + c,
          r * S + c + 1,
          (r + 1) * S + c,
          (r + 1) * S + c + 1,
        ];
        if (quad.some((idx) => usedCells.has(idx))) continue;
        const unknInQuad = quad.filter((idx) => preCheck.board[idx] === 0).length;
        if (unknInQuad === 1 || unknInQuad === 2) {
          quad.forEach((idx) => usedCells.add(idx));
          const val = quad.reduce((s, idx) => s + bits[idx], 0);
          rawCages.push({ cells: quad, value: val });
        }
      }
    }
  }

  for (let tries = 0; tries < 60 && rawCages.length < targetCages; tries++) {
    const r = Math.floor(rng() * (S - 1));
    const c = Math.floor(rng() * (S - 1));
    const quad = [
      r * S + c,
      r * S + c + 1,
      (r + 1) * S + c,
      (r + 1) * S + c + 1,
    ];
    if (quad.some((idx) => usedCells.has(idx))) continue;
    quad.forEach((idx) => usedCells.add(idx));
    const val = quad.reduce((s, idx) => s + bits[idx], 0);
    rawCages.push({ cells: quad, value: val });
  }

  const colors = colorCagesPlanar(rawCages, graph.neighbors);
  const cages: CageConstraint[] = rawCages.map((rc, i) => ({
    id: `${id}_cg_${i}`,
    cells: rc.cells,
    operator: 'eq',
    value: rc.value,
    colorIndex: colors[i],
  }));

  const testLevel: EligramLevel = {
    id,
    chapterId: 'generated',
    order: 1,
    modeTag: 'fog_cages',
    topology,
    cellCount: S * S,
    lines,
    cages,
    rules: {},
    difficulty: { maxTier: tier, label: 'Tricky' },
    solutionHash: computeSolutionHash(bits),
  };

  let rep = solvePuzzle(testLevel, undefined, 4, graph);
  if (!rep.solved) {
    const unknCount = rep.board.reduce((s, v) => s + (v === 0 ? 1 : 0), 0);
    if (unknCount <= 22) {
      rep = solvePuzzle(testLevel, rep.board, 5, graph);
    }
  }
  if (!rep.solved) {
    // At most 2 subtle outer boundary pixel adjustments so the illustration stays >=97% intact
    for (let step = 0; step < 2 && !rep.solved; step++) {
      const unkn: number[] = [];
      rep.board.forEach((v, idx) => {
        if (v === 0) unkn.push(idx);
      });
      if (unkn.length === 0) break;
      const pick = pickOuterPreferredCell(unkn, topology, graph, rng);
      bits[pick] = bits[pick] === 1 ? 0 : 1;
      if (bits[pick] === 0) {
        colorGrid[pick] = 0;
      } else {
        const nb = graph.neighbors[pick].find(
          (n) => bits[n] === 1 && colorGrid[n] > 0
        );
        colorGrid[pick] = nb !== undefined ? colorGrid[nb] : 3;
      }
      cages.forEach((cg) => {
        cg.value = cg.cells.reduce((s, idx) => s + bits[idx], 0);
      });
      lines = deriveStandardLines(topology, bits);
      testLevel.lines = lines;
      testLevel.solutionHash = computeSolutionHash(bits);
      rep = solvePuzzle(testLevel, undefined, 4, graph);
      if (!rep.solved) {
        const rem = rep.board.reduce((s, v) => s + (v === 0 ? 1 : 0), 0);
        if (rem <= 22) {
          rep = solvePuzzle(testLevel, rep.board, 5, graph);
        }
      }
    }
  }
  if (!rep.solved) return null;

  // Greedily fog 1..9 lines while preserving 100% zero-guess solvability!
  const targetFogCount =
    tier === 1 ? 1 : tier === 2 ? 2 : tier === 3 ? 4 : tier === 4 ? 6 : 9;
  const lineOrder = lines.map((_, idx) => idx);
  for (let i = lineOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lineOrder[i], lineOrder[j]] = [lineOrder[j], lineOrder[i]];
  }

  let foggedCount = 0;
  for (const lIdx of lineOrder) {
    if (foggedCount >= targetFogCount) break;
    const orig = lines[lIdx];
    const sum = orig.cells.reduce((s, idx) => s + bits[idx], 0);
    if (sum === 0) continue;

    const foggedLine: LineConstraint =
      rng() < 0.6 || !orig.tokens || orig.tokens.length === 0
        ? {
            id: orig.id,
            axis: orig.axis,
            label: orig.label,
            coordIndex: orig.coordIndex,
            cells: orig.cells,
            cyclic: orig.cyclic,
            totalSum: sum,
          }
        : {
            ...orig,
            tokens: orig.tokens.map((t, ti) =>
              ti === 0 ? ({ type: 'mystery_one' } as const) : t
            ),
          };

    const nextLines = [...lines];
    nextLines[lIdx] = foggedLine;
    const candidateLvl: EligramLevel = {
      ...testLevel,
      lines: nextLines,
    };
    let check = solvePuzzle(candidateLvl, undefined, 4, graph);
    if (!check.solved && !check.contradiction) {
      const rem = check.board.reduce((s, v) => s + (v === 0 ? 1 : 0), 0);
      if (rem <= 18) {
        check = solvePuzzle(candidateLvl, check.board, 5, graph);
      }
    }
    if (check.solved && !check.contradiction) {
      lines = nextLines;
      rep = check;
      foggedCount++;
    }
  }

  return {
    level: {
      ...testLevel,
      lines,
      difficulty: rep.humanDifficulty,
    },
    bits,
    art: {
      subjectId: art.subjectId,
      title: art.title,
      palette: art.palette,
      colorGrid: syncColorGridWithBits(topology, bits, colorGrid, graph),
    },
  };
}

function repairZeroCageCandidate(
  id: string,
  mode: Exclude<GeneratableMode, 'fog_cages'>,
  topology: TopologySpec,
  bits: number[],
  rules: GlobalRules,
  art: CandidateArtMeta,
  rng: () => number
): BuiltCandidate | null {
  const graph = buildTopologyGraph(topology);

  const checkInvariants = (b: number[]): boolean => {
    if (mode === 'standard' && topology.kind === 'square') {
      for (let r = 0; r < topology.height; r++) {
        let rowAny = false;
        for (let c = 0; c < topology.width; c++) {
          if (b[r * topology.width + c] === 1) rowAny = true;
        }
        if (!rowAny) return false;
      }
      for (let c = 0; c < topology.width; c++) {
        let colAny = false;
        for (let r = 0; r < topology.height; r++) {
          if (b[r * topology.width + c] === 1) colAny = true;
        }
        if (!colAny) return false;
      }
    }
    if (mode === 'torus' && topology.kind === 'square') {
      if (!hasBothTorusWraps(b, topology.width, topology.height)) return false;
    }
    if (rules.forbid2x2Filled && hasAny2x2Block(b, graph)) return false;
    if (rules.singleIsland && !isSingleConnectedIsland(b, graph)) return false;
    if (topology.kind === 'dual') {
      const N = topology.width * topology.height;
      let anyA = false;
      let anyB = false;
      for (let i = 0; i < N; i++) {
        if (b[i] === 1 && b[N + i] === 1) return false;
        if (b[i] === 1) anyA = true;
        if (b[N + i] === 1) anyB = true;
      }
      if (!anyA || !anyB) return false;
    }
    return true;
  };

  if (!checkInvariants(bits)) return null;

  // At most 2 outer boundary pixel tweaks so every solved picture stays >=95% faithful to its blueprint!
  for (let step = 0; step < 3; step++) {
    const lines = deriveStandardLines(topology, bits);
    const candidate: EligramLevel = {
      id,
      chapterId: 'generated',
      order: 1,
      modeTag: mode,
      topology,
      cellCount: graph.cellCount,
      lines,
      cages: [],
      rules,
      difficulty: { maxTier: 2, label: 'Clever' },
      solutionHash: computeSolutionHash(bits),
    };
    let rep = solvePuzzle(candidate, undefined, 4, graph);
    if (!rep.solved && !rep.contradiction) {
      const rem = rep.board.reduce((s, v) => s + (v === 0 ? 1 : 0), 0);
      if (rem <= 24) {
        rep = solvePuzzle(candidate, rep.board, 5, graph);
      }
    }
    if (rep.solved && !rep.contradiction) {
      return {
        level: {
          ...candidate,
          difficulty: rep.humanDifficulty,
        },
        bits,
        art: {
          subjectId: art.subjectId,
          title: art.title,
          palette: art.palette,
          colorGrid: syncColorGridWithBits(
            topology,
            bits,
            art.colorGrid,
            graph
          ),
        },
      };
    }

    // Mutate one outer-preferred cell inside the ambiguous unsolved set
    const unkn: number[] = [];
    rep.board.forEach((v, idx) => {
      if (v === 0) unkn.push(idx);
    });
    if (unkn.length === 0) return null;

    let mutated = false;
    for (let t = 0; t < 12; t++) {
      const pick = pickOuterPreferredCell(unkn, topology, graph, rng);
      const prevVal = bits[pick];
      let partnerIdx = -1;
      let prevPartner = 0;
      if (topology.kind === 'dual') {
        const N = topology.width * topology.height;
        partnerIdx = pick < N ? pick + N : pick - N;
        prevPartner = bits[partnerIdx];
      }

      bits[pick] = prevVal === 1 ? 0 : 1;
      if (bits[pick] === 1 && partnerIdx >= 0) {
        bits[partnerIdx] = 0;
      }

      if (checkInvariants(bits)) {
        mutated = true;
        break;
      }
      bits[pick] = prevVal;
      if (partnerIdx >= 0) bits[partnerIdx] = prevPartner;
    }
    if (!mutated) return null;
  }

  return null;
}

function buildRevealFromArt(
  topology: TopologySpec,
  art: CandidateArtMeta,
  subtitle: string,
  collection: string
): PixelArtReveal {
  const palette = [...art.palette];
  if (topology.kind === 'dual') {
    return {
      title: art.title,
      collection,
      subtitle,
      palette,
      colorGrid: [...art.colorGrid],
      dualMergedPalette: palette,
      dualMergedGrid: [...art.colorGrid],
    };
  }
  return {
    title: art.title,
    collection,
    subtitle,
    palette,
    colorGrid: [...art.colorGrid],
  };
}

function buildCandidateForMode(
  levelId: string,
  resolvedMode: GeneratableMode,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): BuiltCandidate | null {
  if (resolvedMode === 'fog_cages') {
    return buildFogCagesLevel(levelId, tier, rng);
  }
  if (resolvedMode === 'standard') {
    const c = buildStandardCandidate(tier, rng);
    return repairZeroCageCandidate(
      levelId,
      'standard',
      c.topology,
      c.bits,
      c.rules,
      c.art,
      rng
    );
  }
  if (resolvedMode === 'hex') {
    const c = buildHexCandidate(tier, rng);
    return repairZeroCageCandidate(
      levelId,
      'hex',
      c.topology,
      c.bits,
      c.rules,
      c.art,
      rng
    );
  }
  if (resolvedMode === 'torus') {
    const c = buildTorusCandidate(tier, rng);
    return repairZeroCageCandidate(
      levelId,
      'torus',
      c.topology,
      c.bits,
      c.rules,
      c.art,
      rng
    );
  }
  if (resolvedMode === 'single_island') {
    const c = buildSingleIslandCandidate(tier, rng);
    return repairZeroCageCandidate(
      levelId,
      'single_island',
      c.topology,
      c.bits,
      c.rules,
      c.art,
      rng
    );
  }
  const c = buildDualCandidate(tier, rng);
  return repairZeroCageCandidate(
    levelId,
    'dual_linked',
    c.topology,
    c.bits,
    c.rules,
    c.art,
    rng
  );
}

function buildGuaranteedModeFallback(
  levelId: string,
  mode: GeneratableMode
): BuiltCandidate {
  if (mode === 'hex') {
    const topology: TopologySpec = { kind: 'hex', radius: 3 };
    const graph = buildTopologyGraph(topology);
    const bits = graph.coords.map((c) =>
      c.r === 0 || c.q === 0 || c.r === 2 ? 1 : 0
    );
    const colorGrid = graph.coords.map((c, i) =>
      bits[i] === 0 ? 0 : c.r === 0 ? 1 : c.r === 2 ? 2 : 3
    );
    const lines = deriveStandardLines(topology, bits);
    const base: EligramLevel = {
      id: levelId,
      chapterId: 'generated',
      order: 1,
      modeTag: 'hex',
      topology,
      cellCount: graph.cellCount,
      lines,
      cages: [],
      rules: {},
      difficulty: { maxTier: 1, label: 'Gentle' },
      solutionHash: computeSolutionHash(bits),
    };
    const rep = solvePuzzle(base, undefined, 5, graph);
    return {
      level: { ...base, difficulty: rep.humanDifficulty },
      bits,
      art: {
        subjectId: 'fb_hex_crown',
        title: 'Golden Crown',
        palette: ['#18181B', '#FACC15', '#B45309', '#EF4444'],
        colorGrid,
      },
    };
  }

  if (mode === 'dual_linked') {
    const S = 5;
    const N = S * S;
    const topology: TopologySpec = {
      kind: 'dual',
      width: S,
      height: S,
      linkMode: 'exclusive',
    };
    const bits = new Array(2 * N).fill(0);
    const mergedColorGrid = new Array(N).fill(0);
    // Crisp Cottage Roof (Grid A) + Walls/Ground (Grid B)
    for (let r = 0; r < S; r++) {
      for (let c = 0; c < S; c++) {
        if (r === 0 || (r === 1 && c >= 1 && c <= 3) || c === 0) {
          bits[r * S + c] = 1;
          mergedColorGrid[r * S + c] = 1;
        } else if (r === S - 1 || c === S - 1) {
          bits[N + r * S + c] = 1;
          mergedColorGrid[r * S + c] = 2;
        }
      }
    }
    const lines = deriveStandardLines(topology, bits);
    const base: EligramLevel = {
      id: levelId,
      chapterId: 'generated',
      order: 1,
      modeTag: 'dual_linked',
      topology,
      cellCount: 2 * N,
      lines,
      cages: [],
      rules: {},
      difficulty: { maxTier: 1, label: 'Gentle' },
      solutionHash: computeSolutionHash(bits),
    };
    const rep = solvePuzzle(base, undefined, 5);
    return {
      level: { ...base, difficulty: rep.humanDifficulty },
      bits,
      art: {
        subjectId: 'fb_dual_cottage',
        title: 'Cozy Cottage',
        palette: ['#F8FAFC', '#DC2626', '#D97706', '#0284C7'],
        colorGrid: mergedColorGrid,
      },
    };
  }

  const W = 5;
  const topology: TopologySpec =
    mode === 'torus'
      ? { kind: 'square', width: W, height: W, wrapX: true, wrapY: true }
      : { kind: 'square', width: W, height: W };
  // 5x5 Teacup: 1 connected island, zero 2x2 blocks, wraps X & Y, and 100% cyclic-unique!
  const rows =
    mode === 'torus'
      ? ['11111', '1....', '1.22.', '1..2.', '22222']
      : ['11111', '1...1', '1.221', '1...1', '22222'];
  const bits: number[] = [];
  const colorGrid: number[] = [];
  for (const row of rows) {
    for (const ch of row) {
      if (ch === '.') {
        bits.push(0);
        colorGrid.push(0);
      } else {
        bits.push(1);
        colorGrid.push(ch === '2' ? 2 : 1);
      }
    }
  }
  const rules: GlobalRules =
    mode === 'single_island'
      ? { singleIsland: true, forbid2x2Filled: true }
      : {};
  const lines = deriveStandardLines(topology, bits);
  const cages: CageConstraint[] =
    mode === 'fog_cages'
      ? [
          {
            id: `${levelId}_fb_cg0`,
            cells: [0, 1, W, W + 1],
            operator: 'eq',
            value: bits[0] + bits[1] + bits[W] + bits[W + 1],
            colorIndex: 0,
          },
        ]
      : [];
  const baseLvl: EligramLevel = {
    id: levelId,
    chapterId: 'generated',
    order: 1,
    modeTag: mode,
    topology,
    cellCount: W * W,
    lines,
    cages,
    rules,
    difficulty: { maxTier: 1, label: 'Gentle' },
    solutionHash: computeSolutionHash(bits),
  };
  const rep = solvePuzzle(baseLvl, undefined, 5);
  return {
    level: { ...baseLvl, difficulty: rep.humanDifficulty },
    bits,
    art: {
      subjectId: 'fb_porcelain_cup',
      title: 'Porcelain Cup',
      palette: ['#FAF8F5', '#0D9488', '#5EEAD4', '#FACC15'],
      colorGrid,
    },
  };
}

function buildUnlimitedFromTriplet(
  resolvedMode: GeneratableMode,
  seedTier: UnlimitedDifficultyTier,
  token: string
): {
  level: EligramLevel;
  seedCode: string;
  resolvedMode: GeneratableMode;
  subjectKey: string;
} {
  const seedCode = formatUnlimitedSeedCode(resolvedMode, seedTier, token);
  const baseSeedStr = `eligram_unl_v1:${seedCode}`;
  const levelId = `unl_${seedCode}`;
  const collectionLabel = `Unlimited • ${seedCode}`;
  const subtitleLabel = `${MODE_DISPLAY_LABELS[resolvedMode]} • Seed ${seedCode}`;

  // Accept the very first valid zero-guess puzzle produced by this seed token
  // so every blueprint & layout variation is sampled uniformly (no 16x tier funnel!)
  let chosen: BuiltCandidate | null = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const rng = createMulberry32(
      hashSeedString(`${baseSeedStr}:att:${attempt}`)
    );
    const built = buildCandidateForMode(levelId, resolvedMode, seedTier, rng);
    if (built) {
      chosen = built;
      break;
    }
  }

  if (!chosen) {
    chosen = buildGuaranteedModeFallback(levelId, resolvedMode);
  }

  const reveal = buildRevealFromArt(
    chosen.level.topology,
    chosen.art,
    subtitleLabel,
    collectionLabel
  );

  const finalLevel: EligramLevel = {
    ...chosen.level,
    id: levelId,
    chapterId: 'unlimited_mode',
    titlePreview: `Unlimited (${seedCode})`,
    unlimitedMeta: {
      seedCode,
      mode: resolvedMode,
      solutionBits: [...chosen.bits],
      subjectKey: chosen.art.subjectId,
    },
    reveal,
  };
  const verified = solvePuzzle(finalLevel, undefined, 5);
  if (verified.solved && !verified.contradiction) {
    const exactBits = verified.board.map((v) => (v === 1 ? 1 : 0));
    finalLevel.solutionHash = computeSolutionHash(exactBits);
    finalLevel.difficulty = verified.humanDifficulty;
    finalLevel.unlimitedMeta = {
      seedCode,
      mode: resolvedMode,
      solutionBits: exactBits,
      subjectKey: chosen.art.subjectId,
    };
  }
  finalLevel.parSeconds = getLevelParSeconds(finalLevel);

  return {
    level: finalLevel,
    seedCode,
    resolvedMode,
    subjectKey: chosen.art.subjectId,
  };
}

export function generateVerifiedPuzzle(opts: GeneratePuzzleOptions): {
  level: EligramLevel;
  seedCode: string;
  resolvedMode: GeneratableMode;
} {
  if (opts.kind === 'daily') {
    const dateStr = opts.dailyDate || getTodayUtcDateString();
    const sched = getDailyScheduleForDate(dateStr);
    const resolvedMode = sched.mode;
    const desiredNumericTier = sched.targetTier;
    const seedCode = `DAILY-${dateStr}`;
    const baseSeedStr = `eligram_daily_v2:${dateStr}:${resolvedMode}`;
    const levelId = `daily_${dateStr}`;
    const collectionLabel = `Daily Puzzle • ${dateStr}`;
    const subtitleLabel = `${sched.dayTheme} • ${MODE_DISPLAY_LABELS[resolvedMode]}`;

    let bestMatch: {
      level: EligramLevel;
      bits: number[];
      art: CandidateArtMeta;
      diffDist: number;
    } | null = null;
    let buildTier: 1 | 2 | 3 | 4 | 5 = desiredNumericTier;

    for (let attempt = 0; attempt < 16; attempt++) {
      const rng = createMulberry32(
        hashSeedString(`${baseSeedStr}:att:${attempt}`)
      );
      const built = buildCandidateForMode(
        levelId,
        resolvedMode,
        buildTier,
        rng
      );
      if (!built) continue;
      const actualTier = built.level.difficulty.maxTier;
      const dist = Math.abs(actualTier - desiredNumericTier);
      if (!bestMatch || dist < bestMatch.diffDist) {
        bestMatch = {
          level: built.level,
          bits: built.bits,
          art: built.art,
          diffDist: dist,
        };
      }
      if (dist === 0) break;

      if (actualTier > desiredNumericTier) {
        buildTier = Math.max(1, buildTier - 1) as 1 | 2 | 3 | 4 | 5;
      } else if (actualTier < desiredNumericTier) {
        buildTier = Math.min(5, buildTier + 1) as 1 | 2 | 3 | 4 | 5;
      }
    }

    if (!bestMatch) {
      const fb = buildGuaranteedModeFallback(levelId, resolvedMode);
      bestMatch = {
        level: fb.level,
        bits: fb.bits,
        art: fb.art,
        diffDist: 0,
      };
    }

    const reveal = buildRevealFromArt(
      bestMatch.level.topology,
      bestMatch.art,
      subtitleLabel,
      collectionLabel
    );

    const finalLevel: EligramLevel = {
      ...bestMatch.level,
      id: levelId,
      chapterId: 'daily_challenge',
      titlePreview: `Daily Puzzle (${dateStr})`,
      dailyMeta: {
        dailyDate: dateStr,
        dayTheme: sched.dayTheme,
      },
      reveal,
    };
    finalLevel.parSeconds = getLevelParSeconds(finalLevel);

    return {
      level: finalLevel,
      seedCode,
      resolvedMode,
    };
  }

  // Explicit shared seed code -> reproduce exact seed triplet deterministically
  if (opts.seedCode && opts.seedCode.trim().length > 0) {
    const parsed = parseUnlimitedSeedCode(opts.seedCode);
    const tokenRng = createMulberry32(hashSeedString(`tok:${parsed.token}`));
    const mode: GeneratableMode =
      parsed.mode ??
      (opts.mode && opts.mode !== 'random'
        ? opts.mode
        : ALL_GENERATABLE_MODES[
            Math.floor(tokenRng() * ALL_GENERATABLE_MODES.length)
          ]);
    const tier: UnlimitedDifficultyTier =
      parsed.tier ??
      (opts.tier && opts.tier !== 'random'
        ? opts.tier
        : ALL_DIFFICULTY_TIERS[
            Math.floor(tokenRng() * ALL_DIFFICULTY_TIERS.length)
          ]);
    const res = buildUnlimitedFromTriplet(mode, tier, parsed.token);
    return {
      level: res.level,
      seedCode: res.seedCode,
      resolvedMode: res.resolvedMode,
    };
  }

  // Fresh Unlimited roll respecting excludedModes, excludedTiers, and recent anti-repeat history
  const excludedModeSet = new Set<GeneratableMode>(opts.excludedModes ?? []);
  const allowedModes = ALL_GENERATABLE_MODES.filter(
    (m) => !excludedModeSet.has(m)
  );
  const modePool =
    allowedModes.length > 0 ? allowedModes : ALL_GENERATABLE_MODES;

  const excludedTierSet = new Set<UnlimitedDifficultyTier>(
    opts.excludedTiers ?? []
  );
  const allowedTiers = ALL_DIFFICULTY_TIERS.filter(
    (t) => !excludedTierSet.has(t)
  );
  const tierPool =
    allowedTiers.length > 0 ? allowedTiers : ALL_DIFFICULTY_TIERS;

  const avoidHashSet = new Set<string>(opts.avoidHashes ?? []);
  const avoidSubjectList = opts.avoidSubjects ?? [];
  const explicitTier =
    opts.tier && opts.tier !== 'random' && !excludedTierSet.has(opts.tier)
      ? opts.tier
      : null;

  let bestCandidate: {
    res: {
      level: EligramLevel;
      seedCode: string;
      resolvedMode: GeneratableMode;
      subjectKey: string;
    };
    tierViolated: boolean;
    hashRepeated: boolean;
    tierDist: number;
    subjRecency: number;
  } | null = null;

  const isBetterCandidate = (
    a: NonNullable<typeof bestCandidate>,
    b: NonNullable<typeof bestCandidate>
  ): boolean => {
    if (a.tierViolated !== b.tierViolated) return !a.tierViolated;
    if (a.hashRepeated !== b.hashRepeated) return !a.hashRepeated;
    if (a.tierDist !== b.tierDist) return a.tierDist < b.tierDist;
    return a.subjRecency < b.subjRecency;
  };

  const hardMaxRolls =
    explicitTier !== null || excludedTierSet.size > 0
      ? 120
      : avoidSubjectList.length > 0 || avoidHashSet.size > 0
      ? 72
      : 12;

  // Per-mode adaptive seedTier offset so narrow single-tier filters converge rapidly
  const modeTierShift = new Map<GeneratableMode, number>();

  for (let roll = 0; roll < hardMaxRolls; roll++) {
    const token = randomSeedToken();
    const tokenRng = createMulberry32(hashSeedString(`tok:${token}`));
    const mode: GeneratableMode =
      opts.mode && opts.mode !== 'random' && !excludedModeSet.has(opts.mode)
        ? opts.mode
        : modePool[Math.floor(tokenRng() * modePool.length)];

    const targetTier: UnlimitedDifficultyTier =
      explicitTier !== null
        ? explicitTier
        : tierPool[Math.floor(tokenRng() * tierPool.length)];
    const curShift = modeTierShift.get(mode) ?? 0;
    const seedTier = Math.max(
      1,
      Math.min(5, targetTier + curShift)
    ) as UnlimitedDifficultyTier;

    const res = buildUnlimitedFromTriplet(mode, seedTier, token);
    const actualTier = res.level.difficulty.maxTier;

    if (actualTier < targetTier) {
      modeTierShift.set(mode, Math.min(2, curShift + 1));
    } else if (actualTier > targetTier) {
      modeTierShift.set(mode, Math.max(-2, curShift - 1));
    }

    const tierViolated =
      (allowedTiers.length > 0 && excludedTierSet.has(actualTier)) ||
      (explicitTier !== null && actualTier !== explicitTier);
    const tierDist =
      explicitTier !== null
        ? Math.abs(actualTier - explicitTier)
        : tierViolated
        ? Math.min(...tierPool.map((t) => Math.abs(actualTier - t)))
        : 0;
    const hashRepeated = avoidHashSet.has(res.level.solutionHash);
    // -1 = completely unplayed subject; 0..N = older..more recent in history
    const subjRecency = avoidSubjectList.lastIndexOf(res.subjectKey);

    // Ideal fresh puzzle: strictly valid tier, fresh board hash, and fresh subject!
    if (!tierViolated && !hashRepeated && subjRecency === -1) {
      return {
        level: res.level,
        seedCode: res.seedCode,
        resolvedMode: res.resolvedMode,
      };
    }

    const cand = {
      res,
      tierViolated,
      hashRepeated,
      tierDist,
      subjRecency,
    };
    if (!bestCandidate || isBetterCandidate(cand, bestCandidate)) {
      bestCandidate = cand;
    }

    // Search broadly across the 250+ blueprint catalog before falling back to least-recently-seen subject
    if (
      roll >= 56 &&
      bestCandidate &&
      !bestCandidate.tierViolated &&
      !bestCandidate.hashRepeated &&
      (avoidSubjectList.length === 0 ||
        bestCandidate.subjRecency < Math.floor(avoidSubjectList.length * 0.45))
    ) {
      break;
    }
  }

  return {
    level: bestCandidate!.res.level,
    seedCode: bestCandidate!.res.seedCode,
    resolvedMode: bestCandidate!.res.resolvedMode,
  };
}
