import { ClueToken, LineConstraint } from '../types/eligram';

export interface LinePropResult {
  contradiction: boolean;
  deductions: { localPos: number; cellIndex: number; state: 1 | 2 }[];
}

/**
 * Tier 1 simple human rules:
 * - Empty line (0 or Σ0) -> all crossed
 * - Full line (exact L or ΣL) -> all filled
 * - Completed line (count of 1s == target sum) -> rest crossed
 * - Forced fill (count of 1s + unknowns == target sum) -> rest filled
 * - Classic leftmost/rightmost greedy overlap on non-cyclic exact clues with empty board/edges
 */
export function propagateLineTier1(
  board: Uint8Array,
  line: LineConstraint
): LinePropResult {
  const L = line.cells.length;
  const local = new Uint8Array(L);
  let ones = 0;
  let unknowns = 0;
  for (let i = 0; i < L; i++) {
    const v = board[line.cells[i]];
    local[i] = v;
    if (v === 1) ones++;
    else if (v === 0) unknowns++;
  }

  let exactTargetSum: number | undefined = line.totalSum;
  const allExact =
    line.tokens !== undefined && line.tokens.every((t) => t.type === 'exact');
  if (allExact && line.tokens) {
    const s = line.tokens.reduce(
      (acc, t) => acc + (t.type === 'exact' ? t.length : 0),
      0
    );
    if (exactTargetSum !== undefined && exactTargetSum !== s) {
      return { contradiction: true, deductions: [] };
    }
    exactTargetSum = s;
  }

  const deductions: { localPos: number; cellIndex: number; state: 1 | 2 }[] = [];

  if (exactTargetSum !== undefined) {
    if (ones > exactTargetSum || ones + unknowns < exactTargetSum) {
      return { contradiction: true, deductions: [] };
    }
    if (unknowns > 0 && ones === exactTargetSum) {
      for (let i = 0; i < L; i++) {
        if (local[i] === 0) {
          deductions.push({ localPos: i, cellIndex: line.cells[i], state: 2 });
        }
      }
      return { contradiction: false, deductions };
    }
    if (unknowns > 0 && ones + unknowns === exactTargetSum) {
      for (let i = 0; i < L; i++) {
        if (local[i] === 0) {
          deductions.push({ localPos: i, cellIndex: line.cells[i], state: 1 });
        }
      }
      return { contradiction: false, deductions };
    }
  }

  // Simple overlap on non-cyclic exact clues ignoring partial marks except leading/trailing crosses
  if (!line.cyclic && allExact && line.tokens && line.tokens.length > 0 && unknowns > 0) {
    let trimStart = 0;
    while (trimStart < L && local[trimStart] === 2) trimStart++;
    let trimEnd = L - 1;
    while (trimEnd >= trimStart && local[trimEnd] === 2) trimEnd--;

    const lengths = line.tokens.map((t) => (t as { type: 'exact'; length: number }).length);
    const minSpan = lengths.reduce((a, b) => a + b, 0) + (lengths.length - 1);
    const avail = trimEnd - trimStart + 1;
    if (avail < minSpan) {
      return { contradiction: true, deductions: [] };
    }
    const slack = avail - minSpan;
    let cursor = trimStart;
    for (const len of lengths) {
      if (len > slack) {
        for (let p = cursor + slack; p < cursor + len; p++) {
          if (local[p] === 2) return { contradiction: true, deductions: [] };
          if (local[p] === 0) {
            deductions.push({ localPos: p, cellIndex: line.cells[p], state: 1 });
          }
        }
      }
      cursor += len + 1;
    }
  }

  return { contradiction: false, deductions };
}

// Reusable scratch buffers to avoid thousands of GC allocations during solver waves
let SCRATCH_CROSS = new Int16Array(64);
let SCRATCH_FWD = new Uint8Array(2048);
let SCRATCH_BWD = new Uint8Array(2048);

/**
 * Linear exact matcher with optional [loSum, hiSum] filled-cell cardinality bounds.
 * Marks canZero[i] / canOne[i] for every valid complete placement.
 */
