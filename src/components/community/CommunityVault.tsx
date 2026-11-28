import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EligramSaveState } from '../../types/eligram';
import {
  CommunityCommentEntry,
  CommunityLevelRecord,
  CommunitySortBy,
  fetchCommunityLevels,
  fetchLevelLeaderboardWithRank,
  fetchThreadComments,
  flushPendingCommunityClears,
  getCachedCommunityLevels,
  getCachedLeaderboard,
  getCachedMyLeaderboardRank,
  getSavedPlayerNickname,
  isUsingOfflineVaultFallback,
  LeaderboardEntry,
  moderateThreadComment,
  PersonalLeaderboardRank,
  prefetchThreadComments,
  toggleCommunityLike,
  unpublishCommunityLevel,
  updateCommunityLevelMeta,
} from '../../services/communityService';
import { computeEarnedStars, formatClock } from '../../utils/mastery';
import { PixelArtRevealView } from '../reveal/PixelArtRevealModal';
import { LevelCommentsFeed } from './LevelCommentsFeed';
import {
  ArrowLeft,
  Globe,
  Search,
  Heart,
  Trophy,
  Play,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  MoreHorizontal,
  User,
  Star,
  Lock,
  X,
  Trash2,
  Copy,
  Check,
  Zap,
  Bookmark,
  MessageSquare,
  WifiOff,
  Pencil,
  Eye,
  RotateCcw,
} from 'lucide-react';

interface CommunityVaultProps {
  saveState: EligramSaveState;
  onToggleBookmark: (levelDbId: string) => void;
  onRenameUsername: (newName: string) => Promise<void>;
  onPlayCommunityLevel: (
    record: CommunityLevelRecord,
    mode?: 'play' | 'view' | 'replay'
  ) => void;
  onOpenStudio: () => void;
  onBackToHub: () => void;
}

