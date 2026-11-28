import {
  CageConstraint,
  CellCoord,
  ClueToken,
  LineConstraint,
  TopologySpec,
} from '../types/eligram';

export interface TopologyGraph {
  cellCount: number;
  coords: CellCoord[];
  neighbors: number[][];
  quads2x2: [number, number, number, number][];
  baseLines: Omit<LineConstraint, 'tokens' | 'totalSum'>[];
  exclusivePairs: [number, number][];
}

const topologyCache = new Map<string, TopologyGraph>();

function getTopologyCacheKey(topology: TopologySpec): string {
  if (topology.kind === 'square') {
    return `sq:${topology.width}x${topology.height}:${topology.wrapX ? 1 : 0}:${
      topology.wrapY ? 1 : 0
    }`;
  }
  if (topology.kind === 'hex') {
    return `hex:${topology.radius}`;
  }
  return `dual:${topology.width}x${topology.height}:${topology.linkMode}`;
}

export function buildTopologyGraph(topology: TopologySpec): TopologyGraph {
  const cacheKey = getTopologyCacheKey(topology);
  const hit = topologyCache.get(cacheKey);
  if (hit) return hit;
  const built = buildTopologyGraphUncached(topology);
  topologyCache.set(cacheKey, built);
  return built;
}

function buildTopologyGraphUncached(topology: TopologySpec): TopologyGraph {
  if (topology.kind === 'square') {
    const { width, height, wrapX = false, wrapY = false } = topology;
    const cellCount = width * height;
    const coords: CellCoord[] = [];
    const neighbors: number[][] = Array.from({ length: cellCount }, () => []);
    const quads2x2: [number, number, number, number][] = [];

    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        const idx = r * width + c;
        coords.push({ index: idx, r, c });
        const dirs = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ];
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          if (wrapY) nr = (nr + height) % height;
          if (wrapX) nc = (nc + width) % width;
          if (nr >= 0 && nr < height && nc >= 0 && nc < width) {
            const nIdx = nr * width + nc;
            if (nIdx !== idx && !neighbors[idx].includes(nIdx)) {
              neighbors[idx].push(nIdx);
            }
          }
        }
      }
    }

    const maxR = wrapY ? height : height - 1;
    const maxC = wrapX ? width : width - 1;
    for (let r = 0; r < maxR; r++) {
      for (let c = 0; c < maxC; c++) {
        const r2 = (r + 1) % height;
        const c2 = (c + 1) % width;
        if (r2 !== r && c2 !== c) {
          quads2x2.push([
            r * width + c,
            r * width + c2,
            r2 * width + c,
            r2 * width + c2,
          ]);
        }
      }
    }

    const baseLines: Omit<LineConstraint, 'tokens' | 'totalSum'>[] = [];
    for (let r = 0; r < height; r++) {
      const cells: number[] = [];
      for (let c = 0; c < width; c++) cells.push(r * width + c);
      baseLines.push({
        id: `row_${r}`,
        axis: 'row',
        label: `Row ${r + 1}`,
        coordIndex: r,
        cells,
        cyclic: wrapX,
      });
    }
    for (let c = 0; c < width; c++) {
      const cells: number[] = [];
      for (let r = 0; r < height; r++) cells.push(r * width + c);
      baseLines.push({
        id: `col_${c}`,
        axis: 'col',
        label: `Col ${c + 1}`,
        coordIndex: c,
        cells,
        cyclic: wrapY,
      });
    }

    return { cellCount, coords, neighbors, quads2x2, baseLines, exclusivePairs: [] };
  }

  if (topology.kind === 'hex') {
    const R = topology.radius;
    const lim = R - 1;
    const coords: CellCoord[] = [];
    const keyToIdx = new Map<string, number>();

    for (let r = -lim; r <= lim; r++) {
      const minQ = Math.max(-lim, -lim - r);
      const maxQ = Math.min(lim, lim - r);
      for (let q = minQ; q <= maxQ; q++) {
        const s = -q - r;
        const idx = coords.length;
        coords.push({ index: idx, r, c: q, q, s });
        keyToIdx.set(`${q},${r}`, idx);
      }
    }

    const cellCount = coords.length;
    const neighbors: number[][] = Array.from({ length: cellCount }, () => []);
    const hexDirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, -1],
      [-1, 1],
    ];
    for (const cell of coords) {
      for (const [dq, dr] of hexDirs) {
        const nIdx = keyToIdx.get(`${cell.q! + dq},${cell.r + dr}`);
        if (nIdx !== undefined) neighbors[cell.index].push(nIdx);
      }
    }

    const baseLines: Omit<LineConstraint, 'tokens' | 'totalSum'>[] = [];
    // Axis H (constant r, West -> East: ascending q)
    for (let r = -lim; r <= lim; r++) {
      const cells = coords
        .filter((c) => c.r === r)
        .sort((a, b) => a.q! - b.q!)
        .map((c) => c.index);
      baseLines.push({
        id: `hex_r_${r + lim}`,
        axis: 'hex_r',
        label: `Axis H${r + lim + 1}`,
        coordIndex: r,
        cells,
      });
    }
    // Axis NE->SW (constant s, Top-Right -> Bottom-Left: ascending r)
    for (let s = -lim; s <= lim; s++) {
      const cells = coords
        .filter((c) => c.s === s)
        .sort((a, b) => a.r - b.r)
        .map((c) => c.index);
      baseLines.push({
        id: `hex_s_${s + lim}`,
        axis: 'hex_s',
        label: `Axis NE${s + lim + 1}`,
        coordIndex: s,
        cells,
      });
    }
    // Axis NW->SE (constant q, Top-Left -> Bottom-Right: ascending r)
    for (let q = -lim; q <= lim; q++) {
      const cells = coords
        .filter((c) => c.q === q)
        .sort((a, b) => a.r - b.r)
        .map((c) => c.index);
      baseLines.push({
        id: `hex_q_${q + lim}`,
        axis: 'hex_q',
        label: `Axis NW${q + lim + 1}`,
        coordIndex: q,
        cells,
      });
    }

    return {
      cellCount,
      coords,
      neighbors,
      quads2x2: [],
      baseLines,
      exclusivePairs: [],
    };
  }

  // Dual-grid topology
  const { width, height, linkMode } = topology;
  const N = width * height;
  const cellCount = 2 * N;
  const coords: CellCoord[] = [];
  const neighbors: number[][] = Array.from({ length: cellCount }, () => []);
  const quads2x2: [number, number, number, number][] = [];

  for (let g = 0; g < 2; g++) {
    const offset = g * N;
    const gridLabel: 'A' | 'B' = g === 0 ? 'A' : 'B';
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        const idx = offset + r * width + c;
        coords.push({ index: idx, grid: gridLabel, r, c });
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < height && nc >= 0 && nc < width) {
            neighbors[idx].push(offset + nr * width + nc);
          }
        }
      }
    }
    for (let r = 0; r < height - 1; r++) {
      for (let c = 0; c < width - 1; c++) {
        quads2x2.push([
          offset + r * width + c,
          offset + r * width + (c + 1),
          offset + (r + 1) * width + c,
          offset + (r + 1) * width + (c + 1),
        ]);
      }
    }
  }

  const baseLines: Omit<LineConstraint, 'tokens' | 'totalSum'>[] = [];
  for (let r = 0; r < height; r++) {
    const rowA: number[] = [];
    const rowB: number[] = [];
    for (let c = 0; c < width; c++) {
      rowA.push(r * width + c);
      rowB.push(N + r * width + c);
    }
    baseLines.push({
      id: `dual_row_a_${r}`,
      axis: 'dual_row_a',
      label: `Grid A Row ${r + 1}`,
      coordIndex: r,
      cells: rowA,
    });
    baseLines.push({
      id: `dual_row_b_${r}`,
      axis: 'dual_row_b',
      label: `Grid B Row ${r + 1}`,
      coordIndex: r,
      cells: rowB,
    });
    baseLines.push({
      id: `dual_shared_row_${r}`,
      axis: 'dual_shared_row',
      label: `Shared Row ${r + 1}`,
      coordIndex: r,
      cells: [...rowA, ...rowB],
    });
  }
  for (let c = 0; c < width; c++) {
    const colA: number[] = [];
    const colB: number[] = [];
    for (let r = 0; r < height; r++) {
      colA.push(r * width + c);
      colB.push(N + r * width + c);
    }
    baseLines.push({
      id: `dual_col_a_${c}`,
      axis: 'dual_col_a',
      label: `Grid A Col ${c + 1}`,
      coordIndex: c,
      cells: colA,
    });
    baseLines.push({
      id: `dual_col_b_${c}`,
      axis: 'dual_col_b',
      label: `Grid B Col ${c + 1}`,
      coordIndex: c,
      cells: colB,
    });
  }

  const exclusivePairs: [number, number][] = [];
  if (linkMode === 'exclusive') {
    for (let i = 0; i < N; i++) exclusivePairs.push([i, i + N]);
  }

  return { cellCount, coords, neighbors, quads2x2, baseLines, exclusivePairs };
}

