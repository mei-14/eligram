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
import { PRECOMPUTED_CAMPAIGN_META } from './campaignMeta';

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

function getTopologyCellCount(topology: TopologySpec): number {
  if (topology.kind === 'hex') {
    const R = topology.radius;
    return 3 * R * (R - 1) + 1;
  }
  if (topology.kind === 'dual') {
    return topology.width * topology.height * 2;
  }
  return topology.width * topology.height;
}

function buildVerifiedLevel(spec: BuildLevelSpec): EligramLevel {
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

  const precomputed = PRECOMPUTED_CAMPAIGN_META[spec.id];
  if (precomputed) {
    return {
      id: spec.id,
      chapterId: spec.chapterId,
      order: spec.order ?? 1,
      titlePreview: spec.reveal.title,
      modeTag: spec.modeTag,
      topology: spec.topology,
      cellCount: getTopologyCellCount(spec.topology),
      lines,
      cages: precomputed.cages ?? [],
      rules: spec.rules ?? {},
      difficulty: precomputed.difficulty,
      solutionHash: computeSolutionHash(spec.bits),
      reveal: spec.reveal,
    };
  }

  const graph = buildTopologyGraph(spec.topology);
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

  return {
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
    difficulty: { maxTier: 2, label: 'Clever' },
    solutionHash: computeSolutionHash(spec.bits),
    reveal: spec.reveal,
  };
}

// ============================================================================
// CHAPTER 1 — COZY CLASSICS (12 Puzzles: 6×6 up to 20×20, Gentle -> Grandmaster)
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

const ch1_7_bookshelf = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '...pppppp...',
      '..gggggggg..',
      '.bb.rrrr.yy.',
      '.bb.rrrr.yy.',
      '.bbbbbbbbbb.',
      'wwwwwwwwwwww',
      '.rr.gggg.bb.',
      '.rr.gggg.bb.',
      '.rrrrggggbb.',
      'wwwwwwwwwwww',
      '.ww......ww.',
      'www......www',
    ],
    { '.': 0, p: 1, g: 2, b: 3, r: 4, y: 5, w: 6 }
  );
  return buildVerifiedLevel({
    id: 'ch1_bookshelf',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    reveal: {
      title: 'Study Bookshelf',
      collection: 'Cozy Classics',
      subtitle: 'Stacked hardcovers beneath a potted ivy planter',
      palette: [
        '#FAF8F5',
        '#C2410C',
        '#16A34A',
        '#0284C7',
        '#E11D48',
        '#F59E0B',
        '#78350F',
      ],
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

const ch1_10_ramen = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '..s......cc.',
      '.ss..s..cc..',
      '..s..ss.cc..',
      '......ccccc.',
      '.cccc...cccc',
      '.bbbbbbbbbb.',
      'bnnnyyggggnb',
      '.bb..bb..bb.',
      '..brrrrrrb..',
      '...bbbbbb...',
      '....bbbb....',
      '...pppppp...',
    ],
    { '.': 0, s: 1, c: 2, b: 3, n: 4, y: 5, g: 6, r: 7, p: 8 }
  );
  return buildVerifiedLevel({
    id: 'ch1_ramen',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    reveal: {
      title: 'Midnight Ramen Bowl',
      collection: 'Cozy Classics',
      subtitle: 'Steaming broth, soft-boiled egg, scallions & chopsticks',
      palette: [
        '#FAF8F5',
        '#CBD5E1',
        '#92400E',
        '#1E293B',
        '#FDE047',
        '#F97316',
        '#22C55E',
        '#E11D48',
        '#0D9488',
      ],
      colorGrid,
    },
  });
})();

