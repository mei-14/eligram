import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  BoardAssistTelemetry,
  CageConstraint,
  CellVal,
  EligramLevel,
  LineConstraint,
  WhatIfLayer,
} from '../../types/eligram';

interface SquareTorusBoardProps {
  level: EligramLevel;
  cells: number[];
  assistProfile: AssistProfile;
  telemetry: BoardAssistTelemetry | null;
  whatIfStack: WhatIfLayer[];
  manualStrikes: Set<string>;
  activeTool: 1 | 2;
  panOffset: { r: number; c: number };
  zoom: number;
  panMode?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  hintFocusLines: Set<string>;
  hintFocusCages: Set<string>;
  hintPreviewCells: Map<number, 1 | 2>;
  lockedCells?: ReadonlySet<number>;
  cancelDragToken?: number;
  onApplyCells: (updates: { cell: number; state: CellVal }[]) => boolean | void;
  onToggleClueStrike: (lineId: string) => void;
  onFillCageRemainder?: (cage: CageConstraint) => void;
}

const CAGE_COLORS = [
  'var(--cage-0)',
  'var(--cage-1)',
  'var(--cage-2)',
  'var(--cage-3)',
];

interface SquareCellProps {
  vr: number;
  vc: number;
  x: number;
  y: number;
  S: number;
  val: CellVal;
  isGhost: boolean;
  inCrosshair: boolean;
  whatIfLayer: number | undefined;
  hintPrev: 1 | 2 | undefined;
  isThreat: boolean;
  isViol: boolean;
  isLocked: boolean;
}

const SquareCell = React.memo<SquareCellProps>(
  ({
    vr,
    vc,
    x,
    y,
    S,
    val,
    isGhost,
    inCrosshair,
    whatIfLayer,
    hintPrev,
    isThreat,
    isViol,
    isLocked,
  }) => (
    <g
      data-vr={vr}
      data-vc={vc}
      opacity={isGhost ? 0.34 : 1}
      className={isLocked ? 'cursor-default' : 'cursor-pointer'}
    >
      <rect
        x={x}
        y={y}
        width={S}
        height={S}
        fill={
          val === 1
            ? whatIfLayer
              ? 'var(--accent-primary)'
              : 'var(--ink-primary)'
            : isViol
            ? 'var(--accent-warm)'
            : val === 2 && isLocked
            ? 'var(--accent-warm)'
            : inCrosshair
            ? 'var(--paper-elevated)'
            : 'var(--paper-surface)'
        }
        fillOpacity={
          val !== 1 && isViol
            ? 0.2
            : val === 2 && isLocked
            ? 0.08
            : 1
        }
        stroke={isViol ? 'var(--accent-warm)' : 'var(--paper-grid-minor)'}
        strokeWidth={isViol ? 2 : 1}
      />

      {val === 2 && (
        <path
          d={`M${x + S * 0.28},${y + S * 0.28} L${x + S * 0.72},${
            y + S * 0.72
          } M${x + S * 0.72},${y + S * 0.28} L${x + S * 0.28},${
            y + S * 0.72
          }`}
          fill="none"
          pointerEvents="none"
          stroke={
            isLocked
              ? 'var(--accent-warm)'
              : whatIfLayer
              ? 'var(--accent-primary)'
              : 'var(--ink-muted)'
          }
          strokeWidth={isLocked ? (S < 24 ? 2 : 2.4) : S < 24 ? 1.7 : 2.1}
          strokeLinecap="round"
        />
      )}

      {whatIfLayer && (
        <polygon
          points={`${x + S - 8},${y + 1} ${x + S - 1},${y + 1} ${
            x + S - 1
          },${y + 8}`}
          fill="var(--accent-amber)"
          pointerEvents="none"
        />
      )}

      {isThreat && (
        <circle
          cx={x + S / 2}
          cy={y + S / 2}
          r={Math.max(3, S * 0.13)}
          fill="var(--accent-amber)"
          opacity={0.82}
          pointerEvents="none"
        />
      )}

      {hintPrev && val === 0 && (
        <g className="pointer-events-none">
          <rect
            x={x + 3.5}
            y={y + 3.5}
            width={S - 7}
            height={S - 7}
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
              fill="none"
              stroke="var(--accent-amber)"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          )}
        </g>
      )}
    </g>
  )
);