export const CommunityVault: React.FC<CommunityVaultProps> = ({
  saveState,
  onToggleBookmark,
  onRenameUsername,
  onPlayCommunityLevel,
  onOpenStudio,
  onBackToHub,
}) => {
  const [records, setRecords] = useState<CommunityLevelRecord[]>(
    () => getCachedCommunityLevels('newest') ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCachedCommunityLevels('newest') === null
  );
  const [loadError, setLoadError] = useState<string>('');
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined'
      ? !navigator.onLine || isUsingOfflineVaultFallback()
      : false
  );

  const [sortBy, setSortBy] = useState<CommunitySortBy>('newest');
  const [showBookmarkedOnly, setShowBookmarkedOnly] = useState<boolean>(false);
  const [showMineOnly, setShowMineOnly] = useState<boolean>(false);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tierFilter, setTierFilter] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bookmarkedSet = useMemo(
    () => new Set(saveState.bookmarkedCommunityIds ?? []),
    [saveState.bookmarkedCommunityIds]
  );

  // Leaderboard Modal State
  const [leaderboardTarget, setLeaderboardTarget] =
    useState<CommunityLevelRecord | null>(null);
  const [leaderboardEntries, setLeaderboardEntries] = useState<
    LeaderboardEntry[]
  >([]);
  const [myLeaderboardRank, setMyLeaderboardRank] =
    useState<PersonalLeaderboardRank | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState<boolean>(false);

  // Username Change Modal State
  const [showRenameModal, setShowRenameModal] = useState<boolean>(false);
  const [renameInput, setRenameInput] = useState<string>('');
  const [renamingBusy, setRenamingBusy] = useState<boolean>(false);
  const [renameError, setRenameError] = useState<string>('');
  const currentUsername = saveState.displayName || getSavedPlayerNickname();

  // Creator Manage Modal State (Automatic Creator Ownership — No PIN Required)
  const [creatorTarget, setCreatorTarget] =
    useState<CommunityLevelRecord | null>(null);
  const [creatorTab, setCreatorTab] = useState<'edit' | 'comments' | 'unpublish'>(
    'edit'
  );
  const [cmdPublicTitle, setCmdPublicTitle] = useState<string>('');
  const [cmdParSeconds, setCmdParSeconds] = useState<number>(120);
  const [cmdBusy, setCmdBusy] = useState<boolean>(false);
  const [cmdError, setCmdError] = useState<string>('');
  const [modComments, setModComments] = useState<CommunityCommentEntry[] | null>(
    null
  );
  const [loadingModComments, setLoadingModComments] = useState<boolean>(false);

  // Comments Modal State
  const [commentsTarget, setCommentsTarget] =
    useState<CommunityLevelRecord | null>(null);

  const loadLevels = useCallback(
    async (manualRefresh = false) => {
      const cached = getCachedCommunityLevels(sortBy);
      if (cached && !manualRefresh) {
        setRecords(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setLoadError('');
      try {
        const list = await fetchCommunityLevels({ sortBy });
        setRecords(list);
        setIsOffline(
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
            isUsingOfflineVaultFallback()
        );
      } catch (err) {
        setIsOffline(typeof navigator !== 'undefined' && !navigator.onLine);
        if (!cached) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Could not reach Community Vault server.'
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [sortBy]
  );

  useEffect(() => {
    loadLevels();
  }, [loadLevels]);

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => {
      setIsOffline(false);
      void flushPendingCommunityClears().finally(() => {
        void loadLevels(true);
      });
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [loadLevels]);

  const myPuzzlesCount = useMemo(
    () => records.filter((r) => r.isMine).length,
    [records]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (showMineOnly && !rec.isMine) return false;
      if (showBookmarkedOnly && !bookmarkedSet.has(rec.id)) return false;
      if (verifiedOnly && !rec.isVerified) return false;
      if (tierFilter !== null && rec.difficultyTier !== tierFilter) return false;
      if (!q) return true;
      return (
        rec.shortCode.toLowerCase().includes(q) ||
        rec.publicTitle.toLowerCase().includes(q) ||
        rec.creatorName.toLowerCase().includes(q.replace(/^@/, ''))
      );
    });
  }, [
    records,
    searchQuery,
    tierFilter,
    showMineOnly,
    showBookmarkedOnly,
    verifiedOnly,
    bookmarkedSet,
  ]);

  const handleLikeClick = async (
    e: React.MouseEvent,
    rec: CommunityLevelRecord
  ) => {
    e.stopPropagation();
    try {
      const res = await toggleCommunityLike(rec.id);
      setRecords((prev) =>
        prev.map((item) =>
          item.id === rec.id
            ? {
                ...item,
                likedByMe: res.liked,
                likesCount: res.likesCount,
                level: {
                  ...item.level,
                  communityMeta: item.level.communityMeta
                    ? { ...item.level.communityMeta, likesCount: res.likesCount }
                    : undefined,
                },
              }
            : item
        )
      );
    } catch {
      // ignore transient network error
    }
  };

  const handleOpenLeaderboard = async (
    e: React.MouseEvent,
    rec: CommunityLevelRecord
  ) => {
    e.stopPropagation();
    setLeaderboardTarget(rec);
    const cached = getCachedLeaderboard(rec.id);
    const cachedRank = getCachedMyLeaderboardRank(rec.id);
    if (cached !== null) {
      setLeaderboardEntries(cached);
      setMyLeaderboardRank(cachedRank);
      setLoadingLeaderboard(false);
      fetchLevelLeaderboardWithRank(rec.id)
        .then((res) => {
          setLeaderboardEntries(res.entries);
          setMyLeaderboardRank(res.myRank);
        })
        .catch(() => {});
      return;
    }
    setLoadingLeaderboard(true);
    setLeaderboardEntries([]);
    setMyLeaderboardRank(null);
    try {
      const res = await fetchLevelLeaderboardWithRank(rec.id);
      setLeaderboardEntries(res.entries);
      setMyLeaderboardRank(res.myRank);
    } catch {
      setLeaderboardEntries([]);
      setMyLeaderboardRank(null);
    } finally {
      setLoadingLeaderboard(false);
    }
  };

  const handleOpenRenameModal = () => {
    setRenameInput(saveState.displayName || getSavedPlayerNickname());
    setRenameError('');
    setShowRenameModal(true);
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setRenameError('Username must be between 2 and 24 characters.');
      return;
    }
    setRenamingBusy(true);
    setRenameError('');
    try {
      await onRenameUsername(trimmed);
      setShowRenameModal(false);
      void loadLevels(true);
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Could not update username.'
      );
    } finally {
      setRenamingBusy(false);
    }
  };

  const loadModerationComments = async (levelId: string) => {
    setLoadingModComments(true);
    setCmdError('');
    try {
      const list = await fetchThreadComments(levelId);
      setModComments(list);
    } catch (err) {
      setCmdError(
        err instanceof Error ? err.message : 'Failed to load comments.'
      );
    } finally {
      setLoadingModComments(false);
    }
  };

  const handleOpenCreatorCommands = (
    e: React.MouseEvent,
    rec: CommunityLevelRecord,
    initialTab: 'edit' | 'comments' | 'unpublish' = 'edit'
  ) => {
    e.stopPropagation();
    setCreatorTarget(rec);
    setCreatorTab(initialTab);
    setCmdPublicTitle(rec.publicTitle);
    setCmdParSeconds(rec.parSeconds);
    setCmdError('');
    setModComments(null);
    if (initialTab === 'comments') {
      void loadModerationComments(rec.id);
    }
  };

  const syncRecordCommentsCount = (levelId: string, nextCount: number) => {
    setRecords((prev) =>
      prev.map((r) =>
        r.id === levelId
          ? {
              ...r,
              commentsCount: nextCount,
              level: {
                ...r.level,
                communityMeta: r.level.communityMeta
                  ? { ...r.level.communityMeta, commentsCount: nextCount }
                  : undefined,
              },
            }
          : r
      )
    );
    setCommentsTarget((cur) =>
      cur && cur.id === levelId ? { ...cur, commentsCount: nextCount } : cur
    );
  };

  const handleOpenComments = (rec: CommunityLevelRecord) => {
    setCommentsTarget(rec);
  };

  const handleModerateDeleteComment = async (commentId: number) => {
    if (!creatorTarget) return;
    setCmdBusy(true);
    setCmdError('');
    try {
      const res = await moderateThreadComment({
        commentId,
        levelDbId: creatorTarget.id,
      });
      syncRecordCommentsCount(creatorTarget.id, res.commentsCount);
      setModComments((prev) =>
        prev
          ? prev.filter((c) => c.id !== commentId && c.parentId !== commentId)
          : null
      );
    } catch (err) {
      setCmdError(
        err instanceof Error ? err.message : 'Failed to remove comment.'
      );
    } finally {
      setCmdBusy(false);
    }
  };

  const handleExecuteUnpublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorTarget) return;
    setCmdBusy(true);
    setCmdError('');
    try {
      await unpublishCommunityLevel({
        levelDbId: creatorTarget.id,
      });
      setRecords((prev) => prev.filter((r) => r.id !== creatorTarget.id));
      setCreatorTarget(null);
    } catch (err) {
      setCmdError(
        err instanceof Error ? err.message : 'Failed to unpublish level.'
      );
    } finally {
      setCmdBusy(false);
    }
  };

  const handleExecuteUpdateMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorTarget) return;
    setCmdBusy(true);
    setCmdError('');
    try {
      await updateCommunityLevelMeta({
        levelDbId: creatorTarget.id,
        publicTitle: cmdPublicTitle,
        parSeconds: cmdParSeconds,
      });
      setRecords((prev) =>
        prev.map((r) =>
          r.id === creatorTarget.id
            ? {
                ...r,
                publicTitle: cmdPublicTitle.trim(),
                parSeconds: cmdParSeconds,
                level: {
                  ...r.level,
                  titlePreview: cmdPublicTitle.trim(),
                  parSeconds: cmdParSeconds,
                  communityMeta: r.level.communityMeta
                    ? {
                        ...r.level.communityMeta,
                        publicTitle: cmdPublicTitle.trim(),
                        parSeconds: cmdParSeconds,
                      }
                    : undefined,
                },
              }
            : r
        )
      );
      setCreatorTarget(null);
    } catch (err) {
      setCmdError(
        err instanceof Error ? err.message : 'Failed to update level settings.'
      );
    } finally {
      setCmdBusy(false);
    }
  };

  const handlePlay = (
    rec: CommunityLevelRecord,
    mode: 'play' | 'view' | 'replay' = 'play'
  ) => {
    onPlayCommunityLevel(rec, mode);
  };

  return (
    <div className="min-h-screen bg-[var(--paper-bg)] text-[var(--ink-primary)]">
      {/* Top Bar (Responsive 2-row on phones so heading never cuts off; 1-row on desktop) */}
      <header className="sticky top-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-b border-[var(--paper-border)] px-3.5 sm:px-8 py-2.5 sm:py-3.5">
        <div className="max-w-6xl mx-auto space-y-2 md:space-y-0">
          {/* Row 1: Back + Heading on Left, Refresh + Publish (and full nav on md+) on Right */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                onClick={onBackToHub}
                className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] transition shrink-0"
                title="Back to Scrapbook Hub"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <Globe className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--accent-primary)] shrink-0" />
                <h1 className="text-base sm:text-xl font-extrabold tracking-tight whitespace-nowrap">
                  Community Vault
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                onClick={() => {
                  setShowMineOnly((v) => !v);
                  if (!showMineOnly) setShowBookmarkedOnly(false);
                }}
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
                  showMineOnly
                    ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                    : 'border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)]'
                }`}
                title="Show puzzles created by you"
              >
                <User
                  className={`w-3.5 h-3.5 ${
                    showMineOnly ? 'text-white' : 'text-[var(--accent-primary)]'
                  }`}
                />
                <span>My Puzzles ({myPuzzlesCount})</span>
              </button>
              <button
                onClick={() => {
                  setShowBookmarkedOnly((v) => !v);
                  if (!showBookmarkedOnly) setShowMineOnly(false);
                }}
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
                  showBookmarkedOnly
                    ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                    : 'border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)]'
                }`}
                title="Show your bookmarked community puzzles"
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${
                    showBookmarkedOnly ? 'fill-current' : 'text-amber-500'
                  }`}
                />
                <span>Bookmarked ({bookmarkedSet.size})</span>
              </button>
              <button
                onClick={handleOpenRenameModal}
                className="hidden md:inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-full bg-[var(--paper-elevated)] hover:bg-[var(--paper-border)]/60 text-xs font-bold text-[var(--ink-primary)] transition group"
                title="Change your username across puzzles, leaderboards, and comments"
              >
                <span className="w-5 h-5 rounded-full bg-teal-500/15 text-[var(--accent-primary)] inline-flex items-center justify-center text-[10px] font-extrabold uppercase shrink-0">
                  {currentUsername ? (
                    currentUsername.trim().charAt(0)
                  ) : (
                    <User className="w-3 h-3" />
                  )}
                </span>
                <span className="max-w-[120px] truncate">
                  {currentUsername || 'Change Username'}
                </span>
                <Pencil className="w-3 h-3 text-[var(--ink-muted)] opacity-60 group-hover:opacity-100 group-hover:text-[var(--accent-primary)] transition shrink-0" />
              </button>
              <button
                onClick={() => loadLevels(true)}
                disabled={loading}
                className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] transition"
                title="Refresh Community Levels"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                onClick={onOpenStudio}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold shadow-sm hover:opacity-90 transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span className="sm:hidden">Publish</span>
                <span className="hidden sm:inline">Create & Publish</span>
              </button>
            </div>
          </div>

          {/* Row 2 (Mobile / Small Screens Only): Filters on Left + Compact Profile Chip on Right */}
          <div className="md:hidden flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => {
                  setShowMineOnly((v) => !v);
                  if (!showMineOnly) setShowBookmarkedOnly(false);
                }}
                className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${
                  showMineOnly
                    ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                    : 'border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-primary)]'
                }`}
                title="My Puzzles"
              >
                <User
                  className={`w-3 h-3 shrink-0 ${
                    showMineOnly ? 'text-white' : 'text-[var(--accent-primary)]'
                  }`}
                />
                <span>My Puzzles ({myPuzzlesCount})</span>
              </button>
              <button
                onClick={() => {
                  setShowBookmarkedOnly((v) => !v);
                  if (!showBookmarkedOnly) setShowMineOnly(false);
                }}
                className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${
                  showBookmarkedOnly
                    ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                    : 'border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-primary)]'
                }`}
                title="Bookmarked Puzzles"
              >
                <Bookmark
                  className={`w-3 h-3 shrink-0 ${
                    showBookmarkedOnly ? 'fill-current' : 'text-amber-500'
                  }`}
                />
                <span>Saved ({bookmarkedSet.size})</span>
              </button>
            </div>

            <button
              onClick={handleOpenRenameModal}
              className="min-w-0 inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-[var(--paper-elevated)] text-[11px] font-bold text-[var(--ink-primary)] active:scale-[0.99] transition"
              title="Change Username"
            >
              <span className="w-4 h-4 rounded-full bg-teal-500/15 text-[var(--accent-primary)] inline-flex items-center justify-center text-[9px] font-extrabold uppercase shrink-0">
                {currentUsername ? (
                  currentUsername.trim().charAt(0)
                ) : (
                  <User className="w-2.5 h-2.5" />
                )}
              </span>
              <span className="truncate max-w-[105px]">
                {currentUsername || 'Change Username'}
              </span>
              <Pencil className="w-2.5 h-2.5 text-[var(--ink-muted)] opacity-60 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* Search, Sort & Tier Filter Controls */}
      <div className="max-w-6xl mx-auto px-3.5 sm:px-8 pt-5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by #ELG code, clue title, or @creator..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] text-xs sm:text-sm"
            />
          </div>

          <div className="w-full md:w-auto flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] overflow-x-auto shrink-0">
            {(
              [
                { id: 'newest', label: 'Newest' },
                { id: 'most_liked', label: 'Most Liked' },
                { id: 'most_played', label: 'Most Played' },
                { id: 'hardest', label: 'Hardest' },
              ] as { id: CommunitySortBy; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSortBy(tab.id)}
                className={`grow md:grow-0 inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap text-center transition ${
                  sortBy === tab.id
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Difficulty Tier & Verified Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition border ${
              verifiedOnly
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-[var(--paper-surface)] border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
            title="Show only 0-Hint Creator Verified puzzles (with 3★ & Leaderboard)"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified Only
          </button>
          <button
            onClick={() => setTierFilter(null)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition ${
              tierFilter === null
                ? 'bg-teal-600 text-white'
                : 'bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-muted)]'
            }`}
          >
            All Ratings
          </button>
          {[
            { t: 1, name: 'T1 Gentle' },
            { t: 2, name: 'T2 Clever' },
            { t: 3, name: 'T3 Tricky' },
            { t: 4, name: 'T4 Expert' },
            { t: 5, name: 'T5 Grandmaster' },
          ].map((item) => (
            <button
              key={item.t}
              onClick={() =>
                setTierFilter((cur) => (cur === item.t ? null : item.t))
              }
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition ${
                tierFilter === item.t
                  ? 'bg-teal-600 text-white'
                  : 'bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Cards Grid */}
      <main className="max-w-6xl mx-auto px-3.5 sm:px-8 py-4 sm:py-5 space-y-3">
        {isOffline && records.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              Offline Mode — playing cached Community Vault levels. Any clears will sync
              when you reconnect!
            </span>
          </div>
        )}
        {loadError ? (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-6 text-center space-y-2">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">
              {loadError}
            </p>
            <button
              onClick={() => loadLevels(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
            >
              Retry Connection
            </button>
          </div>
        ) : loading && records.length === 0 ? (
          <div className="py-16 text-center text-sm font-mono text-[var(--ink-muted)]">
            Loading Community Vault levels...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="rounded-2xl bg-[var(--paper-surface)] border border-dashed border-[var(--paper-border)] p-10 text-center space-y-3">
            {showMineOnly ? (
              <>
                <User className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-base font-bold">
                    You Haven’t Published Any Puzzles Yet
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
                    Create a puzzle in the Custom Studio and publish it to see and manage
                    your creations here.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => setShowMineOnly(false)}
                    className="px-4 py-2 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
                  >
                    Show All Levels
                  </button>
                  <button
                    onClick={onOpenStudio}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 transition"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Create Puzzle
                  </button>
                </div>
              </>
            ) : showBookmarkedOnly ? (
              <>
                <Bookmark className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-base font-bold">No Bookmarked Puzzles Yet</h2>
                  <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
                    Click the bookmark icon on any community puzzle to save it here for
                    quick access anytime.
                  </p>
                </div>
                <button
                  onClick={() => setShowBookmarkedOnly(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold transition"
                >
                  Browse All Community Levels
                </button>
              </>
            ) : (
              <>
                <Globe className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-base font-bold">
                    {records.length === 0
                      ? 'Be the First Creator in the Community Vault!'
                      : 'No Matching Levels Found'}
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
                    {records.length === 0
                      ? 'Open the Custom Memory Studio, design a pixel-art Nonogram, beat it with 0 hints to earn the Verified stamp, and publish it here!'
                      : 'Try clearing your search filter or selecting All Ratings.'}
                  </p>
                </div>
                {records.length === 0 && (
                  <button
                    onClick={onOpenStudio}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 transition"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Open Custom Memory Studio
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-4">
            {filteredRecords.map((rec) => {
              const prog = saveState.progressByLevel[rec.level.id];
              const solved = prog?.status === 'solved' || rec.clearedByMe;
              const inProg = !solved && prog?.status === 'in_progress';
              const unlockedReveal = prog?.unlockedReveal;
              const earnedStars =
                solved && rec.isVerified
                  ? prog?.bestStars ??
                    (prog?.bestSeconds !== undefined ||
                    prog?.elapsedSeconds !== undefined
                      ? computeEarnedStars(
                          prog?.bestSeconds ?? prog?.elapsedSeconds ?? rec.parSeconds,
                          prog?.hintsUsed ?? 0,
                          rec.parSeconds
                        )
                      : 3)
                  : 0;
              const clearRate =
                rec.playsCount > 0
                  ? Math.min(
                      100,
                      Math.round((rec.clearsCount / rec.playsCount) * 100)
                    )
                  : 100;

              return (
                <div
                  key={rec.id}
                  className="rounded-xl sm:rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-2.5 sm:p-3.5 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-2 sm:gap-3"
                >
                  {/* Card Top Bar: Level ID + Verified + Creator Command Key */}
                  <div className="flex items-center justify-between gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard?.writeText(rec.shortCode);
                        setCopiedId(rec.id);
                        setTimeout(() => setCopiedId(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-[var(--paper-elevated)] font-mono text-[10px] sm:text-[11px] font-bold hover:text-[var(--accent-primary)] transition truncate"
                      title="Click to copy Level ID"
                    >
                      {rec.shortCode}
                      {copiedId === rec.id ? (
                        <Check className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {rec.isVerified && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold"
                          title={`Creator Verified with 0 hints in ${formatClock(
                            rec.creatorClearSeconds
                          )}`}
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span className="hidden sm:inline">Verified</span>
                        </span>
                      )}
                      {rec.isMine && (
                        <button
                          onClick={(e) => handleOpenCreatorCommands(e, rec)}
                          className="p-1 rounded-lg border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)] transition"
                          title="Manage Your Puzzle"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Spoiler-Free Blueprint or Unlocked Polaroid */}
                  <div className="w-full aspect-square rounded-lg sm:rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] flex flex-col items-center justify-center overflow-hidden relative p-1.5 sm:p-2">
                    {solved && unlockedReveal ? (
                      <PixelArtRevealView
                        level={rec.level}
                        reveal={unlockedReveal}
                        sizePx={158}
                        fluid={true}
                      />
                    ) : (
                      <div className="flex flex-col items-center text-center px-1.5 sm:px-3 space-y-1 sm:space-y-2">
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[var(--paper-surface)] border border-[var(--paper-border)] flex items-center justify-center">
                          {inProg ? (
                            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--accent-primary)]" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--ink-muted)]" />
                          )}
                        </div>
                        <span className="text-[11px] sm:text-xs font-mono font-bold leading-tight">
                          {rec.gridLabel}
                        </span>
                        <span className="text-[10px] sm:text-[11px] px-1.5 sm:px-2 py-0.5 rounded-full bg-teal-500/15 text-[var(--accent-primary)] font-semibold">
                          T{rec.difficultyTier} • {rec.difficultyLabel}
                        </span>
                        {rec.isVerified ? (
                          <>
                            <span className="text-[10px] sm:text-[11px] font-mono text-[var(--ink-muted)]">
                              3★ under {formatClock(rec.parSeconds)}
                            </span>
                            {rec.fastestClearSeconds && (
                              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                <Zap className="w-2.5 h-2.5" />
                                WR {formatClock(rec.fastestClearSeconds)} (@
                                {rec.fastestPlayerName})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] sm:text-[11px] text-[var(--ink-muted)]">
                            Casual • Unverified
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Title, Creator, Stars & Interactive Actions */}
                  <div className="space-y-1.5 sm:space-y-2">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <h3 className="text-xs sm:text-sm font-extrabold truncate">
                          {solved &&
                          unlockedReveal &&
                          unlockedReveal.title.trim() !== '' &&
                          unlockedReveal.title.trim() !== 'Our Favorite Memory' &&
                          unlockedReveal.title.trim() !== 'Untitled Puzzle'
                            ? unlockedReveal.title
                            : rec.publicTitle}
                        </h3>
                        {solved &&
                          (rec.isVerified ? (
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              {[1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                                    n <= earnedStars
                                      ? 'fill-amber-400 text-amber-500'
                                      : 'text-stone-300 dark:text-zinc-700'
                                  }`}
                                />
                              ))}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                              <Check className="w-2.5 h-2.5" />
                              Solved
                            </span>
                          ))}
                      </div>
                      <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-[var(--ink-muted)]">
                        <span className="truncate">@{rec.creatorName}</span>
                        <span
                          className="inline-flex items-center gap-1 shrink-0 font-mono text-[10px] sm:text-[11px]"
                          title={`${rec.playsCount} ${
                            rec.playsCount === 1 ? 'player' : 'players'
                          } (${clearRate}% clear rate)`}
                        >
                          <User className="w-3 h-3 shrink-0" />
                          <span>{rec.playsCount}</span>
                          <span>({clearRate}%)</span>
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => handleLikeClick(e, rec)}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 sm:px-2 sm:py-1.5 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold transition ${
                            rec.likedByMe
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                              : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-rose-500'
                          }`}
                          title="Like Level"
                        >
                          <Heart
                            className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                              rec.likedByMe ? 'fill-current' : ''
                            }`}
                          />
                          {rec.likesCount}
                        </button>

                        <button
                          onClick={() => handleOpenComments(rec)}
                          onPointerEnter={() => prefetchThreadComments(rec.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1 sm:px-2 sm:py-1.5 rounded-lg sm:rounded-xl border border-[var(--paper-border)] text-[11px] sm:text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--accent-primary)] transition"
                          title="Comments"
                        >
                          <MessageSquare className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          {rec.commentsCount}
                        </button>

                        <button
                          onClick={() => onToggleBookmark(rec.id)}
                          className={`p-1 sm:p-1.5 rounded-lg sm:rounded-xl border transition ${
                            bookmarkedSet.has(rec.id)
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                              : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-amber-500'
                          }`}
                          title={
                            bookmarkedSet.has(rec.id)
                              ? 'Remove Bookmark'
                              : 'Bookmark Puzzle'
                          }
                        >
                          <Bookmark
                            className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                              bookmarkedSet.has(rec.id) ? 'fill-current' : ''
                            }`}
                          />
                        </button>

                        {rec.isVerified && (
                          <button
                            onClick={(e) => handleOpenLeaderboard(e, rec)}
                            className="p-1 sm:p-1.5 rounded-lg sm:rounded-xl border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-amber-500 transition"
                            title="View Top-50 No-Hint Speed Leaderboard"
                          >
                            <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500" />
                          </button>
                        )}
                      </div>

                      {solved ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={() => handlePlay(rec, 'view')}
                            className="inline-flex items-center justify-center gap-1 py-1.5 sm:py-2 px-2 rounded-lg sm:rounded-xl border border-[var(--paper-border)] bg-[var(--paper-elevated)] text-[var(--ink-primary)] text-xs font-bold hover:opacity-90 transition"
                            title="View your completed grid and Polaroid artwork"
                          >
                            <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                            <span>View</span>
                          </button>
                          <button
                            onClick={() => handlePlay(rec, 'replay')}
                            className="inline-flex items-center justify-center gap-1 py-1.5 sm:py-2 px-2 rounded-lg sm:rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 transition shadow-sm"
                            title="Play again from a fresh blank grid (leaving mid-replay keeps your solved progress)"
                          >
                            <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                            <span>Replay</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handlePlay(rec, 'play')}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 sm:py-2 px-2.5 sm:px-3 rounded-lg sm:rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 transition shadow-sm"
                        >
                          <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                          {inProg ? 'Resume' : 'Play'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Top-10 No-Hint Speed Leaderboard Modal */}
      {leaderboardTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setLeaderboardTarget(null)}
        >
          <div
            className="max-w-md w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--accent-primary)] font-bold">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  {leaderboardTarget.shortCode} • Top 50 Leaderboard
                </div>
                <h3 className="text-base font-extrabold mt-0.5">
                  {leaderboardTarget.publicTitle}
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  by @{leaderboardTarget.creatorName} • 3★ Time Goal:{' '}
                  <strong>{formatClock(leaderboardTarget.parSeconds)}</strong> • Only
                  0-Hint runs qualify
                </p>
              </div>
              <button
                onClick={() => setLeaderboardTarget(null)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Pinned Personal Ranking Card */}
            {!loadingLeaderboard && (
              <div
                className={`rounded-xl px-3.5 py-2.5 border text-xs ${
                  myLeaderboardRank
                    ? 'bg-teal-500/12 border-teal-500/35'
                    : 'bg-[var(--paper-elevated)] border-[var(--paper-border)] text-[var(--ink-muted)]'
                }`}
              >
                {myLeaderboardRank ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-teal-600 text-white font-mono font-extrabold text-[11px] shrink-0">
                        Your Rank #{myLeaderboardRank.rank}
                      </span>
                      <span className="truncate font-bold text-[var(--ink-primary)]">
                        @{myLeaderboardRank.playerName}
                      </span>
                      <span className="text-[11px] text-[var(--ink-muted)] shrink-0">
                        of {myLeaderboardRank.totalEntries}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span className="text-amber-500 text-[11px]">
                        {'★'.repeat(myLeaderboardRank.stars)}
                      </span>
                      <span className="font-extrabold text-[var(--accent-primary)]">
                        {formatClock(myLeaderboardRank.clearSeconds)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Your Rank: Unranked
                    </span>
                    <span className="text-[11px]">
                      Solve with 0 hints to claim a spot!
                    </span>
                  </div>
                )}
              </div>
            )}

            {loadingLeaderboard ? (
              <div className="py-8 text-center text-xs font-mono text-[var(--ink-muted)]">
                Loading fastest solvers...
              </div>
            ) : leaderboardEntries.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
                No 0-hint clears recorded yet. Be the #1 record holder!
              </div>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {leaderboardEntries.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                      entry.isMe
                        ? 'bg-teal-500/15 border border-teal-500/30 font-bold text-[var(--accent-primary)]'
                        : 'bg-[var(--paper-elevated)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-6 font-mono font-bold text-[var(--ink-muted)]">
                        {idx === 0
                          ? '🥇'
                          : idx === 1
                          ? '🥈'
                          : idx === 2
                          ? '🥉'
                          : `#${idx + 1}`}
                      </span>
                      <span className="truncate">@{entry.playerName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span className="text-amber-500 text-[11px]">
                        {'★'.repeat(entry.stars)}
                      </span>
                      <span className="font-bold">
                        {formatClock(entry.clearSeconds)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => {
                const target = leaderboardTarget;
                const isTargetSolved =
                  saveState.progressByLevel[target.level.id]?.status ===
                    'solved' || target.clearedByMe;
                setLeaderboardTarget(null);
                handlePlay(target, isTargetSolved ? 'replay' : 'play');
              }}
              className="w-full py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 transition"
            >
              Challenge This Level Now
            </button>
          </div>
        </div>
      )}

      {/* Creator Manage Modal (Automatic Ownership — No PIN Required) */}
      {showRenameModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowRenameModal(false)}
        >
          <form
            onSubmit={handleSubmitRename}
            className="max-w-sm w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="text-base font-bold">Change Username</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRenameModal(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Updates your @username across all your published puzzles, leaderboard
              times, comments, and synced devices.
            </p>
            <input
              type="text"
              required
              autoFocus
              minLength={2}
              maxLength={24}
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              placeholder="Enter new @username..."
              className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs"
            />
            {renameError && (
              <p className="text-xs font-semibold text-rose-600">{renameError}</p>
            )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowRenameModal(false)}
                className="flex-1 py-2 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renamingBusy || renameInput.trim().length < 2}
                className="flex-1 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 disabled:opacity-50 transition"
              >
                {renamingBusy ? 'Saving...' : 'Save Username'}
              </button>
            </div>
          </form>
        </div>
      )}

      {creatorTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setCreatorTarget(null)}
        >
          <div
            className="max-w-md w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MoreHorizontal className="w-4 h-4 text-[var(--accent-primary)]" />
                <h3 className="text-base font-bold">
                  Manage Puzzle ({creatorTarget.shortCode})
                </h3>
              </div>
              <button
                onClick={() => setCreatorTarget(null)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--paper-elevated)] text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setCreatorTab('edit');
                  setCmdError('');
                }}
                className={`py-1.5 rounded-lg transition ${
                  creatorTab === 'edit'
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {creatorTarget.isVerified ? 'Title / Time' : 'Edit Title'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatorTab('comments');
                  setCmdError('');
                  if (modComments === null) {
                    void loadModerationComments(creatorTarget.id);
                  }
                }}
                className={`py-1.5 rounded-lg transition ${
                  creatorTab === 'comments'
                    ? 'bg-teal-600 text-white'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Comments ({creatorTarget.commentsCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatorTab('unpublish');
                  setCmdError('');
                }}
                className={`py-1.5 rounded-lg transition ${
                  creatorTab === 'unpublish'
                    ? 'bg-rose-600 text-white'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Unpublish
              </button>
            </div>

            <form
              onSubmit={
                creatorTab === 'unpublish'
                  ? handleExecuteUnpublish
                  : creatorTab === 'edit'
                  ? handleExecuteUpdateMeta
                  : (e) => e.preventDefault()
              }
              className="space-y-3 text-xs"
            >
              {creatorTab === 'edit' ? (
                <div className="space-y-2.5 pt-1">
                  <div className="space-y-1">
                    <label className="font-semibold block">Public Clue Title</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={cmdPublicTitle}
                      onChange={(e) => setCmdPublicTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                    />
                  </div>
                  {creatorTarget.isVerified && (
                    <div className="space-y-1">
                      <label className="font-semibold block">
                        3★ Time Goal in seconds (min {creatorTarget.creatorClearSeconds}s)
                      </label>
                      <input
                        type="number"
                        required
                        min={creatorTarget.creatorClearSeconds}
                        max={86400}
                        value={cmdParSeconds}
                        onChange={(e) =>
                          setCmdParSeconds(Number(e.target.value) || 60)
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] font-mono"
                      />
                    </div>
                  )}
                </div>
              ) : creatorTab === 'comments' ? (
                <div className="space-y-2 pt-1">
                  {loadingModComments ? (
                    <p className="py-4 text-center text-[var(--ink-muted)] font-mono">
                      Loading comments...
                    </p>
                  ) : !modComments || modComments.length === 0 ? (
                    <p className="py-3 text-center text-[var(--ink-muted)]">
                      No comments on this puzzle yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {modComments.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-[var(--paper-elevated)]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold">@{c.authorName}</span>
                            <p className="text-[var(--ink-primary)] break-words mt-0.5">
                              {c.body}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleModerateDeleteComment(c.id)}
                            disabled={cmdBusy}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-500/15 shrink-0"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[var(--ink-muted)] leading-relaxed">
                  Are you sure you want to unpublish{' '}
                  <strong className="text-[var(--ink-primary)]">
                    {creatorTarget.publicTitle}
                  </strong>{' '}
                  ({creatorTarget.shortCode})? It will be removed from the public
                  Community Vault immediately.
                </p>
              )}

              {cmdError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-medium">
                  {cmdError}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreatorTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-[var(--paper-border)] font-semibold hover:bg-[var(--paper-elevated)]"
                >
                  Close
                </button>
                {creatorTab !== 'comments' && (
                  <button
                    type="submit"
                    disabled={cmdBusy}
                    className={`flex-1 py-2.5 rounded-xl text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                      creatorTab === 'unpublish'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-teal-600 hover:bg-teal-700'
                    }`}
                  >
                    {creatorTab === 'unpublish' && (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    {cmdBusy
                      ? 'Saving...'
                      : creatorTab === 'unpublish'
                      ? 'Confirm Unpublish'
                      : 'Save Changes'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Facebook-Style Threaded Comments Modal */}
      {commentsTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setCommentsTarget(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--paper-border)] pb-3">
              <div>
                <h3 className="text-base font-extrabold">
                  {saveState.progressByLevel[commentsTarget.level.id]?.status ===
                    'solved' &&
                  saveState.progressByLevel[commentsTarget.level.id]?.unlockedReveal
                    ? saveState.progressByLevel[commentsTarget.level.id]!.unlockedReveal!
                        .title
                    : commentsTarget.publicTitle}
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  {commentsTarget.shortCode} · by @{commentsTarget.creatorName}
                </p>
              </div>
              <button
                onClick={() => setCommentsTarget(null)}
                className="p-1.5 rounded-full bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <LevelCommentsFeed
              levelDbId={commentsTarget.id}
              onCommentsCountChange={(cnt) =>
                syncRecordCommentsCount(commentsTarget.id, cnt)
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
