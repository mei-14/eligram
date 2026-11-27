import React, { useMemo, useState } from 'react';
import {
  EligramChapter,
  EligramLevel,
  EligramSaveState,
} from '../../types/eligram';
import { PixelArtRevealView } from '../reveal/PixelArtRevealModal';
import {
  computeEarnedStars,
  formatClock,
  getLevelParSeconds,
} from '../../utils/mastery';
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
} from 'lucide-react';

interface ScrapbookHubProps {
  chapters: EligramChapter[];
  allLevels: EligramLevel[];
  customLevelIds: Set<string>;
  saveState: EligramSaveState;
  onSelectLevel: (level: EligramLevel) => void;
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
  onSelectLevel,
  onOpenStudio,
  onOpenCommunity,
  onEditCustomLevel,
  onDeleteCustomLevel,
  onOpenSaveSync,
  onToggleTheme,
  onToggleSound,
  onToggleGiftMode,
}) => {
  const [selectedChapterId, setSelectedChapterId] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  const openFullChapter = (chapterId: string) => {
    setSelectedChapterId(chapterId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[var(--paper-bg)] text-[var(--ink-primary)]">
      {/* Top Brand Navigation */}
      <header className="sticky top-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-b border-[var(--paper-border)] px-4 sm:px-8 py-3.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--ink-primary)] text-[var(--paper-bg)] flex items-center justify-center font-mono font-black text-lg shadow-sm">
              E
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-extrabold tracking-tight">Eligram</h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/15 text-[var(--accent-primary)]">
                {solvedCount}/{allLevels.length} Solved
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={onToggleGiftMode}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                saveState.giftMode
                  ? 'bg-rose-500/15 text-[var(--accent-warm)] border-rose-500/30'
                  : 'border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
              title="Pin Personal Keepsakes chapter first & hide Studio/Delete controls"
            >
              <Heart className="w-3.5 h-3.5" />
              Gift Mode {saveState.giftMode ? 'On' : 'Off'}
            </button>

            <button
              onClick={onOpenCommunity}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold shadow-sm hover:bg-teal-700 transition"
              title="Browse & Play Online Player-Created Puzzles"
            >
              <Globe className="w-3.5 h-3.5" />
              Community Vault
            </button>

            {!saveState.giftMode && (
              <button
                onClick={onOpenStudio}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold shadow-sm hover:opacity-90 transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Custom Memory Studio
              </button>
            )}

            <button
              onClick={onOpenSaveSync}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
              title="Backup Save or Import .eligram Gift Pack"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Save / Import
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
      </header>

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
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-5 space-y-8">
        {visibleChapters.map((chapter) => {
          const levels = allLevels
            .filter((l) => l.chapterId === chapter.id)
            .sort((a, b) => a.order - b.order);

          const chapterSolvedCount = levels.filter(
            (l) => saveState.progressByLevel[l.id]?.status === 'solved'
          ).length;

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

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {displayedLevels.map((lvl) => {
                  const chapterIndex = levels.findIndex((x) => x.id === lvl.id);
                  const prog = saveState.progressByLevel[lvl.id];
                  const solved = prog?.status === 'solved';
                  const inProg = prog?.status === 'in_progress';
                  const reveal =
                    prog?.unlockedReveal ?? (solved ? lvl.reveal : undefined);
                  const isCustom = customLevelIds.has(lvl.id);

                  const markedCount = prog
                    ? prog.cells.filter((v) => v !== 0).length
                    : 0;
                  const pct = Math.min(
                    99,
                    Math.round((markedCount / lvl.cellCount) * 100)
                  );

                  return (
                    <div
                      key={lvl.id}
                      onClick={() => onSelectLevel(lvl)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onSelectLevel(lvl);
                      }}
                      className="group relative cursor-pointer text-left rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition flex flex-col justify-between"
                    >
                      {/* Custom Puzzle Edit & Delete Controls (Hidden in Gift Mode) */}
                      {isCustom && !saveState.giftMode && (
                        <div
                          className="absolute top-5 right-5 z-20 flex items-center gap-1"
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
                                  className="p-1.5 rounded-lg bg-[var(--paper-surface)]/90 border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] shadow-sm transition"
                                  title="Edit Custom Keepsake"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => setConfirmDeleteId(lvl.id)}
                                className="p-1.5 rounded-lg bg-[var(--paper-surface)]/90 border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-rose-600 shadow-sm transition"
                                title="Delete Custom Puzzle"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Polaroid Square Frame */}
                      <div className="w-full aspect-square rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] flex flex-col items-center justify-center overflow-hidden relative p-2">
                        {solved && reveal ? (
                          <PixelArtRevealView
                            level={lvl}
                            reveal={reveal}
                            sizePx={164}
                          />
                        ) : (
                          <div className="flex flex-col items-center text-center px-3 space-y-2">
                            <div className="w-10 h-10 rounded-full bg-[var(--paper-surface)] border border-[var(--paper-border)] flex items-center justify-center">
                              {inProg ? (
                                <Play className="w-4 h-4 text-[var(--accent-primary)]" />
                              ) : (
                                <Lock className="w-4 h-4 text-[var(--ink-muted)]" />
                              )}
                            </div>
                            <span className="text-xs font-mono font-semibold text-[var(--ink-primary)]">
                              {describeDimensions(lvl)}
                            </span>
                            {lvl.cages.length > 0 && (
                              <span className="text-[11px] px-2 py-0.5 rounded bg-violet-500/15 text-[var(--cage-2)] font-medium">
                                {lvl.cages.length} Killer Cages
                              </span>
                            )}
                            {lvl.rules.singleIsland && (
                              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium">
                                1 Island • No 2×2
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Card Metadata Footer */}
                      <div className="pt-3 space-y-1 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold truncate">
                            {solved && reveal
                              ? reveal.title
                              : isCustom
                              ? `Keepsake #${chapterIndex + 1}`
                              : `${chapter.title} #${chapterIndex + 1}`}
                          </span>
                          {solved ? (
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              {[1, 2, 3].map((n) => {
                                const cardStars =
                                  prog?.bestStars ??
                                  computeEarnedStars(
                                    prog?.bestSeconds ?? prog?.elapsedSeconds ?? 60,
                                    prog?.hintsUsed ?? 0,
                                    getLevelParSeconds(lvl)
                                  );
                                return (
                                  <Star
                                    key={n}
                                    className={`w-3.5 h-3.5 ${
                                      n <= cardStars
                                        ? 'fill-amber-400 text-amber-500'
                                        : 'text-stone-300 dark:text-zinc-700'
                                    }`}
                                  />
                                );
                              })}
                            </span>
                          ) : (
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--paper-elevated)] text-[var(--ink-muted)]">
                              T{lvl.difficulty.maxTier} {lvl.difficulty.label}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                          <span className="truncate">
                            {solved
                              ? describeDimensions(lvl)
                              : inProg
                              ? `In progress (${pct}%)`
                              : isCustom
                              ? 'Custom Puzzle'
                              : `3★ under ${formatClock(getLevelParSeconds(lvl))}`}
                          </span>
                          {solved && prog?.bestSeconds !== undefined && (
                            <span className="font-mono shrink-0">
                              {formatClock(prog.bestSeconds)}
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
                    className="group rounded-2xl bg-[var(--paper-surface)] border-2 border-dashed border-[var(--paper-border)] hover:border-[var(--accent-primary)] p-5 flex flex-col items-center justify-center text-center gap-3 min-h-[240px] transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm transition group-hover:scale-105"
                      style={{ backgroundColor: chapter.accentColor }}
                    >
                      <LayoutGrid className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-sm font-extrabold text-[var(--ink-primary)]">
                        View All {levels.length} Puzzles
                      </div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        +{levels.length - displayedLevels.length} more in {chapter.title}
                      </div>
                    </div>

                    {/* Mini Chapter Progress Pill */}
                    <div className="w-full max-w-[160px] space-y-1 pt-1">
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
                      <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                        {chapterSolvedCount} / {levels.length} Solved
                      </div>
                    </div>
                  </button>
                )}

                {/* Quick Add Custom Card in Personal Chapter */}
                {chapter.isPersonalChapter && !saveState.giftMode && (
                  <button
                    onClick={onOpenStudio}
                    className="rounded-2xl border-2 border-dashed border-[var(--paper-border)] hover:border-[var(--accent-primary)] p-4 flex flex-col items-center justify-center text-center gap-2 min-h-[230px] text-[var(--ink-muted)] hover:text-[var(--accent-primary)] transition"
                  >
                    <Sparkles className="w-6 h-6" />
                    <span className="text-sm font-bold">
                      Create New Keepsake Puzzle
                    </span>
                    <span className="text-xs">
                      Import a photo or draw up to 25×25 with 1-click Cage Rescue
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
