import React, { useEffect, useState } from 'react';
import { EligramLevel, PixelArtReveal } from '../../types/eligram';
import { PixelArtRevealView } from './PixelArtRevealView';

export { PixelArtRevealView };
import {
  computeEarnedStars,
  formatClock,
  getLevelParSeconds,
} from '../../utils/mastery';
import {
  fetchDailyLeaderboardWithRank,
  fetchLevelLeaderboardWithRank,
  getCachedDailyLeaderboard,
  getCachedLeaderboard,
  getCachedMyDailyRank,
  getCachedMyLeaderboardRank,
  getSavedPlayerNickname,
  LeaderboardEntry,
  PersonalLeaderboardRank,
  submitCommunityClear,
  submitDailyClear,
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
  Flame,
  Copy,
} from 'lucide-react';

interface PixelArtRevealModalProps {
  level: EligramLevel;
  reveal: PixelArtReveal;
  elapsedSeconds: number;
  hintsUsed?: number;
  earnedStars?: 1 | 2 | 3;
  isReplayRun?: boolean;
  dailyStreak?: number;
  unlimitedHearts?: 1 | 2 | 3;
  unlimitedRunScore?: number;
  unlimitedBestStreak?: number;
  closeLabel?: string;
  initialLiked?: boolean;
  isBookmarked?: boolean;
  onLikeToggled?: (liked: boolean, likesCount: number) => void;
  onToggleBookmark?: () => void;
  onReplayLevel?: () => void;
  onCloseToHub: () => void;
  onNextLevel?: () => void;
}

