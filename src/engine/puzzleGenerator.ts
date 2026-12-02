import {
  CageConstraint,
  EligramLevel,
  GlobalRules,
  LineConstraint,
  ModeTag,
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

const PALETTES: { name: string; colors: [string, string, string, string] }[] = [
  { name: 'Terracotta Sun', colors: ['#FAF8F5', '#C2410C', '#F59E0B', '#0D9488'] },
  { name: 'Midnight Aurora', colors: ['#090D16', '#2DD4BF', '#818CF8', '#FEF08A'] },
  { name: 'Botanical Moss', colors: ['#F0FDF4', '#15803D', '#22C55E', '#D97706'] },
  { name: 'Sakura Twilight', colors: ['#FFF1F2', '#E11D48', '#F472B6', '#475569'] },
  { name: 'Lagoon Reef', colors: ['#ECFEFF', '#0284C7', '#34D399', '#FB7185'] },
  { name: 'Gilded Astrolabe', colors: ['#0F172A', '#F59E0B', '#38BDF8', '#FDE047'] },
  { name: 'Amethyst Mist', colors: ['#FAF5FF', '#7C3AED', '#C084FC', '#F97316'] },
  { name: 'Ember & Frost', colors: ['#18181B', '#F97316', '#38BDF8', '#FACC15'] },
];

const MOTIF_ADJECTIVES = [
  'Celestial',
  'Gilded',
  'Solstice',
  'Tidal',
  'botanical',
  'Crystal',
  'Lantern',
  'Horizon',
  'Prism',
  'Starlight',
  'Woven',
  'Harmonic',
];

const MOTIF_NOUNS: Record<GeneratableMode, string[]> = {
  standard: ['Crest', 'Totem', 'Emblem', 'Tapestry', 'Medallion', 'Sigil'],
  hex: ['Rosette', 'Snowflake', 'Prism', 'Mandala', 'Hive', 'Facet'],
  torus: ['Orbit', 'Current', 'Ribbon', 'Vortex', 'Garland', 'Loop'],
  fog_cages: ['Relic', 'Dial', 'Vault', 'Lantern', 'Chalice', 'Astrolabe'],
  single_island: ['Coral', 'Banyan', 'Labyrinth', 'Archipelago', 'Tendril', 'Reef'],
  dual_linked: ['Reflection', 'Duality', 'Equinox', 'Harmony', 'Twin Crest', 'Mirage'],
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
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function formatUnlimitedSeedCode(
  mode: GeneratableMode,
  tier: 1 | 2 | 3 | 4 | 5,
  token: string
): string {
  const cleanToken = token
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

function ensureNoZeroSquareLines(
  bits: number[],
  W: number,
  H: number,
  rng: () => number
): void {
  for (let r = 0; r < H; r++) {
    let any = false;
    for (let c = 0; c < W; c++) {
      if (bits[r * W + c] === 1) {
        any = true;
        break;
      }
    }
    if (!any) {
      const c = Math.floor(rng() * W);
      bits[r * W + c] = 1;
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
      const r = Math.floor(rng() * H);
      bits[r * W + c] = 1;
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

function buildStandardCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { topology: TopologySpec; bits: number[]; rules: GlobalRules } {
  const sizes: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 6,
    2: 8,
    3: 10,
    4: 12,
    5: 15,
  };
  const S = sizes[tier];
  const density =
    tier === 1 ? 0.62 : tier === 2 ? 0.54 : tier === 3 ? 0.47 : tier === 4 ? 0.41 : 0.37;
  const bits = new Array(S * S).fill(0);

  // Symmetric emblem with subtle asymmetry to prevent mirror switching ambiguities
  const halfC = Math.ceil(S / 2);
  for (let r = 0; r < S; r++) {
    const ry = Math.abs(r - (S - 1) / 2) / (S / 2);
    for (let c = 0; c < halfC; c++) {
      const cx = Math.abs(c - (S - 1) / 2) / (S / 2);
      const radialBias = 1 - 0.35 * (rxDist(cx, ry));
      const on = rng() < density * radialBias + 0.12 ? 1 : 0;
      bits[r * S + c] = on;
      const mirrorC = S - 1 - c;
      bits[r * S + mirrorC] = rng() < 0.82 ? on : rng() < density ? 1 : 0;
    }
  }

  // For Gentle/Clever, anchor 1 full spine row or base bar
  if (tier <= 2) {
    const barR = Math.floor(rng() * S);
    for (let c = 0; c < S; c++) bits[barR * S + c] = 1;
  }

  ensureNoZeroSquareLines(bits, S, S, rng);
  return {
    topology: { kind: 'square', width: S, height: S },
    bits,
    rules: {},
  };
}

function rxDist(cx: number, ry: number): number {
  return Math.sqrt(cx * cx + ry * ry);
}

function buildHexCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { topology: TopologySpec; bits: number[]; rules: GlobalRules } {
  const radii: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 3,
    2: 4,
    3: 5,
    4: 6,
    5: 7,
  };
  const radius = radii[tier];
  const topology: TopologySpec = { kind: 'hex', radius };
  const graph = buildTopologyGraph(topology);
  const density =
    tier === 1 ? 0.58 : tier === 2 ? 0.50 : tier === 3 ? 0.42 : tier === 4 ? 0.34 : 0.29;

  // Symmetric q <-> -q pairing with slight asymmetry
  const coordKey = new Map<string, number>();
  graph.coords.forEach((c) => coordKey.set(`${c.q},${c.r}`, c.index));
  const bits = new Array(graph.cellCount).fill(0);
  const visited = new Set<number>();

  const ringPick = Math.floor(rng() * (radius - 1));
  for (const c of graph.coords) {
    if (visited.has(c.index)) continue;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    const ringBoost = dist === ringPick ? 0.22 : 0;
    const on = rng() < density + ringBoost ? 1 : 0;
    bits[c.index] = on;
    visited.add(c.index);

    const partner = coordKey.get(`${-c.q! - c.r},${c.r}`);
    if (partner !== undefined && !visited.has(partner)) {
      bits[partner] = rng() < 0.78 ? on : rng() < density ? 1 : 0;
      visited.add(partner);
    }
  }

  if (bits.every((b) => b === 0)) {
    bits[Math.floor(graph.cellCount / 2)] = 1;
  }

  return { topology, bits, rules: {} };
}

function buildTorusCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { topology: TopologySpec; bits: number[]; rules: GlobalRules } {
  const sizes: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 7,
    2: 8,
    3: 9,
    4: 9,
    5: 10,
  };
  const S = sizes[tier];
  const bits = new Array(S * S).fill(0);
  const density = tier <= 2 ? 0.48 : tier === 3 ? 0.44 : 0.39;

  for (let i = 0; i < S * S; i++) {
    bits[i] = rng() < density ? 1 : 0;
  }

  // Ensure active X and Y seam wraps
  const wrapR = Math.floor(rng() * S);
  bits[wrapR * S + 0] = 1;
  bits[wrapR * S + (S - 1)] = 1;

  const wrapC = Math.floor(rng() * S);
  bits[0 * S + wrapC] = 1;
  bits[(S - 1) * S + wrapC] = 1;

  // Anchor cyclic openings for T1..T4 so they don't all force Tier-5 lookahead!
  if (tier === 1) {
    const fullR = (wrapR + 2) % S;
    const fullC = (wrapC + 2) % S;
    for (let c = 0; c < S; c++) bits[fullR * S + c] = 1;
    for (let r = 0; r < S; r++) bits[r * S + fullC] = 1;
  } else if (tier === 2) {
    const fullR = (wrapR + 2) % S;
    const emptyR = (wrapR + 4) % S;
    for (let c = 0; c < S; c++) bits[fullR * S + c] = 1;
    for (let c = 0; c < S; c++) {
      if (c !== wrapC) bits[emptyR * S + c] = 0;
    }
    bits[emptyR * S + wrapC] = 0;
    // Re-ensure vertical wrap on another column
    const altWrapC = (wrapC + 1) % S;
    bits[0 * S + altWrapC] = 1;
    bits[(S - 1) * S + altWrapC] = 1;
    bits[emptyR * S + altWrapC] = 0;
  } else if (tier === 3 || tier === 4) {
    const fullR = (wrapR + 3) % S;
    for (let c = 0; c < S; c++) bits[fullR * S + c] = 1;
  }

  return {
    topology: { kind: 'square', width: S, height: S, wrapX: true, wrapY: true },
    bits,
    rules: {},
  };
}

function buildSingleIslandCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { topology: TopologySpec; bits: number[]; rules: GlobalRules } {
  const sizes: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 5,
    2: 6,
    3: 8,
    4: 10,
    5: 11,
  };
  const S = sizes[tier];
  const topology: TopologySpec = { kind: 'square', width: S, height: S };
  const graph = buildTopologyGraph(topology);
  const bits = new Array(S * S).fill(0);

  if (tier === 1) {
    // High-overlap spine + top/bottom bars for genuine T1 Gentle Single Island!
    const topR = 0;
    const botR = S - 1;
    for (let c = 0; c < S; c++) {
      bits[topR * S + c] = 1;
      bits[botR * S + c] = 1;
    }
    const spineC = 1 + Math.floor(rng() * (S - 2));
    for (let r = 1; r < S - 1; r++) {
      bits[r * S + spineC] = 1;
    }
    // Optional side twig on middle row (r = 2) that doesn't touch topR/botR
    if (S >= 5) {
      const sideC = spineC + (spineC + 1 < S ? 1 : -1);
      bits[2 * S + sideC] = 1;
    }
    return {
      topology,
      bits,
      rules: { singleIsland: true, forbid2x2Filled: true },
    };
  }

  const targetCount = Math.floor(
    S * S * (tier === 2 ? 0.48 : tier === 3 ? 0.44 : 0.41)
  );
  const startIdx = Math.floor(S / 2) * S + Math.floor(S / 2);
  bits[startIdx] = 1;
  let count = 1;

  let guard = 0;
  while (count < targetCount && guard < S * S * 8) {
    guard++;
    const frontier: number[] = [];
    for (let i = 0; i < S * S; i++) {
      if (bits[i] !== 0) continue;
      if (graph.neighbors[i].some((nb) => bits[nb] === 1)) {
        frontier.push(i);
      }
    }
    if (frontier.length === 0) break;
    const pick = frontier[Math.floor(rng() * frontier.length)];
    bits[pick] = 1;
    if (hasAny2x2Block(bits, graph)) {
      bits[pick] = 0;
    } else {
      count++;
    }
  }

  return {
    topology,
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
  };
}

function buildDualCandidate(
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { topology: TopologySpec; bits: number[]; rules: GlobalRules } {
  const sizes: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 5,
    2: 7,
    3: 8,
    4: 9,
    5: 11,
  };
  const S = sizes[tier];
  const N = S * S;
  const linkMode: 'exclusive' | 'combined_sum' =
    tier >= 3 && rng() < 0.45 ? 'combined_sum' : 'exclusive';
  const bits = new Array(2 * N).fill(0);

  const totalDensity =
    tier === 1 ? 0.74 : tier === 2 ? 0.60 : tier === 3 ? 0.54 : tier === 4 ? 0.48 : 0.43;
  const splitAngle = rng() * Math.PI * 2;
  const dx = Math.cos(splitAngle);
  const dy = Math.sin(splitAngle);

  for (let r = 0; r < S; r++) {
    for (let c = 0; c < S; c++) {
      if (rng() >= totalDensity) continue;
      const idx = r * S + c;
      const proj =
        (c - (S - 1) / 2) * dx +
        (r - (S - 1) / 2) * dy +
        (rng() - 0.5) * (S * 0.35);
      if (proj >= 0) {
        bits[idx] = 1;
      } else {
        bits[N + idx] = 1;
      }
    }
  }

  if (tier === 1) {
    // Anchor full top row on Grid A and full bottom row on Grid B for genuine T1 Gentle Dual
    for (let c = 0; c < S; c++) {
      bits[0 * S + c] = 1;
      bits[N + 0 * S + c] = 0;
      bits[(S - 1) * S + c] = 0;
      bits[N + (S - 1) * S + c] = 1;
    }
  }

  if (bits.slice(0, N).every((v) => v === 0)) bits[0] = 1;
  if (bits.slice(N).every((v) => v === 0)) {
    bits[0] = 0;
    bits[N + (N - 1)] = 1;
  }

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
    bits,
    rules,
  };
}

function buildFogCagesLevel(
  id: string,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { level: EligramLevel; bits: number[] } | null {
  const sizes: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 6,
    2: 8,
    3: 9,
    4: 11,
    5: 14,
  };
  const S = sizes[tier];
  const topology: TopologySpec = { kind: 'square', width: S, height: S };
  const graph = buildTopologyGraph(topology);
  const density = tier === 1 ? 0.66 : tier === 2 ? 0.58 : tier === 3 ? 0.50 : tier === 4 ? 0.44 : 0.38;
  const bits = new Array(S * S).fill(0);

  for (let r = 0; r < S; r++) {
    for (let c = 0; c <= Math.floor(S / 2); c++) {
      const on = rng() < density ? 1 : 0;
      bits[r * S + c] = on;
      bits[r * S + (S - 1 - c)] = rng() < 0.8 ? on : rng() < density ? 1 : 0;
    }
  }
  if (tier === 1) {
    for (let c = 0; c < S; c++) {
      bits[0 * S + c] = 1;
      bits[(S - 1) * S + c] = 1;
    }
  }
  ensureNoZeroSquareLines(bits, S, S, rng);

  // Place non-overlapping 2x2 cages
  const usedCells = new Set<number>();
  const rawCages: { cells: number[]; value: number }[] = [];
  const targetCages = tier === 1 ? 2 : tier === 2 ? 4 : 5;
  for (let tries = 0; tries < 50 && rawCages.length < targetCages; tries++) {
    const r = Math.floor(rng() * (S - 1));
    const c = Math.floor(rng() * (S - 1));
    const quad = [r * S + c, r * S + c + 1, (r + 1) * S + c, (r + 1) * S + c + 1];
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

  let lines: LineConstraint[] = deriveStandardLines(topology, bits);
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

  let rep = solvePuzzle(testLevel, undefined, 5, graph);
  if (!rep.solved) {
    // Flip up to 6 ambiguous cells and recompute cage sums
    for (let step = 0; step < 6 && !rep.solved; step++) {
      const unkn: number[] = [];
      rep.board.forEach((v, idx) => {
        if (v === 0) unkn.push(idx);
      });
      if (unkn.length === 0) break;
      const pick = unkn[Math.floor(rng() * unkn.length)];
      bits[pick] = bits[pick] === 1 ? 0 : 1;
      cages.forEach((cg) => {
        cg.value = cg.cells.reduce((s, idx) => s + bits[idx], 0);
      });
      lines = deriveStandardLines(topology, bits);
      testLevel.lines = lines;
      testLevel.solutionHash = computeSolutionHash(bits);
      rep = solvePuzzle(testLevel, undefined, 5, graph);
    }
  }
  if (!rep.solved) return null;

  // Greedily fog 1..7 lines while preserving 100% zero-guess solvability!
  const targetFogCount =
    tier === 1 ? 1 : tier === 2 ? 3 : tier === 3 ? 4 : tier === 4 ? 6 : 7;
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
    const check = solvePuzzle(candidateLvl, undefined, 5, graph);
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
  };
}

function repairZeroCageCandidate(
  id: string,
  mode: Exclude<GeneratableMode, 'fog_cages'>,
  topology: TopologySpec,
  bits: number[],
  rules: GlobalRules,
  rng: () => number
): { level: EligramLevel; bits: number[] } | null {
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
      for (let i = 0; i < N; i++) {
        if (b[i] === 1 && b[N + i] === 1) return false;
      }
    }
    return true;
  };

  if (!checkInvariants(bits)) return null;

  for (let step = 0; step < 8; step++) {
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
    const rep = solvePuzzle(candidate, undefined, 5, graph);
    if (rep.solved && !rep.contradiction) {
      return {
        level: {
          ...candidate,
          difficulty: rep.humanDifficulty,
        },
        bits,
      };
    }

    // Mutate one cell inside the ambiguous unsolved set while respecting invariants
    const unkn: number[] = [];
    rep.board.forEach((v, idx) => {
      if (v === 0) unkn.push(idx);
    });
    if (unkn.length === 0) return null;

    let mutated = false;
    for (let t = 0; t < 12; t++) {
      const pick = unkn[Math.floor(rng() * unkn.length)];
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

function buildRevealForGenerated(
  mode: GeneratableMode,
  topology: TopologySpec,
  bits: number[],
  rng: () => number,
  subtitle: string,
  collection: string
): PixelArtReveal {
  const pal = PALETTES[Math.floor(rng() * PALETTES.length)];
  const adj =
    MOTIF_ADJECTIVES[Math.floor(rng() * MOTIF_ADJECTIVES.length)];
  const adjCap = adj.charAt(0).toUpperCase() + adj.slice(1);
  const nouns = MOTIF_NOUNS[mode];
  const noun = nouns[Math.floor(rng() * nouns.length)];
  const title = `${adjCap} ${noun}`;

  if (topology.kind === 'dual') {
    const N = topology.width * topology.height;
    const mergedGrid = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      if (bits[i] === 1) mergedGrid[i] = 1;
      else if (bits[N + i] === 1) mergedGrid[i] = 2;
    }
    const palette = [pal.colors[0], pal.colors[1], pal.colors[2]];
    return {
      title,
      collection,
      subtitle,
      palette,
      colorGrid: mergedGrid,
      dualMergedPalette: palette,
      dualMergedGrid: mergedGrid,
    };
  }

  const graph = buildTopologyGraph(topology);
  const colorGrid = bits.map((b, idx) => {
    if (b === 0) return 0;
    const c = graph.coords[idx];
    if (topology.kind === 'hex') {
      const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
      return (dist % 3) + 1;
    }
    const cx = Math.abs(c.c - (topology.width - 1) / 2);
    const cy = Math.abs(c.r - (topology.height - 1) / 2);
    const ring = Math.round(Math.max(cx, cy));
    return (ring % 3) + 1;
  });

  return {
    title,
    collection,
    subtitle,
    palette: [...pal.colors],
    colorGrid,
  };
}

function buildCandidateForMode(
  levelId: string,
  resolvedMode: GeneratableMode,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number
): { level: EligramLevel; bits: number[] } | null {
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
    rng
  );
}

