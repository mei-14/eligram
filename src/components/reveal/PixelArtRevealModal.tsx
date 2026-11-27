import React, { useEffect, useState } from 'react';
import { EligramLevel, PixelArtReveal } from '../../types/eligram';
import { buildTopologyGraph } from '../../engine/topology';
import {
  computeEarnedStars,
  formatClock,
  getLevelParSeconds,
} from '../../utils/mastery';
import {
  fetchLevelLeaderboard,
  getSavedPlayerNickname,
  LeaderboardEntry,
  submitCommunityClear,
  toggleCommunityLike,
} from '../../services/communityService';
import { LevelCommentsFeed } from '../community/LevelCommentsFeed';
import {
  Sparkles,
  Camera,
  Grid2x2,
  ArrowRight,
  MapPin,
  Calendar,
  Star,
  Trophy,
  Heart,
  RotateCcw,
  Check,
  Bookmark,
  MessageSquare,
} from 'lucide-react';

interface PixelArtRevealModalProps {
  level: EligramLevel;
  reveal: PixelArtReveal;
  elapsedSeconds: number;
  hintsUsed?: number;
  earnedStars?: 1 | 2 | 3;
  closeLabel?: string;
  initialLiked?: boolean;
  isBookmarked?: boolean;
  onLikeToggled?: (liked: boolean, likesCount: number) => void;
  onToggleBookmark?: () => void;
  onReplayLevel?: () => void;
  onCloseToHub: () => void;
  onNextLevel?: () => void;
}

export const PixelArtRevealView: React.FC<{
  level: EligramLevel;
  reveal: PixelArtReveal;
  roundedMosaic?: boolean;
  sizePx?: number;
  fluid?: boolean;
}> = ({ level, reveal, roundedMosaic = false, sizePx = 220, fluid = false }) => {
  const palette = reveal.dualMergedPalette ?? reveal.palette;
  const grid = reveal.dualMergedGrid ?? reveal.colorGrid;

  if (level.topology.kind === 'hex') {
    const R = level.topology.radius;
    const graph = buildTopologyGraph(level.topology);
    const hexR = sizePx / (2 * R * 1.68);
    const cx0 = sizePx / 2;
    const cy0 = sizePx / 2;
    const poly = (cx: number, cy: number, rad: number) => {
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
        {graph.coords.map((c) => {
          const x = cx0 + hexR * Math.sqrt(3) * (c.q! + c.r / 2);
          const y = cy0 + hexR * 1.5 * c.r;
          const color = palette[grid[c.index] ?? 0] || '#1C1917';
          return (
            <polygon
              key={c.index}
              points={poly(x, y, roundedMosaic ? hexR - 1.2 : hexR + 0.35)}
              fill={color}
            />
          );
        })}
      </svg>
    );
  }

  const W = level.topology.width;
  const H = level.topology.height;
  const cellW = sizePx / W;
  const cellH = sizePx / H;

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
          const pad = roundedMosaic ? Math.max(0.8, cellW * 0.08) : 0;
          return (
            <rect
              key={idx}
              x={c * cellW + pad}
              y={r * cellH + pad}
              width={cellW - 2 * pad + (roundedMosaic ? 0 : 0.4)}
              height={cellH - 2 * pad + (roundedMosaic ? 0 : 0.4)}
              rx={roundedMosaic ? Math.max(2, cellW * 0.24) : 0}
              fill={color}
            />
          );
        })
      )}
    </svg>
  );
};

