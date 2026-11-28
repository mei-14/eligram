import React, { useMemo } from 'react';
import { EligramLevel, PixelArtReveal } from '../../types/eligram';
import { buildTopologyGraph } from '../../engine/topology';

export interface PixelArtRevealViewProps {
  level: EligramLevel;
  reveal: PixelArtReveal;
  roundedMosaic?: boolean;
  sizePx?: number;
  fluid?: boolean;
}

const PixelArtRevealViewInner: React.FC<PixelArtRevealViewProps> = ({
  level,
  reveal,
  roundedMosaic = false,
  sizePx = 220,
  fluid = false,
}) => {
  const palette = reveal.dualMergedPalette ?? reveal.palette;
  const grid = reveal.dualMergedGrid ?? reveal.colorGrid;

  const hexPolys = useMemo(() => {
    if (level.topology.kind !== 'hex') return null;
    const R = level.topology.radius;
    const graph = buildTopologyGraph(level.topology);
    const hexR = sizePx / (2 * R * 1.68);
    const cx0 = sizePx / 2;
    const cy0 = sizePx / 2;
    const rad = roundedMosaic ? hexR - 1.2 : hexR + 0.35;
    const offsets = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return { dx: rad * Math.cos(a), dy: rad * Math.sin(a) };
    });
    return graph.coords.map((c) => {
      const x = cx0 + hexR * Math.sqrt(3) * (c.q! + c.r / 2);
      const y = cy0 + hexR * 1.5 * c.r;
      const pts = offsets
        .map((o) => `${(x + o.dx).toFixed(1)},${(y + o.dy).toFixed(1)}`)
        .join(' ');
      return { index: c.index, pts };
    });
  }, [level.topology, sizePx, roundedMosaic]);

  if (level.topology.kind === 'hex' && hexPolys) {
    return (
      <svg
        width={fluid ? '100%' : sizePx}
        height={fluid ? '100%' : sizePx}
        viewBox={`0 0 ${sizePx} ${sizePx}`}
        className={fluid ? 'w-full h-full max-w-full max-h-full' : undefined}
      >
        <rect
          width={sizePx}
          height={sizePx}
          rx={12}
          fill={palette[0] || '#F8FAFC'}
        />
        {hexPolys.map((cell) => {
          const color = palette[grid[cell.index] ?? 0] || '#1C1917';
          return <polygon key={cell.index} points={cell.pts} fill={color} />;
        })}
      </svg>
    );
  }

  if (level.topology.kind === 'hex') return null;

  const W = level.topology.width;
  const H = level.topology.height;
  const cellW = sizePx / W;
  const cellH = sizePx / H;
  const pad = roundedMosaic ? Math.max(0.8, cellW * 0.08) : 0;
  const rectW = cellW - 2 * pad + (roundedMosaic ? 0 : 0.4);
  const rectH = cellH - 2 * pad + (roundedMosaic ? 0 : 0.4);
  const rx = roundedMosaic ? Math.max(2, cellW * 0.24) : 0;

  return (
    <svg
      width={fluid ? '100%' : sizePx}
      height={fluid ? '100%' : sizePx}
      viewBox={`0 0 ${sizePx} ${sizePx}`}
      className={`rounded-lg shadow-inner ${
        fluid ? 'w-full h-full max-w-full max-h-full' : ''
      }`}
    >
      <rect width={sizePx} height={sizePx} fill={palette[0] || '#FAF8F5'} />
      {Array.from({ length: H }, (_, r) =>
        Array.from({ length: W }, (__, c) => {
          const idx = r * W + c;
          const palIdx = grid[idx] ?? 0;
          const color = palette[palIdx] || palette[0] || '#FAF8F5';
          return (
            <rect
              key={idx}
              x={c * cellW + pad}
              y={r * cellH + pad}
              width={rectW}
              height={rectH}
              rx={rx}
              fill={color}
            />
          );
        })
      )}
    </svg>
  );
};

export const PixelArtRevealView = React.memo(PixelArtRevealViewInner);
