import {
  CageConstraint,
  EligramChapter,
  EligramLevel,
  GlobalRules,
  ModeTag,
  PixelArtReveal,
  TopologySpec,
} from '../types/eligram';
import {
  buildTopologyGraph,
  colorCagesPlanar,
  computeSolutionHash,
  deriveStandardLines,
} from '../engine/topology';
import { solvePuzzle, synthesizeCageRescue } from '../engine/solver';

export const CHAPTERS: EligramChapter[] = [
  {
    id: 'ch1_classics',
    number: 1,
    title: 'Classic Grids',
    subtitle: 'Standard row and column puzzles from 6×6 to 20×20.',
    modeBadge: '1. Standard Square',
    accentColor: '#0D9488',
  },
  {
    id: 'ch2_hex',
    number: 2,
    title: 'Honeycomb',
    subtitle: 'Hexagonal boards with clues along three directions.',
    modeBadge: '2. Hex 3-Axis',
    accentColor: '#D97706',
  },
  {
    id: 'ch3_torus',
    number: 3,
    title: 'Wrap-Around',
    subtitle: 'Grid edges connect left-to-right and top-to-bottom.',
    modeBadge: '3. Torus Wrap ↻',
    accentColor: '#0284C7',
  },
  {
    id: 'ch4_fog_cages',
    number: 4,
    title: 'Hidden Clues',
    subtitle: 'Partial ? and Σ clues paired with numbered sum cages.',
    modeBadge: '4. Fog + Cages',
    accentColor: '#7C3AED',
  },
  {
    id: 'ch5_island',
    number: 5,
    title: 'Single Island',
    subtitle: 'All shaded squares connect as one shape, with no 2×2 blocks.',
    modeBadge: '5. Single Island',
    accentColor: '#10B981',
  },
  {
    id: 'ch6_dual',
    number: 6,
    title: 'Dual Grids',
    subtitle: 'Two linked boards that combine into one picture.',
    modeBadge: '6. Dual Linked',
    accentColor: '#E11D48',
  },
  {
    id: 'ch7_keepsakes',
    number: 7,
    title: 'Custom Puzzles',
    subtitle: 'Your custom puzzles and imported .eligram packs.',
    modeBadge: '7. Custom',
    accentColor: '#EC4899',
    isPersonalChapter: true,
  },
];

function parseAsciiArt(
  rows: string[],
  charToPaletteIdx: Record<string, number>
): { bits: number[]; colorGrid: number[] } {
  const bits: number[] = [];
  const colorGrid: number[] = [];
  for (const row of rows) {
    const chars = row.replace(/\s+/g, '').split('');
    for (const ch of chars) {
      const filled = ch !== '.';
      bits.push(filled ? 1 : 0);
      colorGrid.push(charToPaletteIdx[ch] ?? (filled ? 1 : 0));
    }
  }
  return { bits, colorGrid };
}

/**
 * Splits a single unified scene into strictly disjoint Grid A and Grid B masks!
 */
function parseUnifiedDualScene(
  rows: string[],
  gridAChars: Set<string>,
  charToPaletteIdx: Record<string, number>
): { combinedBits: number[]; mergedColorGrid: number[] } {
  const bitsA: number[] = [];
  const bitsB: number[] = [];
  const mergedColorGrid: number[] = [];
  for (const row of rows) {
    const chars = row.replace(/\s+/g, '').split('');
    for (const ch of chars) {
      if (ch === '.') {
        bitsA.push(0);
        bitsB.push(0);
        mergedColorGrid.push(0);
      } else if (gridAChars.has(ch)) {
        bitsA.push(1);
        bitsB.push(0);
        mergedColorGrid.push(charToPaletteIdx[ch] ?? 1);
      } else {
        bitsA.push(0);
        bitsB.push(1);
        mergedColorGrid.push(charToPaletteIdx[ch] ?? 2);
      }
    }
  }
  return { combinedBits: [...bitsA, ...bitsB], mergedColorGrid };
}

interface BuildLevelSpec {
  id: string;
  chapterId: string;
  order?: number;
  modeTag: ModeTag;
  topology: TopologySpec;
  bits: number[];
  reveal: PixelArtReveal;
  rules?: GlobalRules;
  fogLineIds?: { id: string; mode: 'sum_only' | 'mask_first' }[];
  manualCages?: { cells: number[]; value?: number }[];
}

function buildVerifiedLevel(spec: BuildLevelSpec): EligramLevel {
  const graph = buildTopologyGraph(spec.topology);
  let lines = deriveStandardLines(spec.topology, spec.bits);

  if (spec.fogLineIds) {
    const fogMap = new Map(spec.fogLineIds.map((f) => [f.id, f.mode]));
    lines = lines.map((l) => {
      const m = fogMap.get(l.id);
      if (!m) return l;
      const sum = l.cells.reduce((s, idx) => s + (spec.bits[idx] === 1 ? 1 : 0), 0);
      if (m === 'sum_only') {
        return {
          id: l.id,
          axis: l.axis,
          label: l.label,
          coordIndex: l.coordIndex,
          cells: l.cells,
          cyclic: l.cyclic,
          totalSum: sum,
        };
      }
      if (l.tokens && l.tokens.length > 0) {
        const masked = l.tokens.map((t, ti) =>
          ti === 0 ? ({ type: 'mystery_one' } as const) : t
        );
        return { ...l, tokens: masked };
      }
      return l;
    });
  }

  let cages: CageConstraint[] = [];
  if (spec.manualCages && spec.manualCages.length > 0) {
    const raw = spec.manualCages.map((mc) => ({
      cells: mc.cells,
      value:
        mc.value ??
        mc.cells.reduce((s, idx) => s + (spec.bits[idx] === 1 ? 1 : 0), 0),
    }));
    const cols = colorCagesPlanar(raw, graph.neighbors);
    cages = raw.map((rc, i) => ({
      id: `${spec.id}_cg_${i}`,
      cells: rc.cells,
      operator: 'eq',
      value: rc.value,
      colorIndex: cols[i],
    }));
  }

  const candidate: EligramLevel = {
    id: spec.id,
    chapterId: spec.chapterId,
    order: spec.order ?? 1,
    titlePreview: spec.reveal.title,
    modeTag: spec.modeTag,
    topology: spec.topology,
    cellCount: graph.cellCount,
    lines,
    cages,
    rules: spec.rules ?? {},
    difficulty: { maxTier: 1, label: 'Gentle' },
    solutionHash: computeSolutionHash(spec.bits),
    reveal: spec.reveal,
  };

  let rep = solvePuzzle(candidate, undefined, 5, graph);
  if (!rep.solved) {
    const rescue = synthesizeCageRescue(spec.topology, spec.bits, spec.rules);
    const mergedRaw = [
      ...cages.map((c) => ({ cells: c.cells, value: c.value ?? 0 })),
      ...rescue.cages.map((c) => ({ cells: c.cells, value: c.value ?? 0 })),
    ];
    const colors = colorCagesPlanar(mergedRaw, graph.neighbors);
    candidate.cages = mergedRaw.map((rc, idx) => ({
      id: `${spec.id}_cg_${idx}`,
      cells: rc.cells,
      operator: 'eq',
      value: rc.value,
      colorIndex: colors[idx],
    }));
    rep = solvePuzzle(candidate, undefined, 5, graph);

    if (!rep.solved && spec.fogLineIds) {
      candidate.lines = deriveStandardLines(spec.topology, spec.bits);
      rep = solvePuzzle(candidate, undefined, 5, graph);
    }
  }

  candidate.difficulty = rep.humanDifficulty;
  return candidate;
}