export const PixelArtRevealModal: React.FC<PixelArtRevealModalProps> = ({
  level,
  reveal,
  elapsedSeconds,
  hintsUsed = 0,
  earnedStars,
  closeLabel = 'Scrapbook Hub',
  initialLiked = false,
  isBookmarked = false,
  onLikeToggled,
  onToggleBookmark,
  onReplayLevel,
  onCloseToHub,
  onNextLevel,
}) => {
  const [roundedMosaic, setRoundedMosaic] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);

  const parSeconds = getLevelParSeconds(level);
  const stars =
    earnedStars ?? computeEarnedStars(elapsedSeconds, hintsUsed, parSeconds);
  const noHintsMet = hintsUsed === 0;
  const parMet = elapsedSeconds <= parSeconds;

  const comm = level.communityMeta;
  const [liked, setLiked] = useState<boolean>(initialLiked);
  const [likesCount, setLikesCount] = useState<number>(comm?.likesCount ?? 0);
  const [playerName, setPlayerName] = useState<string>(() =>
    getSavedPlayerNickname()
  );
  const [postingScore, setPostingScore] = useState(false);
  const [scorePosted, setScorePosted] = useState(false);
  const [scoreError, setScoreError] = useState('');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [socialTab, setSocialTab] = useState<'leaderboard' | 'comments'>(
    'leaderboard'
  );
  const [commentsCount, setCommentsCount] = useState<number>(
    comm?.commentsCount ?? 0
  );

  useEffect(() => {
    if (!comm) return;
    fetchLevelLeaderboard(comm.dbId)
      .then((rows) => {
        setLeaderboard(rows);
        if (rows.some((r) => r.isMe)) setScorePosted(true);
      })
      .catch(() => {});
  }, [comm?.dbId]);

  const handleToggleLike = async () => {
    if (!comm) return;
    try {
      const res = await toggleCommunityLike(comm.dbId);
      setLiked(res.liked);
      setLikesCount(res.likesCount);
      onLikeToggled?.(res.liked, res.likesCount);
    } catch {
      // ignore transient network error
    }
  };

  const handlePostLeaderboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comm || !noHintsMet) return;
    const trimmed = playerName.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setScoreError('Enter a nickname between 2 and 24 characters.');
      return;
    }
    setPostingScore(true);
    setScoreError('');
    try {
      await submitCommunityClear({
        levelDbId: comm.dbId,
        playerName: trimmed,
        clearSeconds: elapsedSeconds,
        hintsUsed: 0,
        solutionHash: level.solutionHash,
        incrementClear: false,
      });
      setScorePosted(true);
      const updated = await fetchLevelLeaderboard(comm.dbId);
      setLeaderboard(updated);
    } catch (err) {
      setScoreError(err instanceof Error ? err.message : 'Failed to post time.');
    } finally {
      setPostingScore(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="animate-polaroid max-w-md w-full my-auto rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 flex flex-col items-center text-center max-h-[92vh] overflow-y-auto">
        {/* Header Stamp */}
        <div className="w-full flex items-center justify-between text-xs text-[var(--ink-muted)] mb-2.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-500/15 text-[var(--accent-primary)] font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            {comm ? `${comm.shortCode} • @${comm.creatorName}` : reveal.collection}
          </span>
          <span className="font-mono font-semibold text-[var(--ink-primary)]">
            {formatClock(elapsedSeconds)} • Goal {formatClock(parSeconds)}
          </span>
        </div>

        {/* 3-Star Mastery Rating Banner */}
        <div className="w-full rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] px-3 py-2.5 mb-3.5 flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={`w-6 h-6 transition-transform ${
                  n <= stars
                    ? 'fill-amber-400 text-amber-500 scale-105'
                    : 'text-stone-300 dark:text-zinc-700'
                }`}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium">
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              ★ Solved
            </span>
            <span
              className={`px-2 py-0.5 rounded-full ${
                noHintsMet
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-stone-500/10 text-[var(--ink-muted)] line-through'
              }`}
            >
              ★ 0 Hints {noHintsMet ? '✓' : `(${hintsUsed} used)`}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full ${
                parMet
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-stone-500/10 text-[var(--ink-muted)] line-through'
              }`}
            >
              ★ Under {formatClock(parSeconds)}
            </span>
          </div>
        </div>

        {/* Polaroid Picture Frame */}
        <div className="p-3.5 pb-4 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 shadow-md flex flex-col items-center w-full max-w-[276px]">
          <div className="animate-bloom relative overflow-hidden rounded-lg">
            {showPhoto && reveal.referencePhotoDataUrl ? (
              <img
                src={reveal.referencePhotoDataUrl}
                alt={reveal.title}
                className="w-[224px] h-[224px] object-cover rounded-lg"
              />
            ) : (
              <PixelArtRevealView
                level={level}
                reveal={reveal}
                roundedMosaic={roundedMosaic}
                sizePx={224}
              />
            )}
          </div>

          <h2 className="mt-3.5 text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100">
            {reveal.title}
          </h2>
          {(reveal.date || reveal.location) && (
            <div className="mt-1.5 flex items-center justify-center gap-3 text-xs text-stone-500 dark:text-stone-400">
              {reveal.date && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {reveal.date}
                </span>
              )}
              {reveal.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {reveal.location}
                </span>
              )}
            </div>
          )}
          {reveal.note && (
            <p className="mt-2 text-xs italic text-stone-600 dark:text-stone-300 leading-relaxed px-2">
              “{reveal.note}”
            </p>
          )}
        </div>

        {/* Style / Photo / Like Controls */}
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs">
          <button
            onClick={() => setRoundedMosaic((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
          >
            <Grid2x2 className="w-3.5 h-3.5" />
            {roundedMosaic ? 'Crisp Pixels' : 'Mosaic Tiles'}
          </button>
          {reveal.referencePhotoDataUrl && (
            <button
              onClick={() => setShowPhoto((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--paper-border)] text-[var(--accent-primary)] font-medium transition"
            >
              <Camera className="w-3.5 h-3.5" />
              {showPhoto ? 'Show Pixel Art' : 'Original Photo'}
            </button>
          )}
          {comm && (
            <>
              <button
                onClick={handleToggleLike}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition ${
                  liked
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                    : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-rose-500'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
                {likesCount} {likesCount === 1 ? 'Like' : 'Likes'}
              </button>
              {onToggleBookmark && (
                <button
                  onClick={onToggleBookmark}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition ${
                    isBookmarked
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                      : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-amber-500'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                  />
                  {isBookmarked ? 'Bookmarked' : 'Bookmark'}
                </button>
              )}
            </>
          )}
        </div>

        {/* Community Top 50 Leaderboard + Finishers' Guestbook Tabs */}
        {comm && (
          <div className="mt-4 w-full rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3 text-left space-y-2.5">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--paper-surface)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setSocialTab('leaderboard')}
                className={`py-1.5 rounded-md inline-flex items-center justify-center gap-1.5 transition ${
                  socialTab === 'leaderboard'
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                Top 50 ({leaderboard.length})
              </button>
              <button
                type="button"
                onClick={() => setSocialTab('comments')}
                className={`py-1.5 rounded-md inline-flex items-center justify-center gap-1.5 transition ${
                  socialTab === 'comments'
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Comments ({commentsCount})
              </button>
            </div>

            {socialTab === 'leaderboard' ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    0-Hint Speed Rankings
                  </span>
                  {scorePosted && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
                      <Check className="w-3 h-3" /> Posted
                    </span>
                  )}
                </div>

                {noHintsMet ? (
                  <form onSubmit={handlePostLeaderboard} className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="Your nickname for leaderboard..."
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[var(--paper-surface)] border border-[var(--paper-border)] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={postingScore}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50 shrink-0"
                    >
                      {postingScore
                        ? 'Posting...'
                        : scorePosted
                        ? 'Update PB'
                        : `Post ${formatClock(elapsedSeconds)}`}
                    </button>
                  </form>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Only <strong>0-Hint</strong> clears qualify for the Speed
                    Leaderboard. Replay without hints to post a ranked time!
                  </p>
                )}

                {scoreError && (
                  <p className="text-[11px] text-rose-600 font-medium">
                    {scoreError}
                  </p>
                )}

                {leaderboard.length > 0 && (
                  <div className="space-y-1 pt-1 max-h-40 overflow-y-auto">
                    {leaderboard.map((entry, idx) => (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between text-xs px-2 py-1 rounded-lg ${
                          entry.isMe
                            ? 'bg-teal-500/15 font-bold text-[var(--accent-primary)]'
                            : 'bg-[var(--paper-surface)]'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono text-[var(--ink-muted)] mr-1.5">
                            #{idx + 1}
                          </span>
                          @{entry.playerName}
                        </span>
                        <span className="font-mono shrink-0 flex items-center gap-1.5">
                          <span className="text-amber-500 text-[10px]">
                            {'★'.repeat(entry.stars)}
                          </span>
                          {formatClock(entry.clearSeconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <LevelCommentsFeed
                levelDbId={comm.dbId}
                compact={true}
                onCommentsCountChange={(cnt) => setCommentsCount(cnt)}
              />
            )}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="mt-4 w-full flex items-center gap-2">
          <button
            onClick={onCloseToHub}
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--paper-border)] text-xs sm:text-sm font-medium hover:bg-[var(--paper-elevated)] transition"
          >
            {closeLabel}
          </button>
          {stars < 3 && onReplayLevel && (
            <button
              onClick={onReplayLevel}
              className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs sm:text-sm font-semibold hover:bg-amber-500/20 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry for 3★
            </button>
          )}
          {onNextLevel && (
            <button
              onClick={onNextLevel}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs sm:text-sm font-semibold hover:opacity-90 transition"
            >
              Next Level
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