const ch1_11_windmill = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.bb.......bb.',
      'bbb.......bbb',
      '.bbb.....bbb.',
      '..bbb...bbb..',
      '....bb.bb....',
      '....rrrrr....',
      '...rr.w.rr...',
      '...r.www.r...',
      '..rrr.w.rrr..',
      '..rrrddrrrr..',
      '.rrrrddrrrrr.',
      '.rrr.dd..rrr.',
      'ggggg...ggggg',
    ],
    { '.': 0, b: 1, r: 2, w: 3, d: 4, g: 5 }
  );
  return buildVerifiedLevel({
    id: 'ch1_windmill',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 13, height: 13 },
    bits,
    reveal: {
      title: 'Meadow Windmill',
      collection: 'Cozy Classics',
      subtitle: 'Timber sails turning over sunlit pasture hills',
      palette: ['#F0F9FF', '#D97706', '#DC2626', '#F8FAFC', '#78350F', '#16A34A'],
      colorGrid,
    },
  });
})();

const ch1_12_pagoda = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.......g.......',
      '......ggg......',
      '..r.rrrrrrr.r..',
      '...rrr...rrr...',
      '.....ww.ww.....',
      '.r..rrrrrrr..r.',
      '..rrrr...rrrr..',
      '....ww...ww....',
      '....ww.g.ww....',
      'r..rrrrrrrrr..r',
      '.rrrrr...rrrrr.',
      '...ww.ggg.ww...',
      '...ww.ggg.ww...',
      '..bbbb...bbbb..',
      '.bbbbbbbbbbbbb.',
    ],
    { '.': 0, g: 1, r: 2, w: 3, b: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch1_pagoda',
    chapterId: 'ch1_classics',
    modeTag: 'standard',
    topology: { kind: 'square', width: 15, height: 15 },
    bits,
    reveal: {
      title: 'Crimson Pagoda',
      collection: 'Cozy Classics',
      subtitle: 'Three-tiered upturned eaves glowing with lantern light',
      palette: ['#FFF7ED', '#FACC15', '#DC2626', '#F5F5F4', '#44403C'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 2 — HONEYCOMB PRISM (12 Puzzles: Hex 3-Axis R=3 .. R=7)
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

const ch2_9_nautilus = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 6 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist === 4 && !(c.r >= 1 && c.q! >= 1)) return 1;
    if (dist === 2 && (c.r <= 0 || c.q! <= -1)) return 1;
    if (c.r === 0 && c.q === 0) return 1;
    if (c.r === 1 && c.q === 0) return 1;
    if (dist === 3 && (c.q === 0 || c.r === 0 || c.s === 0) && c.r <= 1) return 1;
    if (c.r === 2 && (c.q === 2 || c.q === 3)) return 1;
    if (c.r === 3 && (c.q === 1 || c.q === 2)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    if (c.r >= 2 && c.q! >= 1) return 3; // Coral tentacles
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    return dist <= 2 ? 2 : 1; // Pearlescent inner whorl & golden shell
  });
  return buildVerifiedLevel({
    id: 'ch2_nautilus',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Chambered Nautilus',
      collection: 'Honeycomb Prism',
      subtitle: 'Logarithmic ocean spiral carved across three hex axes',
      palette: ['#083344', '#F59E0B', '#FDE68A', '#FB7185'],
      colorGrid,
    },
  });
})();

const ch2_10_phoenix_crest = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 6 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    if (c.r === -5 && (c.q === 2 || c.q === 3)) return 1;
    if (c.r === -4 && (c.q === 1 || c.q === 2)) return 1;
    if (c.s === 0 && c.r >= -3 && c.r <= 2) return 1;
    if (c.r === -1 && (c.q === 0 || c.q === 2)) return 1;
    if (c.r === 0 && (c.q === -1 || c.q === 1)) return 1;
    if (c.r === -3 && (c.q === -2 || c.q === -1 || c.q === 4 || c.q === 5)) return 1;
    if (c.r === -2 && (c.q === -3 || c.q === -1 || c.q === 3 || c.q === 5)) return 1;
    if (c.r === -1 && (c.q === -4 || c.q === -2 || c.q === 3 || c.q === 4)) return 1;
    if (c.r === 0 && (c.q === -4 || c.q === 4)) return 1;
    if (c.r === 3 && (c.q === -4 || c.q === -2 || c.q === 0)) return 1;
    if (c.r === 4 && (c.q === -4 || c.q === -2 || c.q === 0)) return 1;
    if (c.r === 5 && (c.q === -5 || c.q === -2)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    if (c.r <= -4) return 1; // Golden crown
    if (c.r >= 3) return 3; // Crimson tail plumes
    return Math.abs(c.s!) <= 1 ? 1 : 2; // Core vs flame pinions
  });
  return buildVerifiedLevel({
    id: 'ch2_phoenix_crest',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Solar Phoenix Crest',
      collection: 'Honeycomb Prism',
      subtitle: 'Serrated firebird pinions & trailing plumes across 91 hexes',
      palette: ['#1C1917', '#FACC15', '#F97316', '#E11D48'],
      colorGrid,
    },
  });
})();

