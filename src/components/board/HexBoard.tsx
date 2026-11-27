import React, { useMemo, useRef, useState } from 'react';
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
  hintFocusLines: Set<string>;
  hintPreviewCells: Map<number, 1 | 2>;
  onApplyCells: (updates: { cell: number; state: CellVal }[]) => void;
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

export const HexBoard: React.FC<HexBoardProps> = ({
  level,
  cells,
  assistProfile,
  telemetry,
  whatIfStack,
  manualStrikes,
  activeTool,
  zoom,
  hintFocusLines,
  hintPreviewCells,
  onApplyCells,
  onToggleClueStrike,
}) => {
  if (level.topology.kind !== 'hex') return null;
  const radius = level.topology.radius;
  const lim = radius - 1;

  const graph = useMemo(() => buildTopologyGraph(level.topology), [level.topology]);
  const [focusIdx, setFocusIdx] = useState<number>(Math.floor(graph.cellCount / 2));

  const dragRef = useRef<{
    active: boolean;
    targetState: CellVal;
    startIdx: number;
    lockedAxis: 'none' | 'r' | 'q' | 's';
    visited: Set<number>;
  } | null>(null);

  const maxBeadCount = useMemo(() => {
    let m = 2;
    level.lines.forEach((l) => {
      m = Math.max(m, tokensToBeadList(l).length);
    });
    return m;
  }, [level.lines]);

  const hexR = Math.round(
    (radius <= 3 ? 29 : radius <= 4 ? 25 : radius <= 5 ? 21 : 18) * zoom
  );
  const beadStep = Math.max(14, Math.round(hexR * 0.62));
  const clueMargin = Math.round(hexR * 1.6 + maxBeadCount * beadStep + 26);

  const gridHalfW = hexR * Math.sqrt(3) * (lim + 0.6);
  const gridHalfH = hexR * 1.5 * lim + hexR;
  const svgW = Math.round((gridHalfW + clueMargin) * 2);
  const svgH = Math.round((gridHalfH + clueMargin) * 2);
  const cx0 = svgW / 2 + 12;
  const cy0 = svgH / 2;

  const hexToPixel = (q: number, r: number) => ({
    x: cx0 + hexR * Math.sqrt(3) * (q + r / 2),
    y: cy0 + hexR * 1.5 * r,
  });

  const polyPoints = (cx: number, cy: number, rad: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      pts.push(
        `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(
          1
        )}`
      );
    }
    return pts.join(' ');
  };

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

  const beginHexStroke = (idx: number, e: React.PointerEvent) => {
    e.preventDefault();
    setFocusIdx(idx);
    const cur = (cells[idx] ?? 0) as CellVal;
    const targetState: CellVal = cur === activeTool ? 0 : activeTool;
    dragRef.current = {
      active: true,
      targetState,
      startIdx: idx,
      lockedAxis: 'none',
      visited: new Set([idx]),
    };
    onApplyCells([{ cell: idx, state: targetState }]);
  };

  const moveHexStroke = (idx: number) => {
    setFocusIdx(idx);
    const st = dragRef.current;
    if (!st || !st.active || st.visited.has(idx)) return;

    const startC = graph.coords[st.startIdx];
    const curC = graph.coords[idx];
    if (st.lockedAxis === 'none') {
      if (curC.r === startC.r) st.lockedAxis = 'r';
      else if (curC.q === startC.q) st.lockedAxis = 'q';
      else if (curC.s === startC.s) st.lockedAxis = 's';
    }
    if (
      (st.lockedAxis === 'r' && curC.r !== startC.r) ||
      (st.lockedAxis === 'q' && curC.q !== startC.q) ||
      (st.lockedAxis === 's' && curC.s !== startC.s)
    ) {
      return;
    }

    st.visited.add(idx);
    onApplyCells([{ cell: idx, state: st.targetState }]);
  };

  const endHexStroke = () => {
    if (dragRef.current) {
      dragRef.current.active = false;
      dragRef.current = null;
    }
  };

  // Exact unit outward ray vectors for the 3 disjoint clue sides:
  // 1. Horizontal (West -> East): outward from leftmost cell is (-1, 0)
  // 2. NE -> SW: outward from top-rightmost cell is (+0.5, -sqrt(3)/2)
  // 3. NW -> SE: outward from bottom-rightmost cell is (+0.5, +sqrt(3)/2)
  const uxNE = 0.5;
  const uyNE = -Math.sqrt(3) / 2;
  const vxNW = 0.5;
  const vyNW = Math.sqrt(3) / 2;

  return (
    <div
      className="flex flex-col items-center gap-2 select-none touch-none"
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' || !dragRef.current?.active) return;
        const hit = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest('[data-hex-idx]');
        if (!hit) return;
        const idx = Number(hit.getAttribute('data-hex-idx'));
        if (!Number.isNaN(idx)) moveHexStroke(idx);
      }}
      onPointerUp={endHexStroke}
      onPointerCancel={endHexStroke}
    >
      {/* Zero-Head-Tilt Horizontal 3-Axis Clue Inspector Bar */}
      <div className="flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-sm text-xs font-mono">
        <span className="px-2 py-0.5 rounded bg-teal-500/15 text-[var(--cage-0)] font-semibold">
          → Horizontal: {activeH ? formatLineClue(activeH) : '—'}
        </span>
        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[var(--cage-1)] font-semibold">
          ↙ Top-Right (NE→SW): {activeNE ? formatLineClue(activeNE) : '—'}
        </span>
        <span className="px-2 py-0.5 rounded bg-violet-500/15 text-[var(--cage-2)] font-semibold">
          ↘ Bottom-Right (NW→SE): {activeNW ? formatLineClue(activeNW) : '—'}
        </span>
      </div>

      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
        {/* 1. Axis H Clues (Left 2 Perimeter Sides, exact colinear vector (-1, 0)) */}
        {Array.from({ length: 2 * lim + 1 }, (_, i) => {
          const r = i - lim;
          const line = linesByAxisCoord.get(`hex_r:${r}`);
          if (!line) return null;
          const minQ = Math.max(-lim, -lim - r);
          const cStart = hexToPixel(minQ, r);
          const beads = tokensToBeadList(line);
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

          const tickX1 = cStart.x - hexR * 0.9;
          const tickX2 = cStart.x - hexR * 1.18;

          return (
            <g key={line.id} opacity={lineAutoSat ? 0.36 : 1}>
              <line
                x1={tickX1}
                y1={cStart.y}
                x2={tickX2}
                y2={cStart.y}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-0)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map((tok, k) => {
                const dist = hexR * 1.44 + (beads.length - 1 - k) * beadStep;
                const bx = cStart.x - dist;
                const by = cStart.y;
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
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
        {Array.from({ length: 2 * lim + 1 }, (_, i) => {
          const s = i - lim;
          const line = linesByAxisCoord.get(`hex_s:${s}`);
          if (!line) return null;
          const minR = Math.max(-lim, -lim - s);
          const startQ = -minR - s;
          const cStart = hexToPixel(startQ, minR);
          const beads = tokensToBeadList(line);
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
                x1={cStart.x + uxNE * (hexR * 0.9)}
                y1={cStart.y + uyNE * (hexR * 0.9)}
                x2={cStart.x + uxNE * (hexR * 1.18)}
                y2={cStart.y + uyNE * (hexR * 1.18)}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-1)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map((tok, k) => {
                const dist = hexR * 1.46 + (beads.length - 1 - k) * beadStep;
                const bx = cStart.x + uxNE * dist;
                const by = cStart.y + uyNE * dist;
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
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
        {Array.from({ length: 2 * lim + 1 }, (_, i) => {
          const q = i - lim;
          const line = linesByAxisCoord.get(`hex_q:${q}`);
          if (!line) return null;
          const maxR = Math.min(lim, lim - q);
          const cEnd = hexToPixel(q, maxR);
          const beads = tokensToBeadList(line);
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
                x1={cEnd.x + vxNW * (hexR * 0.9)}
                y1={cEnd.y + vyNW * (hexR * 0.9)}
                x2={cEnd.x + vxNW * (hexR * 1.18)}
                y2={cEnd.y + vyNW * (hexR * 1.18)}
                stroke={isFocus || isPlay || isHint ? color : 'var(--cage-2)'}
                strokeWidth={isFocus || isPlay || isHint ? 2.2 : 1.3}
                strokeOpacity={isFocus || isPlay || isHint ? 0.95 : 0.45}
                strokeLinecap="round"
              />
              {beads.map((tok, k) => {
                const dist = hexR * 1.46 + k * beadStep;
                const bx = cEnd.x + vxNW * dist;
                const by = cEnd.y + vyNW * dist;
                const isStruck =
                  manualStrikes.has(`${line.id}:${k}`) ||
                  manualStrikes.has(line.id);
                return (
                  <g
                    key={k}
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
        {graph.coords.map((c) => {
          const p = hexToPixel(c.q!, c.r);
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

          return (
            <g
              key={c.index}
              data-hex-idx={c.index}
              className="cursor-pointer"
              onPointerDown={(e) => beginHexStroke(c.index, e)}
              onPointerEnter={() => moveHexStroke(c.index)}
            >
              <polygon
                points={polyPoints(p.x, p.y, hexR - 0.6)}
                fill={
                  val === 1
                    ? isTrial
                      ? 'var(--accent-primary)'
                      : 'var(--ink-primary)'
                    : 'var(--paper-surface)'
                }
                stroke={
                  isCenterFocus
                    ? 'var(--accent-primary)'
                    : 'var(--paper-grid-major)'
                }
                strokeWidth={isCenterFocus ? 2.2 : 1.1}
              />
              {beamColor && val !== 1 && (
                <polygon
                  points={polyPoints(p.x, p.y, hexR - 1.2)}
                  fill={beamColor}
                  fillOpacity={0.16}
                />
              )}
              {val === 2 && (
                <path
                  d={`M${p.x - hexR * 0.28},${p.y - hexR * 0.28} L${
                    p.x + hexR * 0.28
                  },${p.y + hexR * 0.28} M${p.x + hexR * 0.28},${
                    p.y - hexR * 0.28
                  } L${p.x - hexR * 0.28},${p.y + hexR * 0.28}`}
                  stroke={
                    isTrial ? 'var(--accent-primary)' : 'var(--ink-muted)'
                  }
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              )}
              {hintPrev && val === 0 && (
                <g className="pointer-events-none">
                  <polygon
                    points={polyPoints(p.x, p.y, hexR - 5)}
                    fill={hintPrev === 1 ? 'var(--accent-amber)' : 'transparent'}
                    fillOpacity={0.38}
                    stroke="var(--accent-amber)"
                    strokeWidth={2}
                    strokeDasharray="3,2"
                  />
                  {hintPrev === 2 && (
                    <path
                      d={`M${p.x - hexR * 0.28},${p.y - hexR * 0.28} L${
                        p.x + hexR * 0.28
                      },${p.y + hexR * 0.28} M${p.x + hexR * 0.28},${
                        p.y - hexR * 0.28
                      } L${p.x - hexR * 0.28},${p.y + hexR * 0.28}`}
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