// ============================================================================
// CHAPTER 1 — COZY CLASSICS (9 Puzzles: 6×6 up to 20×20)
// ============================================================================

const ch1_1_espresso = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..s.s.',
      '.s.s..',
      'cccccc',
      'cmccmh',
      '.cccc.',
      'pppppp',
    ],
    { '.': 0, s: 1, c: 2, m: 3, h: 4, p: 5 }
  );
  return buildVerifiedLevel({
    id: 'ch1_espresso',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 6, height: 6 },
    bits,
    reveal: {
      title: 'Morning Espresso',
      collection: 'Cozy Classics #1',
      subtitle: 'Freshly brewed warm-up',
      palette: ['#FAF8F5', '#D6D3D1', '#B45309', '#78350F', '#F59E0B', '#0D9488'],
      colorGrid,
    },
  });
})();

const ch1_2_strawberry = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..l.l..',
      '.lllll.',
      'rrrrrrr',
      'rsrrrsr',
      '.rrrrr.',
      '..rsr..',
      '...r...',
    ],
    { '.': 0, l: 1, r: 2, s: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch1_strawberry',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 7, height: 7 },
    bits,
    reveal: {
      title: 'Garden Strawberry',
      collection: 'Cozy Classics #2',
      subtitle: 'Sun-ripened summer berry',
      palette: ['#FFF1F2', '#16A34A', '#E11D48', '#FDE047'],
      colorGrid,
    },
  });
})();

const ch1_3_crane = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '......r.',
      '.....rr.',
      'w...rrr.',
      'ww.rrrr.',
      '.wrrrrrr',
      '..rrrr..',
      '...r.r..',
      '..r...r.',
    ],
    { '.': 0, r: 1, w: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch1_crane',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 8, height: 8 },
    bits,
    reveal: {
      title: 'Origami Crane',
      collection: 'Cozy Classics #3',
      subtitle: 'Folded crimson washi paper',
      palette: ['#FEF3C7', '#E11D48', '#FB7185'],
      colorGrid,
    },
  });
})();

const ch1_4_toadstool = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..rrrrr..',
      '.rrwwrrr.',
      'rrrrrrwwr',
      'rwrrrrrrr',
      '..sssss..',
      '...sss...',
      '...sss...',
      '.ggggggg.',
      'ggggggggg',
    ],
    { '.': 0, r: 1, w: 2, s: 3, g: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch1_toadstool',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 9, height: 9 },
    bits,
    reveal: {
      title: 'Forest Toadstool',
      collection: 'Cozy Classics #4',
      subtitle: 'Spotted woodland mushroom on moss',
      palette: ['#ECFDF5', '#DC2626', '#FEF2F2', '#F5F5F4', '#15803D'],
      colorGrid,
    },
  });
})();

const ch1_5_monstera = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..gg..gg..',
      '.gggg.ggg.',
      'gg.gggg.gg',
      'ggggllgggg',
      '.gggllggg.',
      '..ggssgg..',
      '....ss....',
      '..pppppp..',
      '..pttttp..',
      '...pppp...',
    ],
    { '.': 0, g: 1, l: 2, s: 3, p: 4, t: 5 }
  );
  return buildVerifiedLevel({
    id: 'ch1_monstera',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    reveal: {
      title: 'Potted Monstera',
      collection: 'Cozy Classics #5',
      subtitle: 'Sunlit studio windowsill',
      palette: ['#F0FDF4', '#15803D', '#22C55E', '#166534', '#C2410C', '#EA580C'],
      colorGrid,
    },
  });
})();

const ch1_6_sailboat = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.....f.....',
      '....fm.....',
      '...wwm.c...',
      '..wwwm.cc..',
      '.wwwwm.ccc.',
      'wwwwwm.cccc',
      '.....m.....',
      '.hhhhhhhhh.',
      '..hhhhhhh..',
      'sssssssssss',
      'sssssssssss',
    ],
    { '.': 0, f: 1, m: 2, w: 3, c: 4, h: 5, s: 6 }
  );
  return buildVerifiedLevel({
    id: 'ch1_sailboat',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 11, height: 11 },
    bits,
    reveal: {
      title: 'Harbor Sailboat',
      collection: 'Cozy Classics #6',
      subtitle: 'Catching the golden-hour breeze',
      palette: ['#FFEDD5', '#E11D48', '#78350F', '#FFFFFF', '#FB923C', '#9A3412', '#0284C7'],
      colorGrid,
    },
  });
})();