const ch2_11_stained_rose = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 7 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist === 0) return 1;
    if (dist === 2 && (c.q === 0 || c.r === 0 || c.s === 0)) return 1;
    if (dist === 4 && c.q !== 0 && c.r !== 0 && c.s !== 0) return 1;
    if (dist === 6 && (Math.abs(c.q!) === 3 || Math.abs(c.r) === 3 || Math.abs(c.s!) === 3)) return 1;
    if (c.r === -5 && (c.q === 2 || c.q === 3)) return 1;
    if (c.r === 5 && c.q === -2) return 1;
    if (c.q === -5 && c.r === 2) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (dist <= 2) return 1; // Sunburst center
    if (dist <= 4) return 2; // Rose petals
    return 3; // Sapphire outer tracery
  });
  return buildVerifiedLevel({
    id: 'ch2_stained_rose',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Cathedral Prism Rose',
      collection: 'Honeycomb Prism',
      subtitle: '127-hex Gothic stained-glass mandala solved by 3-axis crossfire',
      palette: ['#0F172A', '#FDE047', '#F43F5E', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch2_12_astral_dragon = (() => {
  const topology: TopologySpec = { kind: 'hex', radius: 7 };
  const graph = buildTopologyGraph(topology);
  const bits = graph.coords.map((c) => {
    if (c.r === -6 && (c.q === 2 || c.q === 5)) return 1;
    if (c.r === -5 && (c.q === 0 || c.q === 3 || c.q === 5)) return 1;
    if (c.r === -4 && (c.q === -2 || c.q === 1 || c.q === 2 || c.q === 6)) return 1;
    if (c.r === -3 && (c.q === -3 || c.q === 2 || c.q === 4)) return 1;
    if (c.r === -2 && (c.q === -4 || c.q === -1 || c.q === 3 || c.q === 5)) return 1;
    if (c.r === -1 && (c.q === -5 || c.q === -2 || c.q === 1 || c.q === 4)) return 1;
    if (c.r === 0 && (c.q === -6 || c.q === -3 || c.q === 0 || c.q === 2 || c.q === 6)) return 1;
    if (c.r === 1 && (c.q === -4 || c.q === -1 || c.q === 2 || c.q === 4)) return 1;
    if (c.r === 2 && (c.q === -5 || c.q === -2 || c.q === 1 || c.q === 3)) return 1;
    if (c.r === 3 && (c.q === -3 || c.q === -1 || c.q === 2)) return 1;
    if (c.r === 4 && (c.q === -5 || c.q === -2 || c.q === 0 || c.q === 2)) return 1;
    if (c.r === 5 && (c.q === -4 || c.q === -1 || c.q === 1)) return 1;
    if (c.r === 6 && (c.q === -5 || c.q === -2)) return 1;
    return 0;
  });
  const colorGrid = graph.coords.map((c, i) => {
    if (!bits[i]) return 0;
    const dist = Math.max(Math.abs(c.q!), Math.abs(c.r), Math.abs(c.s!));
    if (c.q === 0 && c.r === 0) return 1; // Central wish pearl
    if (dist === 6) return 1; // Starlight nodes
    return c.r <= 0 ? 2 : 3; // Celestial jade & violet dragon scales
  });
  return buildVerifiedLevel({
    id: 'ch2_astral_dragon',
    chapterId: 'ch2_hex',
    modeTag: 'hex',
    topology,
    bits,
    reveal: {
      title: 'Constellation Wyrm',
      collection: 'Honeycomb Prism (127-Hex Grandmaster)',
      subtitle: 'Star-linked dragon coiling around a 127-cell hexagonal sky',
      palette: ['#090D16', '#FEF08A', '#2DD4BF', '#A855F7'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 3 — ENDLESS HORIZON (12 Puzzles: Full 2-Axis Torus Wrap-Around)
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

const ch3_9_compass_star = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'g..y..g',
      '...y...',
      '..yyy..',
      'gyyyyyg',
      '..yyy..',
      '...y...',
      'g..y..g',
    ],
    { '.': 0, y: 1, g: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch3_compass_star',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 7, height: 7, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Polaris Star Rose',
      collection: 'Endless Horizon',
      subtitle: 'Cardinal beams and corner starlight meeting across all four seams',
      palette: ['#0F172A', '#FDE047', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch3_10_tidal_ring = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'bb.ww.bb',
      'b..ww..b',
      '........',
      '.bbbbbb.',
      'bbbbbbbb',
      '........',
      'w..bb..w',
      'bb.bb.bb',
    ],
    { '.': 0, b: 1, w: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch3_tidal_ring',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 8, height: 8, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Coral Atoll Currents',
      collection: 'Endless Horizon',
      subtitle: 'Seafoam crests and reef channels looping around the horizon',
      palette: ['#ECFEFF', '#0284C7', '#34D399'],
      colorGrid,
    },
  });
})();

const ch3_11_lotus_stream = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'ss..pp..s',
      's..pppp.s',
      '..ppppp..',
      '.ggggggg.',
      'sssssssss',
      '.........',
      '..gg..ss.',
      's.gg..sss',
      'ss......s',
    ],
    { '.': 0, s: 1, p: 2, g: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch3_lotus_stream',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 9, height: 9, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Floating Waterlily',
      collection: 'Endless Horizon',
      subtitle: 'Blooming lotus drifting along an endless garden stream',
      palette: ['#F0FDFA', '#38BDF8', '#F43F5E', '#16A34A'],
      colorGrid,
    },
  });
})();

