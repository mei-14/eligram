import {
  BoardAssistTelemetry,
  CageConstraint,
  DeductionHint,
  EligramLevel,
  LineConstraint,
  SolverReport,
  TopologySpec,
} from '../types/eligram';
import { propagateLineExact, propagateLineTier1 } from './linePropagator';
import {
  buildTopologyGraph,
  colorCagesPlanar,
  deriveStandardLines,
  formatLineClue,
  TopologyGraph,
} from './topology';

function getCageBounds(cage: CageConstraint): [number, number] {
  const N = cage.cells.length;
  const v = cage.value ?? 0;
  switch (cage.operator) {
    case 'eq':
      return [v, v];
    case 'gte':
      return [v, N];
    case 'lte':
      return [0, v];
    default:
      return [0, N];
  }
}

function propagateSingleCage(
  board: Uint8Array,
  cage: CageConstraint
): { contradiction: boolean; deductions: { cell: number; state: 1 | 2 }[] } {
  let ones = 0;
  const unknowns: number[] = [];
  for (const c of cage.cells) {
    if (board[c] === 1) ones++;
    else if (board[c] === 0) unknowns.push(c);
  }
  const u = unknowns.length;

  if (cage.operator === 'even' || cage.operator === 'odd') {
    const wantParity = cage.operator === 'even' ? 0 : 1;
    if (u === 0 && ones % 2 !== wantParity) {
      return { contradiction: true, deductions: [] };
    }
    if (u === 1) {
      const needOne = ones % 2 !== wantParity;
      return {
        contradiction: false,
        deductions: [{ cell: unknowns[0], state: needOne ? 1 : 2 }],
      };
    }
    return { contradiction: false, deductions: [] };
  }

  const [lo, hi] = getCageBounds(cage);
  if (ones > hi || ones + u < lo) {
    return { contradiction: true, deductions: [] };
  }
  if (u > 0 && ones === hi) {
    return {
      contradiction: false,
      deductions: unknowns.map((cell) => ({ cell, state: 2 })),
    };
  }
  if (u > 0 && ones + u === lo) {
    return {
      contradiction: false,
      deductions: unknowns.map((cell) => ({ cell, state: 1 })),
    };
  }
  return { contradiction: false, deductions: [] };
}

function getLineTargetSumBounds(line: LineConstraint): [number, number] {
  const L = line.cells.length;
  if (line.totalSum !== undefined) return [line.totalSum, line.totalSum];
  if (line.tokens && line.tokens.every((t) => t.type === 'exact')) {
    const s = line.tokens.reduce(
      (acc, t) => acc + (t.type === 'exact' ? t.length : 0),
      0
    );
    return [s, s];
  }
  if (line.tokens) {
    const minS = line.tokens.reduce((acc, t) => {
      if (t.type === 'exact') return acc + t.length;
      if (t.type === 'mystery_one') return acc + 1;
      return acc;
    }, 0);
    return [minS, L];
  }
  return [0, L];
}

/**
 * Tier 3 Cross-Constraint Propagator:
 * - 2x2 solid pool guard (3 filled -> 4th must be crossed)
 * - Dual-grid mutual exclusion (A=1 -> B=2, B=1 -> A=2)
 * - Line ∩ Cage intersection cardinality cuts
 */