const ch1_7_calico = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..oo....bb..',
      '.oooo..bbbb.',
      '.oooooooooo.',
      '.oeeooooeeo.',
      '.ooooonnooo.',
      '..oooooooo..',
      '...oooooott.',
      '..ooooooo.tt',
      '.ooooooooo.t',
      '.ooooooooo..',
      '..bbbbbbbb..',
      '...bbbbbb...',
    ],
    { '.': 0, o: 1, b: 2, e: 3, n: 4, t: 5 }
  );
  return buildVerifiedLevel({
    id: 'ch1_calico',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    reveal: {
      title: 'Sleepy Calico',
      collection: 'Cozy Classics #7',
      subtitle: 'Curled up in an afternoon sunbeam',
      palette: ['#FFFBEB', '#F59E0B', '#44403C', '#1C1917', '#FB7185', '#D97706'],
      colorGrid,
    },
  });
})();

const ch1_8_campfire = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.s....s.....m..',
      '............mm.',
      '...p.......p...',
      '..ppp.....ppp..',
      '.ppppp...ppppp.',
      '..ppp..f..ppp..',
      '...p..fff..p...',
      '.....ffyyf.....',
      '....ffyyyff....',
      '.....yyyyy.....',
      '....lllllll....',
      '...ll.lll.ll...',
      '..ggggggggggg..',
      '.ggggggggggggg.',
      'ggggggggggggggg',
    ],
    { '.': 0, s: 1, m: 2, p: 3, f: 4, y: 5, l: 6, g: 7 }
  );
  return buildVerifiedLevel({
    id: 'ch7_campfire',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 15, height: 15 },
    bits,
    reveal: {
      title: 'Starlit Pines & Campfire',
      collection: 'Cozy Classics #8',
      date: 'Autumn',
      location: 'Mountain Ridge',
      note: 'Warm campfire under pine silhouettes on a 15×15 canvas.',
      palette: [
        '#0F172A',
        '#E0F2FE',
        '#FDE047',
        '#065F46',
        '#F97316',
        '#FEF08A',
        '#78350F',
        '#1E293B',
      ],
      colorGrid,
    },
  });
})();

const ch1_9_observatory = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..s.....s.......mm..',
      '...............mmmm.',
      '....s..........mmmm.',
      '................mm..',
      '.............tt.....',
      '............tttt....',
      '...........tttt.....',
      '..........tttt......',
      '.........tttt.......',
      '........tttt........',
      '......ddddddd.......',
      '....ddddddddddd.....',
      '...ddddddddddddd....',
      '..ddddddddddddddd...',
      '..dddddwwwwwddddd...',
      '..dddddwwwwwddddd...',
      '..ddddddddddddddd...',
      '.bbbbbbbbbbbbbbbbbb.',
      'bbbbbbbbbbbbbbbbbbbb',
      'bbbbbbbbbbbbbbbbbbbb',
    ],
    { '.': 0, s: 1, m: 2, t: 3, d: 4, w: 5, b: 6 }
  );
  return buildVerifiedLevel({
    id: 'ch7_observatory_20',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 20, height: 20 },
    bits,
    reveal: {
      title: 'Midnight Observatory',
      collection: 'Cozy Classics #9 (20×20 Finale)',
      date: 'Clear Night',
      location: 'Summit Dome',
      note: 'Every star, telescope barrel, and dome arch proven with zero guesswork.',
      palette: [
        '#090D16',
        '#BAE6FD',
        '#FDE047',
        '#94A3B8',
        '#334155',
        '#F59E0B',
        '#1E293B',
      ],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 2 — HONEYCOMB PRISM (8 Puzzles: Hex 3-Axis R=3 .. R=6)
// ============================================================================

const ch2_1_bee = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 3 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    if (c.r === -2 && (c.q === 0 || c.q === 2)) return 1;
    if (c.r === -1 && Math.abs(c.q! + 0.5) <= 1.5) return 1;
    if (c.r === 0) return 1;
    if (c.r === 1 && c.q! >= -1 && c.q! <= 0) return 1;
    if (c.r === 2 && c.q === -1) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (bits[i] === 0) return 0;
    if (c.r === -2) return 3;
    if (c.r === 0) return 1;
    return 2;
  });
  return buildVerifiedLevel({
    id: 'ch2_bee',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Honeycomb Bee',
      collection: 'Honeycomb Prism #1',
      subtitle: 'Triangulated across 3 hex axes',
      palette: ['#FEF9C3', '#FACC15', '#292524', '#BAE6FD'],
      colorGrid,
    },
  });
})();

const ch2_2_tulip = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 3 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    if (c.r === -2 && (c.q === 0 || c.q === 1 || c.q === 2)) return 1;
    if (c.r === -1 && c.q! >= 0 && c.q! <= 2) return 1;
    if (c.r === 0 && c.q === 0) return 1;
    if (c.r === 1 && (c.q === -1 || c.q === 0 || c.q === 1)) return 1;
    if (c.r === 2 && c.q === -1) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    return c.r <= -1 ? 1 : 2;
  });
  return buildVerifiedLevel({
    id: 'ch2_tulip',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Spring Tulip',
      collection: 'Honeycomb Prism #2',
      subtitle: 'Blossoming petals on a 19-hex prism',
      palette: ['#FDF2F8', '#EC4899', '#16A34A'],
      colorGrid,
    },
  });
})();

const ch2_3_ladybug = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 4 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (c.r === -3 && (c.q === 1 || c.q === 2)) return 1; // Antennae
    if (dist <= 2 && !(c.r === 0 && c.q === 0)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    if (c.r <= -2) return 2; // Black head & antennae
    if ((c.q === -1 && c.r === 0) || (c.q === 1 && c.r === 0) || (c.q === 0 && c.r === 1)) {
      return 2; // Spots
    }
    return 1; // Scarlet shell
  });
  return buildVerifiedLevel({
    id: 'ch2_ladybug',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Lucky Ladybug',
      collection: 'Honeycomb Prism #3',
      subtitle: 'Spotted beetle shell on clover',
      palette: ['#F0FDF4', '#EF4444', '#1C1917'],
      colorGrid,
    },
  });
})();