const ch3_12_sky_lanterns = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'yy.rrr..y',
      'y.rrrrr.y',
      '..rryrr..',
      '...rrr...',
      '.........',
      '.gg...oo.',
      'gggg.oooo',
      '.gg..oooo',
      'yyyyyyyyy',
    ],
    { '.': 0, y: 1, r: 2, g: 3, o: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch3_sky_lanterns',
    chapterId: 'ch3_torus',
    modeTag: 'torus',
    topology: { kind: 'square', width: 9, height: 9, wrapX: true, wrapY: true },
    bits,
    reveal: {
      title: 'Solstice Sky Lanterns',
      collection: 'Endless Horizon',
      subtitle: 'Paper lanterns rising continuously into a starry festival sky',
      palette: ['#1E1B4B', '#FDE047', '#E11D48', '#10B981', '#F97316'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 4 — MIST & LANTERNS (12 Puzzles: Fogged ? / Σ Clues + Killer Cages)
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

const ch4_9_alchemist = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '......g......',
      '..ggggggggg..',
      '..g...g...g..',
      '.c.c..g..c.c.',
      '.c.c..g..c.c.',
      'ppppp.g.ppppp',
      '.ppp..g..ppp.',
      '......g......',
      '.....ggg.....',
      '....ggggg....',
      '...ggggggg...',
      '..ggggggggg..',
      '.............',
    ],
    { '.': 0, g: 1, c: 2, p: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_alchemist',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 13, height: 13 },
    bits,
    fogLineIds: [
      { id: 'row_2', mode: 'sum_only' },
      { id: 'row_3', mode: 'sum_only' },
      { id: 'row_4', mode: 'mask_first' },
      { id: 'col_1', mode: 'sum_only' },
      { id: 'col_3', mode: 'sum_only' },
      { id: 'col_9', mode: 'sum_only' },
      { id: 'col_11', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [28, 40, 41] },
      { cells: [36, 48, 49] },
      { cells: [66, 67, 79, 80] },
      { cells: [74, 75, 87, 88] },
      { cells: [109, 110, 122, 123] },
    ],
    reveal: {
      title: 'Alchemist Scales',
      collection: 'Mist & Lanterns',
      subtitle: 'Balanced brass pans weighed precisely through Σ sum clues',
      palette: ['#1C1917', '#F59E0B', '#94A3B8', '#A855F7'],
      colorGrid,
    },
  });
})();

