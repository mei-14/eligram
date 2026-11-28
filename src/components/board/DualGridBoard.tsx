import React, { useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  BoardAssistTelemetry,
  CellVal,
  EligramLevel,
  LineConstraint,
} from '../../types/eligram';
import { Layers, Columns2, ArrowLeftRight } from 'lucide-react';

interface DualGridBoardProps {
  level: EligramLevel;
  cells: number[];
  assistProfile: AssistProfile;
  telemetry: BoardAssistTelemetry | null;
  manualStrikes: Set<string>;
  activeTool: 1 | 2;
  zoom: number;
  panMode?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  hintFocusLines: Set<string>;
  hintPreviewCells: Map<number, 1 | 2>;
  onApplyCells: (updates: { cell: number; state: CellVal }[]) => void;
  onToggleClueStrike: (lineId: string) => void;
}

const DualGridBoardInner: React.FC<DualGridBoardProps> = ({
  level,
  cells,
  assistProfile,
  telemetry,
  manualStrikes,
  activeTool,
  zoom,
  panMode = false,
  viewportWidth,
  viewportHeight,
  hintFocusLines,
  hintPreviewCells,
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

  const [onionMode, setOnionMode] = useState(false);
  const [activeGrid, setActiveGrid] = useState<'A' | 'B'>('A');
  const [hoverRC, setHoverRC] = useState<{ r: number; c: number } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    grid: 'A' | 'B';
    targetState: CellVal;
    startR: number;
    startC: number;
    lockedAxis: 'none' | 'row' | 'col';
    visited: Set<number>;
  } | null>(null);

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

  const startDrag = (
    grid: 'A' | 'B',
    r: number,
    c: number,
    e: React.PointerEvent
  ) => {
    if (panMode) return;
    e.preventDefault();
    const idx = (grid === 'A' ? 0 : N) + r * W + c;
    const cur = (cells[idx] ?? 0) as CellVal;
    const targetState: CellVal = cur === activeTool ? 0 : activeTool;
    dragRef.current = {
      active: true,
      grid,
      targetState,
      startR: r,
      startC: c,
      lockedAxis: 'none',
      visited: new Set([idx]),
    };
    onApplyCells([{ cell: idx, state: targetState }]);
  };

  const moveDrag = (grid: 'A' | 'B', r: number, c: number) => {
    if (panMode) return;
    setHoverRC((prev) => (prev && prev.r === r && prev.c === c ? prev : { r, c }));
    const st = dragRef.current;
    if (!st || !st.active || st.grid !== grid) return;
    let er = r,
      ec = c;
    if (st.lockedAxis === 'none' && (r !== st.startR || c !== st.startC)) {
      st.lockedAxis =
        Math.abs(c - st.startC) >= Math.abs(r - st.startR) ? 'row' : 'col';
    }
    if (st.lockedAxis === 'row') er = st.startR;
    if (st.lockedAxis === 'col') ec = st.startC;

    const idx = (grid === 'A' ? 0 : N) + er * W + ec;
    if (!st.visited.has(idx)) {
      st.visited.add(idx);
      onApplyCells([{ cell: idx, state: st.targetState }]);
    }
  };

  const endDrag = () => {
    if (dragRef.current) {
      dragRef.current.active = false;
      dragRef.current = null;
    }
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
    const buildFor = (grid: 'A' | 'B') => {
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

      const leftGutter = hasOwnRowClues ? Math.max(82, maxRowWidthPx + 32) : 16;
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
    return { A: buildFor('A'), B: buildFor('B') };
  }, [level.lines, lineMap, W, H, S, sharedTopGutter]);

  const renderSingleSubGrid = (
    grid: 'A' | 'B',
    showGhostPartner: boolean
  ) => {
    const offset = grid === 'A' ? 0 : N;
    const partnerOffset = grid === 'A' ? N : 0;
    const { leftGutter, topGutter, gw, gh, rowLayouts, colLayouts } =
      subGridLayouts[grid];
    const availW = viewportWidth
      ? Math.max(140, !onionMode && viewportWidth >= 640 ? (viewportWidth - 64) / 2 : viewportWidth - 16)
      : 0;
    const availH = viewportHeight ? Math.max(140, viewportHeight - 64) : 0;
    const fitScale =
      availW > 0 && availH > 0
        ? Math.min(1, availW / gw, availH / gh)
        : 1;
    const renderGW = Math.max(120, Math.round(gw * fitScale * zoom));
    const renderGH = Math.max(120, Math.round(gh * fitScale * zoom));

    return (
      <div className="flex flex-col items-center">
        <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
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
          width={renderGW}
          height={renderGH}
          viewBox={`0 0 ${gw} ${gh}`}
          className="block"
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
                      className="cursor-pointer"
                      onClick={(e) => {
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

              return (
                <g
                  key={`${r}_${c}`}
                  data-dual-grid={grid}
                  data-dual-r={r}
                  data-dual-c={c}
                  className="cursor-pointer"
                  onPointerDown={(e) => startDrag(grid, r, c, e)}
                  onPointerEnter={() => moveDrag(grid, r, c)}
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
                        : inCross
                        ? 'var(--paper-elevated)'
                        : 'var(--paper-surface)'
                    }
                    stroke={
                      isMirrorHover
                        ? 'var(--accent-primary)'
                        : 'var(--paper-grid-minor)'
                    }
                    strokeWidth={isMirrorHover ? 1.8 : 1}
                  />

                  {/* Onion-skin ghost of partner grid */}
                  {val !== 1 && showGhostPartner && pVal === 1 && (
                    <rect
                      x={x + 0.5}
                      y={y + 0.5}
                      width={S - 1}
                      height={S - 1}
                      fill={grid === 'A' ? 'var(--cage-1)' : 'var(--cage-0)'}
                      fillOpacity={0.34}
                    />
                  )}

                  {val === 2 && (
                    <g>
                      <path
                        d={`M${x + S * 0.28},${y + S * 0.28} L${
                          x + S * 0.72
                        },${y + S * 0.72} M${x + S * 0.72},${
                          y + S * 0.28
                        } L${x + S * 0.28},${y + S * 0.72}`}
                        stroke={
                          hasExclusiveRule && pVal === 1
                            ? 'var(--accent-amber)'
                            : 'var(--ink-muted)'
                        }
                        strokeWidth={1.9}
                        strokeLinecap="round"
                      />
                    </g>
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

  return (
    <div
      className={`flex flex-col items-center gap-3 select-none ${
        panMode ? 'cursor-grab active:cursor-grabbing' : 'touch-none'
      }`}
      onPointerMove={(e) => {
        if (panMode || e.pointerType === 'mouse' || !dragRef.current?.active)
          return;
        const hit = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest('[data-dual-grid]');
        if (!hit) return;
        const g = hit.getAttribute('data-dual-grid') as 'A' | 'B' | null;
        const r = Number(hit.getAttribute('data-dual-r'));
        const c = Number(hit.getAttribute('data-dual-c'));
        if ((g === 'A' || g === 'B') && !Number.isNaN(r) && !Number.isNaN(c)) {
          moveDrag(g, r, c);
        }
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={() => {
        endDrag();
        setHoverRC(null);
      }}
    >
      {/* Dual-Grid Viewport Switcher */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-sm text-xs">
        <button
          onClick={() => setOnionMode(false)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition ${
            !onionMode
              ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5" />
          Side-by-Side
        </button>
        <button
          onClick={() => setOnionMode(true)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition ${
            onionMode
              ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Onion-Skin
        </button>
        {onionMode && (
          <button
            onClick={() => setActiveGrid((g) => (g === 'A' ? 'B' : 'A'))}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold bg-teal-500/15 text-[var(--accent-primary)]"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Editing Grid {activeGrid} (Tap to Flip)
          </button>
        )}
        <span className="text-[var(--ink-muted)] font-mono pl-1">
          {hasExclusiveRule
            ? '■ in one → auto × in other (can be × in both!)'
            : 'Rule: Shared A+B Row Sums'}
        </span>
      </div>

      {!onionMode ? (
        <div className="flex flex-wrap items-start justify-center gap-3">
          {renderSingleSubGrid('A', false)}

          {/* Central Shared Row Sum Spine (if present) */}
          {hasSharedRowSpine && (
            <div
              className="flex flex-col items-center"
              style={{ paddingTop: sharedTopGutter + 4 }}
            >
              <span className="text-[11px] font-mono font-bold text-[var(--accent-primary)] mb-1">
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
                    style={{ height: S }}
                    className={`flex items-center justify-center px-2 font-mono text-xs font-bold rounded ${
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

          {renderSingleSubGrid('B', false)}
        </div>
      ) : (
        <div className="flex items-start gap-3">
          {renderSingleSubGrid(activeGrid, true)}
          {hasSharedRowSpine && (
            <div
              className="flex flex-col items-center"
              style={{ paddingTop: sharedTopGutter + 4 }}
            >
              <span className="text-[11px] font-mono font-bold text-[var(--accent-primary)] mb-1">
                A+B
              </span>
              {Array.from({ length: H }, (_, r) => {
                const shared = lineMap.get(`dual_shared_row:${r}`);
                if (!shared) return null;
                let curSum = 0;
                for (const idx of shared.cells) {
                  if (cells[idx] === 1) curSum++;
                }
                return (
                  <div
                    key={shared.id}
                    style={{ height: S }}
                    className="flex items-center justify-center px-2 font-mono text-xs font-bold"
                  >
                    {assistProfile === 'pure'
                      ? `Σ${shared.totalSum}`
                      : `${curSum}/Σ${shared.totalSum}`}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const DualGridBoard = React.memo(DualGridBoardInner);