function runTier3CrossCuts(
  board: Uint8Array,
  level: EligramLevel,
  graph: TopologyGraph
): {
  contradiction: boolean;
  deductions: { cell: number; state: 1 | 2 }[];
  hint?: DeductionHint;
} {
  // 1. Dual-grid mutual exclusion
  const pairs = level.rules.mutuallyExclusivePairs ?? graph.exclusivePairs;
  for (const [a, b] of pairs) {
    if (board[a] === 1 && board[b] === 1) {
      return { contradiction: true, deductions: [] };
    }
    if (board[a] === 1 && board[b] === 0) {
      return {
        contradiction: false,
        deductions: [{ cell: b, state: 2 }],
        hint: {
          tier: 3,
          title: 'Dual-Grid Mutual Exclusion',
          explanation:
            'Because this position is filled on one grid, the matching square on the partner grid cannot be filled.',
          focusLineIds: [],
          focusCageIds: [],
          deductions: [{ cell: b, state: 2 }],
        },
      };
    }
    if (board[b] === 1 && board[a] === 0) {
      return {
        contradiction: false,
        deductions: [{ cell: a, state: 2 }],
        hint: {
          tier: 3,
          title: 'Dual-Grid Mutual Exclusion',
          explanation:
            'Because this position is filled on the partner grid, this square must be crossed out.',
          focusLineIds: [],
          focusCageIds: [],
          deductions: [{ cell: a, state: 2 }],
        },
      };
    }
  }

  // 2. No 2x2 solid pool guard
  if (level.rules.forbid2x2Filled) {
    for (const quad of graph.quads2x2) {
      let ones = 0;
      let zeroCell = -1;
      for (const c of quad) {
        if (board[c] === 1) ones++;
        else if (board[c] === 0) zeroCell = c;
      }
      if (ones === 4) return { contradiction: true, deductions: [] };
      if (ones === 3 && zeroCell !== -1) {
        return {
          contradiction: false,
          deductions: [{ cell: zeroCell, state: 2 }],
          hint: {
            tier: 3,
            title: '2×2 Pool Prevention',
            explanation:
              'Three squares of a 2×2 window are already filled. Since 2×2 solid blocks are forbidden, the 4th square must be crossed.',
            focusLineIds: [],
            focusCageIds: [],
            deductions: [{ cell: zeroCell, state: 2 }],
          },
        };
      }
    }
  }

  // 3. Cage ∩ Line intersection cardinality bounds (only on square/torus boards where cages are rendered)
  const visibleCages = level.topology.kind === 'square' ? level.cages : [];
  if (visibleCages.length > 0) {
    for (const cage of visibleCages) {
      if (cage.operator === 'even' || cage.operator === 'odd') continue;
      const [cLo, cHi] = getCageBounds(cage);
      const cageSet = new Set(cage.cells);

      for (const line of level.lines) {
        const inter: number[] = [];
        const cageOnly: number[] = [];
        const lineOnly: number[] = [];

        for (const c of cage.cells) {
          if (line.cells.includes(c)) inter.push(c);
          else cageOnly.push(c);
        }
        if (inter.length === 0) continue;
        for (const c of line.cells) {
          if (!cageSet.has(c)) lineOnly.push(c);
        }

        let interOnes = 0,
          interUnk = 0;
        for (const c of inter) {
          if (board[c] === 1) interOnes++;
          else if (board[c] === 0) interUnk++;
        }
        if (interUnk === 0) continue;

        let cOnlyOnes = 0,
          cOnlyUnk = 0;
        for (const c of cageOnly) {
          if (board[c] === 1) cOnlyOnes++;
          else if (board[c] === 0) cOnlyUnk++;
        }

        // Min & max filled inside inter forced by cage
        const minInterFromCage = Math.max(interOnes, cLo - (cOnlyOnes + cOnlyUnk));
        const maxInterFromCage = Math.min(interOnes + interUnk, cHi - cOnlyOnes);
        if (minInterFromCage > maxInterFromCage) {
          return { contradiction: true, deductions: [] };
        }

        // Direct squeeze inside intersection
        if (minInterFromCage === interOnes + interUnk) {
          const deds = inter
            .filter((c) => board[c] === 0)
            .map((cell) => ({ cell, state: 1 as const }));
          return {
            contradiction: false,
            deductions: deds,
            hint: {
              tier: 3,
              title: 'Cage & Line Overlap Squeeze',
              explanation: `Cage ${cage.value ?? ''} cannot fit enough filled squares outside ${line.label}, forcing these overlapping squares to be filled.`,
              focusLineIds: [line.id],
              focusCageIds: [cage.id],
              deductions: deds,
            },
          };
        }
        if (maxInterFromCage === interOnes) {
          const deds = inter
            .filter((c) => board[c] === 0)
            .map((cell) => ({ cell, state: 2 as const }));
          return {
            contradiction: false,
            deductions: deds,
            hint: {
              tier: 3,
              title: 'Cage Saturation on Line',
              explanation: `All remaining filled squares for Cage ${cage.value ?? ''} are already accounted for outside ${line.label}.`,
              focusLineIds: [line.id],
              focusCageIds: [cage.id],
              deductions: deds,
            },
          };
        }

        // Also check squeeze pushed onto lineOnly
        const [lLo, lHi] = getLineTargetSumBounds(line);
        let lOnlyOnes = 0,
          lOnlyUnk = 0;
        for (const c of lineOnly) {
          if (board[c] === 1) lOnlyOnes++;
          else if (board[c] === 0) lOnlyUnk++;
        }
        if (lOnlyUnk > 0) {
          const minLineOnly = lLo - maxInterFromCage;
          const maxLineOnly = lHi - minInterFromCage;
          if (lOnlyOnes > maxLineOnly || lOnlyOnes + lOnlyUnk < minLineOnly) {
            return { contradiction: true, deductions: [] };
          }
          if (lOnlyOnes + lOnlyUnk === minLineOnly) {
            const deds = lineOnly
              .filter((c) => board[c] === 0)
              .map((cell) => ({ cell, state: 1 as const }));
            return {
              contradiction: false,
              deductions: deds,
              hint: {
                tier: 3,
                title: 'Cage-Bounded Line Deduction',
                explanation: `Cage ${cage.value ?? ''} caps how many squares can sit inside ${line.label}'s cage region, forcing the rest of ${line.label} to fill.`,
                focusLineIds: [line.id],
                focusCageIds: [cage.id],
                deductions: deds,
              },
            };
          }
          if (lOnlyOnes === maxLineOnly) {
            const deds = lineOnly
              .filter((c) => board[c] === 0)
              .map((cell) => ({ cell, state: 2 as const }));
            return {
              contradiction: false,
              deductions: deds,
              hint: {
                tier: 3,
                title: 'Cage-Forced Line Crosses',
                explanation: `Cage ${cage.value ?? ''} already requires all remaining filled squares of ${line.label} inside their overlap, so squares outside the cage in ${line.label} must be crossed.`,
                focusLineIds: [line.id],
                focusCageIds: [cage.id],
                deductions: deds,
              },
            };
          }
        }
      }
    }
  }

  return { contradiction: false, deductions: [] };
}

/**
 * Tier 4 Topological Single-Island Propagator:
 * - Unreachable unknown components (cannot reach confirmed filled cells) -> crossed
 * - Distance budget pruning (if total remaining filled budget cannot bridge cell u to main island) -> crossed
 * - Tarjan articulation cut-vertices separating two confirmed filled components -> forced filled!
 */