const ch4_10_astral_clock = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'gg..ggggg..gg',
      'g.ggggggggg.g',
      '..gg..y..gg..',
      '.gg...y...gg.',
      '.g....y....g.',
      'gg....y.yy.gg',
      'ggyyyyyyyy.gg',
      'gg....yy...gg',
      '.g....y....g.',
      '.gg...y...gg.',
      '..gg.....gg..',
      'g.ggggggggg.g',
      'gg..ggggg..gg',
    ],
    { '.': 0, g: 1, y: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch4_astral_clock',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 13, height: 13 },
    bits,
    fogLineIds: [
      { id: 'row_3', mode: 'sum_only' },
      { id: 'row_6', mode: 'mask_first' },
      { id: 'row_9', mode: 'sum_only' },
      { id: 'col_6', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [28, 29, 41, 42] },
      { cells: [35, 36, 48, 49] },
      { cells: [73, 74, 86, 87] },
      { cells: [119, 120, 132, 133] },
      { cells: [125, 126, 138, 139] },
    ],
    reveal: {
      title: 'Clocktower Dial',
      collection: 'Mist & Lanterns',
      subtitle: 'Gilded hands striking midnight behind veiled clue lines',
      palette: ['#0F172A', '#D97706', '#FEF08A'],
      colorGrid,
    },
  });
})();