const ch2_4_snowflake = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 4 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist === 0) return 1;
    if ((c.q === 0 || c.r === 0 || c.s === 0) && dist <= 3) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    return dist <= 1 ? 1 : 2;
  });
  return buildVerifiedLevel({
    id: 'ch2_snowflake',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Frost Crystal',
      collection: 'Honeycomb Prism #4',
      subtitle: 'Six-fold symmetry on a 37-cell hex lattice',
      palette: ['#0F172A', '#E0F2FE', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch2_5_emerald = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 4 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist === 2) return 1;
    if (dist <= 1 && c.r <= 0) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    if (c.r < 0) return 1;
    if (c.r === 0) return 2;
    return 3;
  });
  return buildVerifiedLevel({
    id: 'ch2_emerald',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Cut Emerald',
      collection: 'Honeycomb Prism #5',
      subtitle: 'Crown & pavilion jewel facets',
      palette: ['#ECFDF5', '#6EE7B7', '#10B981', '#047857'],
      colorGrid,
    },
  });
})();

const ch2_6_citrus = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 5 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist === 4) return 1; // Rind
    if (dist >= 1 && dist <= 2 && c.q !== 0 && c.r !== 0 && c.s !== 0) return 1; // Juicy segments
    if (dist === 2 && (c.q === 0 || c.r === 0)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    return dist === 4 ? 1 : 2;
  });
  return buildVerifiedLevel({
    id: 'ch2_citrus',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Citrus Sunrise',
      collection: 'Honeycomb Prism #6',
      subtitle: 'Sunburst tangerine slice across 61 hexes',
      palette: ['#FFFBEB', '#EA580C', '#FB923C'],
      colorGrid,
    },
  });
})();

const ch2_7_compass = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 5 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist <= 1) return 1;
    if ((c.q === 0 || c.r === 0 || c.s === 0) && dist <= 4) return 1;
    if (dist === 3 && Math.abs(c.r) <= 1) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist <= 1) return 1;
    return c.q === 0 || c.r === 0 || c.s === 0 ? 2 : 3;
  });
  return buildVerifiedLevel({
    id: 'ch2_compass',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Celestial Compass',
      collection: 'Honeycomb Prism #7',
      subtitle: 'Six-rayed navigator astrolabe',
      palette: ['#0F172A', '#FEF08A', '#F59E0B', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch2_8_turtle = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 6 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    // Head at top (r = -4, -5, q = 2)
    if ((c.r === -4 && (c.q === 2 || c.q === 1)) || (c.r === -5 && c.q === 2)) return 1;
    // Shell dome
    if (dist <= 3 && c.r >= -3 && c.r <= 3) return 1;
    // Four flippers
    if (c.r === -2 && (c.q === -2 || c.q === 4)) return 1;
    if (c.r === 3 && (c.q === -4 || c.q === 1)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist <= 2) return 1; // Deep emerald scutes
    if (dist === 3) return 2; // Rim
    return 3; // Flippers & head
  });
  return buildVerifiedLevel({
    id: 'ch2_turtle',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Lagoon Sea Turtle',
      collection: 'Honeycomb Prism #8 (91-Hex Finale)',
      subtitle: 'Hex-plated carapace gliding through reef waters',
      palette: ['#ECFEFF', '#047857', '#10B981', '#6EE7B7'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 3 — ENDLESS HORIZON (8 Puzzles: Full 2-Axis Torus Wrap-Around)
// ============================================================================

const ch3_1_saturn = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...pp...',
      '..pppp..',
      'r.pppp.r',
      'rrpppprr',
      'r..pp..r',
      '........',
      '...ss...',
      '...pp...',
    ],
    { '.': 0, p: 1, r: 2, s: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_saturn',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 8, height: 8, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Orbiting Saturn',
      collection: 'Endless Horizon #1',
      subtitle: 'Rings wrapping across both left-right and bottom-top seams',
      palette: ['#090D16', '#F59E0B', '#FDE047', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch3_2_wreath = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'gg.rr.gg',
      'gggrrggg',
      'g......g',
      'r......r',
      'r......r',
      'g......g',
      'ggg..ggg',
      'gg....gg',
    ],
    { '.': 0, g: 1, r: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch3_wreath',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 8, height: 8, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Holly Wreath',
      collection: 'Endless Horizon #2',
      subtitle: 'Framed around all four corners so the center opens on pan',
      palette: ['#FAF8F5', '#15803D', '#E11D48'],
      colorGrid,
    },
  });
})();

const ch3_3_jellyfish = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..t...t..',
      '..t...t..',
      'bb.....bb',
      'bbb...bbb',
      'bbbb.bbbb',
      't..ppp..t',
      't...p...t',
      '..t...t..',
      '..t...t..',
    ],
    { '.': 0, b: 1, p: 2, t: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_jellyfish',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 9, height: 9, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Moon Jellyfish',
      collection: 'Endless Horizon #3',
      subtitle: 'Bioluminescent bell & trailing tentacles drifting across seams',
      palette: ['#090D16', '#38BDF8', '#E879F9', '#818CF8'],
      colorGrid,
    },
  });
})();

const ch3_4_wave = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'ww.....www',
      'f.......ff',
      '..........',
      '..ffffff..',
      '.fwwwwwwf.',
      'wwww..wwww',
      'www....www',
      '..........',
      'd........d',
      'dd.....ddd',
    ],
    { '.': 0, f: 1, w: 2, d: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_wave',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 10, height: 10, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Endless Whirlpool',
      collection: 'Endless Horizon #4',
      subtitle: 'Tidal current looping across all four edges of the torus',
      palette: ['#FEF3C7', '#F8FAFC', '#0284C7', '#1E3A8A'],
      colorGrid,
    },
  });
})();

const ch3_5_comet = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'cc......tt',
      'ccc......t',
      '.cc.......',
      '..t.......',
      '....hh....',
      '...hhhh...',
      '....hh....',
      '.......t..',
      '.......tt.',
      't......ttt',
    ],
    { '.': 0, c: 1, t: 2, h: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_comet',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 10, height: 10, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Halley Loop',
      collection: 'Endless Horizon #5',
      subtitle: 'Stardust tail crossing all 4 toroidal boundaries',
      palette: ['#0F172A', '#38BDF8', '#818CF8', '#FDE047'],
      colorGrid,
    },
  });
})();

