import React from 'react';
import { EligramLevel } from '../../types/eligram';
import { BookOpen, Check } from 'lucide-react';

export type TutorialCategory =
  | 'standard'
  | 'hex'
  | 'torus'
  | 'fog_cages'
  | 'single_island'
  | 'dual_linked'
  | 'hybrid_remix'
  | 'custom_keepsake';

export function isCustomOrCommunityLevel(level: EligramLevel): boolean {
  return (
    level.chapterId === 'ch7_keepsakes' ||
    level.chapterId === 'community_vault' ||
    !!level.communityMeta ||
    level.modeTag === 'custom_keepsake'
  );
}

export function resolveTutorialCategory(level: EligramLevel): TutorialCategory {
  if (isCustomOrCommunityLevel(level)) return 'custom_keepsake';
  if (level.topology.kind === 'hex') return 'hex';
  if (level.topology.kind === 'dual') return 'dual_linked';
  if (level.modeTag === 'hybrid_remix') return 'hybrid_remix';
  if (level.rules.singleIsland) return 'single_island';
  if (level.cages.length > 0 || level.modeTag === 'fog_cages') return 'fog_cages';
  if (
    level.topology.kind === 'square' &&
    (level.topology.wrapX || level.topology.wrapY)
  ) {
    return 'torus';
  }
  return 'standard';
}

interface ModeTutorialModalProps {
  category: TutorialCategory;
  level?: EligramLevel;
  verificationMode?: boolean;
  onClose: () => void;
}

interface TutorialContent {
  badge: string;
  title: string;
  summary: string;
  rules: { heading: string; text: string }[];
  diagram: React.ReactNode;
}