function runTier4SingleIsland(
  board: Uint8Array,
  level: EligramLevel,
  graph: TopologyGraph
): {
  contradiction: boolean;
  deductions: { cell: number; state: 1 | 2 }[];
  hint?: DeductionHint;
} {
  if (!level.rules.singleIsland) return { contradiction: false, deductions: [] };

  const N = graph.cellCount;
  const filledCells: number[] = [];
  for (let i = 0; i < N; i++) {
    if (board[i] === 1) filledCells.push(i);
  }
  if (filledCells.length === 0) return { contradiction: false, deductions: [] };

  // Estimate global total filled target if rows cover all cells
  let totalTarget: number | undefined;
  const rowLines = level.lines.filter(
    (l) => l.axis === 'row' || l.axis === 'hex_r' || l.axis === 'dual_shared_row'
  );
  if (rowLines.length > 0) {
    let sum = 0;
    let exact = true;
    for (const rl of rowLines) {
      const [lo, hi] = getLineTargetSumBounds(rl);
      if (lo !== hi) {
        exact = false;
        break;
      }
      sum += lo;
    }
    if (exact) totalTarget = sum;
  }
  const remainingBudget =
    totalTarget !== undefined ? totalTarget - filledCells.length : N;
  if (remainingBudget < 0) return { contradiction: true, deductions: [] };

  // 0-1 BFS from filledCells[0] over {filled (cost 0), unknown (cost 1)}
  const dist = new Int32Array(N).fill(1e9);
  const deque: number[] = [];
  // Seed from first connected filled component
  const compQueue = [filledCells[0]];
  dist[filledCells[0]] = 0;
  deque.push(filledCells[0]);
  while (compQueue.length > 0) {
    const cur = compQueue.pop()!;
    for (const nb of graph.neighbors[cur]) {
      if (board[nb] === 1 && dist[nb] > 0) {
        dist[nb] = 0;
        compQueue.push(nb);
        deque.push(nb);
      }
    }
  }

  let head = 0;
  while (head < deque.length) {
    const u = deque[head++];
    for (const v of graph.neighbors[u]) {
      if (board[v] === 2) continue;
      const w = board[v] === 1 ? 0 : 1;
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        if (w === 0) {
          deque.splice(head, 0, v);
        } else {
          deque.push(v);
        }
      }
    }
  }

  // Check if any confirmed filled cell is unreachable or exceeds remainingBudget
  for (const fc of filledCells) {
    if (dist[fc] > remainingBudget) {
      return { contradiction: true, deductions: [] };
    }
  }

  // Any unknown cell with dist[u] > remainingBudget can never connect to the island!
  const unreachable: { cell: number; state: 2 }[] = [];
  for (let i = 0; i < N; i++) {
    if (board[i] === 0 && dist[i] > remainingBudget) {
      unreachable.push({ cell: i, state: 2 });
    }
  }
  if (unreachable.length > 0) {
    return {
      contradiction: false,
      deductions: unreachable,
      hint: {
        tier: 4,
        title: 'Single-Island Reachability',
        explanation:
          'These squares are cut off or too far from the main island to connect within the remaining filled-cell budget, so they must be crossed.',
        focusLineIds: [],
        focusCageIds: [],
        deductions: unreachable,
      },
    };
  }

  // Check if removing a single unknown cell disconnects two confirmed filled cells (Mandatory Bridge / Articulation Point)
  // First count confirmed filled components
  const visitedFilled = new Uint8Array(N);
  let filledCompCount = 0;
  for (const fc of filledCells) {
    if (!visitedFilled[fc]) {
      filledCompCount++;
      const st = [fc];
      visitedFilled[fc] = 1;
      while (st.length) {
        const u = st.pop()!;
        for (const v of graph.neighbors[u]) {
          if (board[v] === 1 && !visitedFilled[v]) {
            visitedFilled[v] = 1;
            st.push(v);
          }
        }
      }
    }
  }

  // Also check if totalTarget > filledCells.length && filledCompCount === 1 && only 1 unknown neighbor touches the island!
  if (
    filledCompCount === 1 &&
    totalTarget !== undefined &&
    filledCells.length < totalTarget
  ) {
    const frontier = new Set<number>();
    for (const fc of filledCells) {
      for (const nb of graph.neighbors[fc]) {
        if (board[nb] === 0) frontier.add(nb);
      }
    }
    if (frontier.size === 0) {
      return { contradiction: true, deductions: [] };
    }
    if (frontier.size === 1) {
      const onlyBridge = Array.from(frontier)[0];
      return {
        contradiction: false,
        deductions: [{ cell: onlyBridge, state: 1 }],
        hint: {
          tier: 4,
          title: 'Single-Island Escape Neck',
          explanation:
            'The island still needs more filled squares, and this is its only open exit square—so it must be filled!',
          focusLineIds: [],
          focusCageIds: [],
          deductions: [{ cell: onlyBridge, state: 1 }],
        },
      };
    }
  }

  if (filledCompCount >= 2) {
    const rootFc = filledCells[0];
    for (let cand = 0; cand < N; cand++) {
      if (board[cand] !== 0) continue;
      // Test BFS over {1, 0} \ {cand}
      const seen = new Uint8Array(N);
      const q = [rootFc];
      seen[rootFc] = 1;
      let qHead = 0;
      while (qHead < q.length) {
        const u = q[qHead++];
        for (const v of graph.neighbors[u]) {
          if (v !== cand && board[v] !== 2 && !seen[v]) {
            seen[v] = 1;
            q.push(v);
          }
        }
      }
      let separates = false;
      for (const fc of filledCells) {
        if (!seen[fc]) {
          separates = true;
          break;
        }
      }
      if (separates) {
        return {
          contradiction: false,
          deductions: [{ cell: cand, state: 1 }],
          hint: {
            tier: 4,
            title: 'Mandatory Island Bridge',
            explanation:
              'All paths connecting two separate filled sections pass through this bottleneck square, so it must be filled to form one island.',
            focusLineIds: [],
            focusCageIds: [],
            deductions: [{ cell: cand, state: 1 }],
          },
        };
      }
    }
  }

  return { contradiction: false, deductions: [] };
}