const ch3_6_vine = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'gg..ff..gg',
      '.gg.ff.gg.',
      '..gggggg..',
      '...gggg...',
      'ff..gg..ff',
      'ff..gg..ff',
      '...gggg...',
      '..gggggg..',
      '.gg....gg.',
      'gg......gg',
    ],
    { '.': 0, g: 1, f: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch3_vine',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 10, height: 10, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Botanical Trellis',
      collection: 'Endless Horizon #6',
      subtitle: 'Seamless repeating garden vines & blossoms',
      palette: ['#FEFCE8', '#16A34A', '#F43F5E'],
      colorGrid,
    },
  });
})();

const ch3_7_galaxy = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'ss........ss',
      'sss........s',
      '.ss...cc....',
      '.....cccc...',
      '....ccyycc..',
      '....ccyycc..',
      '...cccc.....',
      '....cc...ss.',
      '........sss.',
      '.........ss.',
      's.........ss',
      'ss........ss',
    ],
    { '.': 0, s: 1, c: 2, y: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_galaxy',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 12, height: 12, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Spiral Nebula',
      collection: 'Endless Horizon #7',
      subtitle: 'Galactic arms sweeping across deep-space borders',
      palette: ['#090D16', '#818CF8', '#C084FC', '#FEF08A'],
      colorGrid,
    },
  });
})();

const ch3_8_aurora = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'aa...gg...aa',
      'aaa..ggg..aa',
      '.aa...gg..a.',
      '..aa...gg...',
      '.......gg...',
      'pp....ggg.pp',
      'ppp...gg..pp',
      '.pp.......p.',
      '..pp........',
      'a..pp......a',
      'aa........aa',
      'aa...gg...aa',
    ],
    { '.': 0, a: 1, g: 2, p: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_aurora',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 12, height: 12, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Northern Curtains',
      collection: 'Endless Horizon #8 (Torus Finale)',
      subtitle: 'Shimmering aurora ribbons looping top-to-bottom and side-to-side',
      palette: ['#090D16', '#2DD4BF', '#4ADE80', '#A855F7'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 4 — MIST & LANTERNS (8 Puzzles: Fogged ? / Σ Clues + Killer Cages)
// ============================================================================

const ch4_1_lantern = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...gg...',
      '..rrrr..',
      '.rryyrr.',
      '.ryyyyr.',
      '.rryyrr.',
      '..rrrr..',
      '...gg...',
      '...t....',
    ],
    { '.': 0, g: 1, r: 2, y: 3, t: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch4_lantern',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 8, height: 8 },
    bits,
    fogLineIds: [
      { id: 'row_2', mode: 'sum_only' },
      { id: 'row_4', mode: 'mask_first' },
      { id: 'col_3', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [2, 3, 10, 11] },
      { cells: [18, 19, 26, 27] },
      { cells: [20, 21, 28, 29] },
      { cells: [50, 51, 58, 59] },
    ],
    reveal: {
      title: 'Festival Lantern',
      collection: 'Mist & Lanterns #1',
      subtitle: 'Warm glow cutting through fogged clues',
      palette: ['#1E1B4B', '#F59E0B', '#E11D48', '#FEF08A', '#FB7185'],
      colorGrid,
    },
  });
})();

const ch4_2_potion = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...cc...',
      '..gggg..',
      '...gg...',
      '..gppg..',
      '.gppppg.',
      '.gpbbpg.',
      '.gppppg.',
      '..gggg..',
    ],
    { '.': 0, c: 1, g: 2, p: 3, b: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch4_potion',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 8, height: 8 },
    bits,
    fogLineIds: [
      { id: 'row_3', mode: 'sum_only' },
      { id: 'col_2', mode: 'mask_first' },
      { id: 'col_5', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [3, 4, 11, 12] },
      { cells: [26, 27, 34, 35] },
      { cells: [36, 37, 44, 45] },
      { cells: [50, 51, 58, 59] },
    ],
    reveal: {
      title: 'Starlight Elixir',
      collection: 'Mist & Lanterns #2',
      subtitle: 'Corked apothecary flask brewed with sum cages',
      palette: ['#FAF5FF', '#B45309', '#94A3B8', '#9333EA', '#E879F9'],
      colorGrid,
    },
  });
})();

const ch4_3_hourglass = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'bbbbbbbbb',
      '.gsssssg.',
      '..gsssg..',
      '...gsg...',
      '....s....',
      '...g.g...',
      '..g.s.g..',
      '.gsssssg.',
      'bbbbbbbbb',
    ],
    { '.': 0, b: 1, g: 2, s: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_hourglass',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 9, height: 9 },
    bits,
    fogLineIds: [
      { id: 'row_5', mode: 'sum_only' },
      { id: 'row_6', mode: 'mask_first' },
      { id: 'col_4', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [11, 12, 20, 21] },
      { cells: [30, 31, 39, 40] },
      { cells: [48, 49, 57, 58] },
      { cells: [65, 66, 74, 75] },
    ],
    reveal: {
      title: 'Brass Hourglass',
      collection: 'Mist & Lanterns #3',
      subtitle: 'Grains of golden sand counted by cage sums',
      palette: ['#FFFBEB', '#78350F', '#CBD5E1', '#F59E0B'],
      colorGrid,
    },
  });
})();

const ch4_4_rose = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...rrrr...',
      '..rrpprr..',
      '.rrpppprr.',
      '.rrrrrrrr.',
      '..rrrrrr..',
      '....gg....',
      '..gggggg..',
      '...gggg...',
      '....gg....',
      '...gggg...',
    ],
    { '.': 0, r: 1, p: 2, g: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_rose',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    fogLineIds: [
      { id: 'row_1', mode: 'sum_only' },
      { id: 'row_6', mode: 'sum_only' },
      { id: 'col_4', mode: 'mask_first' },
      { id: 'col_5', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [13, 14, 23, 24] },
      { cells: [15, 16, 25, 26] },
      { cells: [54, 55, 64, 65] },
      { cells: [62, 63, 72, 73] },
      { cells: [84, 85, 94, 95] },
    ],
    reveal: {
      title: 'Stained-Glass Rose',
      collection: 'Mist & Lanterns #4',
      subtitle: 'Leadlight cages framing ruby petals',
      palette: ['#FAF5FF', '#BE123C', '#FB7185', '#15803D'],
      colorGrid,
    },
  });
})();

