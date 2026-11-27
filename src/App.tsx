import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { solvePuzzle } from './engine/solver';
import { soundFX } from './utils/sound';
import { ScrapbookHub } from './components/hub/ScrapbookHub';
import { PuzzleWorkspace } from './components/workspace/PuzzleWorkspace';
import { CustomMemoryStudio } from './components/studio/CustomMemoryStudio';
import { CommunityVault } from './components/community/CommunityVault';
import { SaveSyncModal } from './components/hub/SaveSyncModal';
import { CommunityLevelRecord } from './services/communityService';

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
      // Re-calibrate difficulty badges on any previously saved custom puzzles
      const recalibratedCustom = st.customLevels.map((lvl) => {
        const rep = solvePuzzle(lvl, undefined, 5);
        return { ...lvl, difficulty: rep.humanDifficulty };
      });

      // One-time reset of all Torus puzzles after upgrading them to full 2-axis (X + Y) wrapping
      const nextProgress = { ...st.progressByLevel };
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

      const updated: EligramSaveState = {
        ...st,
        torusV2ResetDone: true,
        seenTutorials: nextSeen,
        progressByLevel: nextProgress,
        customLevels: recalibratedCustom,
      };
      setSaveState(updated);
      soundFX.enabled = updated.soundEnabled;
      document.documentElement.classList.toggle('dark', updated.theme === 'dark');
      setLoaded(true);
    });
  }, []);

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
    );
  }

  if (screen.view === 'community') {
    return (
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
        <PuzzleWorkspace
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
      <PuzzleWorkspace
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
      )}
    </>
  );
};
export default App;