function getLineClueItems(line: LineConstraint): {
  cyclic: boolean;
  items: string[];
} {
  if (line.tokens === undefined) {
    return {
      cyclic: !!line.cyclic,
      items: [line.totalSum !== undefined ? `Σ${line.totalSum}` : '?'],
    };
  }
  if (line.tokens.length === 0) {
    return {
      cyclic: false,
      items: [line.totalSum !== undefined ? `Σ${line.totalSum}` : '0'],
    };
  }
  const items = line.tokens.map((t) =>
    t.type === 'exact'
      ? String(t.length)
      : t.type === 'mystery_one'
      ? '?'
      : '*'
  );
  if (line.totalSum !== undefined) items.push(`Σ${line.totalSum}`);
  return { cyclic: !!line.cyclic, items };
}

const SquareTorusBoardInner: React.FC<SquareTorusBoardProps> = ({
  level,
  cells,
  assistProfile,
  telemetry,
  whatIfStack,
  manualStrikes,
  activeTool,
  panOffset,
  zoom,
  panMode = false,
  viewportWidth,
  viewportHeight,
  hintFocusLines,
  hintFocusCages,
  hintPreviewCells,
  lockedCells,
  cancelDragToken,
  onApplyCells,
  onToggleClueStrike,
  onFillCageRemainder,
}) => {
  if (level.topology.kind !== 'square') return null;
  const { width: W, height: H, wrapX = false, wrapY = false } = level.topology;
  const isTorus = wrapX || wrapY;
  const ghostPadX = wrapX ? 1 : 0;
  const ghostPadY = wrapY ? 1 : 0;

  const [hoverRC, setHoverRC] = useState<{ vr: number; vc: number; r: number; c: number } | null>(
    null
  );
  const [dragRuler, setDragRuler] = useState<{
    count: number;
    x: number;
    y: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastPenTimeRef = useRef<number>(-10000);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    originState: CellVal;
    targetState: CellVal;
    startVR: number;
    startVC: number;
    lastVR: number;
    lastVC: number;
    lockedAxis: 'none' | 'row' | 'col';
    visited: Set<number>;
  } | null>(null);

  useEffect(() => {
    if (cancelDragToken) {
      dragRef.current = null;
      setDragRuler(null);
    }
  }, [cancelDragToken]);

  // Prevent iPadOS Safari Apple Pencil Scribble & touch scroll from cancelling active strokes
  useEffect(() => {
    const el = svgRef.current;
    if (!el || panMode) return;
    const onTouchStart = (ev: TouchEvent) => {
      const target = ev.target as Element | null;
      if (target?.closest('[data-clue-hit], [data-cage-pill]')) return;
      const t0 = ev.touches[0] as (Touch & { touchType?: string }) | undefined;
      if (t0?.touchType === 'stylus' && ev.cancelable) {
        ev.preventDefault();
      }
    };
    const onTouchMove = (ev: TouchEvent) => {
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

  // Canonical SVG coordinate cell size (kept crisp & proportional; zoom/fit scales the SVG viewport cleanly!)
  const maxDim = Math.max(W, H);
  const S =
    maxDim <= 8 ? 40 : maxDim <= 12 ? 34 : maxDim <= 16 ? 30 : maxDim <= 20 ? 28 : 26;
  const clueFontSize =
    maxDim <= 8 ? 14.5 : maxDim <= 12 ? 13.5 : maxDim <= 16 ? 12.5 : 12;

  const rowLinesByR = useMemo(() => {
    const map = new Map<number, LineConstraint>();
    level.lines.forEach((l) => {
      if (l.axis === 'row') map.set(l.coordIndex, l);
    });
    return map;
  }, [level.lines]);

  const colLinesByC = useMemo(() => {
    const map = new Map<number, LineConstraint>();
    level.lines.forEach((l) => {
      if (l.axis === 'col') map.set(l.coordIndex, l);
    });
    return map;
  }, [level.lines]);

  const playableLines = useMemo(
    () => new Set(telemetry?.playableLineIds ?? []),
    [telemetry]
  );
  const satisfiedLines = useMemo(
    () => new Set(telemetry?.satisfiedLineIds ?? []),
    [telemetry]
  );
  const playableCages = useMemo(
    () => new Set(telemetry?.playableCageIds ?? []),
    [telemetry]
  );
  const threatsSet = useMemo(
    () => new Set(telemetry?.threats2x2 ?? []),
    [telemetry]
  );
  const violationSet = useMemo(() => {
    const s = new Set<number>();
    telemetry?.violations2x2.forEach((q) => q.forEach((idx) => s.add(idx)));
    return s;
  }, [telemetry]);

  // Cells modified inside active What-If hypothesis layer
  const whatIfDiffCells = useMemo(() => {
    if (whatIfStack.length === 0) return new Map<number, number>();
    const map = new Map<number, number>();
    whatIfStack.forEach((layer, layerIdx) => {
      const nextBase =
        layerIdx + 1 < whatIfStack.length
          ? whatIfStack[layerIdx + 1].snapshotCells
          : cells;
      for (let i = 0; i < cells.length; i++) {
        if (layer.snapshotCells[i] !== nextBase[i] && nextBase[i] !== 0) {
          map.set(i, layerIdx + 1);
        }
      }
    });
    return map;
  }, [whatIfStack, cells]);

  const strokeCtxRef = useRef({
    panMode,
    cells,
    activeTool,
    W,
    H,
    panOffset,
    lockedCells,
    onApplyCells,
  });
  strokeCtxRef.current = {
    panMode,
    cells,
    activeTool,
    W,
    H,
    panOffset,
    lockedCells,
    onApplyCells,
  };

  const visualToReal = (vr: number, vc: number) => {
    const r = (((vr + panOffset.r) % H) + H) % H;
    const c = (((vc + panOffset.c) % W) + W) % W;
    return { r, c, idx: r * W + c };
  };

  const tokenSlotWidth = (tok: string) =>
    tok.length <= 1
      ? Math.round(S * 0.66)
      : tok.length === 2
      ? Math.round(S * 0.9)
      : Math.round(S * 1.15);
  const tokenGap = 2;

  // Compute dynamic clue gutter dimensions (completely outside any Torus ghost halo!)
  const maxRowWidthPx = useMemo(() => {
    let maxPx = Math.round(S * 1.2);
    rowLinesByR.forEach((l) => {
      const { cyclic, items } = getLineClueItems(l);
      let w = cyclic ? 16 : 0;
      items.forEach((tok) => {
        w += tokenSlotWidth(tok) + tokenGap;
      });
      maxPx = Math.max(maxPx, w);
    });
    return maxPx;
  }, [rowLinesByR, S]);

  const maxColTokens = useMemo(() => {
    let m = 2;
    colLinesByC.forEach((l) => {
      const { cyclic, items } = getLineClueItems(l);
      m = Math.max(m, items.length + (cyclic ? 1 : 0));
    });
    return m;
  }, [colLinesByC]);

  const colLineStep = Math.round(S * 0.62);
  const leftGutter = Math.round(Math.max(54, 16 + maxRowWidthPx + 8));
  const topGutter = Math.round(
    Math.max(52, 16 + maxColTokens * colLineStep + 8)
  );

  const totalVisCols = W + 2 * ghostPadX;
  const totalVisRows = H + 2 * ghostPadY;
  const svgW = leftGutter + totalVisCols * S + 8;
  const svgH = topGutter + totalVisRows * S + 8;

  // Automatically scale down to fit available screen width & height at zoom=1 (including all clue numbers!)
  const fitScale =
    viewportWidth && viewportHeight && viewportWidth > 0 && viewportHeight > 0
      ? Math.min(1, viewportWidth / svgW, viewportHeight / svgH)
      : 1;
  const renderW = Math.max(140, Math.floor(svgW * fitScale * zoom));
  const renderH = Math.max(140, Math.floor(svgH * fitScale * zoom));

  // Note: leftmost ghost cell sits at x = gridOriginX - ghostPadX*S = leftGutter,
  // so clues always occupy [0 .. leftGutter] and [0 .. topGutter] cleanly!
  const gridOriginX = leftGutter + ghostPadX * S;
  const gridOriginY = topGutter + ghostPadY * S;
  const minVR = -ghostPadY;
  const maxVR = H - 1 + ghostPadY;
  const minVC = -ghostPadX;
  const maxVC = W - 1 + ghostPadX;

  const clientToGridCoord = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * svgW;
    const svgY = ((clientY - rect.top) / rect.height) * svgH;
    const rawVC = Math.floor((svgX - gridOriginX) / S);
    const rawVR = Math.floor((svgY - gridOriginY) / S);
    const inBounds =
      rawVR >= minVR &&
      rawVR <= maxVR &&
      rawVC >= minVC &&
      rawVC <= maxVC;
    return { rawVR, rawVC, inBounds };
  };

  const canStrokeModifyCell = (
    curVal: CellVal,
    originState: CellVal,
    targetState: CellVal
  ): boolean => {
    if (originState === 0) return curVal === 0;
    if (targetState === 0) return curVal === originState;
    return curVal === originState || curVal === 0;
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const ctx = strokeCtxRef.current;
    if (ctx.panMode) return;
    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = performance.now();
    }
    if (dragRef.current?.active) return;
    if (e.pointerType === 'touch') {
      if (performance.now() - lastPenTimeRef.current < 1500) return;
      if (Math.max(e.width || 0, e.height || 0) >= 38) return;
    }
    const targetEl = e.target as Element | null;
    if (targetEl?.closest('[data-clue-hit], [data-cage-pill]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;

    const hit = clientToGridCoord(e.clientX, e.clientY);
    if (!hit || !hit.inBounds) return;

    const { rawVR: vr, rawVC: vc } = hit;
    const r = (((vr + ctx.panOffset.r) % ctx.H) + ctx.H) % ctx.H;
    const c = (((vc + ctx.panOffset.c) % ctx.W) + ctx.W) % ctx.W;
    const idx = r * ctx.W + c;
    setHoverRC({ vr, vc, r, c });
    if (ctx.lockedCells?.has(idx)) {
      e.preventDefault();
      return;
    }

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic pointer cannot be captured
    }

    const originState = (ctx.cells[idx] ?? 0) as CellVal;
    const effectiveTool: 1 | 2 =
      e.pointerType === 'mouse' && e.button === 2 ? 2 : ctx.activeTool;
    const targetState: CellVal =
      originState === effectiveTool ? 0 : effectiveTool;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      originState,
      targetState,
      startVR: vr,
      startVC: vc,
      lastVR: vr,
      lastVC: vc,
      lockedAxis: 'none',
      visited: new Set([idx]),
    };
    const keepGoing = ctx.onApplyCells([{ cell: idx, state: targetState }]);
    if (keepGoing === false) {
      endStroke(e);
      return;
    }
    setDragRuler({ count: 1, x: e.clientX, y: e.clientY });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const ctx = strokeCtxRef.current;
    if (ctx.panMode) return;
    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = performance.now();
    }

    const st = dragRef.current;
    if (!st || !st.active) {
      const hoverHit = clientToGridCoord(e.clientX, e.clientY);
      if (hoverHit && hoverHit.inBounds) {
        const { rawVR: vr, rawVC: vc } = hoverHit;
        const r = (((vr + ctx.panOffset.r) % ctx.H) + ctx.H) % ctx.H;
        const c = (((vc + ctx.panOffset.c) % ctx.W) + ctx.W) % ctx.W;
        setHoverRC((prev) =>
          prev && prev.vr === vr && prev.vc === vc ? prev : { vr, vc, r, c }
        );
      } else {
        setHoverRC(null);
      }
      return;
    }

    if (st.pointerId !== e.pointerId) return;

    const toIdx = (vrr: number, vcc: number) => {
      const rr = (((vrr + ctx.panOffset.r) % ctx.H) + ctx.H) % ctx.H;
      const cc = (((vcc + ctx.panOffset.c) % ctx.W) + ctx.W) % ctx.W;
      return rr * ctx.W + cc;
    };

    const nativeEv = e.nativeEvent;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function'
        ? nativeEv.getCoalescedEvents()
        : [];
    const points = coalesced.length > 0 ? coalesced : [nativeEv];

    const updates: { cell: number; state: CellVal }[] = [];

    for (const pt of points) {
      if (!dragRef.current?.active) break;
      const hit = clientToGridCoord(pt.clientX, pt.clientY);
      if (!hit) continue;

      const clampedVR = Math.max(minVR, Math.min(maxVR, hit.rawVR));
      const clampedVC = Math.max(minVC, Math.min(maxVC, hit.rawVC));

      // Before axis lock, require pointer to be over or adjacent to the grid
      if (st.lockedAxis === 'none' && !hit.inBounds) continue;

      let effVR = clampedVR;
      let effVC = clampedVC;
      if (!e.shiftKey) {
        if (
          st.lockedAxis === 'none' &&
          (clampedVR !== st.startVR || clampedVC !== st.startVC)
        ) {
          st.lockedAxis =
            Math.abs(clampedVC - st.startVC) >= Math.abs(clampedVR - st.startVR)
              ? 'row'
              : 'col';
        }
        if (st.lockedAxis === 'row') effVR = st.startVR;
        if (st.lockedAxis === 'col') effVC = st.startVC;
      }

      const rRes = (((effVR + ctx.panOffset.r) % ctx.H) + ctx.H) % ctx.H;
      const cRes = (((effVC + ctx.panOffset.c) % ctx.W) + ctx.W) % ctx.W;
      setHoverRC((prev) =>
        prev && prev.vr === effVR && prev.vc === effVC
          ? prev
          : { vr: effVR, vc: effVC, r: rRes, c: cRes }
      );

      // Interpolate cells between last visited coord and current effective coord
      const dR = effVR - st.lastVR;
      const dC = effVC - st.lastVC;
      const steps = Math.max(1, Math.abs(dR), Math.abs(dC));
      for (let s = 1; s <= steps; s++) {
        const interpVR = Math.round(st.lastVR + (dR * s) / steps);
        const interpVC = Math.round(st.lastVC + (dC * s) / steps);
        const idx = toIdx(interpVR, interpVC);
        if (!st.visited.has(idx)) {
          st.visited.add(idx);
          if (ctx.lockedCells?.has(idx)) continue;
          const curVal = (ctx.cells[idx] ?? 0) as CellVal;
          if (canStrokeModifyCell(curVal, st.originState, st.targetState)) {
            updates.push({ cell: idx, state: st.targetState });
          }
        }
      }

      st.lastVR = effVR;
      st.lastVC = effVC;
    }

    if (updates.length > 0) {
      const keepGoing = ctx.onApplyCells(updates);
      if (keepGoing === false) {
        endStroke(e);
        return;
      }
    }
    if (dragRef.current?.active) {
      setDragRuler({
        count: st.visited.size,
        x: e.clientX,
        y: e.clientY,
      });
    }
  };

  const endStroke = (e?: React.PointerEvent<SVGSVGElement>) => {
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
    setDragRuler(null);
  };

  // Map canonical cell index -> primary visual (vr, vc) inside 0..H-1, 0..W-1
  const realToVisMap = useMemo(() => {
    const m = new Map<number, { vr: number; vc: number }>();
    for (let vr = 0; vr < H; vr++) {
      for (let vc = 0; vc < W; vc++) {
        const { idx } = visualToReal(vr, vc);
        m.set(idx, { vr, vc });
      }
    }
    return m;
  }, [W, H, panOffset.r, panOffset.c]);

  const rowClueLayouts = useMemo(() => {
    const res: {
      vr: number;
      r: number;
      line: LineConstraint;
      cyclic: boolean;
      prefixX: number;
      slots: { tok: string; ti: number; x: number; w: number }[];
    }[] = [];
    for (let vr = 0; vr < H; vr++) {
      const r = (((vr + panOffset.r) % H) + H) % H;
      const line = rowLinesByR.get(r);
      if (!line) continue;
      const { cyclic, items } = getLineClueItems(line);
      const slots: { tok: string; ti: number; x: number; w: number }[] = [];
      let cursorRight = leftGutter - 8;
      for (let ti = items.length - 1; ti >= 0; ti--) {
        const tok = items[ti];
        const w = tokenSlotWidth(tok);
        slots.unshift({ tok, ti, x: cursorRight - w, w });
        cursorRight -= w + tokenGap;
      }
      res.push({ vr, r, line, cyclic, prefixX: cursorRight - 3, slots });
    }
    return res;
  }, [H, panOffset.r, rowLinesByR, leftGutter, S]);

  const colClueLayouts = useMemo(() => {
    const res: {
      vc: number;
      c: number;
      line: LineConstraint;
      cyclic: boolean;
      items: string[];
      totalRows: number;
    }[] = [];
    for (let vc = 0; vc < W; vc++) {
      const c = (((vc + panOffset.c) % W) + W) % W;
      const line = colLinesByC.get(c);
      if (!line) continue;
      const { cyclic, items } = getLineClueItems(line);
      res.push({
        vc,
        c,
        line,
        cyclic,
        items,
        totalRows: items.length + (cyclic ? 1 : 0),
      });
    }
    return res;
  }, [W, panOffset.c, colLinesByC]);

  const cageLayouts = useMemo(() => {
    return level.cages
      .map((cage) => {
        const visCoords = cage.cells
          .map((idx) => realToVisMap.get(idx))
          .filter((v): v is { vr: number; vc: number } => !!v);
        if (visCoords.length === 0) return null;
        const vSet = new Set(visCoords.map((v) => `${v.vr},${v.vc}`));
        const sortedVis = [...visCoords].sort((a, b) =>
          a.vr !== b.vr ? a.vr - b.vr : a.vc - b.vc
        );
        const anchor = sortedVis[0];
        const ax = gridOriginX + anchor.vc * S;
        const ay = gridOriginY + anchor.vr * S;
        const cellEdges = visCoords.map(({ vr, vc }) => ({
          key: `${vr}_${vc}`,
          cx: gridOriginX + vc * S,
          cy: gridOriginY + vr * S,
          top: !vSet.has(`${vr - 1},${vc}`),
          bottom: !vSet.has(`${vr + 1},${vc}`),
          left: !vSet.has(`${vr},${vc - 1}`),
          right: !vSet.has(`${vr},${vc + 1}`),
        }));
        return { cage, ax, ay, cellEdges };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [level.cages, realToVisMap, gridOriginX, gridOriginY, S]);

  return (
    <div
      className={`relative inline-block select-none ${
        panMode ? 'cursor-grab active:cursor-grabbing' : 'touch-none'
      }`}
    >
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
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onLostPointerCapture={endStroke}
        onPointerLeave={() => {
          if (!dragRef.current?.active) {
            setHoverRC(null);
          }
        }}
      >
        {/* Row Clues (each token individually clickable to cross out!) */}
        {rowClueLayouts.map(({ vr, r, line, cyclic, prefixX, slots }) => {
          const y = gridOriginY + vr * S;
          const isHover = hoverRC?.r === r;
          const isPlayable =
            assistProfile === 'cozy' && playableLines.has(line.id);
          const isHintFocus = hintFocusLines.has(line.id);
          const lineAutoSat =
            assistProfile !== 'pure' && satisfiedLines.has(line.id);

          return (
            <g key={line.id}>
              <rect
                x={2}
                y={y + 1}
                width={leftGutter - 6}
                height={S - 2}
                rx={4}
                fill={
                  isHintFocus
                    ? 'var(--accent-amber)'
                    : isPlayable
                    ? 'var(--accent-glow)'
                    : isHover
                    ? 'var(--accent-primary)'
                    : vr % 2 === 1
                    ? 'var(--ink-primary)'
                    : 'transparent'
                }
                fillOpacity={
                  isHintFocus
                    ? 0.22
                    : isPlayable
                    ? 0.15
                    : isHover
                    ? 0.11
                    : vr % 2 === 1
                    ? 0.025
                    : 0
                }
              />
              {isPlayable && (
                <circle
                  cx={9}
                  cy={y + S / 2}
                  r={2.8}
                  fill="var(--accent-glow)"
                />
              )}
              {cyclic && (
                <text
                  x={prefixX}
                  y={y + S / 2}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={clueFontSize - 1}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                  fontWeight={600}
                  fill={
                    isHintFocus
                      ? 'var(--accent-amber)'
                      : isPlayable
                      ? 'var(--accent-glow)'
                      : 'var(--ink-muted)'
                  }
                  opacity={lineAutoSat ? 0.42 : 0.85}
                >
                  ↻
                </text>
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
                      rx={3}
                      fill="transparent"
                    />
                    <text
                      x={sx + sw / 2}
                      y={y + S / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={clueFontSize}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                      fontWeight={600}
                      fill={
                        isHintFocus
                          ? 'var(--accent-amber)'
                          : isPlayable
                          ? 'var(--accent-glow)'
                          : dimmed
                          ? 'var(--ink-muted)'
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

        {/* Column Clues (each token individually clickable to cross out!) */}
        {colClueLayouts.map(({ vc, c, line, cyclic, items, totalRows }) => {
          const x = gridOriginX + vc * S;
          const isHover = hoverRC?.c === c;
          const isPlayable =
            assistProfile === 'cozy' && playableLines.has(line.id);
          const isHintFocus = hintFocusLines.has(line.id);
          const lineAutoSat =
            assistProfile !== 'pure' && satisfiedLines.has(line.id);

          return (
            <g key={line.id}>
              <rect
                x={x + 1}
                y={2}
                width={S - 2}
                height={topGutter - 6}
                rx={4}
                fill={
                  isHintFocus
                    ? 'var(--accent-amber)'
                    : isPlayable
                    ? 'var(--accent-glow)'
                    : isHover
                    ? 'var(--accent-primary)'
                    : vc % 2 === 1
                    ? 'var(--ink-primary)'
                    : 'transparent'
                }
                fillOpacity={
                  isHintFocus
                    ? 0.22
                    : isPlayable
                    ? 0.15
                    : isHover
                    ? 0.11
                    : vc % 2 === 1
                    ? 0.025
                    : 0
                }
              />
              {isPlayable && (
                <circle
                  cx={x + S / 2}
                  cy={9}
                  r={2.8}
                  fill="var(--accent-glow)"
                />
              )}
              {cyclic && (
                <text
                  x={x + S / 2}
                  y={topGutter - 8 - (totalRows - 0.5) * colLineStep}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={clueFontSize - 1}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                  fontWeight={600}
                  fill={
                    isHintFocus
                      ? 'var(--accent-amber)'
                      : isPlayable
                      ? 'var(--accent-glow)'
                      : 'var(--ink-muted)'
                  }
                  opacity={lineAutoSat ? 0.42 : 0.85}
                >
                  ↻
                </text>
              )}
              {items.map((tok, ti) => {
                const ty =
                  topGutter -
                  8 -
                  (items.length - 0.5 - ti) * colLineStep;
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
                      y={ty - colLineStep / 2}
                      width={S - 2}
                      height={colLineStep}
                      rx={3}
                      fill="transparent"
                    />
                    <text
                      x={x + S / 2}
                      y={ty}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={clueFontSize}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                      fontWeight={600}
                      fill={
                        isHintFocus
                          ? 'var(--accent-amber)'
                          : isPlayable
                          ? 'var(--accent-glow)'
                          : dimmed
                          ? 'var(--ink-muted)'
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

        {/* Grid Cells (including Torus Ghost Mirror Halo if wrapX / wrapY) */}
        {Array.from({ length: totalVisRows }, (_, rawR) => {
          const vr = rawR - ghostPadY;
          return Array.from({ length: totalVisCols }, (__, rawC) => {
            const vc = rawC - ghostPadX;
            const isGhost = vr < 0 || vr >= H || vc < 0 || vc >= W;
            const { r, c, idx } = visualToReal(vr, vc);
            const val = (cells[idx] ?? 0) as CellVal;
            const x = gridOriginX + vc * S;
            const y = gridOriginY + vr * S;
            const inCrosshair =
              !isGhost && (hoverRC?.r === r || hoverRC?.c === c);
            const whatIfLayer = whatIfDiffCells.get(idx);
            const hintPrev = hintPreviewCells.get(idx);
            const isThreat =
              assistProfile !== 'pure' && val === 0 && threatsSet.has(idx);
            const isViol = violationSet.has(idx);
            const isLocked = !!lockedCells?.has(idx);

            return (
              <SquareCell
                key={`${vr}_${vc}`}
                vr={vr}
                vc={vc}
                x={x}
                y={y}
                S={S}
                val={val}
                isGhost={isGhost}
                inCrosshair={inCrosshair}
                whatIfLayer={whatIfLayer}
                hintPrev={hintPrev}
                isThreat={isThreat}
                isViol={isViol}
                isLocked={isLocked}
              />
            );
          });
        })}

        {/* Killer Cages Overlay */}
        {cageLayouts.map(({ cage, ax, ay, cellEdges }) => {
          let curFilled = 0;
          let hasEmpty = false;
          for (const idx of cage.cells) {
            if (cells[idx] === 1) curFilled++;
            if (cells[idx] === 0) hasEmpty = true;
          }
          const exactTarget = cage.operator === 'eq' ? cage.value : undefined;
          const isSatisfied =
            exactTarget !== undefined && curFilled === exactTarget;
          const isOverflow =
            exactTarget !== undefined && curFilled > exactTarget;
          const isHint = hintFocusCages.has(cage.id);
          const isPlayable =
            assistProfile === 'cozy' && playableCages.has(cage.id);

          const strokeColor = isOverflow
            ? 'var(--accent-warm)'
            : isHint
            ? 'var(--accent-amber)'
            : CAGE_COLORS[cage.colorIndex];

          let badgeLabel = '';
          if (cage.operator === 'eq') {
            badgeLabel =
              assistProfile === 'pure'
                ? `${cage.value}`
                : `${curFilled}/${cage.value}`;
          } else if (cage.operator === 'gte') {
            badgeLabel = `≥${cage.value}`;
          } else if (cage.operator === 'lte') {
            badgeLabel = `≤${cage.value}`;
          } else {
            badgeLabel = cage.operator === 'even' ? 'E' : 'O';
          }

          const inset = 2.5;
          const edgeWidth = isHint || isPlayable ? 2.2 : 1.7;
          return (
            <g key={cage.id}>
              {cellEdges.map(({ key, cx, cy, top, bottom, left, right }) => (
                <g key={key} className="pointer-events-none">
                  {top && (
                    <line
                      x1={cx + inset}
                      y1={cy + inset}
                      x2={cx + S - inset}
                      y2={cy + inset}
                      stroke={strokeColor}
                      strokeWidth={edgeWidth}
                      strokeDasharray="3.5,2.2"
                    />
                  )}
                  {bottom && (
                    <line
                      x1={cx + inset}
                      y1={cy + S - inset}
                      x2={cx + S - inset}
                      y2={cy + S - inset}
                      stroke={strokeColor}
                      strokeWidth={edgeWidth}
                      strokeDasharray="3.5,2.2"
                    />
                  )}
                  {left && (
                    <line
                      x1={cx + inset}
                      y1={cy + inset}
                      x2={cx + inset}
                      y2={cy + S - inset}
                      stroke={strokeColor}
                      strokeWidth={edgeWidth}
                      strokeDasharray="3.5,2.2"
                    />
                  )}
                  {right && (
                    <line
                      x1={cx + S - inset}
                      y1={cy + inset}
                      x2={cx + S - inset}
                      y2={cy + S - inset}
                      stroke={strokeColor}
                      strokeWidth={edgeWidth}
                      strokeDasharray="3.5,2.2"
                    />
                  )}
                </g>
              ))}

              {/* Cage Sum Pill (clicking when satisfied crosses remaining empty cells in cage!) */}
              <g
                data-cage-pill={
                  isSatisfied && hasEmpty && onFillCageRemainder ? '1' : undefined
                }
                className={
                  isSatisfied && hasEmpty && onFillCageRemainder
                    ? 'cursor-pointer'
                    : 'pointer-events-none'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (isSatisfied && hasEmpty && onFillCageRemainder) {
                    onFillCageRemainder(cage);
                  }
                }}
              >
                <rect
                  x={ax + 2}
                  y={ay + 2}
                  width={Math.max(18, badgeLabel.length * 6.5 + 5)}
                  height={12}
                  rx={3}
                  fill="var(--paper-surface)"
                  fillOpacity={0.92}
                />
                <text
                  x={ax + 4}
                  y={ay + 11}
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={700}
                  fill={isSatisfied ? 'var(--accent-primary)' : strokeColor}
                >
                  {badgeLabel}
                </text>
              </g>
            </g>
          );
        })}

        {/* Major 5x5 Grid Dividers & Outer Core Frame */}
        <g className="pointer-events-none">
          {!isTorus &&
            Array.from({ length: Math.floor((W - 1) / 5) }, (_, i) => {
              const c5 = (i + 1) * 5;
              const x = gridOriginX + c5 * S;
              return (
                <g key={`maj_c_${c5}`}>
                  <line
                    x1={x}
                    y1={4}
                    x2={x}
                    y2={topGutter}
                    stroke="var(--paper-grid-major)"
                    strokeWidth={1}
                    strokeOpacity={0.55}
                  />
                  <line
                    x1={x}
                    y1={gridOriginY}
                    x2={x}
                    y2={gridOriginY + H * S}
                    stroke="var(--paper-grid-major)"
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}
          {!isTorus &&
            Array.from({ length: Math.floor((H - 1) / 5) }, (_, i) => {
              const r5 = (i + 1) * 5;
              const y = gridOriginY + r5 * S;
              return (
                <g key={`maj_r_${r5}`}>
                  <line
                    x1={4}
                    y1={y}
                    x2={leftGutter}
                    y2={y}
                    stroke="var(--paper-grid-major)"
                    strokeWidth={1}
                    strokeOpacity={0.55}
                  />
                  <line
                    x1={gridOriginX}
                    y1={y}
                    x2={gridOriginX + W * S}
                    y2={y}
                    stroke="var(--paper-grid-major)"
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}

          {/* Canonical Origin Seam Lines in Torus Mode */}
          {wrapY && ((H - (panOffset.r % H)) % H) > 0 && (
            <line
              x1={gridOriginX}
              y1={gridOriginY + ((H - (panOffset.r % H)) % H) * S}
              x2={gridOriginX + W * S}
              y2={gridOriginY + ((H - (panOffset.r % H)) % H) * S}
              stroke="var(--accent-amber)"
              strokeWidth={2}
              strokeDasharray="5,3"
            />
          )}
          {wrapX && ((W - (panOffset.c % W)) % W) > 0 && (
            <line
              x1={gridOriginX + ((W - (panOffset.c % W)) % W) * S}
              y1={gridOriginY}
              x2={gridOriginX + ((W - (panOffset.c % W)) % W) * S}
              y2={gridOriginY + H * S}
              stroke="var(--accent-amber)"
              strokeWidth={2}
              strokeDasharray="5,3"
            />
          )}

          <rect
            x={gridOriginX}
            y={gridOriginY}
            width={W * S}
            height={H * S}
            fill="none"
            stroke={isTorus ? 'var(--accent-primary)' : 'var(--ink-primary)'}
            strokeWidth={2}
            rx={2}
          />
        </g>
      </svg>

      {/* Live Drag Span Ruler Pill */}
      {dragRuler && dragRuler.count > 1 && (
        <div
          className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-full text-xs font-mono font-bold shadow-md bg-[var(--ink-primary)] text-[var(--paper-bg)] -translate-x-1/2 -translate-y-9"
          style={{ left: dragRuler.x, top: dragRuler.y }}
        >
          {dragRuler.count} squares
        </div>
      )}
    </div>
  );
};

export const SquareTorusBoard = React.memo(SquareTorusBoardInner);