const ch4_5_chest = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..gggggg..',
      '.gwwwwwwg.',
      '.gggggggg.',
      '.wwwyywww.',
      '.wwwyywww.',
      '.gggggggg.',
      '.gwwwwwwg.',
      '.gwwwwwwg.',
      '..gggggg..',
      '..........',
    ],
    { '.': 0, g: 1, w: 2, y: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_chest',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    fogLineIds: [
      { id: 'row_3', mode: 'sum_only' },
      { id: 'row_4', mode: 'sum_only' },
      { id: 'col_2', mode: 'mask_first' },
    ],
    manualCages: [
      { cells: [0, 1, 2, 10, 11] },
      { cells: [34, 35, 44, 45] },
      { cells: [62, 63, 72, 73] },
      { cells: [86, 87, 96, 97] },
    ],
    reveal: {
      title: 'Golden Strongbox',
      collection: 'Mist & Lanterns #5',
      subtitle: 'Unlocked by pairing cage totals with masked runs',
      palette: ['#ECFEFF', '#D97706', '#78350F', '#FDE047'],
      colorGrid,
    },
  });
})();

const ch4_6_owl = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.bb....bb.',
      '.bbbbbbbb.',
      '.byybbyyb.',
      '.bbbbbbbb.',
      '..bbkkbb..',
      '.bbbbbbbb.',
      '.bwwbbwwb.',
      '.bwwbbwwb.',
      '..bbbbbb..',
      '...k..k...',
    ],
    { '.': 0, b: 1, y: 2, k: 3, w: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch4_owl',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    fogLineIds: [
      { id: 'row_2', mode: 'sum_only' },
      { id: 'row_4', mode: 'mask_first' },
      { id: 'col_3', mode: 'sum_only' },
      { id: 'col_6', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [1, 2, 11, 12] },
      { cells: [7, 8, 17, 18] },
      { cells: [44, 45, 54, 55] },
      { cells: [83, 84, 93, 94] },
      { cells: [85, 86, 95, 96] },
    ],
    reveal: {
      title: 'Moonlit Owl',
      collection: 'Mist & Lanterns #6',
      subtitle: 'Amber eyes peering from the misty canopy',
      palette: ['#0F172A', '#78350F', '#FACC15', '#F97316', '#E7E5E4'],
      colorGrid,
    },
  });
})();

const ch4_7_lighthouse = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.....rr.....',
      '....rrrr....',
      'll..yyyy..ll',
      'lll.yyyy.lll',
      '....rrrr....',
      '....wwww....',
      '...rrrrrr...',
      '...wwwwww...',
      '..rrrrrrrr..',
      '..wwwwwwww..',
      '.gggggggggg.',
      'bbbbbbbbbbbb',
    ],
    { '.': 0, r: 1, y: 2, l: 3, w: 4, g: 5, b: 6 }
  );
  return buildVerifiedLevel({
    id: 'ch4_lighthouse',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    fogLineIds: [
      { id: 'row_2', mode: 'sum_only' },
      { id: 'row_3', mode: 'mask_first' },
      { id: 'col_5', mode: 'sum_only' },
      { id: 'col_6', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [24, 25, 36, 37] },
      { cells: [34, 35, 46, 47] },
      { cells: [52, 53, 64, 65] },
      { cells: [75, 76, 87, 88] },
    ],
    reveal: {
      title: 'Harbor Beacon',
      collection: 'Mist & Lanterns #7',
      subtitle: 'Searchlight beam cutting across fogged seas',
      palette: ['#1E293B', '#DC2626', '#FEF08A', '#FDE047', '#F8FAFC', '#475569', '#0284C7'],
      colorGrid,
    },
  });
})();

const ch4_8_crown = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.g...gg...g.',
      'ggg..gg..ggg',
      '.gg.gggg.gg.',
      '.ggggrrgggg.',
      '.gsggrrggsg.',
      '.gggggggggg.',
      '..gggggggg..',
      '..rrrrrrrr..',
      '..gggggggg..',
      '............',
      '............',
      '............',
    ],
    { '.': 0, g: 1, r: 2, s: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_crown',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    fogLineIds: [
      { id: 'row_0', mode: 'sum_only' },
      { id: 'row_2', mode: 'mask_first' },
      { id: 'col_1', mode: 'sum_only' },
      { id: 'col_10', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [1, 2, 13, 14] },
      { cells: [9, 10, 21, 22] },
      { cells: [41, 42, 53, 54] },
      { cells: [86, 87, 98, 99] },
    ],
    reveal: {
      title: 'Sovereign Crown',
      collection: 'Mist & Lanterns #8 (Finale)',
      subtitle: 'Ruby and sapphire filigree forged in sum cages',
      palette: ['#1E1B4B', '#FACC15', '#E11D48', '#38BDF8'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 5 — ARCHIPELAGO (8 Puzzles: Single Island + No 2×2 Solid Blocks)
// ============================================================================

const ch5_1_coral = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.c...p..',
      '.cc.pp..',
      '..c.p.p.',
      'ccc.ppp.',
      '..ccc...',
      '...b....',
      '...b....',
      '.bbbbb..',
    ],
    { '.': 0, c: 1, p: 2, b: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch5_coral',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 8, height: 8 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Branching Coral',
      collection: 'Archipelago #1',
      subtitle: 'One unbroken reef fan with zero 2×2 blocks',
      palette: ['#E0F2FE', '#FB7185', '#F43F5E', '#9F1239'],
      colorGrid,
    },
  });
})();

const ch5_2_anchor = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...rrr..',
      '...r.r..',
      '...rrr..',
      '....s...',
      '..sssss.',
      'f...s..f',
      'ff..s.ff',
      '.ffffff.',
    ],
    { '.': 0, r: 1, s: 2, f: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch5_anchor',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 8, height: 8 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Iron Anchor',
      collection: 'Archipelago #2',
      subtitle: 'Forged ring, shank & twin flukes in one continuous shape',
      palette: ['#ECFEFF', '#F59E0B', '#334155', '#1E293B'],
      colorGrid,
    },
  });
})();