function buildCustomTutorialContent(
  level?: EligramLevel,
  verificationMode?: boolean
): TutorialContent {
  const isTorus =
    level?.topology.kind === 'square' &&
    !!(level.topology.wrapX || level.topology.wrapY);
  const cageCount = level?.cages.length ?? 0;
  const hasCages = cageCount > 0;
  const hasNo2x2 = !!level?.rules.forbid2x2Filled;
  const hasSingleIsland = !!level?.rules.singleIsland;

  const activeTwists: string[] = [];
  if (isTorus) activeTwists.push('Torus ↻');
  if (hasCages) activeTwists.push('Sum Cages');
  if (hasNo2x2) activeTwists.push('No 2×2');
  if (hasSingleIsland) activeTwists.push('1 Island');

  const rawRules: { heading: string; text: string }[] = [];

  if (isTorus) {
    rawRules.push({
      heading: 'Wrap-Around Torus Clues (↻)',
      text: 'Both Left↔Right and Bottom↔Top edges connect seamlessly! A clue marked with ↻ can start near one edge and continue across the opposite border as one unbroken group. Use the Ghost Halo border or Pan ↻ arrows anytime.',
    });
  } else {
    rawRules.push({
      heading: 'Row & Column Clues',
      text: 'Numbers along each row and column give the exact lengths of unbroken groups of shaded (■) squares in order, with at least one crossed (×) gap between groups.',
    });
  }

  if (hasCages) {
    rawRules.push({
      heading: `Dotted Sum Cages (${cageCount} Active)`,
      text: 'Each colored dotted cage shows "current/target" shaded squares inside that region (for example, "1/2" means 2 squares inside that cage must be shaded) so every cell is 100% deducible without guessing. Tap a completed cage badge to auto-cross its remaining empty squares!',
    });
  }

  if (hasNo2x2) {
    rawRules.push({
      heading: 'No 2×2 Solid Blocks Allowed',
      text: 'Nowhere on the grid may 4 shaded squares form a solid 2×2 block. In Cozy/Classic mode, an amber dot warns you whenever 3 squares of a 2×2 window are filled.',
    });
  }

  if (hasSingleIsland) {
    rawRules.push({
      heading: 'Single Connected Island',
      text: 'Every shaded square must connect up/down/left/right into one single unbroken shape.',
    });
  }

  if (verificationMode) {
    rawRules.push({
      heading: '0-Hint Creator Verification Rule',
      text: 'Hints are disabled during verification. Beat your exact puzzle with 0 hints to earn the Creator Verified stamp, unlock Community Vault publishing, and set your 3★ Time Goal!',
    });
  } else {
    rawRules.push({
      heading: '3★ Mastery & Trial Mode',
      text: 'Finish with 0 hints and within the Time Goal at the top to earn all 3★ (and qualify for the Top-50 Speed Leaderboard on Community Levels). Use Trial Mode anytime to test temporary teal marks!',
    });
  }

  const numberedRules = rawRules.map((r, idx) => ({
    heading: `${idx + 1}. ${r.heading}`,
    text: r.text,
  }));

  const badge = verificationMode
    ? 'Creator Verification • Custom Rules'
    : level?.communityMeta
    ? `Community Vault • ${level.communityMeta.shortCode}`
    : 'Custom Keepsake • Active Rules';

  const title = verificationMode
    ? activeTwists.length > 0
      ? `0-Hint Verification (${activeTwists.join(' + ')})`
      : '0-Hint Creator Verification Rules'
    : activeTwists.length > 0
    ? `Custom Puzzle Rules (${activeTwists.join(' + ')})`
    : 'How This Custom Nonogram Works';

  const summary = verificationMode
    ? 'Only the rules enabled on your Studio canvas apply to this verification run:'
    : 'Every square can be deduced without guessing using the active rules enabled for this puzzle:';

  const diagram = (
    <svg viewBox="0 0 280 72" className="w-full h-[72px]">
      <text
        x="46"
        y="42"
        textAnchor="end"
        fontSize="13"
        fontFamily="monospace"
        fontWeight="700"
        fill={isTorus ? 'var(--accent-primary)' : 'var(--ink-primary)'}
      >
        {isTorus ? '↻ 3' : '3 1'}
      </text>
      {[1, 1, 1, 2, 1].map((v, i) => {
        const x = 56 + i * 32;
        return (
          <g key={i}>
            <rect
              x={x}
              y={20}
              width={32}
              height={32}
              fill={v === 1 ? 'var(--ink-primary)' : 'var(--paper-surface)'}
              stroke="var(--paper-grid-major)"
              strokeWidth="1.4"
            />
            {v === 2 && (
              <path
                d={`M${x + 10},30 L${x + 22},42 M${x + 22},30 L${x + 10},42`}
                stroke="var(--ink-muted)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}
      {hasCages && (
        <g>
          <rect
            x={155}
            y={23}
            width={58}
            height={26}
            fill="none"
            stroke="var(--cage-2)"
            strokeWidth="2"
            strokeDasharray="4,2"
          />
          <rect x={156} y={9} width={28} height={13} rx={3} fill="var(--cage-2)" />
          <text
            x={170}
            y={18.5}
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="monospace"
            fontWeight="700"
            fill="#FFFFFF"
          >
            1/1
          </text>
        </g>
      )}
      {isTorus && (
        <path
          d="M208,16 C214,5 62,5 68,16"
          fill="none"
          stroke="var(--accent-amber)"
          strokeWidth="2"
          strokeDasharray="4,2"
        />
      )}
      {hasNo2x2 && (
        <g>
          <rect
            x={228}
            y={20}
            width={38}
            height={32}
            rx={6}
            fill="var(--paper-surface)"
            stroke="var(--accent-warm)"
            strokeWidth="1.6"
          />
          <text
            x={247}
            y={39}
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="monospace"
            fontWeight="700"
            fill="var(--accent-warm)"
          >
            No 2×2
          </text>
        </g>
      )}
    </svg>
  );

  return { badge, title, summary, rules: numberedRules, diagram };
}

const TUTORIALS: Record<Exclude<TutorialCategory, 'custom_keepsake'>, TutorialContent> = {
  standard: {
    badge: 'Chapter 1 • Standard Nonogram',
    title: 'How Classic Nonograms Work',
    summary:
      'Numbers along each row and column tell you the exact lengths of unbroken groups of filled squares in that line—in order.',
    rules: [
      {
        heading: '1. At Least One Empty Square Between Groups',
        text: 'A clue like "3  1" means a block of 3 filled squares, then at least one crossed (×) gap, then 1 filled square.',
      },
      {
        heading: '2. Mark Crosses (×) to Lock Boundaries',
        text: 'Switch to Cross (×) to mark squares you know cannot be filled. In Cozy Glow mode, clues glow blue whenever a line has a logical move ready!',
      },
      {
        heading: '3. Zero Guessing Required',
        text: 'Every Eligram puzzle is 100% solvable by logic. Use Trial Mode anytime to sketch temporary teal test marks.',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 68" className="w-full h-16">
        <text x="48" y="40" textAnchor="end" fontSize="14" fontFamily="monospace" fontWeight="700" fill="var(--ink-primary)">
          3 1
        </text>
        {[1, 1, 1, 2, 1, 2].map((v, i) => {
          const x = 60 + i * 32;
          return (
            <g key={i}>
              <rect x={x} y={18} width={32} height={32} fill={v === 1 ? 'var(--ink-primary)' : 'var(--paper-surface)'} stroke="var(--paper-grid-major)" strokeWidth="1.5" />
              {v === 2 && (
                <path d={`M${x + 10},28 L${x + 22},40 M${x + 22},28 L${x + 10},40`} stroke="var(--ink-muted)" strokeWidth="2.2" strokeLinecap="round" />
              )}
            </g>
          );
        })}
      </svg>
    ),
  },

  hex: {
    badge: 'Chapter 2 • Hexagonal 3-Axis',
    title: 'Reading 3-Axis Hexagonal Clues',
    summary:
      'Instead of 2 directions (rows & columns), every hexagonal cell sits at the intersection of 3 straight lines!',
    rules: [
      {
        heading: '1. Follow the Colored Tick Lines Into the Grid',
        text: '• Left (Teal →): Horizontal rows reading Left to Right.\n• Top-Right (Amber ↙): Diagonal lines reading Top-Right to Bottom-Left.\n• Bottom-Right (Violet ↘): Diagonal lines reading Top-Left to Bottom-Right.',
      },
      {
        heading: '2. Hover or Tap Any Hex to Highlight All 3 Beams',
        text: 'Selecting a hex lights up all 3 of its intersecting lines in Teal, Amber, and Violet so you never lose track of alignment.',
      },
      {
        heading: '3. Check the Top Bar for Zero Head-Tilt',
        text: 'The bar directly above the hex board always displays the hovered cell’s 3 active clues horizontally side-by-side.',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 96" className="w-full h-24">
        <line x1="45" y1="48" x2="225" y2="48" stroke="var(--cage-0)" strokeWidth="10" strokeOpacity="0.2" strokeLinecap="round" />
        <line x1="175" y1="12" x2="105" y2="84" stroke="var(--cage-1)" strokeWidth="10" strokeOpacity="0.2" strokeLinecap="round" />
        <line x1="105" y1="12" x2="175" y2="84" stroke="var(--cage-2)" strokeWidth="10" strokeOpacity="0.2" strokeLinecap="round" />
        <circle cx="140" cy="48" r="14" fill="var(--ink-primary)" />
        <text x="36" y="52" textAnchor="end" fontSize="12" fontFamily="monospace" fontWeight="700" fill="var(--cage-0)">H →</text>
        <text x="184" y="16" fontSize="12" fontFamily="monospace" fontWeight="700" fill="var(--cage-1)">↙ NE</text>
        <text x="184" y="88" fontSize="12" fontFamily="monospace" fontWeight="700" fill="var(--cage-2)">↘ NW</text>
      </svg>
    ),
  },

  torus: {
    badge: 'Chapter 3 • Torus Wrap-Around',
    title: 'How Wrap-Around (↻) Clues Work',
    summary:
      'The edges of a Torus board connect seamlessly—moving off the right edge wraps onto the left edge, and bottom wraps to top!',
    rules: [
      {
        heading: '1. Both Left↔Right AND Bottom↔Top Wrap Around (↻)',
        text: 'A clue like "↻ 4" can start at the far right and continue onto the far left, OR start near the bottom edge and continue onto the top edge as ONE unbroken block of 4! When a line has multiple numbers (e.g. "↻ 1 3"), any seam-wrapping block is listed last.',
      },
      {
        heading: '2. Translucent Ghost Halo Around the Border',
        text: 'The faded outer border mirrors the opposite edge live so you can visually see (and click!) wrapped runs.',
      },
      {
        heading: '3. Slide the Grid Anytime with Pan ↻',
        text: 'Use the Pan ↻ arrows in the bottom bar to shift wrapped shapes right into the middle of the screen. The dashed amber line marks the original seam.',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 68" className="w-full h-16">
        <text x="48" y="40" textAnchor="end" fontSize="13" fontFamily="monospace" fontWeight="700" fill="var(--accent-primary)">
          ↻ 4
        </text>
        {[1, 1, 2, 0, 2, 1, 1].map((v, i) => {
          const x = 58 + i * 28;
          return (
            <g key={i}>
              <rect x={x} y={20} width={28} height={28} fill={v === 1 ? 'var(--ink-primary)' : 'var(--paper-surface)'} stroke="var(--paper-grid-major)" />
            </g>
          );
        })}
        <path d="M248,16 C255,4 65,4 72,16" fill="none" stroke="var(--accent-amber)" strokeWidth="2" strokeDasharray="4,2" />
      </svg>
    ),
  },

  fog_cages: {
    badge: 'Chapter 4 • Fogged Clues + Killer Cages',
    title: 'Partial Clues (? / Σ) & Sum Cages',
    summary:
      'Some line clues are shrouded in fog, so you combine line deductions with dotted Killer Sudoku regions!',
    rules: [
      {
        heading: '1. Mystery Run (?) & Line Total (Σ)',
        text: '• "?" means ONE unbroken group of at least 1 filled square (exact length hidden).\n• "Σ5" means 5 filled squares total in that entire line, split into any number of groups.',
      },
      {
        heading: '2. Dotted Colored Killer Cages',
        text: 'Each dotted region shows "current/target" filled squares inside that cage (e.g., "2/4" means 4 squares inside that cage must be filled).',
      },
      {
        heading: '3. Quick Cage Auto-Cross',
        text: 'Once a cage reaches its exact target (e.g., "4/4"), tap its corner number badge to cross out all remaining empty squares in that cage!',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 76" className="w-full h-20">
        <text x="58" y="34" textAnchor="end" fontSize="12" fontFamily="monospace" fontWeight="700" fill="var(--accent-primary)">2 ?</text>
        <text x="58" y="62" textAnchor="end" fontSize="12" fontFamily="monospace" fontWeight="700" fill="var(--accent-primary)">Σ3</text>
        {[0, 1, 2, 3].map((c) =>
          [0, 1].map((r) => (
            <rect key={`${r}_${c}`} x={68 + c * 32} y={14 + r * 28} width={32} height={28} fill="var(--paper-surface)" stroke="var(--paper-grid-minor)" />
          ))
        )}
        <rect x={71} y={17} width={58} height={50} fill="none" stroke="var(--cage-2)" strokeWidth="2" strokeDasharray="4,2" />
        <text x={75} y={27} fontSize="10" fontFamily="monospace" fontWeight="700" fill="var(--cage-2)">2/3</text>
      </svg>
    ),
  },

  single_island: {
    badge: 'Chapter 5 • Single Island + No 2×2',
    title: 'Connected Island & Pool Rules',
    summary:
      'Normal row and column clues apply, PLUS two global shape rules inspired by Nurikabe:',
    rules: [
      {
        heading: '1. One Single Connected Island',
        text: 'Every filled square on the board must connect up/down/left/right into ONE unbroken shape (diagonal-only touching does not connect!).',
      },
      {
        heading: '2. Zero 2×2 Solid Blocks Allowed',
        text: 'Nowhere on the grid can 4 filled squares form a solid 2×2 square.',
      },
      {
        heading: '3. Amber Pool-Guard Dots',
        text: 'In Cozy/Classic mode, whenever 3 squares of a 2×2 window are filled, an amber dot warns you that the 4th square must be crossed (×)!',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 76" className="w-full h-20">
        <text x="82" y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--accent-primary)">✓ Valid + Guard</text>
        <rect x={54} y={20} width={26} height={26} fill="var(--ink-primary)" />
        <rect x={82} y={20} width={26} height={26} fill="var(--ink-primary)" />
        <rect x={54} y={48} width={26} height={26} fill="var(--ink-primary)" />
        <rect x={82} y={48} width={26} height={26} fill="var(--paper-surface)" stroke="var(--paper-grid-major)" />
        <circle cx={95} cy={61} r="4.5" fill="var(--accent-amber)" />
        <text x="198" y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--accent-warm)">✕ Forbidden 2×2</text>
        <rect x={170} y={20} width={54} height={54} fill="var(--ink-primary)" stroke="var(--accent-warm)" strokeWidth="3" />
      </svg>
    ),
  },

  dual_linked: {
    badge: 'Chapter 6 • Dual-Grid Linked',
    title: 'Solving Two Linked Grids Together',
    summary:
      'Grid A and Grid B are solved side-by-side (or layered with Onion-Skin) and merge into a two-color illustration when finished!',
    rules: [
      {
        heading: '1. Shading One Grid Auto-Crosses the Other (■ → ×)',
        text: 'A square shaded (■) on Grid A cannot also be shaded on Grid B—shading one automatically places an amber × on the partner grid (and un-shading removes it!).',
      },
      {
        heading: '2. Why Doesn’t × Auto-Shade the Partner Grid?',
        text: 'Empty background squares are empty (×) on BOTH grids at the same time! So marking × on Grid A leaves Grid B open to be either ■ or ×.',
      },
      {
        heading: '3. Shared Row Sums (Σ) & Onion-Skin',
        text: 'When an "A+B" column appears between grids, "Σ5" counts shaded squares across Grid A + Grid B combined. Toggle "Onion-Skin" anytime to preview the partner grid underneath!',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 68" className="w-full h-16">
        <rect x={44} y={16} width={36} height={36} fill="var(--ink-primary)" />
        <text x="62" y="64" textAnchor="middle" fontSize="10" fontFamily="monospace" fill="var(--ink-muted)">Grid A (Filled)</text>
        <text x="140" y="38" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--accent-primary)">⟹ Auto × ⟹</text>
        <rect x={200} y={16} width={36} height={36} fill="var(--paper-surface)" stroke="var(--paper-grid-major)" strokeWidth="1.5" />
        <path d="M210,26 L226,42 M226,26 L210,42" stroke="var(--accent-amber)" strokeWidth="2.5" strokeLinecap="round" />
        <text x="218" y="64" textAnchor="middle" fontSize="10" fontFamily="monospace" fill="var(--ink-muted)">Grid B (Locked)</text>
      </svg>
    ),
  },

  hybrid_remix: {
    badge: 'Hybrid Boss Puzzle',
    title: 'Combined Torus + Single Island Remix',
    summary:
      'This boss puzzle combines Wrap-Around Torus edges (↻) with Single-Island connectivity and No 2×2 Solid Blocks!',
    rules: [
      {
        heading: '1. Your Island Can Bridge Across Screen Edges!',
        text: 'Filled squares on the far left connect directly to filled squares on the far right (and top connects to bottom) to form 1 single loop!',
      },
      {
        heading: '2. Watch for Wrapped 2×2 Blocks Across Seams',
        text: 'Even across the wrap-around seam, 4 filled squares cannot form a 2×2 solid block. Use the Ghost Halo and Pan ↻ buttons to inspect seam connections.',
      },
    ],
    diagram: (
      <svg viewBox="0 0 280 56" className="w-full h-14">
        <text x="140" y="33" textAnchor="middle" fontSize="13" fontFamily="monospace" fontWeight="700" fill="var(--accent-primary)">
          ↻ Torus Edges + 1 Connected Island + No 2×2
        </text>
      </svg>
    ),
  },
};

export const ModeTutorialModal: React.FC<ModeTutorialModalProps> = ({
  category,
  level,
  verificationMode,
  onClose,
}) => {
  const info =
    category === 'custom_keepsake' ||
    verificationMode ||
    (level && isCustomOrCommunityLevel(level))
      ? buildCustomTutorialContent(level, verificationMode)
      : TUTORIALS[category];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="max-w-lg w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-500/15 text-[var(--accent-primary)]">
            <BookOpen className="w-3.5 h-3.5" />
            {info.badge}
          </span>
          <span className="text-xs text-[var(--ink-muted)]">
            Re-open anytime via “Rules”
          </span>
        </div>

        <div>
          <h2 className="text-lg font-extrabold tracking-tight">{info.title}</h2>
          <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
            {info.summary}
          </p>
        </div>

        {/* Visual Mini Diagram */}
        <div className="rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] px-3 py-2">
          {info.diagram}
        </div>

        {/* Step-by-Step Bullet Rules */}
        <div className="space-y-2.5">
          {info.rules.map((r, i) => (
            <div
              key={i}
              className="rounded-xl bg-[var(--paper-bg)] border border-[var(--paper-border)] px-3.5 py-2.5 space-y-0.5"
            >
              <div className="text-xs font-bold text-[var(--ink-primary)]">
                {r.heading}
              </div>
              <div className="text-xs text-[var(--ink-muted)] whitespace-pre-line leading-relaxed">
                {r.text}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 px-4 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-sm font-bold flex items-center justify-center gap-2 hover:opacity-90 transition"
        >
          <Check className="w-4 h-4" />
          Got It — Let’s Solve!
        </button>
      </div>
    </div>
  );
};
