import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AssistProfile,
  EligramLevel,
  EligramSaveState,
  LevelProgress,
} from './types/eligram';
import { BUILTIN_CAMPAIGN_LEVELS, CHAPTERS } from './data/campaigns';
import {
  DEFAULT_SAVE_STATE,
  loadSaveState,
  persistSaveState,
} from './storage/saveStore';
import { soundFX } from './utils/sound';
import { repairTimerLeakProgress } from './utils/mastery';
import { ScrapbookHub } from './components/hub/ScrapbookHub';
import type { CommunityLevelRecord } from './services/communityService';

const loadPuzzleWorkspace = () =>
  import('./components/workspace/PuzzleWorkspace');
const loadCustomMemoryStudio = () =>
  import('./components/studio/CustomMemoryStudio');
const loadCommunityVault = () =>
  import('./components/community/CommunityVault');
const loadSaveSyncModal = () => import('./components/hub/SaveSyncModal');

const PuzzleWorkspace = React.lazy(() =>
  loadPuzzleWorkspace().then((m) => ({ default: m.PuzzleWorkspace }))
);
const CustomMemoryStudio = React.lazy(() =>
  loadCustomMemoryStudio().then((m) => ({ default: m.CustomMemoryStudio }))
);
const CommunityVault = React.lazy(() =>
  loadCommunityVault().then((m) => ({ default: m.CommunityVault }))
);
const SaveSyncModal = React.lazy(() =>
  loadSaveSyncModal().then((m) => ({ default: m.SaveSyncModal }))
);

const ScreenFallback: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-[var(--paper-bg)] text-[var(--ink-muted)] text-xs font-mono">
    Opening view...
  </div>
);

type ActiveScreen =
  | { view: 'hub' }
  | { view: 'community' }
  | { view: 'play'; levelId: string; communityRecord?: CommunityLevelRecord }
  | { view: 'studio'; editingLevelId?: string };