function solveLinearSlice(
  slice: Uint8Array,
  tokens: ClueToken[] | undefined,
  loSum: number,
  hiSum: number,
  canZero: Uint8Array,
  canOne: Uint8Array
): boolean {
  const L = slice.length;
  loSum = Math.max(0, loSum);
  hiSum = Math.min(L, hiSum);
  if (loSum > hiSum) return false;

  // Pure sum constraint (no run tokens)
  if (tokens === undefined) {
    let ones = 0;
    let unks = 0;
    for (let i = 0; i < L; i++) {
      if (slice[i] === 1) ones++;
      else if (slice[i] === 0) unks++;
    }
    if (ones > hiSum || ones + unks < loSum) return false;
    for (let i = 0; i < L; i++) {
      if (slice[i] === 1) canOne[i] = 1;
      else if (slice[i] === 2) canZero[i] = 1;
      else {
        // Test setting i to 1: remaining unks-1, ones+1
        if (ones + 1 <= hiSum && ones + unks >= loSum) canOne[i] = 1;
        // Test setting i to 0: remaining unks-1, ones
        if (ones <= hiSum && ones + (unks - 1) >= loSum) canZero[i] = 1;
      }
    }
    return true;
  }

  const M = tokens.length;
  // Prefix count of crosses to fast-check contiguous runs of 1s
  if (SCRATCH_CROSS.length < L + 1) {
    SCRATCH_CROSS = new Int16Array((L + 1) * 2);
  }
  const crossPrefix = SCRATCH_CROSS;
  crossPrefix[0] = 0;
  for (let i = 0; i < L; i++) {
    crossPrefix[i + 1] = crossPrefix[i] + (slice[i] === 2 ? 1 : 0);
  }
  const canPlaceRun = (pos: number, len: number): boolean => {
    if (pos + len > L) return false;
    if (crossPrefix[pos + len] - crossPrefix[pos] > 0) return false;
    if (pos + len < L && slice[pos + len] === 1) return false;
    return true;
  };

  const trackSum = loSum > 0 || hiSum < L;

  if (!trackSum) {
    const stride = M + 1;
    const needed = (L + 1) * stride;
    if (SCRATCH_FWD.length < needed) {
      SCRATCH_FWD = new Uint8Array(needed * 2);
      SCRATCH_BWD = new Uint8Array(needed * 2);
    }
    const fwd = SCRATCH_FWD;
    const bwd = SCRATCH_BWD;
    fwd.fill(0, 0, needed);
    bwd.fill(0, 0, needed);

    fwd[0 * stride + 0] = 1;
    for (let pos = 0; pos <= L; pos++) {
      for (let t = 0; t <= M; t++) {
        if (!fwd[pos * stride + t]) continue;
        if (t < M && tokens[t].type === 'mystery_any') {
          fwd[pos * stride + (t + 1)] = 1;
        }
        if (pos === L) continue;

        const tok = t < M ? tokens[t] : undefined;
        // Trailing 0 after all tokens matched
        if (t === M) {
          if (slice[pos] !== 1) fwd[(pos + 1) * stride + M] = 1;
          continue;
        }
        if (!tok) continue;

        // Place 0 at pos and stay at t
        if (slice[pos] !== 1) {
          fwd[(pos + 1) * stride + t] = 1;
        }

        if (tok.type === 'exact') {
          const len = tok.length;
          if (canPlaceRun(pos, len)) {
            const nextPos = pos + len < L ? pos + len + 1 : L;
            fwd[nextPos * stride + (t + 1)] = 1;
          }
        } else if (tok.type === 'mystery_one') {
          for (let len = 1; pos + len <= L; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              fwd[nextPos * stride + (t + 1)] = 1;
            }
          }
        } else if (tok.type === 'mystery_any') {
          for (let len = 1; pos + len <= L; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              fwd[nextPos * stride + t] = 1;
            }
          }
        }
      }
    }

    if (!fwd[L * stride + M]) return false;

    bwd[L * stride + M] = 1;
    for (let pos = L; pos >= 0; pos--) {
      for (let t = M; t >= 0; t--) {
        if (t < M && tokens[t].type === 'mystery_any' && bwd[pos * stride + (t + 1)]) {
          bwd[pos * stride + t] = 1;
        }
        if (pos === L) continue;

        if (t === M) {
          if (slice[pos] !== 1 && bwd[(pos + 1) * stride + M]) {
            bwd[pos * stride + M] = 1;
            if (fwd[pos * stride + M]) canZero[pos] = 1;
          }
          continue;
        }

        const tok = tokens[t];
        if (slice[pos] !== 1 && bwd[(pos + 1) * stride + t]) {
          bwd[pos * stride + t] = 1;
          if (fwd[pos * stride + t]) canZero[pos] = 1;
        }

        if (tok.type === 'exact') {
          const len = tok.length;
          if (canPlaceRun(pos, len)) {
            const nextPos = pos + len < L ? pos + len + 1 : L;
            if (bwd[nextPos * stride + (t + 1)]) {
              bwd[pos * stride + t] = 1;
              if (fwd[pos * stride + t]) {
                for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                if (pos + len < L) canZero[pos + len] = 1;
              }
            }
          }
        } else if (tok.type === 'mystery_one') {
          for (let len = 1; pos + len <= L; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              if (bwd[nextPos * stride + (t + 1)]) {
                bwd[pos * stride + t] = 1;
                if (fwd[pos * stride + t]) {
                  for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                  if (pos + len < L) canZero[pos + len] = 1;
                }
              }
            }
          }
        } else if (tok.type === 'mystery_any') {
          for (let len = 1; pos + len <= L; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              if (bwd[nextPos * stride + t]) {
                bwd[pos * stride + t] = 1;
                if (fwd[pos * stride + t]) {
                  for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                  if (pos + len < L) canZero[pos + len] = 1;
                }
              }
            }
          }
        }
      }
    }
    return true;
  }

  // Sum-tracked 3D DP: (pos, t, sum)
  const SMax = hiSum + 1;
  const idx3 = (pos: number, t: number, s: number) => ((pos * (M + 1) + t) * SMax) + s;
  const totalStates = (L + 1) * (M + 1) * SMax;
  const fwd = new Uint8Array(totalStates);
  const bwd = new Uint8Array(totalStates);

  fwd[idx3(0, 0, 0)] = 1;
  for (let pos = 0; pos <= L; pos++) {
    for (let t = 0; t <= M; t++) {
      for (let s = 0; s <= hiSum; s++) {
        if (!fwd[idx3(pos, t, s)]) continue;
        if (t < M && tokens[t].type === 'mystery_any') {
          fwd[idx3(pos, t + 1, s)] = 1;
        }
        if (pos === L) continue;

        if (t === M) {
          if (slice[pos] !== 1) fwd[idx3(pos + 1, M, s)] = 1;
          continue;
        }
        const tok = tokens[t];
        if (slice[pos] !== 1) fwd[idx3(pos + 1, t, s)] = 1;

        if (tok.type === 'exact') {
          const len = tok.length;
          if (s + len <= hiSum && canPlaceRun(pos, len)) {
            const nextPos = pos + len < L ? pos + len + 1 : L;
            fwd[idx3(nextPos, t + 1, s + len)] = 1;
          }
        } else if (tok.type === 'mystery_one') {
          for (let len = 1; pos + len <= L && s + len <= hiSum; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              fwd[idx3(nextPos, t + 1, s + len)] = 1;
            }
          }
        } else if (tok.type === 'mystery_any') {
          for (let len = 1; pos + len <= L && s + len <= hiSum; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              fwd[idx3(nextPos, t, s + len)] = 1;
            }
          }
        }
      }
    }
  }

  let anyAccept = false;
  for (let s = loSum; s <= hiSum; s++) {
    if (fwd[idx3(L, M, s)]) {
      bwd[idx3(L, M, s)] = 1;
      anyAccept = true;
    }
  }
  if (!anyAccept) return false;

  for (let pos = L; pos >= 0; pos--) {
    for (let t = M; t >= 0; t--) {
      for (let s = 0; s <= hiSum; s++) {
        if (t < M && tokens[t].type === 'mystery_any' && bwd[idx3(pos, t + 1, s)]) {
          bwd[idx3(pos, t, s)] = 1;
        }
        if (pos === L) continue;

        if (t === M) {
          if (slice[pos] !== 1 && bwd[idx3(pos + 1, M, s)]) {
            bwd[idx3(pos, M, s)] = 1;
            if (fwd[idx3(pos, M, s)]) canZero[pos] = 1;
          }
          continue;
        }
        const tok = tokens[t];
        if (slice[pos] !== 1 && bwd[idx3(pos + 1, t, s)]) {
          bwd[idx3(pos, t, s)] = 1;
          if (fwd[idx3(pos, t, s)]) canZero[pos] = 1;
        }
        if (tok.type === 'exact') {
          const len = tok.length;
          if (s + len <= hiSum && canPlaceRun(pos, len)) {
            const nextPos = pos + len < L ? pos + len + 1 : L;
            if (bwd[idx3(nextPos, t + 1, s + len)]) {
              bwd[idx3(pos, t, s)] = 1;
              if (fwd[idx3(pos, t, s)]) {
                for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                if (pos + len < L) canZero[pos + len] = 1;
              }
            }
          }
        } else if (tok.type === 'mystery_one') {
          for (let len = 1; pos + len <= L && s + len <= hiSum; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              if (bwd[idx3(nextPos, t + 1, s + len)]) {
                bwd[idx3(pos, t, s)] = 1;
                if (fwd[idx3(pos, t, s)]) {
                  for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                  if (pos + len < L) canZero[pos + len] = 1;
                }
              }
            }
          }
        } else if (tok.type === 'mystery_any') {
          for (let len = 1; pos + len <= L && s + len <= hiSum; len++) {
            if (slice[pos + len - 1] === 2) break;
            if (canPlaceRun(pos, len)) {
              const nextPos = pos + len < L ? pos + len + 1 : L;
              if (bwd[idx3(nextPos, t, s + len)]) {
                bwd[idx3(pos, t, s)] = 1;
                if (fwd[idx3(pos, t, s)]) {
                  for (let k = 0; k < len; k++) canOne[pos + k] = 1;
                  if (pos + len < L) canZero[pos + len] = 1;
                }
              }
            }
          }
        }
      }
    }
  }
  return true;
}

