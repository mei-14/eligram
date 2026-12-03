import React, { useEffect, useMemo, useState } from 'react';
import {
  EligramChapter,
  EligramLevel,
  EligramSaveState,
} from '../../types/eligram';
import { PixelArtRevealView } from '../reveal/PixelArtRevealView';
import {
  computeDailyStreaks,
  computeEarnedStars,
  formatClock,
  getLevelParSeconds,
} from '../../utils/mastery';
import {
  getAllTutorialsProgress,
  isChapterUnlocked,
} from '../tutorial/interactiveTutorials';
import {
  ALL_DIFFICULTY_TIERS,
  ALL_GENERATABLE_MODES,
  GeneratableMode,
  MODE_DISPLAY_LABELS,
  UnlimitedDifficultyTier,
  UnlimitedModeChoice,
  UnlimitedTierChoice,
  getDailyScheduleForDate,
  getTodayUtcDateString,
} from '../../engine/arenaMeta';
import {
  Sparkles,
  PlusCircle,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  CloudUpload,
  Heart,
  Lock,
  Play,
  Trash2,
  Pencil,
  LayoutGrid,
  ArrowLeft,
  ArrowRight,
  Globe,
  Star,
  GraduationCap,
  Flame,
  Infinity as InfinityIcon,
  Trophy,
  RotateCcw,
  Eye,
  Ban,
  Check,
} from 'lucide-react';

interface ScrapbookHubProps {
  chapters: EligramChapter[];
  allLevels: EligramLevel[];
  customLevelIds: Set<string>;
  saveState: EligramSaveState;
  selectedChapterId: string;
  onSelectChapterId: (chapterId: string) => void;
  onSelectLevel: (level: EligramLevel) => void;
  onPlayDaily: (mode: 'play' | 'view' | 'replay') => void;
  onStartUnlimited: (opts: {
    mode: UnlimitedModeChoice;
    tier: UnlimitedTierChoice;
    excludedModes?: GeneratableMode[];
    excludedTiers?: UnlimitedDifficultyTier[];
    seedCode?: string;
    resumeActive?: boolean;
  }) => void;
  generatingArena?: 'daily' | 'unlimited' | null;
  unlimitedMode: UnlimitedModeChoice;
  unlimitedTier: UnlimitedTierChoice;
  excludedUnlimitedModes: GeneratableMode[];
  excludedUnlimitedTiers: UnlimitedDifficultyTier[];
  onChangeUnlimitedMode: (mode: UnlimitedModeChoice) => void;
  onChangeUnlimitedTier: (tier: UnlimitedTierChoice) => void;
  onToggleExcludeMode: (mode: GeneratableMode) => boolean;
  onToggleExcludeTier: (tier: UnlimitedDifficultyTier) => boolean;
  onClearUnlimitedExclusions: (scope?: 'modes' | 'tiers' | 'all') => void;
  onOpenStudio: () => void;
  onOpenCommunity: () => void;
  onEditCustomLevel: (level: EligramLevel) => void;
  onDeleteCustomLevel: (levelId: string) => void;
  onOpenSaveSync: () => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onToggleGiftMode: () => void;
}

function describeDimensions(level: EligramLevel): string {
  if (level.topology.kind === 'hex') {
    return `Hex R${level.topology.radius} (${level.cellCount} cells)`;
  }
  if (level.topology.kind === 'dual') {
    return `Dual ${level.topology.width}×${level.topology.height}`;
  }
  const wrap =
    level.topology.wrapX || level.topology.wrapY ? ' Torus ↻' : '';
  return `${level.topology.width}×${level.topology.height}${wrap}`;
}