const ch4_11_rose_window = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '....ssssss....',
      '..ssrrrrrrss..',
      '.ssr..yy..rss.',
      '.sr..yyyy..rs.',
      'sr..yybbyy..rs',
      'sr.yybbbbyy.rs',
      'sr..yybbyy..rs',
      'sr..yybbyy..rs',
      'sr.yybbbbyy.rs',
      'sr..yybbyy..rs',
      '.sr..yyyy..rs.',
      '.ssr..yy..rss.',
      '..ssrrrrrrss..',
      '....ssssss....',
    ],
    { '.': 0, s: 1, r: 2, y: 3, b: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch4_rose_window',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 14, height: 14 },
    bits,
    fogLineIds: [
      { id: 'row_3', mode: 'sum_only' },
      { id: 'row_5', mode: 'mask_first' },
      { id: 'row_8', mode: 'sum_only' },
      { id: 'col_5', mode: 'mask_first' },
    ],
    manualCages: [
      { cells: [30, 31, 44, 45] },
      { cells: [46, 47, 60, 61] },
      { cells: [75, 76, 89, 90] },
      { cells: [117, 118, 131, 132] },
      { cells: [145, 146, 159, 160] },
    ],
    reveal: {
      title: 'Sanctuary Rose Glass',
      collection: 'Mist & Lanterns',
      subtitle: 'Leaded ruby, amber & cobalt glass unlocked via sum cages',
      palette: ['#090D16', '#475569', '#E11D48', '#FACC15', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch4_12_astrolabe = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.....gg.....',
      '...gggggg...',
      '..gg....gg..',
      '.gg..bb..gg.',
      '.g..bbbb..g.',
      'gg.bbyybb.gg',
      'gg.bbyybb.gg',
      '.g..bbbb..g.',
      '.gg..bb..gg.',
      '..gg....gg..',
      '...gggggg...',
      '....gggg....',
    ],
    { '.': 0, g: 1, b: 2, y: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch4_astrolabe',
    chapterId: 'ch4_fog_cages',
    modeTag: 'fog_cages',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    fogLineIds: [
      { id: 'row_3', mode: 'sum_only' },
      { id: 'row_5', mode: 'mask_first' },
      { id: 'col_5', mode: 'sum_only' },
      { id: 'col_6', mode: 'sum_only' },
    ],
    manualCages: [
      { cells: [15, 16, 27, 28] },
      { cells: [38, 39, 50, 51] },
      { cells: [65, 66, 77, 78] },
      { cells: [100, 101, 112, 113] },
    ],
    reveal: {
      title: 'Mariner Astrolabe',
      collection: 'Mist & Lanterns (Grandmaster Finale)',
      subtitle: '22-wave cage-and-sum cascade revealing a brass celestial ring',
      palette: ['#0F172A', '#F59E0B', '#0284C7', '#FEF08A'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 5 — ARCHIPELAGO (12 Puzzles: Single Island + No 2×2 Solid Blocks)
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

const ch5_9_swan = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      'bwwww',
      '...w.',
      '.www.',
      '.w...',
      'rrrrr',
    ],
    { '.': 0, b: 1, w: 2, r: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch5_swan',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 5, height: 5 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Paper Swan Ripple',
      collection: 'Archipelago',
      subtitle: 'Gentle 5×5 introduction to Single Island & No-2×2 flow',
      palette: ['#E0F2FE', '#F97316', '#FFFFFF', '#38BDF8'],
      colorGrid,
    },
  });
})();

const ch5_10_sprout = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.gg...',
      '..g.gg',
      '..ggg.',
      '..s...',
      'pppppp',
      '.p..p.',
    ],
    { '.': 0, g: 1, s: 2, p: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch5_sprout',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 6, height: 6 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Terracotta Sprout',
      collection: 'Archipelago',
      subtitle: 'Twin spring leaves and clay pot connected by a slender stem',
      palette: ['#FAF8F5', '#22C55E', '#15803D', '#C2410C'],
      colorGrid,
    },
  });
})();

const ch5_11_world_tree = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '.ggg..ggg.',
      'gg.g..g.gg',
      'g..gggg..g',
      '.ggg..ggg.',
      '...t..t...',
      '..tttttt..',
      '..t.t.....',
      '....t.....',
      '.tttttttt.',
      'tt..t...tt',
    ],
    { '.': 0, g: 1, t: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch5_world_tree',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 10, height: 10 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Ancient Banyan',
      collection: 'Archipelago',
      subtitle: 'Aerial boughs and spreading roots woven with zero 2×2 blocks',
      palette: ['#FEFCE8', '#16A34A', '#78350F'],
      colorGrid,
    },
  });
})();

const ch5_12_kraken = (() => {
  const { bits, colorGrid } = parseAsciiArt(
    [
      '....pppp....',
      '...pp..pp...',
      '...p....p...',
      '...pppppp...',
      '..pp.p..pp..',
      '.pp..p...pp.',
      'pp...p....pp',
      'p..ppp..ppp.',
      'p..p....p..p',
      'pp.p....p.pp',
      '.ppp....ppp.',
      '.p........p.',
    ],
    { '.': 0, p: 1 }
  );
  return buildVerifiedLevel({
    id: 'ch5_kraken',
    chapterId: 'ch5_island',
    modeTag: 'single_island',
    topology: { kind: 'square', width: 12, height: 12 },
    bits,
    rules: { singleIsland: true, forbid2x2Filled: true },
    reveal: {
      title: 'Abyssal Octopus',
      collection: 'Archipelago',
      subtitle: 'Curling tentacles spanning 144 squares in one unbroken island',
      palette: ['#083344', '#F43F5E'],
      colorGrid,
    },
  });
})();