export const App: React.FC = () => {
  const [saveState, setSaveState] = useState<EligramSaveState>(DEFAULT_SAVE_STATE);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<ActiveScreen>({ view: 'hub' });
  const [showSaveSync, setShowSaveSync] = useState(false);

  useEffect(() => {
    loadSaveState().then((st) => {
      // One-time reset of all Torus puzzles after upgrading them to full 2-axis (X + Y) wrapping
      let nextProgress = { ...st.progressByLevel };
      let nextSeen = st.seenTutorials ?? [];
      if (!st.torusV2ResetDone) {
        for (const id of [
          'ch3_saturn',
          'ch3_wave',
          'ch3_comet',
          'ch7_torus_atoll',
        ]) {
          delete nextProgress[id];
        }
        nextSeen = nextSeen.filter((t) => t !== 'torus');
      }

      if (!st.timerLeakRepairV1Done) {
        nextProgress = repairTimerLeakProgress(nextProgress, [
          ...BUILTIN_CAMPAIGN_LEVELS,
          ...st.customLevels,
        ]);
      }

      const needsCustomCalibration =
        !st.customDifficultyCalibrated && st.customLevels.length > 0;

      const updated: EligramSaveState = {
        ...st,
        torusV2ResetDone: true,
        timerLeakRepairV1Done: true,
        customDifficultyCalibrated: !needsCustomCalibration,
        seenTutorials: nextSeen,
        progressByLevel: nextProgress,
      };
      setSaveState(updated);
      soundFX.enabled = updated.soundEnabled;
      document.documentElement.classList.toggle('dark', updated.theme === 'dark');
      setLoaded(true);

      // One-time off-thread difficulty calibration for legacy saved custom levels
      if (needsCustomCalibration) {
        import('./engine/workerClient').then(async ({ requestSolveLevel }) => {
          const calibrated = await Promise.all(
            st.customLevels.map(async (lvl) => {
              const rep = await requestSolveLevel(lvl);
              return { ...lvl, difficulty: rep.humanDifficulty };
            })
          );
          setSaveState((prev) => ({
            ...prev,
            customDifficultyCalibrated: true,
            customLevels: calibrated,
          }));
        });
      }
    });
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen.view]);

  // Warm secondary screens + Community Vault snapshot in background right after Hub paint
  useEffect(() => {
    if (!loaded) return;
    const prefetch = () => {
      void loadPuzzleWorkspace();
      void loadCommunityVault();
      void loadCustomMemoryStudio();
      void loadSaveSyncModal();
      import('./services/communityService')
        .then((m) => m.warmCommunityVaultCache())
        .catch(() => {});
    };
    const onReconnect = () => {
      import('./services/communityService')
        .then((m) => {
          void m.flushPendingCommunityClears().catch(() => {});
          m.warmCommunityVaultCache();
        })
        .catch(() => {});
    };
    window.addEventListener('online', onReconnect);
    const t = setTimeout(prefetch, 120);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', onReconnect);
    };
  }, [loaded]);

  const latestSaveRef = React.useRef<EligramSaveState>(saveState);
  latestSaveRef.current = saveState;

  useEffect(() => {
    if (!loaded) return;
    soundFX.enabled = saveState.soundEnabled;
    document.documentElement.classList.toggle('dark', saveState.theme === 'dark');
    const t = setTimeout(() => {
      persistSaveState(saveState);
    }, 300);
    return () => clearTimeout(t);
  }, [saveState, loaded]);

  useEffect(() => {
    const flushDisk = () => {
      if (loaded) persistSaveState(latestSaveRef.current);
    };
    window.addEventListener('beforeunload', flushDisk);
    return () => window.removeEventListener('beforeunload', flushDisk);
  }, [loaded]);

  const customLevelIds = useMemo(
    () => new Set(saveState.customLevels.map((l) => l.id)),
    [saveState.customLevels]
  );

  const allLevels = useMemo(
    () => [...BUILTIN_CAMPAIGN_LEVELS, ...saveState.customLevels],
    [saveState.customLevels]
  );

  const handleSaveLevelProgress = useCallback(
    (levelId: string, progress: LevelProgress) => {
      setSaveState((prev) => ({
        ...prev,
        progressByLevel: {
          ...prev.progressByLevel,
          [levelId]: progress,
        },
      }));
    },
    []
  );

  const handleChangeAssist = useCallback((assistProfile: AssistProfile) => {
    setSaveState((prev) => ({ ...prev, assistProfile }));
  }, []);

  const handleMarkTutorialSeen = useCallback((cat: string) => {
    setSaveState((prev) => {
      const cur = prev.seenTutorials ?? [];
      if (cur.includes(cat)) return prev;
      return { ...prev, seenTutorials: [...cur, cat] };
    });
  }, []);

  const handleToggleBookmark = useCallback((levelDbId: string) => {
    setSaveState((prev) => {
      const cur = prev.bookmarkedCommunityIds ?? [];
      const exists = cur.includes(levelDbId);
      return {
        ...prev,
        bookmarkedCommunityIds: exists
          ? cur.filter((id) => id !== levelDbId)
          : [...cur, levelDbId],
      };
    });
  }, []);

  const handleSaveCustomLevel = (
    savedLevel: EligramLevel,
    playImmediately: boolean
  ) => {
    setSaveState((prev) => {
      const exists = prev.customLevels.some((l) => l.id === savedLevel.id);
      const nextCustom = exists
        ? prev.customLevels.map((l) => (l.id === savedLevel.id ? savedLevel : l))
        : [...prev.customLevels, savedLevel];
      // Reset progress if puzzle definition was edited so board dimensions/clues stay clean
      const nextProg = { ...prev.progressByLevel };
      if (exists) delete nextProg[savedLevel.id];
      return {
        ...prev,
        customLevels: nextCustom,
        progressByLevel: nextProg,
      };
    });
    if (playImmediately) {
      setScreen({ view: 'play', levelId: savedLevel.id });
    } else {
      setScreen({ view: 'hub' });
    }
  };

  const handleDeleteCustomLevel = useCallback((levelId: string) => {
    setSaveState((prev) => {
      const nextCustom = prev.customLevels.filter((l) => l.id !== levelId);
      const nextProg = { ...prev.progressByLevel };
      delete nextProg[levelId];
      return {
        ...prev,
        customLevels: nextCustom,
        progressByLevel: nextProg,
      };
    });
  }, []);

  const handleImportGiftLevels = (imported: EligramLevel[]) => {
    setSaveState((prev) => {
      const existingIds = new Set(prev.customLevels.map((l) => l.id));
      const fresh = imported
        .filter((l) => !existingIds.has(l.id))
        .map((l, idx) => ({
          ...l,
          chapterId: 'ch7_keepsakes',
          order: BUILTIN_CAMPAIGN_LEVELS.length + prev.customLevels.length + idx + 1,
        }));
      return {
        ...prev,
        customLevels: [...prev.customLevels, ...fresh],
      };
    });
  };

  if (!loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--paper-bg)] text-[var(--ink-muted)] text-sm font-mono">
        Loading Eligram Scrapbook...
      </div>
    );
  }

  if (screen.view === 'studio') {
    const editingLevel = screen.editingLevelId
      ? saveState.customLevels.find((l) => l.id === screen.editingLevelId)
      : undefined;
    return (
      <Suspense fallback={<ScreenFallback />}>
        <CustomMemoryStudio
          key={editingLevel?.id ?? 'new'}
          existingCustomLevels={saveState.customLevels}
          editingLevel={editingLevel}
          assistProfile={saveState.assistProfile}
          seenTutorials={saveState.seenTutorials ?? []}
          onMarkTutorialSeen={handleMarkTutorialSeen}
          onChangeAssistProfile={handleChangeAssist}
          onSaveCustomLevel={handleSaveCustomLevel}
          onSaveLevelProgress={handleSaveLevelProgress}
          onOpenCommunityVault={() => setScreen({ view: 'community' })}
          onBack={() => setScreen({ view: 'hub' })}
        />
      </Suspense>
    );
  }

  if (screen.view === 'community') {
    return (
      <Suspense fallback={<ScreenFallback />}>
        <CommunityVault
          saveState={saveState}
          onToggleBookmark={handleToggleBookmark}
          onPlayCommunityLevel={(record) =>
            setScreen({
              view: 'play',
              levelId: record.level.id,
              communityRecord: record,
            })
          }
          onOpenStudio={() => setScreen({ view: 'studio' })}
          onBackToHub={() => setScreen({ view: 'hub' })}
        />
      </Suspense>
    );
  }

  if (screen.view === 'play') {
    if (screen.communityRecord) {
      const commRec = screen.communityRecord;
      const commLevel = commRec.level;
      const isBookmarked = (saveState.bookmarkedCommunityIds ?? []).includes(
        commRec.id
      );
      return (
        <Suspense fallback={<ScreenFallback />}>
          <PuzzleWorkspace
            key={`comm_${commRec.id}`}
            level={commLevel}
            initialProgress={saveState.progressByLevel[commLevel.id]}
            assistProfile={saveState.assistProfile}
            seenTutorials={saveState.seenTutorials ?? []}
            closeLabel="Community Vault"
            initialLiked={commRec.likedByMe}
            isBookmarked={isBookmarked}
            onToggleBookmark={() => handleToggleBookmark(commRec.id)}
            onLikeToggled={(liked, likesCount) => {
              setScreen((prev) =>
                prev.view === 'play' && prev.communityRecord
                  ? {
                      ...prev,
                      communityRecord: {
                        ...prev.communityRecord,
                        likedByMe: liked,
                        likesCount,
                        level: {
                          ...prev.communityRecord.level,
                          communityMeta: prev.communityRecord.level.communityMeta
                            ? {
                                ...prev.communityRecord.level.communityMeta,
                                likesCount,
                              }
                            : undefined,
                        },
                      },
                    }
                  : prev
              );
            }}
            onMarkTutorialSeen={handleMarkTutorialSeen}
            onChangeAssistProfile={handleChangeAssist}
            onSaveProgress={handleSaveLevelProgress}
            onBack={() => setScreen({ view: 'community' })}
          />
        </Suspense>
      );
    }

    const idx = allLevels.findIndex((l) => l.id === screen.levelId);
    const activeLevel = allLevels[idx];
    if (!activeLevel) {
      setScreen({ view: 'hub' });
      return null;
    }
    const nextLevel = idx + 1 < allLevels.length ? allLevels[idx + 1] : undefined;

    return (
      <Suspense fallback={<ScreenFallback />}>
        <PuzzleWorkspace
          key={activeLevel.id}
          level={activeLevel}
          initialProgress={saveState.progressByLevel[activeLevel.id]}
          assistProfile={saveState.assistProfile}
          seenTutorials={saveState.seenTutorials ?? []}
          onMarkTutorialSeen={handleMarkTutorialSeen}
          onChangeAssistProfile={handleChangeAssist}
          onSaveProgress={handleSaveLevelProgress}
          onBack={() => setScreen({ view: 'hub' })}
          onNextLevel={
            nextLevel
              ? () => setScreen({ view: 'play', levelId: nextLevel.id })
              : undefined
          }
        />
      </Suspense>
    );
  }

  return (
    <>
      <ScrapbookHub
        chapters={CHAPTERS}
        allLevels={allLevels}
        customLevelIds={customLevelIds}
        saveState={saveState}
        onSelectLevel={(lvl) => setScreen({ view: 'play', levelId: lvl.id })}
        onOpenStudio={() => setScreen({ view: 'studio' })}
        onOpenCommunity={() => setScreen({ view: 'community' })}
        onEditCustomLevel={(lvl) =>
          setScreen({ view: 'studio', editingLevelId: lvl.id })
        }
        onDeleteCustomLevel={handleDeleteCustomLevel}
        onOpenSaveSync={() => setShowSaveSync(true)}
        onToggleTheme={() =>
          setSaveState((s) => ({
            ...s,
            theme: s.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        onToggleSound={() =>
          setSaveState((s) => ({ ...s, soundEnabled: !s.soundEnabled }))
        }
        onToggleGiftMode={() =>
          setSaveState((s) => ({ ...s, giftMode: !s.giftMode }))
        }
      />
      {showSaveSync && (
        <Suspense fallback={null}>
          <SaveSyncModal
            saveState={saveState}
            onRestoreSaveState={(next) => {
              setSaveState(next);
              setShowSaveSync(false);
            }}
            onImportGiftLevels={(lvls) => {
              handleImportGiftLevels(lvls);
            }}
            onClose={() => setShowSaveSync(false)}
          />
        </Suspense>
      )}
    </>
  );
};
export default App;