export function computeHumanDifficulty(
  level: EligramLevel,
  maxTierUsed: 0 | 1 | 2 | 3 | 4 | 5,
  tierCounts: Record<number, number>,
  waves: number,
  openingCells: number
): {
  maxTier: 1 | 2 | 3 | 4 | 5;
  label: 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster';
} {
  if (maxTierUsed === 5) {
    return { maxTier: 5, label: 'Grandmaster' };
  }

  const N = Math.max(1, level.cellCount);
  const openingRatio = openingCells / N;
  const t1 = tierCounts[1] || 0;
  const t2 = tierCounts[2] || 0;
  const t3 = tierCounts[3] || 0;
  const t4 = tierCounts[4] || 0;
  const totalDed = Math.max(1, t1 + t2 + t3 + t4);
  const nonTrivialRatio = (t2 + t3 + t4) / totalDed;

  let tokSum = 0;
  let tokLines = 0;
  for (const l of level.lines) {
    if (l.tokens && l.tokens.length > 0) {
      tokSum += l.tokens.length;
      tokLines++;
    }
  }
  const avgTokens = tokLines > 0 ? tokSum / tokLines : 1;

  const isHex = level.topology.kind === 'hex';
  let score = 0;
  if (isHex && N >= 165) score += 68;
  else if (N >= 256 && N < 400) score += 70;
  else if (N >= 400) score += 32;
  else if (isHex && N >= 125) score += 34;
  else if (isHex && N >= 90) score += 29;
  else if (isHex && N >= 60) score += 12;
  else if (N >= 225) score += 24;
  else if (N === 196 && level.cages.length === 0) score += 48;
  else if (N >= 100) score += 12;
  else if (N >= 60) score += 5;

  if (openingRatio < 0.08) score += 28;
  else if (openingRatio < 0.18) score += 20;
  else if (openingRatio < 0.3) score += 12;
  else if (openingRatio < 0.45) score += 5;

  if (waves >= 14) score += 26;
  else if (waves >= 10) score += 19;
  else if (waves >= 7) score += 12;
  else if (waves >= 5) score += 6;

  score += Math.round(nonTrivialRatio * 24);

  if (avgTokens >= 3.2) score += 12;
  else if (avgTokens >= 2.4) score += 6;

  if (maxTierUsed === 4 || level.rules.singleIsland) score += 14;
  else if (maxTierUsed === 3 || level.cages.length > 0) score += 10;

  if (
    level.topology.kind === 'hex' ||
    (level.topology.kind === 'square' &&
      (level.topology.wrapX || level.topology.wrapY))
  ) {
    score += 8;
  }
  if (level.topology.kind === 'dual') score += 10;
  if (isHex && N >= 125 && N < 165 && score < 58) score = 58;

  let tier: 1 | 2 | 3 | 4 | 5;
  if (score < 18) tier = 1;
  else if (score < 36) tier = 2;
  else if (score < 56) tier = 3;
  else if (score < 76) tier = 4;
  else tier = 5;

  const labels: Record<
    1 | 2 | 3 | 4 | 5,
    'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster'
  > = {
    1: 'Gentle',
    2: 'Clever',
    3: 'Tricky',
    4: 'Expert',
    5: 'Grandmaster',
  };
  return { maxTier: tier, label: labels[tier] };
}

function formatSingleCell(
  cellIdx: number,
  graph: TopologyGraph,
  topology: TopologySpec,
  line?: LineConstraint
): string {
  const c = graph.coords[cellIdx];
  if (!c) return `#${cellIdx + 1}`;
  if (topology.kind === 'hex') {
    if (line) {
      const pos = line.cells.indexOf(cellIdx);
      if (pos >= 0) return `hex #${pos + 1}`;
    }
    return `hex (${c.r},${c.q})`;
  }
  if (topology.kind === 'dual') {
    return `Grid ${c.grid} R${c.r + 1}C${c.c + 1}`;
  }
  return `R${c.r + 1}C${c.c + 1}`;
}