export function extractExactTokens(bits: number[], cyclic = false): ClueToken[] {
  const L = bits.length;
  if (L === 0) return [];
  const totalOnes = bits.reduce((acc, b) => acc + (b === 1 ? 1 : 0), 0);
  if (totalOnes === 0) return [];

  if (!cyclic) {
    const tokens: ClueToken[] = [];
    let run = 0;
    for (let i = 0; i < L; i++) {
      if (bits[i] === 1) run++;
      else if (run > 0) {
        tokens.push({ type: 'exact', length: run });
        run = 0;
      }
    }
    if (run > 0) tokens.push({ type: 'exact', length: run });
    return tokens;
  }

  // Canonical cyclic order: runs ordered by their start cell in 0..L-1
  if (totalOnes === L) {
    return [{ type: 'exact', length: L }];
  }
  const tokens: ClueToken[] = [];
  for (let s = 0; s < L; s++) {
    const prev = (s - 1 + L) % L;
    if (bits[s] === 1 && bits[prev] === 0) {
      let len = 0;
      while (bits[(s + len) % L] === 1 && len < L) {
        len++;
      }
      tokens.push({ type: 'exact', length: len });
    }
  }
  return tokens;
}

export function formatLineClue(line: LineConstraint): string {
  const prefix = line.cyclic ? '↻ ' : '';
  if (line.tokens === undefined) {
    if (line.totalSum !== undefined) return `${prefix}Σ${line.totalSum}`;
    return '?';
  }
  if (line.tokens.length === 0) {
    return line.totalSum !== undefined ? `Σ${line.totalSum}` : '0';
  }
  const tokStr = line.tokens
    .map((t) => {
      if (t.type === 'exact') return String(t.length);
      if (t.type === 'mystery_one') return '?';
      return '*';
    })
    .join(' ');
  if (line.totalSum !== undefined) {
    return `${prefix}${tokStr} (Σ${line.totalSum})`;
  }
  return `${prefix}${tokStr}`;
}