function buildGuaranteedModeFallback(
  levelId: string,
  mode: GeneratableMode
): { level: EligramLevel; bits: number[] } {
  if (mode === 'hex') {
    const topology: TopologySpec = { kind: 'hex', radius: 3 };
    const graph = buildTopologyGraph(topology);
    const bits = graph.coords.map((c) => (c.r === 0 || c.q === 0 ? 1 : 0));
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
    return { level: { ...base, difficulty: rep.humanDifficulty }, bits };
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
    for (let r = 0; r < S; r++) {
      for (let c = 0; c < S; c++) {
        if (r === 0 || c === 0) bits[r * S + c] = 1;
        else if (r === S - 1 || c === S - 1) bits[N + r * S + c] = 1;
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
    return { level: { ...base, difficulty: rep.humanDifficulty }, bits };
  }

  const W = 6;
  const bits = new Array(W * W).fill(0);
  for (let i = 0; i < W; i++) {
    bits[0 * W + i] = 1;
    bits[(W - 1) * W + i] = 1;
    if (mode !== 'single_island') {
      bits[i * W + i] = 1;
    } else {
      bits[i * W + 1] = 1;
    }
  }
  const topology: TopologySpec =
    mode === 'torus'
      ? { kind: 'square', width: W, height: W, wrapX: true, wrapY: true }
      : { kind: 'square', width: W, height: W };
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
  };
}

function buildUnlimitedFromTriplet(
  resolvedMode: GeneratableMode,
  desiredTier: UnlimitedDifficultyTier,
  token: string
): {
  level: EligramLevel;
  seedCode: string;
  resolvedMode: GeneratableMode;
} {
  const seedCode = formatUnlimitedSeedCode(resolvedMode, desiredTier, token);
  const baseSeedStr = `eligram_unl_v1:${seedCode}`;
  const levelId = `unl_${seedCode}`;
  const collectionLabel = `Unlimited • ${seedCode}`;
  const subtitleLabel = `${MODE_DISPLAY_LABELS[resolvedMode]} • Seed ${seedCode}`;

  let bestMatch: { level: EligramLevel; bits: number[]; diffDist: number } | null =
    null;
  let buildTier: 1 | 2 | 3 | 4 | 5 = desiredTier;

  for (let attempt = 0; attempt < 32; attempt++) {
    const rng = createMulberry32(
      hashSeedString(`${baseSeedStr}:att:${attempt}`)
    );
    const built = buildCandidateForMode(levelId, resolvedMode, buildTier, rng);
    if (!built) continue;

    const actualTier = built.level.difficulty.maxTier;
    const dist = Math.abs(actualTier - desiredTier);

    if (!bestMatch || dist < bestMatch.diffDist) {
      bestMatch = { level: built.level, bits: built.bits, diffDist: dist };
    }
    if (dist === 0) break;

    if (actualTier > desiredTier) {
      buildTier = Math.max(1, buildTier - 1) as 1 | 2 | 3 | 4 | 5;
    } else if (actualTier < desiredTier) {
      buildTier = Math.min(5, buildTier + 1) as 1 | 2 | 3 | 4 | 5;
    }
  }

  if (!bestMatch) {
    const fb = buildGuaranteedModeFallback(levelId, resolvedMode);
    bestMatch = {
      level: fb.level,
      bits: fb.bits,
      diffDist: Math.abs(fb.level.difficulty.maxTier - desiredTier),
    };
  }

  const revealRng = createMulberry32(hashSeedString(`${baseSeedStr}:reveal`));
  const reveal = buildRevealForGenerated(
    resolvedMode,
    bestMatch.level.topology,
    bestMatch.bits,
    revealRng,
    subtitleLabel,
    collectionLabel
  );

  const finalLevel: EligramLevel = {
    ...bestMatch.level,
    id: levelId,
    chapterId: 'unlimited_mode',
    titlePreview: `Unlimited (${seedCode})`,
    unlimitedMeta: {
      seedCode,
      mode: resolvedMode,
      solutionBits: [...bestMatch.bits],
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
    const baseSeedStr = `eligram_daily_v1:${dateStr}:${resolvedMode}`;
    const levelId = `daily_${dateStr}`;
    const collectionLabel = `Daily Puzzle • ${dateStr}`;
    const subtitleLabel = `${sched.dayTheme} • ${MODE_DISPLAY_LABELS[resolvedMode]}`;

    let bestMatch: {
      level: EligramLevel;
      bits: number[];
      diffDist: number;
    } | null = null;

    for (let attempt = 0; attempt < 28; attempt++) {
      const rng = createMulberry32(
        hashSeedString(`${baseSeedStr}:att:${attempt}`)
      );
      const built = buildCandidateForMode(
        levelId,
        resolvedMode,
        desiredNumericTier,
        rng
      );
      if (!built) continue;
      const dist = Math.abs(built.level.difficulty.maxTier - desiredNumericTier);
      if (!bestMatch || dist < bestMatch.diffDist) {
        bestMatch = { level: built.level, bits: built.bits, diffDist: dist };
      }
      if (dist === 0) break;
    }

    if (!bestMatch) {
      const fb = buildGuaranteedModeFallback(levelId, resolvedMode);
      bestMatch = { level: fb.level, bits: fb.bits, diffDist: 0 };
    }

    const revealRng = createMulberry32(hashSeedString(`${baseSeedStr}:reveal`));
    const reveal = buildRevealForGenerated(
      resolvedMode,
      bestMatch.level.topology,
      bestMatch.bits,
      revealRng,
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
    return buildUnlimitedFromTriplet(mode, tier, parsed.token);
  }

  // Fresh Unlimited roll respecting excludedModes and excludedTiers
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

  let fallbackResult: {
    level: EligramLevel;
    seedCode: string;
    resolvedMode: GeneratableMode;
  } | null = null;
  let bestTierPenalty = Number.POSITIVE_INFINITY;

  for (let roll = 0; roll < 8; roll++) {
    const token = randomSeedToken();
    const tokenRng = createMulberry32(hashSeedString(`tok:${token}`));
    const mode: GeneratableMode =
      opts.mode && opts.mode !== 'random' && !excludedModeSet.has(opts.mode)
        ? opts.mode
        : modePool[(Math.floor(tokenRng() * modePool.length) + roll) % modePool.length];
    const tier: UnlimitedDifficultyTier =
      opts.tier && opts.tier !== 'random' && !excludedTierSet.has(opts.tier)
        ? opts.tier
        : tierPool[(Math.floor(tokenRng() * tierPool.length) + roll) % tierPool.length];

    const res = buildUnlimitedFromTriplet(mode, tier, token);
    const actualTier = res.level.difficulty.maxTier;
    const tierViolated =
      allowedTiers.length > 0 && excludedTierSet.has(actualTier);

    if (!tierViolated) {
      return res;
    }

    const minAllowedDist = Math.min(
      ...tierPool.map((t) => Math.abs(actualTier - t))
    );
    if (!fallbackResult || minAllowedDist < bestTierPenalty) {
      fallbackResult = res;
      bestTierPenalty = minAllowedDist;
    }
  }

  return fallbackResult!;
}