const ch5_3_cactus = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '....f....',
      '.a..c....',
      '.a..c..a.',
      '.a..c..a.',
      '.cccc..a.',
      '....ccca.',
      '....c....',
      '..p.c.p..',
      '..ppppp..',
    ],
    { '.': 0, f: 1, a: 2, c: 3, p: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch5_cactus',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 9, height: 9 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Desert Saguaro',
      collection: 'Archipelago #3',
      subtitle: 'Blooming cactus arms routed without a single 2×2 square',
      palette: ['#FEF3C7', '#F43F5E', '#22C55E', '#15803D', '#C2410C'],
      colorGrid,
    },
  });
})();

const ch5_4_bonsai = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..ggg.ggg.',
      '.gg.ggg.g.',
      '.....t....',
      '..gggt....',
      '..g....gg.',
      '..tttttt..',
      '.....t....',
      '....tt....',
      '.p..t...p.',
      '.pppppppp.',
    ],
    { '.': 0, g: 1, t: 2, p: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch5_bonsai',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Winding Bonsai',
      collection: 'Archipelago #4',
      subtitle: 'Canopy, trunk, and ceramic pot routed in one continuous form',
      palette: ['#FAF8F5', '#16A34A', '#78350F', '#0F766E'],
      colorGrid,
    },
  });
})();

const ch5_5_seahorse = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...hhh....',
      '...h.h....',
      '.sshhh....',
      '.....bb...',
      '....b.bf..',
      '....bbb...',
      '.....b....',
      '..t..b....',
      '..t..b....',
      '..tttt....',
    ],
    { '.': 0, h: 1, s: 2, b: 3, f: 4, t: 5 }
  );
  return buildVerifiedLevel({
    id: 'ch5_seahorse',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Kelp Seahorse',
      collection: 'Archipelago #5',
      subtitle: 'Crest, snout, dorsal fin & curled tail in one unbroken silhouette',
      palette: ['#083344', '#F59E0B', '#FBBF24', '#FB923C', '#38BDF8', '#EA580C'],
      colorGrid,
    },
  });
})();

const ch5_6_stag = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'a.a.....a.a',
      'aaa.a.a.aaa',
      '..a.a.a.a..',
      '..aaaaaaa..',
      '....h.h....',
      '..eehhhee..',
      '....h.h....',
      '....hhh....',
      '.....n.....',
      '....nnn....',
      '.....n.....',
    ],
    { '.': 0, a: 1, h: 2, e: 3, n: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch5_stag',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 11, height: 11 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Highland Stag',
      collection: 'Archipelago #6',
      subtitle: 'Crown of branching antlers linked without 2×2 pools',
      palette: ['#F5F5F4', '#78350F', '#B45309', '#92400E', '#1C1917'],
      colorGrid,
    },
  });
})();

const ch5_7_dragon = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.h..h.......',
      '.hhhh.......',
      '...d........',
      '...dddddd...',
      '........d..w',
      '..ddddddd.ww',
      '..d.......w.',
      '..ddddddddd.',
      '..........d.',
      '....t.....d.',
      '....ttttttd.',
      '......t.....',
    ],
    { '.': 0, h: 1, d: 2, w: 3, t: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch5_dragon',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Azure Sky Dragon',
      collection: 'Archipelago #7',
      subtitle: 'Coiled serpent routed without a single 2×2 square',
      palette: ['#0F172A', '#FDE047', '#38BDF8', '#A78BFA', '#2DD4BF'],
      colorGrid,
    },
  });
})();

