import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  BoardAssistTelemetry,
  CellVal,
  EligramLevel,
  LineConstraint,
  WhatIfLayer,
} from '../../types/eligram';

interface DualGridBoardProps {
  level: EligramLevel;
  cells: number[];
  assistProfile: AssistProfile;
  telemetry: BoardAssistTelemetry | null;
  whatIfStack?: WhatIfLayer[];
  manualStrikes: Set<string>;
  activeTool: 1 | 2;
  zoom: number;
  panMode?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  hintFocusLines: Set<string>;
  hintPreviewCells: Map<number, 1 | 2>;
  lockedCells?: ReadonlySet<number>;
  cancelDragToken?: number;
  onApplyCells: (updates: { cell: number; state: CellVal }[]) => boolean | void;
  onToggleClueStrike: (lineId: string) => void;
}

const DualGridBoardInner: React.FC<DualGridBoardProps> = ({
  level,
  cells,
  assistProfile,
  telemetry,
  whatIfStack = [],
  manualStrikes,
  activeTool,
  zoom,
  panMode = false,
  viewportWidth,
  viewportHeight,
  hintFocusLines,
  hintPreviewCells,
  lockedCells,
  cancelDragToken,
  onApplyCells,
  onToggleClueStrike,
}) => {
  if (level.topology.kind !== 'dual') return null;
  const { width: W, height: H, linkMode } = level.topology;
  const hasExclusiveRule =
    linkMode === 'exclusive' ||
    !!(
      level.rules.mutuallyExclusivePairs &&
      level.rules.mutuallyExclusivePairs.length > 0
    );
  const N = W * H;

  const [hoverRC, setHoverRC] = useState<{ r: number; c: number } | null>(null);

  const svgARef = useRef<SVGSVGElement | null>(null);
  const svgBRef = useRef<SVGSVGElement | null>(null);
  const lastPenTimeRef = useRef<number>(-10000);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    grid: 'A' | 'B';
    originState: CellVal;
    targetState: CellVal;
    startR: number;
    startC: number;
    lastR: number;
    lastC: number;
    lockedAxis: 'none' | 'row' | 'col';
    visited: Set<number>;
  } | null>(null);

  useEffect(() => {
    if (cancelDragToken) {
      dragRef.current = null;
    }
  }, [cancelDragToken]);

  useEffect(() => {
    if (panMode) return;
    const els = [svgARef.current, svgBRef.current].filter(
      (x): x is SVGSVGElement => x !== null
    );
    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) {
        dragRef.current = null;
        return;
      }
      const target = ev.target as Element | null;
      if (target?.closest('[data-clue-hit]')) return;
      const t0 = ev.touches[0] as (Touch & { touchType?: string }) | undefined;
      if (t0?.touchType === 'stylus' && ev.cancelable) {
        ev.preventDefault();
      }
    };
    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) {
        dragRef.current = null;
        return;
      }
      if (dragRef.current?.active && ev.cancelable) {
        ev.preventDefault();
      }
    };
    els.forEach((el) => {
      el.addEventListener('touchstart', onTouchStart, { passive: false });
      el.addEventListener('touchmove', onTouchMove, { passive: false });
    });
    return () => {
      els.forEach((el) => {
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
      });
    };
  }, [panMode]);

  const S = Math.max(W, H) <= 8 ? 34 : 28;

  const lineMap = useMemo(() => {
    const m = new Map<string, LineConstraint>();
    level.lines.forEach((l) => m.set(`${l.axis}:${l.coordIndex}`, l));
    return m;
  }, [level.lines]);

  const playableSet = useMemo(
    () => new Set(telemetry?.playableLineIds ?? []),
    [telemetry]
  );
  const satisfiedSet = useMemo(
    () => new Set(telemetry?.satisfiedLineIds ?? []),
    [telemetry]
  );

  const trialDiffSet = useMemo(() => {
    const s = new Set<number>();
    if (whatIfStack.length > 0) {
      const snap = whatIfStack[0].snapshotCells;
      for (let i = 0; i < cells.length; i++) {
        if (snap[i] !== cells[i] && cells[i] !== 0) s.add(i);
      }
    }
    return s;
  }, [whatIfStack, cells]);

  const canStrokeModifyCell = (
    curVal: CellVal,
    originState: CellVal,
    targetState: CellVal
  ): boolean => {
    if (originState === 0) return curVal === 0;
    if (targetState === 0) return curVal === originState;
    return curVal === originState || curVal === 0;
  };

  const endDrag = (e?: React.PointerEvent<SVGSVGElement>) => {
    const st = dragRef.current;
    if (!st) return;
    if (e && st.pointerId !== e.pointerId) return;
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    dragRef.current = null;
  };

  const sharedTopGutter = useMemo(() => {
    let maxColItems = 2;
    level.lines.forEach((l) => {
      if (l.axis === 'dual_col_a' || l.axis === 'dual_col_b') {
        maxColItems = Math.max(
          maxColItems,
          l.tokens ? Math.max(1, l.tokens.length) : 1
        );
      }
    });
    return Math.max(72, maxColItems * 14 + 28);
  }, [level.lines]);

  const hasSharedRowSpine = useMemo(
    () => level.lines.some((l) => l.axis === 'dual_shared_row'),
    [level.lines]
  );

  const subGridLayouts = useMemo(() => {
    const buildFor = (grid: 'A' | 'B', embedSharedRowInGutter: boolean) => {
      const rowAxis = grid === 'A' ? 'dual_row_a' : 'dual_row_b';
      const colAxis = grid === 'A' ? 'dual_col_a' : 'dual_col_b';
      const hasOwnRowClues = level.lines.some((l) => l.axis === rowAxis);
      let maxRowWidthPx = 36;
      level.lines.forEach((l) => {
        if (l.axis === rowAxis) {
          const items =
            l.tokens && l.tokens.length > 0
              ? l.tokens.map((t) =>
                  t.type === 'exact'
                    ? String(t.length)
                    : t.type === 'mystery_one'
                    ? '?'
                    : '*'
                )
              : ['0'];
          let w = 0;
          items.forEach((tok) => {
            w += Math.max(15, tok.length * 8 + 6) + 3;
          });
          maxRowWidthPx = Math.max(maxRowWidthPx, w);
        }
      });

      const leftGutter = hasOwnRowClues
        ? Math.max(82, maxRowWidthPx + 32)
        : embedSharedRowInGutter && hasSharedRowSpine
        ? 46
        : 16;
      const topGutter = sharedTopGutter;
      const gw = leftGutter + W * S + 10;
      const gh = topGutter + H * S + 10;

      const rowLayouts: {
        r: number;
        line: LineConstraint;
        slots: { tok: string; ti: number; x: number; w: number }[];
      }[] = [];
      if (hasOwnRowClues) {
        for (let r = 0; r < H; r++) {
          const line = lineMap.get(`${rowAxis}:${r}`);
          if (!line) continue;
          const items =
            line.tokens && line.tokens.length > 0
              ? line.tokens.map((t) =>
                  t.type === 'exact'
                    ? String(t.length)
                    : t.type === 'mystery_one'
                    ? '?'
                    : '*'
                )
              : ['0'];
          const slots: { tok: string; ti: number; x: number; w: number }[] = [];
          let cursorRight = leftGutter - 8;
          for (let ti = items.length - 1; ti >= 0; ti--) {
            const tok = items[ti];
            const w = Math.max(15, tok.length * 8 + 6);
            slots.unshift({ tok, ti, x: cursorRight - w, w });
            cursorRight -= w + 3;
          }
          rowLayouts.push({ r, line, slots });
        }
      } else if (embedSharedRowInGutter && hasSharedRowSpine) {
        for (let r = 0; r < H; r++) {
          const shared = lineMap.get(`dual_shared_row:${r}`);
          if (!shared) continue;
          const tok = `Σ${shared.totalSum ?? 0}`;
          const w = Math.max(24, tok.length * 7 + 8);
          rowLayouts.push({
            r,
            line: shared,
            slots: [{ tok, ti: 0, x: leftGutter - 6 - w, w }],
          });
        }
      }

      const colLayouts: { c: number; line: LineConstraint; items: string[] }[] = [];
      for (let c = 0; c < W; c++) {
        const line = lineMap.get(`${colAxis}:${c}`);
        if (!line) continue;
        const items =
          line.tokens && line.tokens.length > 0
            ? line.tokens.map((t) =>
                t.type === 'exact'
                  ? String(t.length)
                  : t.type === 'mystery_one'
                  ? '?'
                  : '*'
              )
            : ['0'];
        colLayouts.push({ c, line, items });
      }

      return { leftGutter, topGutter, gw, gh, rowLayouts, colLayouts };
    };
    return {
      side: { A: buildFor('A', false), B: buildFor('B', false) },
      stacked: { A: buildFor('A', true), B: buildFor('B', true) },
    };
  }, [level.lines, lineMap, W, H, S, sharedTopGutter, hasSharedRowSpine]);

  // Automatically choose Side-by-Side vs Vertical-Stacked layout so BOTH grids 100% fit on screen at zoom=1!
  const { isStackedLayout, fitScale } = useMemo(() => {
    if (!viewportWidth || !viewportHeight || viewportWidth <= 0 || viewportHeight <= 0) {
      return { isStackedLayout: false, fitScale: 1 };
    }
    const sideA = subGridLayouts.side.A;
    const sideB = subGridLayouts.side.B;
    const spineWidthPx = hasSharedRowSpine ? 46 : 0;
    const sideHorizChrome = 12 + (hasSharedRowSpine ? spineWidthPx + 12 : 0) + 4;
    const sideVertChrome = 28 + 8 + 22 + 6; // rule pill + gap + grid label + safety
    const availSideW = Math.max(100, viewportWidth - sideHorizChrome);
    const availSideH = Math.max(90, viewportHeight - sideVertChrome);
    const scaleSide = Math.min(
      1,
      availSideW / (sideA.gw + sideB.gw),
      availSideH / Math.max(sideA.gh, sideB.gh)
    );

    const stackA = subGridLayouts.stacked.A;
    const stackB = subGridLayouts.stacked.B;
    const stackVertChrome = 28 + 8 + 22 + 8 + 22 + 8; // rule pill + 2 grid labels + gaps + safety
    const availStackW = Math.max(100, viewportWidth - 6);
    const availStackH = Math.max(90, viewportHeight - stackVertChrome);
    const scaleStack = Math.min(
      1,
      availStackW / Math.max(stackA.gw, stackB.gw),
      availStackH / (stackA.gh + stackB.gh)
    );

    const preferStacked = scaleStack > scaleSide * 1.06;
    return {
      isStackedLayout: preferStacked,
      fitScale: preferStacked ? scaleStack : scaleSide,
    };
  }, [viewportWidth, viewportHeight, subGridLayouts, hasSharedRowSpine]);

  const effectiveScale = fitScale * zoom;

  const renderSingleSubGrid = (grid: 'A' | 'B') => {
    const offset = grid === 'A' ? 0 : N;
    const partnerOffset = grid === 'A' ? N : 0;
    const activeSet = isStackedLayout
      ? subGridLayouts.stacked
      : subGridLayouts.side;
    const { leftGutter, topGutter, gw, gh, rowLayouts, colLayouts } =
      activeSet[grid];
    const renderGW = Math.max(80, Math.floor(gw * effectiveScale));
    const renderGH = Math.max(80, Math.floor(gh * effectiveScale));
    const svgRef = grid === 'A' ? svgARef : svgBRef;

    const clientToSubGridRC = (clientX: number, clientY: number) => {
      const svgEl = svgRef.current;
      if (!svgEl) return null;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const svgX = ((clientX - rect.left) / rect.width) * gw;
      const svgY = ((clientY - rect.top) / rect.height) * gh;
      const rawC = Math.floor((svgX - leftGutter) / S);
      const rawR = Math.floor((svgY - topGutter) / S);
      const inBounds = rawR >= 0 && rawR < H && rawC >= 0 && rawC < W;
      return { rawR, rawC, inBounds };
    };

    const handleSubPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
      if (panMode) return;
      if (e.pointerType === 'pen') {
        lastPenTimeRef.current = performance.now();
      }
      if (dragRef.current?.active) return;
      if (e.pointerType === 'touch') {
        if (performance.now() - lastPenTimeRef.current < 500) return;
      }
      const targetEl = e.target as Element | null;
      if (targetEl?.closest('[data-clue-hit]')) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;

      const hit = clientToSubGridRC(e.clientX, e.clientY);
      if (!hit || !hit.inBounds) return;

      const { rawR: r, rawC: c } = hit;
      const idx = offset + r * W + c;
      setHoverRC({ r, c });
      if (lockedCells?.has(idx)) {
        e.preventDefault();
        return;
      }

      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      const originState = (cells[idx] ?? 0) as CellVal;
      const effectiveTool: 1 | 2 =
        e.pointerType === 'mouse' && e.button === 2 ? 2 : activeTool;
      const targetState: CellVal =
        originState === effectiveTool ? 0 : effectiveTool;
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        grid,
        originState,
        targetState,
        startR: r,
        startC: c,
        lastR: r,
        lastC: c,
        lockedAxis: 'none',
        visited: new Set([idx]),
      };
      const keepGoing = onApplyCells([{ cell: idx, state: targetState }]);
      if (keepGoing === false) {
        endDrag(e);
      }
    };

    const handleSubPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
      if (panMode) return;
      if (e.pointerType === 'pen') {
        lastPenTimeRef.current = performance.now();
      }
      const st = dragRef.current;
      if (!st || !st.active) {
        const hoverHit = clientToSubGridRC(e.clientX, e.clientY);
        if (hoverHit && hoverHit.inBounds) {
          setHoverRC((prev) =>
            prev && prev.r === hoverHit.rawR && prev.c === hoverHit.rawC
              ? prev
              : { r: hoverHit.rawR, c: hoverHit.rawC }
          );
        } else {
          setHoverRC(null);
        }
        return;
      }

      if (st.pointerId !== e.pointerId || st.grid !== grid) return;

      const nativeEv = e.nativeEvent;
      const coalesced =
        typeof nativeEv.getCoalescedEvents === 'function'
          ? nativeEv.getCoalescedEvents()
          : [];
      const points = coalesced.length > 0 ? coalesced : [nativeEv];
      const updates: { cell: number; state: CellVal }[] = [];

      for (const pt of points) {
        if (!dragRef.current?.active) break;
        const hit = clientToSubGridRC(pt.clientX, pt.clientY);
        if (!hit) continue;
        if (st.lockedAxis === 'none' && !hit.inBounds) continue;

        const clampedR = Math.max(0, Math.min(H - 1, hit.rawR));
        const clampedC = Math.max(0, Math.min(W - 1, hit.rawC));
        let effR = clampedR;
        let effC = clampedC;
        if (!e.shiftKey) {
          if (
            st.lockedAxis === 'none' &&
            (clampedR !== st.startR || clampedC !== st.startC)
          ) {
            st.lockedAxis =
              Math.abs(clampedC - st.startC) >= Math.abs(clampedR - st.startR)
                ? 'row'
                : 'col';
          }
          if (st.lockedAxis === 'row') effR = st.startR;
          if (st.lockedAxis === 'col') effC = st.startC;
        }

        setHoverRC((prev) =>
          prev && prev.r === effR && prev.c === effC
            ? prev
            : { r: effR, c: effC }
        );

        const dR = effR - st.lastR;
        const dC = effC - st.lastC;
        const steps = Math.max(1, Math.abs(dR), Math.abs(dC));
        for (let s = 1; s <= steps; s++) {
          const ir = Math.round(st.lastR + (dR * s) / steps);
          const ic = Math.round(st.lastC + (dC * s) / steps);
          const idx = offset + ir * W + ic;
          if (!st.visited.has(idx)) {
            st.visited.add(idx);
            if (lockedCells?.has(idx)) continue;
            const curVal = (cells[idx] ?? 0) as CellVal;
            if (canStrokeModifyCell(curVal, st.originState, st.targetState)) {
              updates.push({ cell: idx, state: st.targetState });
            }
          }
        }
        st.lastR = effR;
        st.lastC = effC;
      }

      if (updates.length > 0) {
        const keepGoing = onApplyCells(updates);
        if (keepGoing === false) {
          endDrag(e);
        }
      }
    };

    return (
      <div className="flex flex-col items-center">
        <div className="h-5 mb-0.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap">
          <span
            className={`px-2 py-0.5 rounded-full ${
              grid === 'A'
                ? 'bg-teal-500/15 text-[var(--cage-0)]'
                : 'bg-amber-500/15 text-[var(--cage-1)]'
            }`}
          >
            Grid {grid} {grid === 'A' ? '(Sun / Fore)' : '(Moon / Rear)'}
          </span>
        </div>
        <svg
          ref={svgRef}
          width={renderGW}
          height={renderGH}
          viewBox={`0 0 ${gw} ${gh}`}
          className="block select-none"
          style={{
            touchAction: panMode ? 'pan-x pan-y' : 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
          }}
          onContextMenu={(e) => {
            if (!panMode) e.preventDefault();
          }}
          onPointerDown={handleSubPointerDown}
          onPointerMove={handleSubPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current?.active) {
              setHoverRC(null);
            }
          }}
        >
          {/* Row clues if present (each token individually clickable!) */}
          {rowLayouts.map(({ r, line, slots }) => {
            const y = topGutter + r * S;
            const isPlay =
              assistProfile === 'cozy' && playableSet.has(line.id);
            const isHint = hintFocusLines.has(line.id);
            const lineAutoSat =
              assistProfile !== 'pure' && satisfiedSet.has(line.id);

            return (
              <g key={line.id}>
                <rect
                  x={4}
                  y={y + 1}
                  width={leftGutter - 8}
                  height={S - 2}
                  rx={5}
                  fill={
                    isHint
                      ? 'var(--accent-amber)'
                      : isPlay
                      ? 'var(--accent-glow)'
                      : hoverRC?.r === r
                      ? 'var(--accent-primary)'
                      : 'transparent'
                  }
                  fillOpacity={isHint ? 0.22 : isPlay ? 0.15 : hoverRC?.r === r ? 0.1 : 0}
                />
                {isPlay && (
                  <circle
                    cx={11}
                    cy={y + S / 2}
                    r={2.8}
                    fill="var(--accent-glow)"
                  />
                )}
                {slots.map(({ tok, ti, x: sx, w: sw }) => {
                  const isStruck =
                    manualStrikes.has(`${line.id}:${ti}`) ||
                    manualStrikes.has(line.id);
                  const dimmed = lineAutoSat || isStruck;
                  return (
                    <g
                      key={ti}
                      data-clue-hit="1"
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (panMode) return;
                        e.stopPropagation();
                        onToggleClueStrike(`${line.id}:${ti}`);
                      }}
                    >
                      <rect
                        x={sx}
                        y={y + 1}
                        width={sw}
                        height={S - 2}
                        fill="transparent"
                      />
                      <text
                        x={sx + sw / 2}
                        y={y + S / 2}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={12}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                        fontWeight={isPlay || hoverRC?.r === r || isHint ? 700 : 500}
                        fill={
                          isHint
                            ? 'var(--accent-amber)'
                            : isPlay
                            ? 'var(--accent-glow)'
                            : 'var(--ink-primary)'
                        }
                        opacity={dimmed ? 0.38 : 1}
                        textDecoration={isStruck ? 'line-through' : 'none'}
                      >
                        {tok}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Column clues (each token individually clickable!) */}
          {colLayouts.map(({ c, line, items }) => {
            const x = leftGutter + c * S;
            const isPlay = assistProfile === 'cozy' && playableSet.has(line.id);
            const isHint = hintFocusLines.has(line.id);
            const lineAutoSat =
              assistProfile !== 'pure' && satisfiedSet.has(line.id);
            return (
              <g key={line.id}>
                <rect
                  x={x + 1}
                  y={4}
                  width={S - 2}
                  height={topGutter - 8}
                  rx={5}
                  fill={
                    isHint
                      ? 'var(--accent-amber)'
                      : isPlay
                      ? 'var(--accent-glow)'
                      : hoverRC?.c === c
                      ? 'var(--accent-primary)'
                      : 'transparent'
                  }
                  fillOpacity={isHint ? 0.22 : isPlay ? 0.15 : hoverRC?.c === c ? 0.1 : 0}
                />
                {isPlay && (
                  <circle
                    cx={x + S / 2}
                    cy={11}
                    r={2.8}
                    fill="var(--accent-glow)"
                  />
                )}
                {items.map((tok, ti) => {
                  const ty = topGutter - 8 - (items.length - 0.5 - ti) * 14;
                  const isStruck =
                    manualStrikes.has(`${line.id}:${ti}`) ||
                    manualStrikes.has(line.id);
                  const dimmed = lineAutoSat || isStruck;
                  return (
                    <g
                      key={ti}
                      data-clue-hit="1"
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (panMode) return;
                        e.stopPropagation();
                        onToggleClueStrike(`${line.id}:${ti}`);
                      }}
                    >
                      <rect
                        x={x + 1}
                        y={ty - 7}
                        width={S - 2}
                        height={14}
                        fill="transparent"
                      />
                      <text
                        x={x + S / 2}
                        y={ty}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={12}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                        fontWeight={isPlay || hoverRC?.c === c || isHint ? 700 : 500}
                        fill={
                          isHint
                            ? 'var(--accent-amber)'
                            : isPlay
                            ? 'var(--accent-glow)'
                            : 'var(--ink-primary)'
                        }
                        opacity={dimmed ? 0.38 : 1}
                        textDecoration={isStruck ? 'line-through' : 'none'}
                      >
                        {tok}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Cells */}
          {Array.from({ length: H }, (_, r) =>
            Array.from({ length: W }, (__, c) => {
              const idx = offset + r * W + c;
              const pIdx = partnerOffset + r * W + c;
              const val = (cells[idx] ?? 0) as CellVal;
              const pVal = (cells[pIdx] ?? 0) as CellVal;
              const x = leftGutter + c * S;
              const y = topGutter + r * S;
              const isMirrorHover = hoverRC?.r === r && hoverRC?.c === c;
              const inCross = hoverRC?.r === r || hoverRC?.c === c;
              const hintPrev = hintPreviewCells.get(idx);
              const isLocked = !!lockedCells?.has(idx);
              const isTrial = trialDiffSet.has(idx);

              return (
                <g
                  key={`${r}_${c}`}
                  data-dual-grid={grid}
                  data-dual-r={r}
                  data-dual-c={c}
                  className={isLocked ? 'cursor-default' : 'cursor-pointer'}
                >
                  <rect
                    x={x}
                    y={y}
                    width={S}
                    height={S}
                    fill={
                      val === 1
                        ? grid === 'A'
                          ? 'var(--ink-primary)'
                          : 'var(--accent-primary)'
                        : val === 2 && isLocked
                        ? 'var(--accent-warm)'
                        : inCross
                        ? 'var(--paper-elevated)'
                        : 'var(--paper-surface)'
                    }
                    fillOpacity={val === 2 && isLocked ? 0.08 : 1}
                    stroke={
                      isMirrorHover
                        ? 'var(--accent-primary)'
                        : 'var(--paper-grid-minor)'
                    }
                    strokeWidth={isMirrorHover ? 1.8 : 1}
                  />

                  {val === 2 && (
                    <g className="pointer-events-none">
                      <path
                        d={`M${x + S * 0.28},${y + S * 0.28} L${
                          x + S * 0.72
                        },${y + S * 0.72} M${x + S * 0.72},${
                          y + S * 0.28
                        } L${x + S * 0.28},${y + S * 0.72}`}
                        fill="none"
                        stroke={
                          isLocked
                            ? 'var(--accent-warm)'
                            : isTrial
                            ? 'var(--accent-primary)'
                            : hasExclusiveRule && pVal === 1
                            ? 'var(--accent-amber)'
                            : 'var(--ink-muted)'
                        }
                        strokeWidth={isLocked ? 2.3 : 1.9}
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {isTrial && (
                    <polygon
                      points={`${x + S - 8},${y + 1} ${x + S - 1},${y + 1} ${
                        x + S - 1
                      },${y + 8}`}
                      fill="var(--accent-amber)"
                      pointerEvents="none"
                    />
                  )}

                  {hintPrev && val === 0 && (
                    <g className="pointer-events-none">
                      <rect
                        x={x + 4}
                        y={y + 4}
                        width={S - 8}
                        height={S - 8}
                        rx={3}
                        fill={hintPrev === 1 ? 'var(--accent-amber)' : 'transparent'}
                        fillOpacity={0.38}
                        stroke="var(--accent-amber)"
                        strokeWidth={2}
                        strokeDasharray="3,2"
                      />
                      {hintPrev === 2 && (
                        <path
                          d={`M${x + S * 0.3},${y + S * 0.3} L${x + S * 0.7},${
                            y + S * 0.7
                          } M${x + S * 0.7},${y + S * 0.3} L${x + S * 0.3},${
                            y + S * 0.7
                          }`}
                          stroke="var(--accent-amber)"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                        />
                      )}
                    </g>
                  )}
                </g>
              );
            })
          )}

          <rect
            x={leftGutter}
            y={topGutter}
            width={W * S}
            height={H * S}
            fill="none"
            stroke="var(--ink-primary)"
            strokeWidth={2}
            rx={2}
            className="pointer-events-none"
          />
        </svg>
      </div>
    );
  };

  const scaledRowH = S * effectiveScale;
  const scaledSpineTop =
    22 + Math.max(0, Math.round(sharedTopGutter * effectiveScale) - 18);

  return (
    <div
      className={`flex flex-col items-center gap-2 select-none max-w-full ${
        panMode ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Fixed-Height Single-Line Dual-Grid Rule Pill */}
      <div className="h-7 px-3 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-sm text-[11px] sm:text-xs text-[var(--ink-muted)] font-mono inline-flex items-center whitespace-nowrap max-w-full overflow-hidden">
        <span className="truncate">
          {hasExclusiveRule
            ? '■ in one → auto × in other (can be × in both!)'
            : 'Rule: Shared A+B Row Sums (Σ)'}
        </span>
      </div>

      <div
        className={
          isStackedLayout
            ? 'flex flex-col items-center gap-2'
            : 'flex flex-row flex-nowrap items-start justify-center gap-3'
        }
      >
        {renderSingleSubGrid('A')}

        {/* Central Shared Row Sum Spine (Side-by-Side layout; Stacked embeds Σ inside SVG left gutter!) */}
        {hasSharedRowSpine && !isStackedLayout && (
          <div
            className="flex flex-col items-center shrink-0"
            style={{ paddingTop: scaledSpineTop }}
          >
            <span className="h-[18px] flex items-center text-[10px] sm:text-[11px] font-mono font-bold text-[var(--accent-primary)]">
              A+B
            </span>
            {Array.from({ length: H }, (_, r) => {
              const shared = lineMap.get(`dual_shared_row:${r}`);
              if (!shared) return null;
              let curSum = 0;
              for (const idx of shared.cells) {
                if (cells[idx] === 1) curSum++;
              }
              const ok = curSum === shared.totalSum;
              const isPlay =
                assistProfile === 'cozy' && playableSet.has(shared.id);
              return (
                <div
                  key={shared.id}
                  style={{ height: scaledRowH }}
                  className={`flex items-center justify-center px-1.5 font-mono text-[10px] sm:text-xs font-bold rounded ${
                    isPlay
                      ? 'text-[var(--accent-glow)] bg-sky-500/15'
                      : ok
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--ink-primary)]'
                  }`}
                >
                  Σ{shared.totalSum}
                </div>
              );
            })}
          </div>
        )}

        {renderSingleSubGrid('B')}
      </div>
    </div>
  );
};

export const DualGridBoard = React.memo(DualGridBoardInner);
