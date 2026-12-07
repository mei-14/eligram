import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  BoardAssistTelemetry,
  CellVal,
  EligramLevel,
  LineConstraint,
  WhatIfLayer,
} from '../../types/eligram';
import { buildTopologyGraph, formatLineClue } from '../../engine/topology';

interface HexBoardProps {
  level: EligramLevel;
  cells: number[];
  assistProfile: AssistProfile;
  telemetry: BoardAssistTelemetry | null;
  whatIfStack: WhatIfLayer[];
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

function tokensToBeadList(line: LineConstraint): string[] {
  if (line.tokens === undefined) {
    return [line.totalSum !== undefined ? `Σ${line.totalSum}` : '?'];
  }
  if (line.tokens.length === 0) {
    return [line.totalSum !== undefined ? `Σ${line.totalSum}` : '0'];
  }
  return line.tokens.map((t) =>
    t.type === 'exact'
      ? String(t.length)
      : t.type === 'mystery_one'
      ? '?'
      : '*'
  );
}

const HexBoardInner: React.FC<HexBoardProps> = ({
  level,
  cells,
  assistProfile,
  telemetry,
  whatIfStack,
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
  if (level.topology.kind !== 'hex') return null;
  const radius = level.topology.radius;
  const lim = radius - 1;

  const graph = useMemo(() => buildTopologyGraph(level.topology), [level.topology]);
  const [focusIdx, setFocusIdx] = useState<number>(Math.floor(graph.cellCount / 2));

  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastPenTimeRef = useRef<number>(-10000);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    originState: CellVal;
    targetState: CellVal;
    startIdx: number;
    lastIdx: number;
    lockedAxis: 'none' | 'r' | 'q' | 's';
    visited: Set<number>;
  } | null>(null);

  useEffect(() => {
    if (cancelDragToken) {
      dragRef.current = null;
    }
  }, [cancelDragToken]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || panMode) return;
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
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
    };
  }, [panMode]);

  const maxBeadCount = useMemo(() => {
    let m = 2;
    level.lines.forEach((l) => {
      m = Math.max(m, tokensToBeadList(l).length);
    });
    return m;
  }, [level.lines]);

  const hexR = radius <= 3 ? 29 : radius <= 4 ? 25 : radius <= 5 ? 22 : 19;
  const beadStep = Math.max(14, Math.round(hexR * 0.62));
  const clueMargin = Math.round(hexR * 1.6 + maxBeadCount * beadStep + 22);

  const gridHalfW = hexR * Math.sqrt(3) * (lim + 0.6);
  const gridHalfH = hexR * 1.5 * lim + hexR;
  const svgW = Math.round((gridHalfW + clueMargin) * 2);
  const svgH = Math.round((gridHalfH + clueMargin) * 2);
  const availH = viewportHeight ? Math.max(100, viewportHeight - 44) : 0;
  const fitScale =
    viewportWidth && availH && viewportWidth > 0
      ? Math.min(1, viewportWidth / svgW, availH / svgH)
      : 1;
  const renderW = Math.max(110, Math.floor(svgW * fitScale * zoom));
  const renderH = Math.max(110, Math.floor(svgH * fitScale * zoom));
  const cx0 = svgW / 2 + 12;
  const cy0 = svgH / 2;

  const linesByAxisCoord = useMemo(() => {
    const map = new Map<string, LineConstraint>();
    level.lines.forEach((l) => map.set(`${l.axis}:${l.coordIndex}`, l));
    return map;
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

  const focusCoord = graph.coords[focusIdx] ?? graph.coords[0];
  const activeH = linesByAxisCoord.get(`hex_r:${focusCoord.r}`);
  const activeNE = linesByAxisCoord.get(`hex_s:${focusCoord.s!}`);
  const activeNW = linesByAxisCoord.get(`hex_q:${focusCoord.q!}`);

  const canStrokeModifyCell = (
    curVal: CellVal,
    originState: CellVal,
    targetState: CellVal
  ): boolean => {
    if (originState === 0) return curVal === 0;
    if (targetState === 0) return curVal === originState;
    return curVal === originState || curVal === 0;
  };

  const endHexStroke = (e?: React.PointerEvent<SVGSVGElement>) => {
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

  // Precompute all trigonometric polygon & clue-bead coordinates once per zoom/topology!
  const { hClueLayouts, neClueLayouts, nwClueLayouts, hexCellGeoms } = useMemo(() => {
    const uxNE = 0.5;
    const uyNE = -Math.sqrt(3) / 2;
    const vxNW = 0.5;
    const vyNW = Math.sqrt(3) / 2;
    const toPx = (q: number, r: number) => ({
      x: cx0 + hexR * Math.sqrt(3) * (q + r / 2),
      y: cy0 + hexR * 1.5 * r,
    });
    const makePoly = (cx: number, cy: number, rad: number) => {
      const pts: string[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        pts.push(
          `${(cx + rad * Math.cos(a)).toFixed(1)},${(
            cy +
            rad * Math.sin(a)
          ).toFixed(1)}`
        );
      }
      return pts.join(' ');
    };

    const hList: {
      line: LineConstraint;
      r: number;
      tickX1: number;
      tickX2: number;
      cy: number;
      beads: { tok: string; k: number; bx: number; by: number }[];
    }[] = [];
    const neList: {
      line: LineConstraint;
      s: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      beads: { tok: string; k: number; bx: number; by: number }[];
    }[] = [];
    const nwList: {
      line: LineConstraint;
      q: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      beads: { tok: string; k: number; bx: number; by: number }[];
    }[] = [];

    for (let i = 0; i < 2 * lim + 1; i++) {
      const idxCoord = i - lim;
      const lineH = linesByAxisCoord.get(`hex_r:${idxCoord}`);
      if (lineH) {
        const minQ = Math.max(-lim, -lim - idxCoord);
        const cStart = toPx(minQ, idxCoord);
        const rawBeads = tokensToBeadList(lineH);
        hList.push({
          line: lineH,
          r: idxCoord,
          tickX1: cStart.x - hexR * 0.9,
          tickX2: cStart.x - hexR * 1.18,
          cy: cStart.y,
          beads: rawBeads.map((tok, k) => ({
            tok,
            k,
            bx: cStart.x - (hexR * 1.44 + (rawBeads.length - 1 - k) * beadStep),
            by: cStart.y,
          })),
        });
      }

      const lineNE = linesByAxisCoord.get(`hex_s:${idxCoord}`);
      if (lineNE) {
        const minR = Math.max(-lim, -lim - idxCoord);
        const startQ = -minR - idxCoord;
        const cStart = toPx(startQ, minR);
        const rawBeads = tokensToBeadList(lineNE);
        neList.push({
          line: lineNE,
          s: idxCoord,
          x1: cStart.x + uxNE * (hexR * 0.9),
          y1: cStart.y + uyNE * (hexR * 0.9),
          x2: cStart.x + uxNE * (hexR * 1.18),
          y2: cStart.y + uyNE * (hexR * 1.18),
          beads: rawBeads.map((tok, k) => {
            const dist = hexR * 1.46 + (rawBeads.length - 1 - k) * beadStep;
            return {
              tok,
              k,
              bx: cStart.x + uxNE * dist,
              by: cStart.y + uyNE * dist,
            };
          }),
        });
      }

      const lineNW = linesByAxisCoord.get(`hex_q:${idxCoord}`);
      if (lineNW) {
        const maxR = Math.min(lim, lim - idxCoord);
        const cEnd = toPx(idxCoord, maxR);
        const rawBeads = tokensToBeadList(lineNW);
        nwList.push({
          line: lineNW,
          q: idxCoord,
          x1: cEnd.x + vxNW * (hexR * 0.9),
          y1: cEnd.y + vyNW * (hexR * 0.9),
          x2: cEnd.x + vxNW * (hexR * 1.18),
          y2: cEnd.y + vyNW * (hexR * 1.18),
          beads: rawBeads.map((tok, k) => {
            const dist = hexR * 1.46 + k * beadStep;
            return {
              tok,
              k,
              bx: cEnd.x + vxNW * dist,
              by: cEnd.y + vyNW * dist,
            };
          }),
        });
      }
    }

    const dCross = hexR * 0.28;
    const cellGeoms = graph.coords.map((c) => {
      const p = toPx(c.q!, c.r);
      return {
        index: c.index,
        cx: p.x,
        cy: p.y,
        r: c.r,
        q: c.q!,
        s: c.s!,
        outerPts: makePoly(p.x, p.y, hexR - 0.6),
        beamPts: makePoly(p.x, p.y, hexR - 1.2),
        hintPts: makePoly(p.x, p.y, hexR - 5),
        crossPath: `M${(p.x - dCross).toFixed(1)},${(p.y - dCross).toFixed(
          1
        )} L${(p.x + dCross).toFixed(1)},${(p.y + dCross).toFixed(1)} M${(
          p.x + dCross
        ).toFixed(1)},${(p.y - dCross).toFixed(1)} L${(p.x - dCross).toFixed(
          1
        )},${(p.y + dCross).toFixed(1)}`,
      };
    });

    return {
      hClueLayouts: hList,
      neClueLayouts: neList,
      nwClueLayouts: nwList,
      hexCellGeoms: cellGeoms,
    };
  }, [lim, linesByAxisCoord, hexR, beadStep, cx0, cy0, graph]);

  const clientToSvgXY = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      svgX: ((clientX - rect.left) / rect.width) * svgW,
      svgY: ((clientY - rect.top) / rect.height) * svgH,
    };
  };

  const findNearestHex = (
    svgX: number,
    svgY: number,
    filterFn?: (c: (typeof hexCellGeoms)[number]) => boolean
  ) => {
    let best: (typeof hexCellGeoms)[number] | null = null;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (const c of hexCellGeoms) {
      if (filterFn && !filterFn(c)) continue;
      const dx = svgX - c.cx;
      const dy = svgY - c.cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = c;
      }
    }
    return best ? { cell: best, distSq: bestD2 } : null;
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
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

    const pt = clientToSvgXY(e.clientX, e.clientY);
    if (!pt) return;
    const nearest = findNearestHex(pt.svgX, pt.svgY);
    if (!nearest || nearest.distSq > (hexR * 1.05) ** 2) return;

    const idx = nearest.cell.index;
    setFocusIdx(idx);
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
      originState,
      targetState,
      startIdx: idx,
      lastIdx: idx,
      lockedAxis: 'none',
      visited: new Set([idx]),
    };
    const keepGoing = onApplyCells([{ cell: idx, state: targetState }]);
    if (keepGoing === false) {
      endHexStroke(e);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panMode) return;
    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = performance.now();
    }
    const st = dragRef.current;
    if (!st || !st.active) {
      const pt = clientToSvgXY(e.clientX, e.clientY);
      if (!pt) return;
      const nearest = findNearestHex(pt.svgX, pt.svgY);
      if (nearest && nearest.distSq <= (hexR * 1.08) ** 2) {
        setFocusIdx(nearest.cell.index);
      }
      return;
    }

    if (st.pointerId !== e.pointerId) return;

    const startC = graph.coords[st.startIdx];
    const nativeEv = e.nativeEvent;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function'
        ? nativeEv.getCoalescedEvents()
        : [];
    const points = coalesced.length > 0 ? coalesced : [nativeEv];
    const updates: { cell: number; state: CellVal }[] = [];

    for (const evPt of points) {
      if (!dragRef.current?.active) break;
      const pt = clientToSvgXY(evPt.clientX, evPt.clientY);
      if (!pt) continue;

      if (st.lockedAxis === 'none') {
        const hit = findNearestHex(pt.svgX, pt.svgY);
        if (!hit || hit.distSq > (hexR * 1.15) ** 2) continue;
        if (hit.cell.index === st.startIdx) continue;
        if (hit.cell.r === startC.r) st.lockedAxis = 'r';
        else if (hit.cell.q === startC.q) st.lockedAxis = 'q';
        else if (hit.cell.s === startC.s) st.lockedAxis = 's';
        else continue;
      }

      const axisKey =
        st.lockedAxis === 'r'
          ? `hex_r:${startC.r}`
          : st.lockedAxis === 'q'
          ? `hex_q:${startC.q!}`
          : `hex_s:${startC.s!}`;
      const axisLine = linesByAxisCoord.get(axisKey);
      if (!axisLine) continue;

      const lineSet = new Set(axisLine.cells);
      const projected = findNearestHex(pt.svgX, pt.svgY, (c) =>
        lineSet.has(c.index)
      );
      if (!projected) continue;

      const targetIdx = projected.cell.index;
      setFocusIdx(targetIdx);

      const posA = axisLine.cells.indexOf(st.lastIdx);
      const posB = axisLine.cells.indexOf(targetIdx);
      if (posA >= 0 && posB >= 0) {
        const step = posB >= posA ? 1 : -1;
        for (let p = posA; p !== posB + step; p += step) {
          const cellIdx = axisLine.cells[p];
          if (!st.visited.has(cellIdx)) {
            st.visited.add(cellIdx);
            if (lockedCells?.has(cellIdx)) continue;
            const curVal = (cells[cellIdx] ?? 0) as CellVal;
            if (canStrokeModifyCell(curVal, st.originState, st.targetState)) {
              updates.push({ cell: cellIdx, state: st.targetState });
            }
          }
        }
      } else if (!st.visited.has(targetIdx)) {
        st.visited.add(targetIdx);
        if (!lockedCells?.has(targetIdx)) {
          const curVal = (cells[targetIdx] ?? 0) as CellVal;
          if (canStrokeModifyCell(curVal, st.originState, st.targetState)) {
            updates.push({ cell: targetIdx, state: st.targetState });
          }
        }
      }
      st.lastIdx = targetIdx;
    }

    if (updates.length > 0) {
      const keepGoing = onApplyCells(updates);
      if (keepGoing === false) {
        endHexStroke(e);
      }
    }
  };

  return (
    <div
      className={`flex flex-col items-center gap-2 select-none max-w-full ${
        panMode ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Fixed-Height Single-Line 3-Axis Clue Inspector Bar (NEVER wraps or shifts Hex grid mid-drag!) */}
      <div className="h-8 max-w-full overflow-x-auto flex items-center gap-1.5 px-2.5 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-sm text-[11px] sm:text-xs font-mono whitespace-nowrap">
        <span className="px-1.5 sm:px-2 py-0.5 rounded bg-teal-500/15 text-[var(--cage-0)] font-semibold shrink-0">
          → <span className="hidden sm:inline">Horiz: </span>
          {activeH ? formatLineClue(activeH) : '—'}
        </span>
        <span className="px-1.5 sm:px-2 py-0.5 rounded bg-amber-500/15 text-[var(--cage-1)] font-semibold shrink-0">
          ↙ <span className="hidden sm:inline">NE→SW: </span>
          {activeNE ? formatLineClue(activeNE) : '—'}
        </span>
        <span className="px-1.5 sm:px-2 py-0.5 rounded bg-violet-500/15 text-[var(--cage-2)] font-semibold shrink-0">
          ↘ <span className="hidden sm:inline">NW→SE: </span>
          {activeNW ? formatLineClue(activeNW) : '—'}
        </span>
      </div>

      <svg
        ref={svgRef}
        width={renderW}
        height={renderH}
        viewBox={`0 0 ${svgW} ${svgH}`}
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
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={endHexStroke}
        onPointerCancel={endHexStroke}
        onLostPointerCapture={endHexStroke}
      >
        {/* 1. Axis H Clues (Left 2 Perimeter Sides, exact colinear vector (-1, 0)) */}
        {hClueLayouts.map(({ line, r, tickX1, tickX2, cy, beads }) => {
          const isFocus = focusCoord.r === r;
          const isHint = hintFocusLines.has(line.id);
          const isPlay = assistProfile === 'cozy' && playableSet.has(line.id);
          const lineAutoSat =
            assistProfile !== 'pure' && satisfiedSet.has(line.id);

          const color = isHint
            ? 'var(--accent-amber)'
            : isPlay
            ? 'var(--accent-glow)'
            : isFocus
            ? 'var(--cage-0)'
            : 'var(--ink-primary)';

          return (
            <g key={line.id} opacity={lineAutoSat ? 0.36 : 1}>
              <line
                x1={tickX1}
                y1={cy}
                x2={tickX2}
                y2={cy}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-0)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map(({ tok, k, bx, by }) => {
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
                    data-clue-hit="1"
                    className="cursor-pointer"
                    opacity={isStruck && !lineAutoSat ? 0.38 : 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleClueStrike(`${line.id}:${k}`);
                    }}
                  >
                    <circle
                      cx={bx}
                      cy={by}
                      r={beadStep * 0.48}
                      fill={isFocus || isPlay || isHint ? color : 'transparent'}
                      fillOpacity={isFocus || isPlay || isHint ? 0.14 : 0}
                    />
                    <text
                      x={bx}
                      y={by}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={12.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={isFocus || isPlay || isHint ? 700 : 600}
                      fill={color}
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

        {/* 2. Axis NE->SW Clues (Top-Right 2 Perimeter Sides, exact colinear vector (+0.5, -sqrt(3)/2)) */}
        {neClueLayouts.map(({ line, s, x1, y1, x2, y2, beads }) => {
          const isFocus = focusCoord.s === s;
          const isHint = hintFocusLines.has(line.id);
          const isPlay = assistProfile === 'cozy' && playableSet.has(line.id);
          const lineAutoSat =
            assistProfile !== 'pure' && satisfiedSet.has(line.id);

          const color = isHint
            ? 'var(--accent-amber)'
            : isPlay
            ? 'var(--accent-glow)'
            : isFocus
            ? 'var(--cage-1)'
            : 'var(--ink-primary)';

          return (
            <g key={line.id} opacity={lineAutoSat ? 0.36 : 1}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-1)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map(({ tok, k, bx, by }) => {
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
                    data-clue-hit="1"
                    className="cursor-pointer"
                    opacity={isStruck && !lineAutoSat ? 0.38 : 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleClueStrike(`${line.id}:${k}`);
                    }}
                  >
                    <circle
                      cx={bx}
                      cy={by}
                      r={beadStep * 0.48}
                      fill={isFocus || isPlay || isHint ? color : 'transparent'}
                      fillOpacity={isFocus || isPlay || isHint ? 0.14 : 0}
                    />
                    <text
                      x={bx}
                      y={by}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={12.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={isFocus || isPlay || isHint ? 700 : 600}
                      fill={color}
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

        {/* 3. Axis NW->SE Clues (Bottom-Right 2 Perimeter Sides, exact colinear vector (+0.5, +sqrt(3)/2)) */}
        {nwClueLayouts.map(({ line, q, x1, y1, x2, y2, beads }) => {
          const isFocus = focusCoord.q === q;
          const isHint = hintFocusLines.has(line.id);
          const isPlay = assistProfile === 'cozy' && playableSet.has(line.id);
          const lineAutoSat =
            assistProfile !== 'pure' && satisfiedSet.has(line.id);

          const color = isHint
            ? 'var(--accent-amber)'
            : isPlay
            ? 'var(--accent-glow)'
            : isFocus
            ? 'var(--cage-2)'
            : 'var(--ink-primary)';

          return (
            <g key={line.id} opacity={lineAutoSat ? 0.36 : 1}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-2)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map(({ tok, k, bx, by }) => {
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
                    data-clue-hit="1"
                    className="cursor-pointer"
                    opacity={isStruck && !lineAutoSat ? 0.38 : 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleClueStrike(`${line.id}:${k}`);
                    }}
                  >
                    <circle
                      cx={bx}
                      cy={by}
                      r={beadStep * 0.48}
                      fill={isFocus || isPlay || isHint ? color : 'transparent'}
                      fillOpacity={isFocus || isPlay || isHint ? 0.14 : 0}
                    />
                    <text
                      x={bx}
                      y={by}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={12.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={isFocus || isPlay || isHint ? 700 : 600}
                      fill={color}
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

        {/* Hex Cells */}
        {hexCellGeoms.map((c) => {
          const val = (cells[c.index] ?? 0) as CellVal;
          const sameR = focusCoord.r === c.r;
          const sameS = focusCoord.s === c.s;
          const sameQ = focusCoord.q === c.q;
          const isCenterFocus = focusCoord.index === c.index;
          const isTrial = trialDiffSet.has(c.index);

          let beamColor: string | null = null;
          if (sameR) beamColor = 'var(--cage-0)';
          else if (sameS) beamColor = 'var(--cage-1)';
          else if (sameQ) beamColor = 'var(--cage-2)';

          const hintPrev = hintPreviewCells.get(c.index);
          const isLocked = !!lockedCells?.has(c.index);

          return (
            <g
              key={c.index}
              data-hex-idx={c.index}
              className={isLocked ? 'cursor-default' : 'cursor-pointer'}
            >
              <polygon
                points={c.outerPts}
                fill={
                  val === 1
                    ? isTrial
                      ? 'var(--accent-primary)'
                      : 'var(--ink-primary)'
                    : val === 2 && isLocked
                    ? 'var(--accent-warm)'
                    : 'var(--paper-surface)'
                }
                fillOpacity={val === 2 && isLocked ? 0.08 : 1}
                stroke={
                  isCenterFocus
                    ? 'var(--accent-primary)'
                    : 'var(--paper-grid-major)'
                }
                strokeWidth={isCenterFocus ? 2.2 : 1.1}
              />
              {beamColor && val !== 1 && (
                <polygon
                  points={c.beamPts}
                  fill={beamColor}
                  fillOpacity={0.16}
                  pointerEvents="none"
                />
              )}
              {val === 2 && (
                <path
                  d={c.crossPath}
                  fill="none"
                  pointerEvents="none"
                  stroke={
                    isLocked
                      ? 'var(--accent-warm)'
                      : isTrial
                      ? 'var(--accent-primary)'
                      : 'var(--ink-muted)'
                  }
                  strokeWidth={isLocked ? 2.4 : 2}
                  strokeLinecap="round"
                />
              )}
              {hintPrev && val === 0 && (
                <g className="pointer-events-none">
                  <polygon
                    points={c.hintPts}
                    fill={hintPrev === 1 ? 'var(--accent-amber)' : 'transparent'}
                    fillOpacity={0.38}
                    stroke="var(--accent-amber)"
                    strokeWidth={2}
                    strokeDasharray="3,2"
                  />
                  {hintPrev === 2 && (
                    <path
                      d={c.crossPath}
                      stroke="var(--accent-amber)"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                  )}
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const HexBoard = React.memo(HexBoardInner);