function formatCellList(
  deds: { cell: number; state?: 1 | 2 }[],
  graph: TopologyGraph,
  topology: TopologySpec,
  line?: LineConstraint
): string {
  if (deds.length === 0) return '';
  const labels = deds.map((d) =>
    formatSingleCell(d.cell, graph, topology, line)
  );
  if (labels.length <= 3) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')} … ${labels[labels.length - 1]} (${
    labels.length
  } squares)`;
}

function explainLineDeduction(
  boardBefore: Uint8Array,
  line: LineConstraint,
  mapped: { cell: number; state: 1 | 2 }[],
  tier: 1 | 2,
  graph: TopologyGraph,
  topology: TopologySpec
): DeductionHint {
  const L = line.cells.length;
  const clueStr = formatLineClue(line);
  let ones = 0;
  let crosses = 0;
  let unknowns = 0;
  for (let i = 0; i < L; i++) {
    const v = boardBefore[line.cells[i]];
    if (v === 1) ones++;
    else if (v === 2) crosses++;
    else unknowns++;
  }

  const fills = mapped.filter((d) => d.state === 1);
  const xs = mapped.filter((d) => d.state === 2);

  const allExact =
    line.tokens !== undefined && line.tokens.every((t) => t.type === 'exact');
  let exactSum: number | undefined = line.totalSum;
  if (exactSum === undefined && allExact && line.tokens) {
    exactSum = line.tokens.reduce(
      (s, t) => s + (t.type === 'exact' ? t.length : 0),
      0
    );
  }

  const summarizeMove = () => {
    const parts: string[] = [];
    if (fills.length > 0) {
      parts.push(`${formatCellList(fills, graph, topology, line)} filled (■)`);
    }
    if (xs.length > 0) {
      parts.push(`${formatCellList(xs, graph, topology, line)} crossed (×)`);
    }
    return parts.join(' and ');
  };

  let title = 'Line Logic';
  let explanation = '';

  if (exactSum === 0) {
    title = 'Empty Line (0)';
    explanation = `${line.label} has clue "0", so no squares in this line can be shaded—mark ${formatCellList(
      xs,
      graph,
      topology,
      line
    )} with ×.`;
  } else if (exactSum === L) {
    title = 'Full Line';
    explanation = `${line.label} has clue "${clueStr}" spanning all ${L} squares—shade ${formatCellList(
      fills,
      graph,
      topology,
      line
    )} (■).`;
  } else if (
    exactSum !== undefined &&
    ones === exactSum &&
    xs.length > 0 &&
    fills.length === 0
  ) {
    title = 'Line Already Satisfied';
    explanation = `${line.label} (${clueStr}) already has all ${exactSum} required shaded square${
      exactSum === 1 ? '' : 's'
    }, so cross out ${formatCellList(xs, graph, topology, line)} (×).`;
  } else if (
    exactSum !== undefined &&
    ones + unknowns === exactSum &&
    fills.length > 0 &&
    xs.length === 0
  ) {
    const needed = exactSum - ones;
    title = 'Exact Remaining Space';
    explanation = `${line.label} (${clueStr}) still needs ${needed} more shaded square${
      needed === 1 ? '' : 's'
    } and only ${unknowns} open square${
      unknowns === 1 ? ' is' : 's are'
    } left (${formatCellList(fills, graph, topology, line)})—shade ${
      unknowns === 1 ? 'it' : 'them all'
    } (■).`;
  } else if (!line.cyclic && allExact && line.tokens && line.tokens.length > 0) {
    let trimStart = 0;
    while (trimStart < L && boardBefore[line.cells[trimStart]] === 2) trimStart++;
    let trimEnd = L - 1;
    while (trimEnd >= trimStart && boardBefore[line.cells[trimEnd]] === 2)
      trimEnd--;
    const avail = Math.max(0, trimEnd - trimStart + 1);
    const lengths = line.tokens.map(
      (t) => (t as { type: 'exact'; length: number }).length
    );
    const minSpan = lengths.reduce((a, b) => a + b, 0) + (lengths.length - 1);
    const slack = avail - minSpan;

    if (slack === 0 && crosses === L - avail) {
      title = 'Exact Tight Fit';
      explanation = `In ${line.label} (${clueStr}), the clue group${
        lengths.length > 1 ? 's plus single × gaps need' : ' needs'
      } ${minSpan} squares—matching the exact ${avail} available squares, which locks ${summarizeMove()}.`;
    } else if (ones === 0 && fills.length > 0 && xs.length === 0) {
      if (crosses === L - avail) {
        title = 'Simple Overlap';
        explanation = `In ${line.label} (${clueStr}), fitting "${clueStr}" inside ${avail} open squares leaves only ${slack} square${
          slack === 1 ? '' : 's'
        } of wiggle room—whether shifted as far start-ward or end-ward as possible, ${formatCellList(
          fills,
          graph,
          topology,
          line
        )} always overlap${fills.length === 1 ? 's' : ''} (■).`;
      } else {
        title = 'Pocket Overlap';
        explanation = `In ${line.label} (${clueStr}), your × marks split the line into smaller pockets, forcing the clue groups to overlap on ${formatCellList(
          fills,
          graph,
          topology,
          line
        )} (■).`;
      }
    } else if (fills.length === 0 && xs.length > 0) {
      const minClueLen = Math.min(...lengths);
      // Check if first deduced X sits inside a narrow pocket smaller than minClueLen
      const firstLocal = line.cells.indexOf(xs[0].cell);
      let pL = firstLocal;
      while (pL > 0 && boardBefore[line.cells[pL - 1]] !== 2) pL--;
      let pR = firstLocal;
      while (pR < L - 1 && boardBefore[line.cells[pR + 1]] !== 2) pR++;
      const pocketLen = pR - pL + 1;

      const touchesFilled = xs.some((d) => {
        const pos = line.cells.indexOf(d.cell);
        return (
          (pos > 0 && boardBefore[line.cells[pos - 1]] === 1) ||
          (pos < L - 1 && boardBefore[line.cells[pos + 1]] === 1)
        );
      });

      if (pocketLen < minClueLen) {
        title = 'Pocket Too Narrow';
        explanation = `In ${line.label} (${clueStr}), ${formatCellList(
          xs,
          graph,
          topology,
          line
        )} sit${xs.length === 1 ? 's' : ''} inside a ${pocketLen}-square gap, which is too small to fit even the shortest clue (${minClueLen})—mark ${
          xs.length === 1 ? 'it' : 'them'
        } ×.`;
      } else if (touchesFilled) {
        title = 'Cap Completed Run';
        explanation = `In ${line.label} (${clueStr}), the neighboring shaded run has reached its full clue length (or cannot merge without exceeding "${clueStr}"), so ${formatCellList(
          xs,
          graph,
          topology,
          line
        )} must be capped with ×.`;
      } else {
        title = 'Out of Reach';
        explanation = `In ${line.label} (${clueStr}), anchoring the clue groups to your existing ■ squares means no group can stretch far enough to reach ${formatCellList(
          xs,
          graph,
          topology,
          line
        )}—mark ${xs.length === 1 ? 'it' : 'them'} ×.`;
      }
    } else {
      title = ones > 0 ? 'Extend Shaded Run' : 'Constraint Squeeze';
      explanation = `In ${line.label} (${clueStr}), ${
        ones > 0
          ? 'extending your existing ■ square(s) away from edges/× barriers to match the clue lengths'
          : 'fitting the clues around existing × barriers'
      } forces ${summarizeMove()}.`;
    }
  } else if (line.cyclic) {
    title = 'Torus Seam Deduction';
    const edgeShaded =
      boardBefore[line.cells[0]] === 1 || boardBefore[line.cells[L - 1]] === 1;
    explanation = edgeShaded
      ? `In ${line.label} (${clueStr}), your shaded square(s) near the border wrap across the seam, forcing ${summarizeMove()} to satisfy the cyclic run lengths.`
      : `In ${line.label} (${clueStr}), your × barriers restrict where the wrap-around clue can sit on the loop, forcing ${summarizeMove()}.`;
  } else {
    title = 'Partial / Sum Line Squeeze';
    explanation = `In ${line.label} (${clueStr}), combining the partial/sum clue with existing marks on this line forces ${summarizeMove()}.`;
  }

  return {
    tier,
    title,
    explanation,
    focusLineIds: [line.id],
    focusCageIds: [],
    deductions: mapped,
  };
}

/**
 * Stratified 5-Tier Human-Logic Solver Engine.
 * Strictly zero guessing: Tier 5 only performs bounded depth-1 single-square contradiction lookahead.
 */
export function solvePuzzle(
  level: EligramLevel,
  initialBoard?: number[],
  maxAllowedTier: 1 | 2 | 3 | 4 | 5 = 5,
  graphOverride?: TopologyGraph,
  stopAtFirstHint = false
): SolverReport {
  const graph = graphOverride ?? buildTopologyGraph(level.topology);
  const N = graph.cellCount;
  const board = new Uint8Array(N);
  if (initialBoard) {
    for (let i = 0; i < N; i++) board[i] = (initialBoard[i] ?? 0) as 0 | 1 | 2;
  }

  let maxTierUsed: 0 | 1 | 2 | 3 | 4 | 5 = 0;
  const tierCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let waves = 0;
  let openingCells = 0;
  let firstHint: DeductionHint | undefined;

  const makeResult = (
    solved: boolean,
    contradiction: boolean,
    contradictionSource?: string
  ): SolverReport => ({
    solved,
    contradiction,
    contradictionSource,
    board: Array.from(board),
    maxTierUsed,
    tierCounts,
    waves,
    openingCells,
    humanDifficulty: computeHumanDifficulty(
      level,
      maxTierUsed,
      tierCounts,
      waves,
      openingCells
    ),
    firstHint,
  });

  const applyDeductions = (
    deds: { cell: number; state: 1 | 2 }[],
    tier: 1 | 2 | 3 | 4 | 5,
    hintBuilder?: () => DeductionHint
  ): boolean => {
    const freshDeds = deds.filter((d) => board[d.cell] === 0);
    if (freshDeds.length > 0 && !firstHint && hintBuilder) {
      firstHint = hintBuilder();
    }
    let added = 0;
    for (const d of deds) {
      if (board[d.cell] === 0) {
        board[d.cell] = d.state;
        added++;
      } else if (board[d.cell] !== d.state) {
        return false; // Contradiction
      }
    }
    if (added > 0) {
      if (tier > maxTierUsed) maxTierUsed = tier;
      tierCounts[tier] = (tierCounts[tier] || 0) + added;
      if (waves === 1 && tier === 1) {
        openingCells += added;
      }
    }
    return true;
  };

  while (true) {
    waves++;
    let progressed = false;

    // --- TIER 1: Simple line overlap & completed lines ---
    for (const line of level.lines) {
      const res = propagateLineTier1(board, line);
      if (res.contradiction) {
        return makeResult(false, true, `${line.label} (${formatLineClue(line)})`);
      }
      if (res.deductions.length > 0) {
        const mapped = res.deductions.map((d) => ({
          cell: d.cellIndex,
          state: d.state,
        }));
        const snap = !firstHint ? board.slice() : board;
        const ok = applyDeductions(mapped, 1, () =>
          explainLineDeduction(snap, line, mapped, 1, graph, level.topology)
        );
        if (!ok) {
          return makeResult(false, true, `${line.label} (${formatLineClue(line)})`);
        }
        if (stopAtFirstHint && firstHint) {
          return makeResult(false, false);
        }
        progressed = true;
      }
    }
    if (progressed) continue;
    if (maxAllowedTier < 2) break;

    // --- TIER 2: Full Automaton Line DP + Individual Cages ---
    for (const line of level.lines) {
      const res = propagateLineExact(board, line);
      if (res.contradiction) {
        return makeResult(false, true, `${line.label} (${formatLineClue(line)})`);
      }
      if (res.deductions.length > 0) {
        const mapped = res.deductions.map((d) => ({
          cell: d.cellIndex,
          state: d.state,
        }));
        const snap = !firstHint ? board.slice() : board;
        const ok = applyDeductions(mapped, 2, () =>
          explainLineDeduction(snap, line, mapped, 2, graph, level.topology)
        );
        if (!ok) {
          return makeResult(false, true, `${line.label} (${formatLineClue(line)})`);
        }
        if (stopAtFirstHint && firstHint) {
          return makeResult(false, false);
        }
        progressed = true;
      }
    }
    const tier2Cages = level.topology.kind === 'square' ? level.cages : [];
    for (const cage of tier2Cages) {
      const res = propagateSingleCage(board, cage);
      if (res.contradiction) {
        return makeResult(false, true, `the ${cage.value ?? cage.operator}-cage`);
      }
      if (res.deductions.length > 0) {
        const curCageOnes = cage.cells.reduce(
          (s, idx) => s + (board[idx] === 1 ? 1 : 0),
          0
        );
        const ok = applyDeductions(res.deductions, 2, () => ({
          tier: 2,
          title:
            res.deductions[0].state === 2
              ? 'Cage Target Reached'
              : 'Cage Must Fill Remainder',
          explanation:
            res.deductions[0].state === 2
              ? `This ${cage.value}-cage already has ${curCageOnes}/${cage.value} shaded square${
                  curCageOnes === 1 ? '' : 's'
                }, so cross out ${formatCellList(
                  res.deductions,
                  graph,
                  level.topology
                )} (×).`
              : `This ${cage.value}-cage has ${curCageOnes} shaded square${
                  curCageOnes === 1 ? '' : 's'
                } and only ${res.deductions.length} open square${
                  res.deductions.length === 1 ? '' : 's'
                } left (${formatCellList(
                  res.deductions,
                  graph,
                  level.topology
                )}) to reach ${cage.value}—shade ${
                  res.deductions.length === 1 ? 'it' : 'them'
                } (■).`,
          focusLineIds: [],
          focusCageIds: [cage.id],
          deductions: res.deductions,
        }));
        if (!ok) {
          return makeResult(false, true, `the ${cage.value ?? cage.operator}-cage`);
        }
        progressed = true;
      }
    }
    if (progressed) continue;
    if (maxAllowedTier < 3) break;

    // --- TIER 3: Cross-Domain Cuts ---
    const t3 = runTier3CrossCuts(board, level, graph);
    if (t3.contradiction) return makeResult(false, true, 'a cross-constraint rule');
    if (t3.deductions.length > 0) {
      applyDeductions(t3.deductions, 3, t3.hint ? () => t3.hint! : undefined);
      continue;
    }
    if (maxAllowedTier < 4) break;

    // --- TIER 4: Topological Single-Island Cuts ---
    const t4 = runTier4SingleIsland(board, level, graph);
    if (t4.contradiction) {
      return makeResult(false, true, 'the Single-Island connectivity rule');
    }
    if (t4.deductions.length > 0) {
      applyDeductions(t4.deductions, 4, t4.hint ? () => t4.hint! : undefined);
      continue;
    }
    if (maxAllowedTier < 5) break;

    // --- TIER 5: Bounded Depth-1 Contradiction Lookahead ---
    let foundProbe = false;
    for (let u = 0; u < N; u++) {
      if (board[u] !== 0) continue;
      const cellName = formatSingleCell(u, graph, level.topology);

      const trial1 = Array.from(board);
      trial1[u] = 1;
      const rep1 = solvePuzzle(level, trial1, 4, graph);
      if (rep1.contradiction) {
        applyDeductions([{ cell: u, state: 2 }], 5, () => ({
          tier: 5,
          title: 'What-If Conflict',
          explanation: `If ${cellName} were shaded (■), forcing its neighbors would break ${
            rep1.contradictionSource || 'an intersecting clue'
          }—so ${cellName} must be crossed out (×).`,
          focusLineIds: level.lines
            .filter((l) => l.cells.includes(u))
            .map((l) => l.id),
          focusCageIds: level.cages
            .filter((c) => c.cells.includes(u))
            .map((c) => c.id),
          deductions: [{ cell: u, state: 2 }],
        }));
        foundProbe = true;
        break;
      }

      const trial2 = Array.from(board);
      trial2[u] = 2;
      const rep2 = solvePuzzle(level, trial2, 4, graph);
      if (rep2.contradiction) {
        applyDeductions([{ cell: u, state: 1 }], 5, () => ({
          tier: 5,
          title: 'What-If Conflict',
          explanation: `If ${cellName} were crossed out (×), ${
            rep2.contradictionSource || 'an intersecting clue'
          } would no longer have enough room for its groups—so ${cellName} must be shaded (■).`,
          focusLineIds: level.lines
            .filter((l) => l.cells.includes(u))
            .map((l) => l.id),
          focusCageIds: level.cages
            .filter((c) => c.cells.includes(u))
            .map((c) => c.id),
          deductions: [{ cell: u, state: 1 }],
        }));
        foundProbe = true;
        break;
      }
    }
    if (!foundProbe) break;
  }

  let hasUnknown = false;
  for (let i = 0; i < N; i++) {
    if (board[i] === 0) {
      hasUnknown = true;
      break;
    }
  }

  if (!hasUnknown && level.rules.singleIsland) {
    const filled = [];
    for (let i = 0; i < N; i++) if (board[i] === 1) filled.push(i);
    if (filled.length > 0) {
      const seen = new Uint8Array(N);
      const st = [filled[0]];
      seen[filled[0]] = 1;
      let count = 0;
      while (st.length) {
        const u = st.pop()!;
        count++;
        for (const v of graph.neighbors[u]) {
          if (board[v] === 1 && !seen[v]) {
            seen[v] = 1;
            st.push(v);
          }
        }
      }
      if (count !== filled.length) {
        return makeResult(false, true);
      }
    }
  }

  return makeResult(!hasUnknown, false);
}

/**
 * Computes non-spoiler real-time player telemetry:
 * - Which lines & cages currently have an immediate single-line/cage deduction (Playable-Line Blue Glow)
 * - Which lines & cages are completely satisfied
 * - Live Single-Island count & 2x2 Pool threats/violations
 * - Next 3-stage pedagogical hint
 */
export function analyzeBoardAssist(
  level: EligramLevel,
  playerCells: number[]
): BoardAssistTelemetry {
  const graph = buildTopologyGraph(level.topology);
  const N = graph.cellCount;
  const board = new Uint8Array(N);
  for (let i = 0; i < N; i++) board[i] = (playerCells[i] ?? 0) as 0 | 1 | 2;

  const playableLineIds: string[] = [];
  const satisfiedLineIds: string[] = [];
  for (const line of level.lines) {
    const hasUnknown = line.cells.some((c) => board[c] === 0);
    const res = propagateLineExact(board, line);
    if (!res.contradiction) {
      if (!hasUnknown) {
        satisfiedLineIds.push(line.id);
      } else if (res.deductions.length > 0) {
        playableLineIds.push(line.id);
      }
    }
  }

  const playableCageIds: string[] = [];
  const satisfiedCageIds: string[] = [];
  for (const cage of level.cages) {
    const hasUnknown = cage.cells.some((c) => board[c] === 0);
    const res = propagateSingleCage(board, cage);
    if (!res.contradiction) {
      if (!hasUnknown) satisfiedCageIds.push(cage.id);
      else if (res.deductions.length > 0) playableCageIds.push(cage.id);
    }
  }

  // Connected islands among player's currently filled squares
  let islandsCount = 0;
  const seen = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (board[i] === 1 && !seen[i]) {
      islandsCount++;
      const st = [i];
      seen[i] = 1;
      while (st.length) {
        const u = st.pop()!;
        for (const v of graph.neighbors[u]) {
          if (board[v] === 1 && !seen[v]) {
            seen[v] = 1;
            st.push(v);
          }
        }
      }
    }
  }

  const violations2x2: [number, number, number, number][] = [];
  const threatsSet = new Set<number>();
  if (level.rules.forbid2x2Filled) {
    for (const quad of graph.quads2x2) {
      let ones = 0;
      let zero = -1;
      for (const c of quad) {
        if (board[c] === 1) ones++;
        else if (board[c] === 0) zero = c;
      }
      if (ones === 4) violations2x2.push(quad);
      else if (ones === 3 && zero !== -1) threatsSet.add(zero);
    }
  }

  const hasAnyEmpty = board.some((v) => v === 0);
  const report = hasAnyEmpty
    ? solvePuzzle(level, playerCells, 5, graph, true)
    : undefined;

  return {
    playableLineIds,
    playableCageIds,
    satisfiedLineIds,
    satisfiedCageIds,
    nextHint: report?.firstHint,
    islandsCount,
    violations2x2,
    threats2x2: Array.from(threatsSet),
  };
}

/**
 * Studio Disambiguator ("Cage Rescue"):
 * Keeps custom pixel art 100% untouched and synthesizes minimal Killer Cages
 * over ambiguous switching-component squares so the puzzle becomes 100% Zero-Guess solvable!
 */
export function synthesizeCageRescue(
  topology: TopologySpec,
  solutionBits: number[],
  existingRules: { singleIsland?: boolean; forbid2x2Filled?: boolean } = {}
): {
  solved: boolean;
  cages: CageConstraint[];
  report: SolverReport;
  ambiguousBefore: number[];
} {
  const graph = buildTopologyGraph(topology);
  const lines = deriveStandardLines(topology, solutionBits);
  const baseLevel: EligramLevel = {
    id: 'studio_draft',
    chapterId: 'custom',
    order: 0,
    modeTag: 'custom_keepsake',
    topology,
    cellCount: graph.cellCount,
    lines,
    cages: [],
    rules: { ...existingRules },
    difficulty: { maxTier: 1, label: 'Gentle' },
    solutionHash: '',
  };

  let curReport = solvePuzzle(baseLevel, undefined, 5, graph);
  const ambiguousBefore: number[] = [];
  for (let i = 0; i < graph.cellCount; i++) {
    if (curReport.board[i] === 0) ambiguousBefore.push(i);
  }
  if (curReport.solved) {
    return { solved: true, cages: [], report: curReport, ambiguousBefore };
  }

  const rawCages: { cells: number[]; value: number }[] = [];
  const covered = new Set<number>();

  // Iteratively add compact 2-4 cell cages anchored on unresolved cells until solved!
  let guard = 0;
  const maxIter = graph.cellCount + 25;
  while (!curReport.solved && !curReport.contradiction && guard < maxIter) {
    guard++;
    const unfixed: number[] = [];
    for (let i = 0; i < graph.cellCount; i++) {
      if (curReport.board[i] === 0 && !covered.has(i)) unfixed.push(i);
    }
    if (unfixed.length === 0) {
      // Fallback: pinpoint single unresolved cells not yet fixed
      for (let i = 0; i < graph.cellCount; i++) {
        if (curReport.board[i] === 0) {
          rawCages.push({ cells: [i], value: solutionBits[i] === 1 ? 1 : 0 });
          break;
        }
      }
    } else {
      const seed = unfixed[0];
      const cageCells = [seed];
      covered.add(seed);

      // Prefer adding 1-2 already-deduced neighbors + at most 1 unresolved neighbor
      // so the cage cuts cleanly into the switching component!
      const nbs = graph.neighbors[seed];
      for (const nb of nbs) {
        if (!covered.has(nb) && curReport.board[nb] !== 0 && cageCells.length < 3) {
          cageCells.push(nb);
          covered.add(nb);
        }
      }
      if (cageCells.length === 1) {
        for (const nb of nbs) {
          if (!covered.has(nb) && cageCells.length < 2) {
            cageCells.push(nb);
            covered.add(nb);
          }
        }
      }
      const val = cageCells.reduce((s, c) => s + (solutionBits[c] === 1 ? 1 : 0), 0);
      rawCages.push({ cells: cageCells, value: val });
    }

    const colors = colorCagesPlanar(rawCages, graph.neighbors);
    baseLevel.cages = rawCages.map((rc, idx) => ({
      id: `rescue_cage_${idx}`,
      cells: rc.cells,
      operator: 'eq',
      value: rc.value,
      colorIndex: colors[idx],
    }));

    curReport = solvePuzzle(baseLevel, undefined, 5, graph);
  }

  return {
    solved: curReport.solved,
    cages: baseLevel.cages,
    report: curReport,
    ambiguousBefore,
  };
}