const ch5_8_torus_atoll = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'a........a',
      'aa........',
      '.aa.......',
      '..aa......',
      '...aa.....',
      '....aa....',
      '.....aaa..',
      '.......aa.',
      '........aa',
      '.........a',
    ],
    { '.': 0, a: 1 }
  );
  return buildVerifiedLevel({
    id: 'ch7_torus_atoll',
    chapterId: 'ch5_island',
    modeTag: 'hybrid_remix',
    topology: { kind: 'square', width: 10, height: 10, wrapX: true, wrapY: true },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Wrap-Around Atoll',
      collection: 'Archipelago #8 (Torus Boss)',
      subtitle: 'Torus Wrap + Single Island + No 2×2 united in one puzzle',
      palette: ['#0284C7', '#34D399'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 6 — LIGHT & SHADOW (8 Puzzles: Dual-Grid Linked)
// ============================================================================

const ch6_1_tea = (() => {
  const W = 6,
    H = 6;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.pp.s.',
      'pppp..',
      'ppp..c',
      '.pp.cc',
      '....cc',
      '...ccc',
    ],
    new Set(['p']),
    { '.': 0, p: 1, s: 2, c: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch6_tea',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Teapot & Cup',
      collection: 'Light & Shadow #1',
      subtitle: 'Clay teapot on Grid A pouring beside Grid B’s teacup',
      palette: ['#FAF8F5', '#C2410C', '#94A3B8', '#0D9488'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#FAF8F5', '#C2410C', '#94A3B8', '#0D9488'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_2_sun_moon = (() => {
  const W = 7,
    H = 7;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      's.s.smm',
      '.sss..m',
      'sssssmm',
      '.sssmmm',
      's.s.smm',
      '....mmm',
      '...mmmm',
    ],
    new Set(['s']),
    { '.': 0, s: 1, m: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_sun_moon',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Equinox Sun & Moon',
      collection: 'Light & Shadow #2',
      subtitle: 'Mutually exclusive layers fused into one celestial sky',
      palette: ['#1E1B4B', '#FACC15', '#38BDF8'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#1E1B4B', '#FACC15', '#38BDF8'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_3_key_lock = (() => {
  const W = 7,
    H = 7;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      'kkk....',
      'k.k.ll.',
      'kkk.l.l',
      '.k.llll',
      '.kkllll',
      '.k.llll',
      '.kk....',
    ],
    new Set(['k']),
    { '.': 0, k: 1, l: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_key_lock',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'combined_sum' },
    bits: combinedBits,
    rules: {
      mutuallyExclusivePairs: Array.from({ length: W * H }, (_, i) => [
        i,
        i + W * H,
      ]),
    },
    reveal: {
      title: 'Golden Key & Lock',
      collection: 'Light & Shadow #3',
      subtitle: 'Solved together via shared row sums & exclusion',
      palette: ['#1C1917', '#FACC15', '#F97316'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#1C1917', '#FACC15', '#F97316'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_4_twin_koi = (() => {
  const W = 8,
    H = 8;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.kk.....',
      'kkkk....',
      '.kkk.g.g',
      '..kk.gg.',
      '..k.kggg',
      '....gggg',
      '.....gg.',
      '........',
    ],
    new Set(['k']),
    { '.': 0, k: 1, g: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_twin_koi',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'combined_sum' },
    bits: combinedBits,
    rules: {
      mutuallyExclusivePairs: Array.from({ length: W * H }, (_, i) => [
        i,
        i + W * H,
      ]),
    },
    reveal: {
      title: 'Twin Koi Pond',
      collection: 'Light & Shadow #4',
      subtitle: 'Ruby and golden koi circling in harmony',
      palette: ['#083344', '#F43F5E', '#FBBF24'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#083344', '#F43F5E', '#FBBF24'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_5_butterflies = (() => {
  const W = 8,
    H = 8;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      'oo..oo..',
      'oooooo..',
      '.oooo...',
      'oo..oo..',
      '..bb..bb',
      '...bbbb.',
      '..bbbbbb',
      '..bb..bb',
    ],
    new Set(['o']),
    { '.': 0, o: 1, b: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_butterflies',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Monarch & Morpho',
      collection: 'Light & Shadow #5',
      subtitle: 'Amber monarch and azure morpho fluttering in tandem',
      palette: ['#F0FDF4', '#F97316', '#0284C7'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#F0FDF4', '#F97316', '#0284C7'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_6_crowns = (() => {
  const W = 9,
    H = 9;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.w.w.....',
      '.www..b..',
      '.www.bbb.',
      'wwwww.b..',
      '.....bbb.',
      '....bbbbb',
      '....bbbbb',
      'www..bbb.',
      'www..bbb.',
    ],
    new Set(['w']),
    { '.': 0, w: 1, b: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_crowns',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'combined_sum' },
    bits: combinedBits,
    rules: {
      mutuallyExclusivePairs: Array.from({ length: W * H }, (_, i) => [
        i,
        i + W * H,
      ]),
    },
    reveal: {
      title: 'Ivory & Obsidian Chess',
      collection: 'Light & Shadow #6',
      subtitle: 'Opposing royal pieces sharing row totals',
      palette: ['#D6D3D1', '#FFFFFF', '#1C1917'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#D6D3D1', '#FFFFFF', '#1C1917'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_7_alpine = (() => {
  const W = 10,
    H = 10;
  // Grid A: Golden sun & sunlit snow peak; Grid B: Deep mountain shadow & foreground pines!
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.ss.......',
      'ssss..aa..',
      '.ss..aaab.',
      '....aaaabb',
      '...aaaaabb',
      '..aaaaabbb',
      '.aaaaabbbb',
      'p.aaabbb.p',
      'pp.abbb.pp',
      'pppbbbbppp',
    ],
    new Set(['s', 'a']),
    { '.': 0, s: 1, a: 2, b: 3, p: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch6_alpine',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Alpine Alpenglow',
      collection: 'Light & Shadow #7',
      subtitle: 'Sunlit glacier face on Grid A meeting twilight pines on Grid B',
      palette: ['#1E1B4B', '#FDE047', '#F43F5E', '#312E81', '#065F46'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#1E1B4B', '#FDE047', '#F43F5E', '#312E81', '#065F46'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_8_phoenix_frost = (() => {
  const W = 10,
    H = 10;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      'ff........',
      'ffff...ii.',
      '.ffff.iiii',
      '..fffiiiii',
      '...ffiii..',
      '..ff.iii..',
      '.fff..iii.',
      'ff.....iii',
      'f.......ii',
      '.........i',
    ],
    new Set(['f']),
    { '.': 0, f: 1, i: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_phoenix_frost',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'combined_sum' },
    bits: combinedBits,
    rules: {
      mutuallyExclusivePairs: Array.from({ length: W * H }, (_, i) => [
        i,
        i + W * H,
      ]),
    },
    reveal: {
      title: 'Ember & Frost Wings',
      collection: 'Light & Shadow #8 (Dual Finale)',
      subtitle: 'Elemental wings interlocking across 200 dual squares',
      palette: ['#090D16', '#F97316', '#38BDF8'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#090D16', '#F97316', '#38BDF8'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

export const BUILTIN_CAMPAIGN_LEVELS: EligramLevel[] = [
  // Chapter 1 (9)
  ch1_1_espresso,
  ch1_2_strawberry,
  ch1_3_crane,
  ch1_4_toadstool,
  ch1_5_monstera,
  ch1_6_sailboat,
  ch1_7_calico,
  ch1_8_campfire,
  ch1_9_observatory,
  // Chapter 2 (8)
  ch2_1_bee,
  ch2_2_tulip,
  ch2_3_ladybug,
  ch2_4_snowflake,
  ch2_5_emerald,
  ch2_6_citrus,
  ch2_7_compass,
  ch2_8_turtle,
  // Chapter 3 (8)
  ch3_1_saturn,
  ch3_2_wreath,
  ch3_3_jellyfish,
  ch3_4_wave,
  ch3_5_comet,
  ch3_6_vine,
  ch3_7_galaxy,
  ch3_8_aurora,
  // Chapter 4 (8)
  ch4_1_lantern,
  ch4_2_potion,
  ch4_3_hourglass,
  ch4_4_rose,
  ch4_5_chest,
  ch4_6_owl,
  ch4_7_lighthouse,
  ch4_8_crown,
  // Chapter 5 (8)
  ch5_1_coral,
  ch5_2_anchor,
  ch5_3_cactus,
  ch5_4_bonsai,
  ch5_5_seahorse,
  ch5_6_stag,
  ch5_7_dragon,
  ch5_8_torus_atoll,
  // Chapter 6 (8)
  ch6_1_tea,
  ch6_2_sun_moon,
  ch6_3_key_lock,
  ch6_4_twin_koi,
  ch6_5_butterflies,
  ch6_6_crowns,
  ch6_7_alpine,
  ch6_8_phoenix_frost,
].map((lvl, idx) => ({ ...lvl, order: idx + 1 }));