/**
 * Exact Tier-2 Line Propagator supporting standard, fogged (?/*), sum (Σ),
 * and canonical cyclic Torus (↻) lines.
 */
export function propagateLineExact(
  board: Uint8Array,
  line: LineConstraint,
  minSumOverride?: number,
  maxSumOverride?: number
): LinePropResult {
  const L = line.cells.length;
  const slice = new Uint8Array(L);
  for (let i = 0; i < L; i++) slice[i] = board[line.cells[i]];

  const loSum = Math.max(minSumOverride ?? 0, line.totalSum ?? 0);
  const hiSum = Math.min(maxSumOverride ?? L, line.totalSum ?? L);

  const canZero = new Uint8Array(L);
  const canOne = new Uint8Array(L);

  if (!line.cyclic || line.tokens === undefined) {
    const ok = solveLinearSlice(slice, line.tokens, loSum, hiSum, canZero, canOne);
    if (!ok) return { contradiction: true, deductions: [] };
  } else {
    // Cyclic Torus line with tokens
    const tokens = line.tokens;
    let anyValid = false;

    if (tokens.length === 0) {
      if (loSum <= 0 && hiSum >= 0 && slice.every((v) => v !== 1)) {
        canZero.fill(1);
        anyValid = true;
      }
    } else if (
      tokens.length === 1 &&
      tokens[0].type === 'exact' &&
      tokens[0].length === L
    ) {
      if (loSum <= L && hiSum >= L && slice.every((v) => v !== 2)) {
        canOne.fill(1);
        anyValid = true;
      }
    } else {
      // Test all distinct cyclic rotations of `tokens` around the Torus loop so
      // deductions never depend on an invisible canonical index-0 starting seam!
      const M = tokens.length;
      const seenRotKeys = new Set<string>();

      for (let rot = 0; rot < M; rot++) {
        const rotTokens =
          rot === 0
            ? tokens
            : [...tokens.slice(rot), ...tokens.slice(0, rot)];
        const rotKey = rotTokens
          .map((t) =>
            t.type === 'exact'
              ? String(t.length)
              : t.type === 'mystery_one'
              ? '?'
              : '*'
          )
          .join(',');
        if (seenRotKeys.has(rotKey)) continue;
        seenRotKeys.add(rotKey);

        // Branch A: slice[0] = 0 (cross), all runs of rotTokens sit inside [1..L-1]
        if (slice[0] !== 1) {
          const subA = slice.slice();
          subA[0] = 2;
          if (solveLinearSlice(subA, rotTokens, loSum, hiSum, canZero, canOne)) {
            anyValid = true;
          }
        }
        // Branch B: slice[0] = 1 && slice[L-1] = 0 (first run of rotTokens starts at 0)
        if (slice[0] !== 2 && slice[L - 1] !== 1) {
          const subB = slice.slice();
          subB[0] = 1;
          subB[L - 1] = 2;
          if (solveLinearSlice(subB, rotTokens, loSum, hiSum, canZero, canOne)) {
            anyValid = true;
          }
        }
        // Branch C: Seam-wrapping last token of rotTokens (slice[0] = 1 && slice[L-1] = 1)
        const lastTok = rotTokens[rotTokens.length - 1];
        const innerTokens = rotTokens.slice(0, rotTokens.length - 1);
        const minWrapLen = lastTok.type === 'exact' ? lastTok.length : 2;
        const maxWrapLen = lastTok.type === 'exact' ? lastTok.length : L - 1;

        for (
          let totalWrap = minWrapLen;
          totalWrap <= maxWrapLen && totalWrap < L;
          totalWrap++
        ) {
          for (let pref = 1; pref < totalWrap; pref++) {
            const suff = totalWrap - pref;
            if (pref + 1 + suff + 1 > L + 1) continue;
            let compatible = true;
            for (let i = 0; i < pref; i++) {
              if (slice[i] === 2) compatible = false;
            }
            if (slice[pref] === 1) compatible = false;
            for (let i = L - suff; i < L; i++) {
              if (slice[i] === 2) compatible = false;
            }
            if (slice[L - suff - 1] === 1) compatible = false;
            if (!compatible) continue;

            const midStart = pref + 1;
            const midEnd = L - suff - 2;
            const midLen = Math.max(0, midEnd - midStart + 1);
            const midSlice = slice.slice(midStart, midStart + midLen);
            const midZero = new Uint8Array(midLen);
            const midOne = new Uint8Array(midLen);

            if (
              solveLinearSlice(
                midSlice,
                innerTokens,
                loSum - totalWrap,
                hiSum - totalWrap,
                midZero,
                midOne
              )
            ) {
              anyValid = true;
              for (let i = 0; i < pref; i++) canOne[i] = 1;
              canZero[pref] = 1;
              for (let i = L - suff; i < L; i++) canOne[i] = 1;
              canZero[L - suff - 1] = 1;
              for (let i = 0; i < midLen; i++) {
                if (midZero[i]) canZero[midStart + i] = 1;
                if (midOne[i]) canOne[midStart + i] = 1;
              }
            }
          }
        }
      }
    }

    if (!anyValid) return { contradiction: true, deductions: [] };
  }

  const deductions: { localPos: number; cellIndex: number; state: 1 | 2 }[] = [];
  for (let i = 0; i < L; i++) {
    if (!canZero[i] && !canOne[i]) {
      return { contradiction: true, deductions: [] };
    }
    if (slice[i] === 0) {
      if (canOne[i] && !canZero[i]) {
        deductions.push({ localPos: i, cellIndex: line.cells[i], state: 1 });
      } else if (canZero[i] && !canOne[i]) {
        deductions.push({ localPos: i, cellIndex: line.cells[i], state: 2 });
      }
    }
  }
  return { contradiction: false, deductions };
}