export const ScrapbookHub: React.FC<ScrapbookHubProps> = ({
  chapters,
  allLevels,
  customLevelIds,
  saveState,
  selectedChapterId,
  onSelectChapterId: setSelectedChapterId,
  onSelectLevel,
  onPlayDaily,
  onStartUnlimited,
  generatingArena = null,
  unlimitedMode,
  unlimitedTier,
  excludedUnlimitedModes,
  excludedUnlimitedTiers,
  onChangeUnlimitedMode,
  onChangeUnlimitedTier,
  onToggleExcludeMode,
  onToggleExcludeTier,
  onClearUnlimitedExclusions,
  onOpenStudio,
  onOpenCommunity,
  onEditCustomLevel,
  onDeleteCustomLevel,
  onOpenSaveSync,
  onToggleTheme,
  onToggleSound,
  onToggleGiftMode,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seedInput, setSeedInput] = useState<string>('');
  const [isExcluding, setIsExcluding] = useState<boolean>(false);
  const [excludeWarning, setExcludeWarning] = useState<string | null>(null);
  const [utcNow, setUtcNow] = useState<Date>(() => new Date());

  const totalExcludedCount =
    excludedUnlimitedModes.length + excludedUnlimitedTiers.length;

  const flashExcludeWarning = (msg: string) => {
    setExcludeWarning(msg);
  };

  useEffect(() => {
    if (!excludeWarning) return;
    const timer = setTimeout(() => setExcludeWarning(null), 2600);
    return () => clearTimeout(timer);
  }, [excludeWarning]);

  useEffect(() => {
    const t = setInterval(() => setUtcNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const todayUtc = getTodayUtcDateString(utcNow);
  const dailySchedule = useMemo(
    () => getDailyScheduleForDate(todayUtc),
    [todayUtc]
  );
  const utcCountdown = useMemo(() => {
    const nextMidnight = Date.UTC(
      utcNow.getUTCFullYear(),
      utcNow.getUTCMonth(),
      utcNow.getUTCDate() + 1,
      0,
      0,
      0
    );
    const remSec = Math.max(0, Math.floor((nextMidnight - utcNow.getTime()) / 1000));
    const h = String(Math.floor(remSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((remSec % 3600) / 60)).padStart(2, '0');
    const s = String(remSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }, [utcNow]);

  const tutorialsProgress = useMemo(
    () =>
      getAllTutorialsProgress(
        allLevels,
        saveState.progressByLevel,
        saveState.seenTutorials ?? []
      ),
    [allLevels, saveState.progressByLevel, saveState.seenTutorials]
  );

  const dailyStreaks = useMemo(
    () => computeDailyStreaks(saveState.dailyHistory, todayUtc),
    [saveState.dailyHistory, todayUtc]
  );
  const todayDailyProg = saveState.progressByLevel[`daily_${todayUtc}`];
  const todayDailyHistory = saveState.dailyHistory?.[todayUtc];
  const isDailySolvedToday =
    !!todayDailyHistory || todayDailyProg?.status === 'solved';
  const isDailyInProgress =
    !isDailySolvedToday && todayDailyProg?.status === 'in_progress';

  const orderedChapters = useMemo(() => {
    if (!saveState.giftMode) return chapters;
    return [...chapters].sort((a, b) =>
      a.isPersonalChapter === b.isPersonalChapter
        ? a.number - b.number
        : a.isPersonalChapter
        ? -1
        : 1
    );
  }, [chapters, saveState.giftMode]);

  const solvedCount = useMemo(
    () =>
      allLevels.filter(
        (l) => saveState.progressByLevel[l.id]?.status === 'solved'
      ).length,
    [allLevels, saveState.progressByLevel]
  );

  const visibleChapters = useMemo(
    () =>
      selectedChapterId === 'all'
        ? orderedChapters
        : orderedChapters.filter((c) => c.id === selectedChapterId),
    [orderedChapters, selectedChapterId]
  );

  const levelsByChapter = useMemo(() => {
    const map = new Map<string, EligramLevel[]>();
    for (const lvl of allLevels) {
      const list = map.get(lvl.chapterId);
      if (list) list.push(lvl);
      else map.set(lvl.chapterId, [lvl]);
    }
    map.forEach((list) => list.sort((a, b) => a.order - b.order));
    return map;
  }, [allLevels]);

  const openFullChapter = (chapterId: string) => {
    setSelectedChapterId(chapterId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[var(--paper-bg)] text-[var(--ink-primary)]">
      {/* Top Brand Navigation */}
      <header className="sticky top-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-b border-[var(--paper-border)] px-3.5 sm:px-8 py-2.5 sm:py-3.5">
        <div className="max-w-6xl mx-auto space-y-2 md:space-y-0">
          {/* Row 1: Brand on Left + Utility Icons (and Primary Buttons on md+) on Right — Never Wraps */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[var(--ink-primary)] text-[var(--paper-bg)] flex items-center justify-center font-mono font-black text-base sm:text-lg shadow-sm shrink-0">
                E
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
                  Eligram
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/15 text-[var(--accent-primary)] shrink-0">
                  {solvedCount}/{allLevels.length}
                  <span className="hidden sm:inline"> Solved</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                onClick={onToggleGiftMode}
                className={`inline-flex items-center justify-center gap-1.5 p-2 lg:px-3 lg:py-2 rounded-xl text-xs font-semibold border transition ${
                  saveState.giftMode
                    ? 'bg-rose-500/15 text-[var(--accent-warm)] border-rose-500/30'
                    : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
                title={`Gift Mode ${saveState.giftMode ? 'On' : 'Off'}`}
              >
                <Heart
                  className={`w-4 h-4 lg:w-3.5 lg:h-3.5 ${
                    saveState.giftMode ? 'fill-current' : ''
                  }`}
                />
                <span className="hidden lg:inline">
                  Gift Mode {saveState.giftMode ? 'On' : 'Off'}
                </span>
              </button>

              <button
                onClick={onOpenCommunity}
                className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold shadow-sm hover:bg-teal-700 transition"
                title="Browse & Play Online Player-Created Puzzles"
              >
                <Globe className="w-3.5 h-3.5" />
                Community Vault
              </button>

              {!saveState.giftMode && (
                <button
                  onClick={onOpenStudio}
                  className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold shadow-sm hover:opacity-90 transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Custom Studio
                </button>
              )}

              <button
                onClick={onOpenSaveSync}
                className="inline-flex items-center justify-center gap-1.5 p-2 lg:px-3 lg:py-2 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
                title="Cloud Device Sync, Change Username, or Import .eligram Gift Pack"
              >
                <CloudUpload className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-[var(--accent-primary)]" />
                <span className="hidden lg:inline max-w-[130px] truncate">
                  {saveState.displayName ? `@${saveState.displayName}` : 'Sync / Profile'}
                </span>
              </button>

              <button
                onClick={onToggleSound}
                className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
                title={saveState.soundEnabled ? 'Mute Sound' : 'Enable Sound'}
              >
                {saveState.soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[var(--ink-muted)]" />
                )}
              </button>

              <button
                onClick={onToggleTheme}
                className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
                title="Switch Daylight Paper / Midnight Slate Theme"
              >
                {saveState.theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Row 2 (Mobile Only): Clean Symmetric 2-Button Bar */}
          <div
            className={`md:hidden grid gap-2 ${
              saveState.giftMode ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            <button
              onClick={onOpenCommunity}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-teal-600 text-white text-xs font-bold shadow-sm active:scale-[0.99] transition"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Community Vault</span>
            </button>

            {!saveState.giftMode && (
              <button
                onClick={onOpenStudio}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold shadow-sm active:scale-[0.99] transition"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Custom Studio</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Daily Challenge & Unlimited Mode Arena (Unlocked once all 6 Chapter #1 Tutorials are completed!) */}
      {!saveState.giftMode && (
        <div className="max-w-6xl mx-auto px-3.5 sm:px-8 pt-4">
          {!tutorialsProgress.allCompleted ? (
            <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                    <Lock className="w-3 h-3" />
                    {tutorialsProgress.completedCount} / {tutorialsProgress.totalCount} Chapter Tutorials
                  </span>
                  <h2 className="text-sm sm:text-base font-extrabold text-[var(--ink-primary)]">
                    Daily Puzzle & Unlimited Mode
                  </h2>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Complete Puzzle #1’s hands-on tutorial in all 6 chapters to unlock the rotating Global Daily Challenge and Unlimited Zero-Guess Generator!
                </p>
                <div className="w-full max-w-xs h-1.5 rounded-full bg-[var(--paper-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all"
                    style={{
                      width: `${Math.round(
                        (tutorialsProgress.completedCount /
                          tutorialsProgress.totalCount) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
              {tutorialsProgress.nextTutorialLevel && (
                <button
                  onClick={() =>
                    onSelectLevel(tutorialsProgress.nextTutorialLevel!)
                  }
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 transition"
                >
                  <GraduationCap className="w-4 h-4" />
                  Play Next Tutorial
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Left Card: Daily Puzzle + Global Leaderboard + Streak */}
              <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 shadow-sm flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-500/15 text-[var(--accent-primary)] text-[11px] font-bold">
                        <Trophy className="w-3 h-3" />
                        Daily • {todayUtc}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-bold">
                        <Flame className="w-3 h-3 fill-current" />
                        {dailyStreaks.currentStreak}d Streak
                        {dailyStreaks.bestStreak > dailyStreaks.currentStreak
                          ? ` • Best ${dailyStreaks.bestStreak}d`
                          : ''}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                      Next in {utcCountdown}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-extrabold text-[var(--ink-primary)]">
                        {dailySchedule.dayTheme}
                      </h2>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {MODE_DISPLAY_LABELS[dailySchedule.mode]} • Top-50 Global Speed Leaderboard
                      </p>
                    </div>
                    {isDailySolvedToday && (
                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-0.5">
                          {[1, 2, 3].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${
                                n <=
                                (todayDailyHistory?.stars ??
                                  todayDailyProg?.bestStars ??
                                  3)
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-stone-300 dark:text-zinc-700'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                          {formatClock(
                            todayDailyHistory?.seconds ??
                              todayDailyProg?.bestSeconds ??
                              todayDailyProg?.elapsedSeconds ??
                              0
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {isDailySolvedToday ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => onPlayDaily('view')}
                      disabled={generatingArena !== null}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[var(--paper-border)] text-xs font-bold hover:bg-[var(--paper-elevated)] disabled:opacity-50 transition"
                    >
                      <Eye className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      {generatingArena === 'daily' ? 'Opening...' : 'View & Rank'}
                    </button>
                    <button
                      onClick={() => onPlayDaily('replay')}
                      disabled={generatingArena !== null}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Replay Daily
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onPlayDaily('play')}
                    disabled={generatingArena !== null}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-bold shadow-sm hover:bg-teal-700 disabled:opacity-50 transition"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {generatingArena === 'daily'
                      ? 'Opening Daily Puzzle...'
                      : isDailyInProgress
                      ? 'Resume Today’s Daily Puzzle'
                      : 'Play Today’s Daily Puzzle'}
                  </button>
                )}
              </div>

              {/* Right Card: Unlimited Mode (3-Heart Survival + Mode/Tier Exclude + Seed Sharing) */}
              <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 shadow-sm flex flex-col justify-between gap-2.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/15 text-[var(--cage-2)] text-[11px] font-bold">
                        <InfinityIcon className="w-3.5 h-3.5" />
                        Unlimited • 3 Hearts
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsExcluding((v) => !v);
                          setExcludeWarning(null);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
                          isExcluding
                            ? 'bg-rose-600 text-white shadow-sm'
                            : totalExcludedCount > 0
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/20'
                            : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--paper-border)]'
                        }`}
                        title="Exclude specific puzzle types or difficulty tiers from Random runs"
                      >
                        {isExcluding ? (
                          <>
                            <Check className="w-3 h-3" />
                            Done
                          </>
                        ) : (
                          <>
                            <Ban className="w-3 h-3" />
                            {totalExcludedCount > 0
                              ? `Exclude (${totalExcludedCount})`
                              : 'Exclude'}
                          </>
                        )}
                      </button>
                      {totalExcludedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearUnlimitedExclusions('all');
                            setExcludeWarning(null);
                          }}
                          className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline px-1"
                          title="Re-enable all excluded puzzle types and tiers"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                      <Trophy className="w-3 h-3" />
                      All-Time High: {saveState.unlimitedBestStreak ?? 0}
                    </span>
                  </div>

                  {(isExcluding || excludeWarning) && (
                    <div
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                        excludeWarning
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {excludeWarning
                        ? excludeWarning
                        : 'Tap any puzzle type or tier below to exclude or re-include it in Random runs.'}
                    </div>
                  )}

                  {/* Mode Selector Pills */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isExcluding) {
                          onClearUnlimitedExclusions('modes');
                          setExcludeWarning(null);
                        } else {
                          onChangeUnlimitedMode('random');
                        }
                      }}
                      title={
                        isExcluding
                          ? 'Re-enable all 6 puzzle types'
                          : 'Roll from enabled puzzle types'
                      }
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                        isExcluding
                          ? 'bg-[var(--paper-elevated)] text-[var(--ink-primary)] border-[var(--paper-border)] hover:bg-[var(--paper-surface)]'
                          : unlimitedMode === 'random'
                          ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] border-transparent'
                          : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-transparent'
                      }`}
                    >
                      {excludedUnlimitedModes.length > 0
                        ? `Mix (${ALL_GENERATABLE_MODES.length - excludedUnlimitedModes.length}/${ALL_GENERATABLE_MODES.length})`
                        : 'Random Mix'}
                    </button>
                    {(
                      [
                        ['standard', 'Classic'],
                        ['hex', 'Hex'],
                        ['torus', 'Torus ↻'],
                        ['fog_cages', 'Fog+Cages'],
                        ['single_island', 'Island'],
                        ['dual_linked', 'Dual'],
                      ] as [GeneratableMode, string][]
                    ).map(([mKey, label]) => {
                      const isModeExcluded =
                        excludedUnlimitedModes.includes(mKey);
                      return (
                        <button
                          key={mKey}
                          type="button"
                          onClick={() => {
                            if (isExcluding || isModeExcluded) {
                              const ok = onToggleExcludeMode(mKey);
                              if (!ok) {
                                flashExcludeWarning(
                                  'Keep at least 1 puzzle type enabled.'
                                );
                              } else {
                                setExcludeWarning(null);
                              }
                            } else {
                              onChangeUnlimitedMode(mKey);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            const ok = onToggleExcludeMode(mKey);
                            if (!ok) {
                              flashExcludeWarning(
                                'Keep at least 1 puzzle type enabled.'
                              );
                            } else {
                              setExcludeWarning(null);
                            }
                          }}
                          title={
                            isModeExcluded
                              ? `${label} excluded — tap to re-include`
                              : isExcluding
                              ? `Tap to exclude ${label}`
                              : `Play ${label} only (or tap Exclude / right-click to exclude)`
                          }
                          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                            isModeExcluded
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 line-through'
                              : isExcluding
                              ? 'bg-[var(--paper-elevated)] text-[var(--ink-primary)] border-dashed border-rose-500/45 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400'
                              : unlimitedMode === mKey
                              ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] border-transparent'
                              : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-transparent'
                          }`}
                        >
                          {isModeExcluded && (
                            <Ban className="w-2.5 h-2.5 shrink-0" />
                          )}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Difficulty Tier Selector Pills */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isExcluding) {
                          onClearUnlimitedExclusions('tiers');
                          setExcludeWarning(null);
                        } else {
                          onChangeUnlimitedTier('random');
                        }
                      }}
                      title={
                        isExcluding
                          ? 'Re-enable all 5 difficulty tiers'
                          : 'Roll from enabled difficulty tiers'
                      }
                      className={`shrink-0 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                        isExcluding
                          ? 'bg-[var(--paper-elevated)] text-[var(--ink-primary)] border-[var(--paper-border)] hover:bg-[var(--paper-surface)]'
                          : unlimitedTier === 'random'
                          ? 'bg-teal-600 text-white border-transparent'
                          : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-transparent'
                      }`}
                    >
                      {excludedUnlimitedTiers.length > 0
                        ? `Tier (${ALL_DIFFICULTY_TIERS.length - excludedUnlimitedTiers.length}/${ALL_DIFFICULTY_TIERS.length})`
                        : 'Random Tier'}
                    </button>
                    {(
                      [
                        [1, 'T1 Gentle'],
                        [2, 'T2 Clever'],
                        [3, 'T3 Tricky'],
                        [4, 'T4 Expert'],
                        [5, 'T5 Grandmaster'],
                      ] as [UnlimitedDifficultyTier, string][]
                    ).map(([tKey, label]) => {
                      const isTierExcluded =
                        excludedUnlimitedTiers.includes(tKey);
                      return (
                        <button
                          key={String(tKey)}
                          type="button"
                          onClick={() => {
                            if (isExcluding || isTierExcluded) {
                              const ok = onToggleExcludeTier(tKey);
                              if (!ok) {
                                flashExcludeWarning(
                                  'Keep at least 1 difficulty tier enabled.'
                                );
                              } else {
                                setExcludeWarning(null);
                              }
                            } else {
                              onChangeUnlimitedTier(tKey);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            const ok = onToggleExcludeTier(tKey);
                            if (!ok) {
                              flashExcludeWarning(
                                'Keep at least 1 difficulty tier enabled.'
                              );
                            } else {
                              setExcludeWarning(null);
                            }
                          }}
                          title={
                            isTierExcluded
                              ? `${label} excluded — tap to re-include`
                              : isExcluding
                              ? `Tap to exclude ${label}`
                              : `Play ${label} only (or tap Exclude / right-click to exclude)`
                          }
                          className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                            isTierExcluded
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 line-through'
                              : isExcluding
                              ? 'bg-[var(--paper-elevated)] text-[var(--ink-primary)] border-dashed border-rose-500/45 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400'
                              : unlimitedTier === tKey
                              ? 'bg-teal-600 text-white border-transparent'
                              : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-transparent'
                          }`}
                        >
                          {isTierExcluded && (
                            <Ban className="w-2.5 h-2.5 shrink-0" />
                          )}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Seed Input + Generate / Resume Buttons */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    placeholder="Optional seed (ELG-U-...)"
                    maxLength={28}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs font-mono"
                  />
                  {saveState.activeUnlimitedSession && !seedInput.trim() ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIsExcluding(false);
                          onStartUnlimited({
                            mode: unlimitedMode,
                            tier: unlimitedTier,
                            excludedModes: excludedUnlimitedModes,
                            excludedTiers: excludedUnlimitedTiers,
                            resumeActive: true,
                          });
                        }}
                        disabled={generatingArena !== null}
                        className="px-3 py-2 rounded-xl border border-[var(--accent-primary)] text-[var(--accent-primary)] text-xs font-bold hover:bg-teal-500/10 disabled:opacity-50 transition"
                        title={`Resume current run (${saveState.activeUnlimitedSession.runScore} cleared, ${saveState.activeUnlimitedSession.heartsLeft} hearts left)`}
                      >
                        Resume ({saveState.activeUnlimitedSession.runScore} •{' '}
                        {saveState.activeUnlimitedSession.heartsLeft}♥)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsExcluding(false);
                          onStartUnlimited({
                            mode: unlimitedMode,
                            tier: unlimitedTier,
                            excludedModes: excludedUnlimitedModes,
                            excludedTiers: excludedUnlimitedTiers,
                          });
                        }}
                        disabled={generatingArena !== null}
                        className="px-3.5 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                      >
                        {generatingArena === 'unlimited'
                          ? 'Starting...'
                          : 'New Run'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsExcluding(false);
                        const trimmed = seedInput.trim();
                        onStartUnlimited({
                          mode: unlimitedMode,
                          tier: unlimitedTier,
                          excludedModes: excludedUnlimitedModes,
                          excludedTiers: excludedUnlimitedTiers,
                          seedCode: trimmed || undefined,
                        });
                        if (trimmed) setSeedInput('');
                      }}
                      disabled={generatingArena !== null}
                      className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {generatingArena === 'unlimited'
                        ? 'Starting...'
                        : seedInput.trim()
                        ? 'Play Seed'
                        : 'Start Run'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chapter Filter Pills */}
      <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
          <button
            onClick={() => setSelectedChapterId('all')}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              selectedChapterId === 'all'
                ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                : 'bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            All Chapters
          </button>
          {orderedChapters.map((ch) => (
            <button
              key={ch.id}
              onClick={() => setSelectedChapterId(ch.id)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                selectedChapterId === ch.id
                  ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                  : 'bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {ch.number}. {ch.title}
            </button>
          ))}
        </div>
      </div>

      {/* Chapters & Polaroid Cards Grid */}
      <main className="max-w-6xl mx-auto px-3.5 sm:px-8 py-4 sm:py-5 space-y-6 sm:space-y-8">
        {visibleChapters.map((chapter) => {
          const levels = levelsByChapter.get(chapter.id) ?? [];

          const chapterSolvedCount = levels.filter(
            (l) => saveState.progressByLevel[l.id]?.status === 'solved'
          ).length;
          const chapterUnlocked = isChapterUnlocked(
            chapter.id,
            levels,
            saveState.progressByLevel,
            saveState.seenTutorials ?? []
          );

          // In "All Chapters" overview, keep each non-personal row compact (3 preview puzzles + 1 "View All" card)
          const isOverviewMode = selectedChapterId === 'all';
          const needsViewAllCard =
            isOverviewMode &&
            (!chapter.isPersonalChapter ? levels.length > 4 : levels.length > 3);

          const displayedLevels = needsViewAllCard
            ? levels.slice(0, chapter.isPersonalChapter ? 2 : 3)
            : levels;

          return (
            <section key={chapter.id} className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--paper-border)] pb-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {!isOverviewMode && (
                      <button
                        onClick={() => setSelectedChapterId('all')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] mr-1"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Overview
                      </button>
                    )}
                    <h2 className="text-lg font-bold">
                      Chapter {chapter.number} — {chapter.title}
                    </h2>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-semibold text-white"
                      style={{ backgroundColor: chapter.accentColor }}
                    >
                      {chapter.modeBadge}
                    </span>
                    <span className="text-xs font-mono text-[var(--ink-muted)]">
                      ({chapterSolvedCount}/{levels.length} solved)
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    {chapter.subtitle}
                  </p>
                </div>

                {needsViewAllCard && (
                  <button
                    onClick={() => openFullChapter(chapter.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    View all {levels.length} puzzles
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                className={`grid grid-cols-2 sm:grid-cols-4 ${
                  !isOverviewMode ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
                } gap-2.5 sm:gap-4`}
              >
                {displayedLevels.map((lvl, displayIdx) => {
                  const chapterIndex = levels.indexOf(lvl) >= 0 ? levels.indexOf(lvl) : displayIdx;
                  const prog = saveState.progressByLevel[lvl.id];
                  const solved = prog?.status === 'solved';
                  const inProg = prog?.status === 'in_progress';
                  const reveal =
                    prog?.unlockedReveal ?? (solved ? lvl.reveal : undefined);
                  const isCustom = customLevelIds.has(lvl.id);
                  const isTutorialLevel =
                    !isCustom && !chapter.isPersonalChapter && chapterIndex === 0;
                  const isLockedByTutorial =
                    !isCustom &&
                    !chapter.isPersonalChapter &&
                    chapterIndex > 0 &&
                    !chapterUnlocked;

                  const markedCount = prog
                    ? prog.cells.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0)
                    : 0;
                  const pct = Math.min(
                    99,
                    Math.round((markedCount / lvl.cellCount) * 100)
                  );
                  const parSecs = getLevelParSeconds(lvl);
                  const cardStars = solved
                    ? prog?.bestStars ??
                      computeEarnedStars(
                        prog?.bestSeconds ?? prog?.elapsedSeconds ?? 60,
                        prog?.hintsUsed ?? 0,
                        parSecs
                      )
                    : 0;

                  return (
                    <div
                      key={lvl.id}
                      onClick={() => {
                        if (!isLockedByTutorial) onSelectLevel(lvl);
                      }}
                      role="button"
                      aria-disabled={isLockedByTutorial}
                      tabIndex={isLockedByTutorial ? -1 : 0}
                      onKeyDown={(e) => {
                        if (
                          !isLockedByTutorial &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          onSelectLevel(lvl);
                        }
                      }}
                      className={`group relative text-left rounded-xl sm:rounded-2xl bg-[var(--paper-surface)] border p-2.5 sm:p-3.5 shadow-sm transition flex flex-col justify-between ${
                        isLockedByTutorial
                          ? 'border-[var(--paper-border)] opacity-60 cursor-not-allowed'
                          : isTutorialLevel && !chapterUnlocked
                          ? 'cursor-pointer border-[var(--accent-primary)] ring-1 ring-teal-500/30 hover:shadow-md hover:-translate-y-0.5'
                          : 'cursor-pointer border-[var(--paper-border)] hover:shadow-md hover:-translate-y-0.5'
                      }`}
                    >
                      {/* Custom Puzzle Edit & Delete Controls (Hidden in Gift Mode) */}
                      {isCustom && !saveState.giftMode && (
                        <div
                          className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 z-20 flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {confirmDeleteId === lvl.id ? (
                            <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--paper-surface)] border border-rose-500/40 shadow-md text-[11px]">
                              <button
                                onClick={() => {
                                  onDeleteCustomLevel(lvl.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold"
                              >
                                Delete
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              {lvl.reveal && (
                                <button
                                  onClick={() => onEditCustomLevel(lvl)}
                                  className="p-1 sm:p-1.5 rounded-lg bg-[var(--paper-surface)]/90 border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] shadow-sm transition"
                                  title="Edit Custom Keepsake"
                                >
                                  <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => setConfirmDeleteId(lvl.id)}
                                className="p-1 sm:p-1.5 rounded-lg bg-[var(--paper-surface)]/90 border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-rose-600 shadow-sm transition"
                                title="Delete Custom Puzzle"
                              >
                                <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Polaroid Square Frame */}
                      <div className="w-full aspect-square rounded-lg sm:rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] flex flex-col items-center justify-center overflow-hidden relative p-1.5 sm:p-2">
                        {isTutorialLevel && (
                          <span className="absolute top-1.5 left-1.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-600 text-white text-[10px] font-bold shadow-sm">
                            <GraduationCap className="w-3 h-3" />
                            Tutorial
                          </span>
                        )}
                        {solved && reveal && !isLockedByTutorial ? (
                          <PixelArtRevealView
                            level={lvl}
                            reveal={reveal}
                            sizePx={164}
                            fluid={true}
                          />
                        ) : isLockedByTutorial ? (
                          <div className="flex flex-col items-center text-center px-2 space-y-1.5">
                            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[var(--paper-surface)] border border-[var(--paper-border)] flex items-center justify-center">
                              <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--ink-muted)]" />
                            </div>
                            <span className="text-[11px] sm:text-xs font-semibold text-[var(--ink-muted)] leading-tight">
                              Play #1 Tutorial First
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center text-center px-1.5 sm:px-3 space-y-1.5 sm:space-y-2">
                            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[var(--paper-surface)] border border-[var(--paper-border)] flex items-center justify-center">
                              {isTutorialLevel ? (
                                <GraduationCap className="w-4 h-4 text-[var(--accent-primary)]" />
                              ) : inProg ? (
                                <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--accent-primary)]" />
                              ) : (
                                <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--ink-muted)]" />
                              )}
                            </div>
                            <span className="text-[11px] sm:text-xs font-mono font-semibold text-[var(--ink-primary)] leading-tight">
                              {describeDimensions(lvl)}
                            </span>
                            {lvl.cages.length > 0 && (
                              <span className="text-[10px] sm:text-[11px] px-1.5 py-0.5 rounded bg-violet-500/15 text-[var(--cage-2)] font-medium">
                                {lvl.cages.length} Cages
                              </span>
                            )}
                            {lvl.rules.singleIsland && (
                              <span className="text-[10px] sm:text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium">
                                1 Island • No 2×2
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Card Metadata Footer */}
                      <div className="pt-2 sm:pt-3 space-y-0.5 sm:space-y-1 w-full">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs sm:text-sm font-bold truncate">
                            {solved && reveal
                              ? reveal.title
                              : isCustom
                              ? `Custom #${chapterIndex + 1}`
                              : `${chapter.title} #${chapterIndex + 1}`}
                          </span>
                          {solved ? (
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              {[1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                                    n <= cardStars
                                      ? 'fill-amber-400 text-amber-500'
                                      : 'text-stone-300 dark:text-zinc-700'
                                  }`}
                                />
                              ))}
                            </span>
                          ) : (
                            <span className="text-[10px] sm:text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--paper-elevated)] text-[var(--ink-muted)] shrink-0">
                              T{lvl.difficulty.maxTier}
                              <span className="hidden sm:inline">
                                {' '}
                                {lvl.difficulty.label}
                              </span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-[11px] sm:text-xs text-[var(--ink-muted)]">
                          <span className="truncate">
                            {solved
                              ? describeDimensions(lvl)
                              : inProg
                              ? `${pct}% done`
                              : isCustom
                              ? 'Custom Puzzle'
                              : `3★ under ${formatClock(parSecs)}`}
                          </span>
                          {solved &&
                            (prog?.bestSeconds ?? prog?.elapsedSeconds) !==
                              undefined && (
                              <span className="font-mono shrink-0">
                                {formatClock(
                                  prog?.bestSeconds ?? prog?.elapsedSeconds ?? 0
                                )}
                              </span>
                            )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Dedicated "View All Puzzles in Category" Card in Overview Mode */}
                {needsViewAllCard && (
                  <button
                    onClick={() => openFullChapter(chapter.id)}
                    className="group rounded-xl sm:rounded-2xl bg-[var(--paper-surface)] border-2 border-dashed border-[var(--paper-border)] hover:border-[var(--accent-primary)] p-3 sm:p-5 flex flex-col items-center justify-center text-center gap-2 sm:gap-3 min-h-[170px] sm:min-h-[220px] transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center text-white shadow-sm transition group-hover:scale-105"
                      style={{ backgroundColor: chapter.accentColor }}
                    >
                      <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="space-y-0.5 sm:space-y-1">
                      <div className="text-xs sm:text-sm font-extrabold text-[var(--ink-primary)]">
                        View All {levels.length} Puzzles
                      </div>
                      <div className="text-[11px] sm:text-xs text-[var(--ink-muted)]">
                        +{levels.length - displayedLevels.length} more
                      </div>
                    </div>

                    {/* Mini Chapter Progress Pill */}
                    <div className="w-full max-w-[140px] sm:max-w-[160px] space-y-1 pt-0.5 sm:pt-1">
                      <div className="w-full h-1.5 rounded-full bg-[var(--paper-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.round(
                              (chapterSolvedCount / Math.max(1, levels.length)) * 100
                            )}%`,
                            backgroundColor: chapter.accentColor,
                          }}
                        />
                      </div>
                      <div className="text-[10px] sm:text-[11px] font-mono text-[var(--ink-muted)]">
                        {chapterSolvedCount} / {levels.length} Solved
                      </div>
                    </div>
                  </button>
                )}

                {/* Quick Add Custom Card in Personal Chapter */}
                {chapter.isPersonalChapter && !saveState.giftMode && (
                  <button
                    onClick={onOpenStudio}
                    className="rounded-xl sm:rounded-2xl border-2 border-dashed border-[var(--paper-border)] hover:border-[var(--accent-primary)] p-3 sm:p-4 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 min-h-[170px] sm:min-h-[210px] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] transition"
                  >
                    <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
                    <span className="text-xs sm:text-sm font-bold">
                      New Custom Puzzle
                    </span>
                    <span className="text-[11px] sm:text-xs">
                      Import a photo or draw up to 25×25
                    </span>
                  </button>
                )}

                {chapter.isPersonalChapter &&
                  saveState.giftMode &&
                  levels.length === 0 && (
                    <button
                      onClick={onOpenSaveSync}
                      className="col-span-full rounded-2xl border border-dashed border-[var(--paper-border)] p-6 flex flex-col items-center justify-center text-center gap-2 text-[var(--ink-muted)] hover:text-[var(--accent-primary)] transition"
                    >
                      <Heart className="w-6 h-6 text-[var(--accent-warm)]" />
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        No Personal Keepsakes Imported Yet
                      </span>
                      <span className="text-xs">
                        Click here to import a .eligram Gift Pack, or turn Gift Mode Off to
                        create puzzles in the Studio.
                      </span>
                    </button>
                  )}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
};