export function colorCagesPlanar(
  cages: { cells: number[] }[],
  neighbors: number[][]
): (0 | 1 | 2 | 3)[] {
  const cellToCage = new Map<number, number>();
  cages.forEach((cg, i) => cg.cells.forEach((c) => cellToCage.set(c, i)));

  const adj: Set<number>[] = Array.from({ length: cages.length }, () => new Set());
  cages.forEach((cg, i) => {
    for (const c of cg.cells) {
      for (const nb of neighbors[c] || []) {
        const other = cellToCage.get(nb);
        if (other !== undefined && other !== i) {
          adj[i].add(other);
          adj[other].add(i);
        }
      }
    }
  });

  const colors: number[] = Array(cages.length).fill(-1);
  for (let i = 0; i < cages.length; i++) {
    const used = new Set<number>();
    for (const nb of adj[i]) {
      if (colors[nb] !== -1) used.add(colors[nb]);
    }
    let chosen = 0;
    while (used.has(chosen) && chosen < 3) chosen++;
    colors[i] = chosen;
  }
  return colors as (0 | 1 | 2 | 3)[];
}

export function computeSolutionHash(bits: number[]): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bits.length; i++) {
    const v = bits[i] === 1 ? 1 : 0;
    h1 ^= v + ((i + 1) * 31);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= v + ((i + 7) * 131);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function deriveStandardLines(
  topology: TopologySpec,
  solutionBits: number[]
): LineConstraint[] {
  const graph = buildTopologyGraph(topology);
  return graph.baseLines
    .filter((bl) => {
      if (topology.kind === 'dual') {
        if (topology.linkMode === 'combined_sum') {
          return bl.axis !== 'dual_row_b'; // Use A clues + shared sum + B col clues, or shared rows!
        }
        return bl.axis !== 'dual_shared_row';
      }
      return true;
    })
    .map((bl) => {
      const lineBits = bl.cells.map((idx) => (solutionBits[idx] === 1 ? 1 : 0));
      if (bl.axis === 'dual_shared_row') {
        const sum = lineBits.reduce<number>((a, b) => a + b, 0);
        return { ...bl, totalSum: sum };
      }
      return {
        ...bl,
        tokens: extractExactTokens(lineBits, !!bl.cyclic),
      };
    });
}