// ============================================================================
// CHAPTER 6 — LIGHT & SHADOW (12 Puzzles: Dual-Grid Linked)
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
      'kkk.....',
      'kkkk....',
      '.kkk.g.g',
      '..kk.gg.',
      '..k..ggg',
      '....gggg',
      '.....ggg',
      '.....g..',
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
      '.ffffiiiii',
      '..fffiiiii',
      '...ff.iiii',
      '..fff.iii.',
      '.fff...iii',
      'ff.....iii',
      'f.......ii',
      '........ii',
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

const ch6_9_sailboat_gull = (() => {
  const W = 8,
    H = 8;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.gg...yy',
      'g.g..yyy',
      '....s.yy',
      '...ss...',
      '..sss...',
      '.ssss...',
      'bbbbbbbb',
      '.bbbbbb.',
    ],
    new Set(['s', 'b']),
    { '.': 0, s: 1, b: 2, g: 3, y: 4 }
  );
  return buildVerifiedLevel({
    id: 'ch6_sailboat_gull',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Harbor Skiff & Sun',
      collection: 'Light & Shadow',
      subtitle: 'Sailing hull on Grid A beneath Grid B’s gull and morning sun',
      palette: ['#E0F2FE', '#FFFFFF', '#0284C7', '#475569', '#FACC15'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#E0F2FE', '#FFFFFF', '#0284C7', '#475569', '#FACC15'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_10_shrine_torii = (() => {
  const W = 10,
    H = 10;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      'p........p',
      'pp.rrrr.pp',
      '.rrrrrrrr.',
      '..r.rr.r..',
      '.rrrrrrrr.',
      '..r....r..',
      '..r.pp.r..',
      '..r.pp.r..',
      '.rr....rr.',
      'ssrr..rrss',
    ],
    new Set(['r']),
    { '.': 0, r: 1, p: 2, s: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch6_shrine_torii',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Blossom Torii Gate',
      collection: 'Light & Shadow',
      subtitle: 'Vermilion shrine gate on Grid A framed by sakura petals on Grid B',
      palette: ['#FFF1F2', '#DC2626', '#F472B6', '#64748B'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#FFF1F2', '#DC2626', '#F472B6', '#64748B'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_11_bridge_moon = (() => {
  const W = 9,
    H = 9;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '......mm.',
      '.....mmm.',
      '......mm.',
      '..rrrrr..',
      '.rr...rr.',
      'rr.....rr',
      'r..www..r',
      '..wwwww..',
      '.www.www.',
    ],
    new Set(['r']),
    { '.': 0, r: 1, m: 2, w: 3 }
  );
  return buildVerifiedLevel({
    id: 'ch6_bridge_moon',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Moonbridge Reflection',
      collection: 'Light & Shadow',
      subtitle: 'Arched garden footbridge spanning silver ripples under the moon',
      palette: ['#0F172A', '#E11D48', '#FEF08A', '#38BDF8'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#0F172A', '#E11D48', '#FEF08A', '#38BDF8'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

const ch6_12_celestial_dragons = (() => {
  const W = 11,
    H = 11;
  const { combinedBits, mergedColorGrid } = parseUnifiedDualScene(
    [
      '.aaa....gg.',
      'aaaaa.ggggg',
      'aa..a....gg',
      '.aa.....gg.',
      '..aa.g.gg..',
      '...aa.gg...',
      '..gg..aaa..',
      '.gg.....aa.',
      'gg....a..aa',
      'gggg..aaaaa',
      '.ggg...aaa.',
    ],
    new Set(['a']),
    { '.': 0, a: 1, g: 2 }
  );
  return buildVerifiedLevel({
    id: 'ch6_celestial_dragons',
    chapterId: 'ch6_dual',
    modeTag: 'dual_linked',
    topology: { kind: 'dual', width: W, height: H, linkMode: 'exclusive' },
    bits: combinedBits,
    reveal: {
      title: 'Twin Dragons of Dawn',
      collection: 'Light & Shadow (242-Cell Dual Finale)',
      subtitle: 'Amber and emerald dragons spiraling around a shared sky',
      palette: ['#090D16', '#F59E0B', '#10B981'],
      colorGrid: mergedColorGrid,
      dualMergedPalette: ['#090D16', '#F59E0B', '#10B981'],
      dualMergedGrid: mergedColorGrid,
    },
  });
})();

export const BUILTIN_CAMPAIGN_LEVELS: EligramLevel[] = [
  // Chapter 1 — Classic Grids (12: 4 Gentle, 2 Clever, 2 Tricky, 3 Expert, 1 Grandmaster)
  ch1_1_espresso,
  ch1_2_strawberry,
  ch1_4_toadstool,
  ch1_6_sailboat,
  ch1_5_monstera,
  ch1_7_bookshelf,
  ch1_10_ramen,
  ch1_11_windmill,
  ch1_12_pagoda,
  ch1_8_campfire,
  ch1_9_observatory,
  ch1_3_crane,

  // Chapter 2 — Honeycomb (12: 7 Gentle, 2 Clever, 1 Tricky, 1 Expert, 1 Grandmaster)
  ch2_1_bee,
  ch2_2_tulip,
  ch2_3_ladybug,
  ch2_4_snowflake,
  ch2_5_emerald,
  ch2_7_compass,
  ch2_8_turtle,
  ch2_6_citrus,
  ch2_9_nautilus,
  ch2_10_phoenix_crest,
  ch2_11_stained_rose,
  ch2_12_astral_dragon,

  // Chapter 3 — Wrap-Around (12: 2 Gentle, 2 Clever, 2 Tricky, 1 Expert, 5 Grandmaster)
  ch3_9_compass_star,
  ch3_1_saturn,
  ch3_2_wreath,
  ch3_10_tidal_ring,
  ch3_11_lotus_stream,
  ch3_12_sky_lanterns,
  ch3_4_wave,
  ch3_3_jellyfish,
  ch3_5_comet,
  ch3_6_vine,
  ch3_7_galaxy,
  ch3_8_aurora,

  // Chapter 4 — Hidden Clues (12: 2 Gentle, 4 Clever, 3 Tricky, 2 Expert, 1 Grandmaster)
  ch4_2_potion,
  ch4_3_hourglass,
  ch4_1_lantern,
  ch4_4_rose,
  ch4_5_chest,
  ch4_6_owl,
  ch4_7_lighthouse,
  ch4_8_crown,
  ch4_9_alchemist,
  ch4_10_astral_clock,
  ch4_11_rose_window,
  ch4_12_astrolabe,

  // Chapter 5 — Single Island (12: 1 Gentle, 1 Clever, 6 Tricky, 2 Expert, 2 Grandmaster)
  ch5_9_swan,
  ch5_10_sprout,
  ch5_1_coral,
  ch5_2_anchor,
  ch5_3_cactus,
  ch5_4_bonsai,
  ch5_5_seahorse,
  ch5_6_stag,
  ch5_11_world_tree,
  ch5_7_dragon,
  ch5_12_kraken,
  ch5_8_torus_atoll,

  // Chapter 6 — Dual Grids (12: 3 Gentle, 4 Clever, 2 Tricky, 1 Expert, 2 Grandmaster)
  ch6_1_tea,
  ch6_2_sun_moon,
  ch6_3_key_lock,
  ch6_5_butterflies,
  ch6_9_sailboat_gull,
  ch6_4_twin_koi,
  ch6_6_crowns,
  ch6_7_alpine,
  ch6_8_phoenix_frost,
  ch6_10_shrine_torii,
  ch6_11_bridge_moon,
  ch6_12_celestial_dragons,
].map((lvl, idx) => ({ ...lvl, order: idx + 1 }));