export const PixelArtRevealModal: React.FC<PixelArtRevealModalProps> = ({
  level,
  reveal,
  elapsedSeconds,
  hintsUsed = 0,
  earnedStars,
  isReplayRun = false,
  dailyStreak,
  unlimitedHearts = 3,
  unlimitedRunScore = 1,
  unlimitedBestStreak = 1,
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
  const daily = level.dailyMeta;
  const unl = level.unlimitedMeta;
  const isUnverifiedCommunity = !!comm && comm.isVerified === false;
  const [liked, setLiked] = useState<boolean>(initialLiked);
  const [likesCount, setLikesCount] = useState<number>(comm?.likesCount ?? 0);
  const [copiedSeed, setCopiedSeed] = useState<boolean>(false);
  const [playerName, setPlayerName] = useState<string>(() =>
    getSavedPlayerNickname()
  );
  const initialCachedBoard = daily
    ? getCachedDailyLeaderboard(daily.dailyDate)
    : comm && !isUnverifiedCommunity
    ? getCachedLeaderboard(comm.dbId)
    : [];
  const initialCachedRank = daily
    ? getCachedMyDailyRank(daily.dailyDate)
    : comm && !isUnverifiedCommunity
    ? getCachedMyLeaderboardRank(comm.dbId)
    : null;
  const hasInitialCache = initialCachedBoard !== null;

  const [postingScore, setPostingScore] = useState(false);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(() =>
    Boolean((daily || (comm && !isUnverifiedCommunity)) && !hasInitialCache)
  );
  const [scorePosted, setScorePosted] = useState<boolean>(() =>
    Boolean(
      initialCachedRank !== null ||
        (initialCachedBoard && initialCachedBoard.some((r) => r.isMe))
    )
  );
  const [scoreError, setScoreError] = useState('');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(
    () => initialCachedBoard ?? []
  );
  const [myRank, setMyRank] = useState<PersonalLeaderboardRank | null>(
    () => initialCachedRank
  );

  const [socialTab, setSocialTab] = useState<'leaderboard' | 'comments'>(
    isUnverifiedCommunity ? 'comments' : 'leaderboard'
  );
  const [commentsCount, setCommentsCount] = useState<number>(
    comm?.commentsCount ?? 0
  );

  useEffect(() => {
    let cancelled = false;
    if (daily) {
      const cachedNow = getCachedDailyLeaderboard(daily.dailyDate);
      if (cachedNow === null) {
        setLeaderboardLoading(true);
      }
      fetchDailyLeaderboardWithRank(daily.dailyDate)
        .then((res) => {
          if (cancelled) return;
          setLeaderboard(res.entries);
          setMyRank(res.myRank);
          if (res.myRank || res.entries.some((r) => r.isMe)) {
            setScorePosted(true);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLeaderboardLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (!comm || isUnverifiedCommunity) {
      setLeaderboardLoading(false);
      return;
    }
    const cachedComm = getCachedLeaderboard(comm.dbId);
    if (cachedComm === null) {
      setLeaderboardLoading(true);
    }
    fetchLevelLeaderboardWithRank(comm.dbId)
      .then((res) => {
        if (cancelled) return;
        setLeaderboard(res.entries);
        setMyRank(res.myRank);
        if (res.myRank || res.entries.some((r) => r.isMe)) {
          setScorePosted(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLeaderboardLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [comm?.dbId, daily?.dailyDate, isUnverifiedCommunity]);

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
    if ((!comm && !daily) || !noHintsMet) return;
    const trimmed = playerName.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setScoreError('Enter a nickname between 2 and 24 characters.');
      return;
    }
    setPostingScore(true);
    setScoreError('');
    try {
      if (daily) {
        await submitDailyClear({
          dailyDate: daily.dailyDate,
          playerName: trimmed,
          clearSeconds: elapsedSeconds,
          hintsUsed: 0,
          parSeconds,
          solutionHash: level.solutionHash,
        });
        setScorePosted(true);
        const updated = await fetchDailyLeaderboardWithRank(daily.dailyDate);
        setLeaderboard(updated.entries);
        setMyRank(updated.myRank);
      } else if (comm) {
        await submitCommunityClear({
          levelDbId: comm.dbId,
          playerName: trimmed,
          clearSeconds: elapsedSeconds,
          hintsUsed: 0,
          solutionHash: level.solutionHash,
          incrementClear: false,
        });
        setScorePosted(true);
        const updated = await fetchLevelLeaderboardWithRank(comm.dbId);
        setLeaderboard(updated.entries);
        setMyRank(updated.myRank);
      }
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
        <div className="w-full flex items-center justify-between text-xs text-[var(--ink-muted)] mb-2.5 gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-500/15 text-[var(--accent-primary)] font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              {comm
                ? `${comm.shortCode} • @${comm.creatorName}`
                : daily
                ? `Daily • ${daily.dailyDate}`
                : reveal.collection}
            </span>
            {daily && dailyStreak !== undefined && dailyStreak > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                <Flame className="w-3.5 h-3.5 fill-current" />
                {dailyStreak}d Streak
              </span>
            )}
          </div>
          {unl ? (
            <span className="inline-flex items-center gap-1 shrink-0">
              {[1, 2, 3].map((n) => (
                <Heart
                  key={n}
                  className={`w-4 h-4 ${
                    n <= unlimitedHearts
                      ? 'fill-rose-500 text-rose-500'
                      : 'text-stone-300 dark:text-zinc-700'
                  }`}
                />
              ))}
            </span>
          ) : (
            <span className="font-mono font-semibold text-[var(--ink-primary)] shrink-0">
              {isUnverifiedCommunity
                ? formatClock(elapsedSeconds)
                : `${formatClock(elapsedSeconds)} • Goal ${formatClock(parSeconds)}`}
            </span>
          )}
        </div>

        {/* Unlimited Survival Run Banner vs 3-Star Mastery Rating Banner */}
        {unl ? (
          <div className="w-full rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] px-3 py-2.5 mb-3.5 flex items-center justify-around gap-2 text-xs">
            <div>
              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                Run Cleared
              </div>
              <div className="text-lg font-mono font-black text-[var(--ink-primary)]">
                {unlimitedRunScore}
              </div>
            </div>
            <div className="h-7 w-px bg-[var(--paper-border)]" />
            <div>
              <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                All-Time High
              </div>
              <div className="text-lg font-mono font-black text-[var(--ink-primary)]">
                {Math.max(unlimitedBestStreak, unlimitedRunScore)}
              </div>
            </div>
          </div>
        ) : !isUnverifiedCommunity ? (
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
        ) : null}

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
            {comm &&
            (!reveal.title?.trim() ||
              reveal.title.trim() === 'Our Favorite Memory' ||
              reveal.title.trim() === 'Untitled Puzzle')
              ? comm.publicTitle
              : reveal.title}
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
          {unl && (
            <button
              onClick={() => {
                navigator.clipboard
                  ?.writeText(unl.seedCode)
                  .then(() => {
                    setCopiedSeed(true);
                    setTimeout(() => setCopiedSeed(false), 1800);
                  })
                  .catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--paper-border)] font-mono font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
            >
              {copiedSeed ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  Copied {unl.seedCode}
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Seed: {unl.seedCode}
                </>
              )}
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

        {/* Community / Daily Social Section */}
        {(comm || daily) && (
          <div className="mt-4 w-full rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3 text-left space-y-2.5">
            {isUnverifiedCommunity && comm ? (
              <>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)] pb-1 border-b border-[var(--paper-border)]">
                  <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Comments ({commentsCount})
                </div>
                <LevelCommentsFeed
                  levelDbId={comm.dbId}
                  compact={true}
                  onCommentsCountChange={(cnt) => setCommentsCount(cnt)}
                />
              </>
            ) : (
              <>
                {comm ? (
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
                      Top 50
                      {leaderboardLoading && leaderboard.length === 0
                        ? ''
                        : ` (${leaderboard.length})`}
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
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)] pb-1 border-b border-[var(--paper-border)]">
                    <Trophy className="w-3.5 h-3.5 text-amber-500" />
                    Global Daily Top 50
                    {leaderboardLoading && leaderboard.length === 0
                      ? ''
                      : ` (${leaderboard.length})`}
                  </div>
                )}

                {socialTab === 'leaderboard' || daily ? (
                  leaderboardLoading ? (
                    <div className="py-3.5 flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
                      <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[var(--accent-primary)] border-t-transparent animate-spin" />
                      <span>Loading leaderboard...</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                          {myRank
                            ? `Your Rank: #${myRank.rank} of ${myRank.totalEntries} (${formatClock(
                                myRank.clearSeconds
                              )})`
                            : '0-Hint Speed Rankings'}
                        </span>
                        {(scorePosted ||
                          myRank !== null ||
                          leaderboard.some((r) => r.isMe)) && (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
                            <Check className="w-3 h-3" /> Posted
                          </span>
                        )}
                      </div>

                      {isReplayRun ? (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {myRank ? (
                            <>
                              Your first finish (
                              <strong>{formatClock(myRank.clearSeconds)}</strong>) is
                              locked on the Leaderboard. Replays count for personal ★
                              mastery!
                            </>
                          ) : (
                            <>
                              Replay run — only your first finish qualifies for the
                              Leaderboard (personal ★ mastery still updates!).
                            </>
                          )}
                        </p>
                      ) : (scorePosted ||
                          myRank !== null ||
                          leaderboard.some((r) => r.isMe)) &&
                        myRank ? (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          First finish locked in at{' '}
                          <strong>{formatClock(myRank.clearSeconds)}</strong> as{' '}
                          <strong>@{myRank.playerName}</strong>!
                        </p>
                      ) : scorePosted || leaderboard.some((r) => r.isMe) ? (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          First finish posted to the Leaderboard!
                        </p>
                      ) : noHintsMet ? (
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
                              : `Post ${formatClock(elapsedSeconds)}`}
                          </button>
                        </form>
                      ) : (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          Only <strong>0-Hint</strong> first clears qualify for the
                          Leaderboard.
                        </p>
                      )}

                      {scoreError && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          {scoreError}
                        </p>
                      )}

                      {leaderboard.length > 0 ? (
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
                      ) : (
                        <p className="text-[11px] text-[var(--ink-muted)] pt-1">
                          No 0-hint clears posted yet — be the first!
                        </p>
                      )}
                    </>
                  )
                ) : comm ? (
                  <LevelCommentsFeed
                    levelDbId={comm.dbId}
                    compact={true}
                    onCommentsCountChange={(cnt) => setCommentsCount(cnt)}
                  />
                ) : null}
              </>
            )}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="mt-4 w-full flex items-center gap-2">
          {onNextLevel ? (
            <>
              <button
                onClick={onCloseToHub}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--paper-border)] text-xs sm:text-sm font-medium hover:bg-[var(--paper-elevated)] transition"
              >
                {closeLabel}
              </button>
              {onReplayLevel && !isUnverifiedCommunity && stars < 3 && (
                <button
                  onClick={onReplayLevel}
                  className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs sm:text-sm font-semibold hover:bg-amber-500/20 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry for 3★
                </button>
              )}
              <button
                onClick={onNextLevel}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs sm:text-sm font-semibold hover:opacity-90 transition"
              >
                Next Puzzle
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              onClick={onCloseToHub}
              className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs sm:text-sm font-semibold hover:opacity-90 transition"
            >
              {closeLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
