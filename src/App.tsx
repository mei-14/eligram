import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  EligramLevel,
  EligramSaveState,
  LevelProgress,
} from './types/eligram';
import { BUILTIN_CAMPAIGN_LEVELS, CHAPTERS } from './data/campaigns';
import {
  DEFAULT_SAVE_STATE,
  buildCloudSavePayload,
  ensureOrSyncClientFp,
  ensureOrSyncSecret,
  loadSaveState,
  mergeSaveStates,
  persistSaveState,
} from './storage/saveStore';
import { soundFX } from './utils/sound';
import {
  computeDailyStreaks,
  ensureAccurateSolvedStars,
  findNextUnsolvedLevel,
  repairTimerLeakProgress,
} from './utils/mastery';
import {
  ALL_DIFFICULTY_TIERS,
  ALL_GENERATABLE_MODES,
  GeneratableMode,
  UnlimitedDifficultyTier,
  UnlimitedModeChoice,
  UnlimitedTierChoice,
  getTodayUtcDateString,
} from './engine/arenaMeta';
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
  | {
      view: 'play';
      levelId: string;
      communityRecord?: CommunityLevelRecord;
      generatedLevel?: EligramLevel;
      unlimitedHearts?: 1 | 2 | 3;
      unlimitedRunScore?: number;
      unlimitedMistakeCells?: number[];
      replay?: boolean;
      autoOpenReveal?: boolean;
      runId?: number;
    }
  | { view: 'studio'; editingLevelId?: string };

export const App: React.FC = () => {
  const [saveState, setSaveState] = useState<EligramSaveState>(DEFAULT_SAVE_STATE);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<ActiveScreen>({ view: 'hub' });
  const [selectedChapterId, setSelectedChapterId] = useState<string>('all');
  const [generatingArena, setGeneratingArena] = useState<
    'daily' | 'unlimited' | null
  >(null);
  const [showSaveSync, setShowSaveSync] = useState(false);

  const unlimitedMode: UnlimitedModeChoice =
    saveState.unlimitedPrefs?.mode ?? 'random';
  const unlimitedTier: UnlimitedTierChoice =
    saveState.unlimitedPrefs?.tier ?? 'random';
  const excludedUnlimitedModes: GeneratableMode[] =
    saveState.unlimitedPrefs?.excludedModes ?? [];
  const excludedUnlimitedTiers: UnlimitedDifficultyTier[] =
    saveState.unlimitedPrefs?.excludedTiers ?? [];

  const dailyLevelCacheRef = useRef<Map<string, EligramLevel>>(new Map());

  const latestSaveRef = useRef<EligramSaveState>(saveState);
  latestSaveRef.current = saveState;
  const cloudReadyRef = useRef(false);
  const lastCloudJsonRef = useRef<string>('');
  const lastPullTimeRef = useRef<number>(0);

  const pullAndMergeCloudSave = useCallback(async () => {
    try {
      const cur = latestSaveRef.current;
      const syncSecret = ensureOrSyncSecret(cur.syncSecret);
      const clientFp = ensureOrSyncClientFp(cur.clientFingerprint);
      const localPayload = buildCloudSavePayload(cur);

      const svc = await import('./services/communityService');
      const res = await svc.syncCloudSave({
        syncSecret,
        clientId: clientFp,
        displayName: cur.displayName || svc.getSavedPlayerNickname() || undefined,
        savePayload: localPayload,
        push: false,
      });

      if (!res) {
        cloudReadyRef.current = true;
        return;
      }

      lastPullTimeRef.current = Date.now();
      const adoptedFp = ensureOrSyncClientFp(res.clientId || clientFp);

      const remoteCanonicalJson = JSON.stringify(
        buildCloudSavePayload({
          ...DEFAULT_SAVE_STATE,
          ...(res.savePayload ?? {}),
        })
      );
      lastCloudJsonRef.current = remoteCanonicalJson;
      cloudReadyRef.current = true;

      setSaveState((prev) => {
        const merged = mergeSaveStates(prev, res.savePayload);
        const repairedProgress = ensureAccurateSolvedStars(
          merged.progressByLevel,
          [...BUILTIN_CAMPAIGN_LEVELS, ...merged.customLevels]
        );
        return {
          ...merged,
          progressByLevel: repairedProgress,
          syncSecret,
          clientFingerprint: adoptedFp,
          deviceLinkCode: res.linkCode,
          displayName:
            res.displayName ||
            merged.displayName ||
            svc.getSavedPlayerNickname() ||
            undefined,
        };
      });
    } catch {
      // Offline or transient error: keep local progress intact and allow future pushes
      cloudReadyRef.current = true;
    }
  }, []);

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

      nextProgress = ensureAccurateSolvedStars(nextProgress, [
        ...BUILTIN_CAMPAIGN_LEVELS,
        ...st.customLevels,
      ]);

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
      latestSaveRef.current = updated;
      setSaveState(updated);
      soundFX.enabled = updated.soundEnabled;
      document.documentElement.classList.toggle('dark', updated.theme === 'dark');
      setLoaded(true);

      // Pull & merge cloud save across linked devices right after initial render
      void pullAndMergeCloudSave();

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
  }, [pullAndMergeCloudSave]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen.view]);

  // Warm secondary screens + sync on reconnect / tab focus
  useEffect(() => {
    if (!loaded) return;
    const prefetch = () => {
      void loadPuzzleWorkspace();
      void loadCommunityVault();
      void loadCustomMemoryStudio();
      void loadSaveSyncModal();
      const todayUtc = getTodayUtcDateString();
      if (!dailyLevelCacheRef.current.has(todayUtc)) {
        import('./engine/workerClient')
          .then(({ requestGeneratedPuzzle }) =>
            requestGeneratedPuzzle({ kind: 'daily', dailyDate: todayUtc })
          )
          .then((res) => {
            dailyLevelCacheRef.current.set(todayUtc, res.level);
          })
          .catch(() => {});
      }
      import('./services/communityService')
        .then((m) => {
          m.warmCommunityVaultCache();
          m.warmDailyLeaderboardCache(todayUtc);
        })
        .catch(() => {});
    };
    const onReconnect = () => {
      void pullAndMergeCloudSave();
      const todayUtc = getTodayUtcDateString();
      import('./services/communityService')
        .then((m) => {
          void m.flushPendingCommunityClears().catch(() => {});
          m.warmCommunityVaultCache();
          m.warmDailyLeaderboardCache(todayUtc);
        })
        .catch(() => {});
    };
    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastPullTimeRef.current >= 6000
      ) {
        void pullAndMergeCloudSave();
      } else if (
        document.visibilityState === 'hidden' &&
        cloudReadyRef.current
      ) {
        const cur = latestSaveRef.current;
        const payload = buildCloudSavePayload(cur);
        const json = JSON.stringify(payload);
        if (json !== lastCloudJsonRef.current && cur.syncSecret) {
          lastCloudJsonRef.current = json;
          import('./services/communityService')
            .then((svc) =>
              svc.syncCloudSave({
                syncSecret: cur.syncSecret!,
                clientId: cur.clientFingerprint,
                displayName: cur.displayName,
                savePayload: payload,
                push: true,
              })
            )
            .catch(() => {});
        }
      }
    };
    window.addEventListener('online', onReconnect);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const t = setTimeout(prefetch, 120);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', onReconnect);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loaded, pullAndMergeCloudSave]);

  useEffect(() => {
    if (!loaded) return;
    soundFX.enabled = saveState.soundEnabled;
    document.documentElement.classList.toggle('dark', saveState.theme === 'dark');
    const diskTimer = setTimeout(() => {
      void persistSaveState(saveState);
    }, 300);

    const cloudTimer = setTimeout(() => {
      if (!cloudReadyRef.current) return;
      const syncSecret = ensureOrSyncSecret(saveState.syncSecret);
      const payload = buildCloudSavePayload(saveState);
      const json = JSON.stringify(payload);
      if (json === lastCloudJsonRef.current) return;

      lastCloudJsonRef.current = json;
      import('./services/communityService')
        .then(async (svc) => {
          const res = await svc.syncCloudSave({
            syncSecret,
            clientId: saveState.clientFingerprint,
            displayName: saveState.displayName,
            savePayload: payload,
            push: true,
          });
          if (res && !saveState.deviceLinkCode) {
            setSaveState((prev) =>
              prev.deviceLinkCode
                ? prev
                : { ...prev, deviceLinkCode: res.linkCode }
            );
          }
        })
        .catch(() => {
          // Allow retry on next state change or reconnect
          lastCloudJsonRef.current = '';
        });
    }, 1200);

    return () => {
      clearTimeout(diskTimer);
      clearTimeout(cloudTimer);
    };
  }, [saveState, loaded]);

  useEffect(() => {
    const flushDisk = () => {
      if (loaded) void persistSaveState(latestSaveRef.current);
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

  const handleSaveGeneratedProgress = useCallback(
    (lvlId: string, prog: LevelProgress) => {
      if (lvlId.startsWith('daily_')) {
        setSaveState((prev) => ({
          ...prev,
          progressByLevel: {
            ...prev.progressByLevel,
            [lvlId]: prog,
          },
        }));
      } else if (prog.status !== 'solved') {
        setSaveState((prev) =>
          prev.activeUnlimitedSession &&
          prev.activeUnlimitedSession.level.id === lvlId
            ? {
                ...prev,
                activeUnlimitedSession: {
                  ...prev.activeUnlimitedSession,
                  progress: prog,
                },
              }
            : prev
        );
      }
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

  const handleDailyCompleted = useCallback(
    (
      dailyDate: string,
      clearSeconds: number,
      stars: 1 | 2 | 3,
      hintsUsed: number
    ) => {
      setSaveState((prev) => {
        const cur = prev.dailyHistory?.[dailyDate];
        const nextEntry =
          !cur ||
          stars > cur.stars ||
          (stars === cur.stars && clearSeconds < cur.seconds)
            ? {
                seconds: clearSeconds,
                stars,
                hintsUsed,
                solvedAt: cur?.solvedAt ?? new Date().toISOString(),
              }
            : cur;
        return {
          ...prev,
          dailyHistory: {
            ...(prev.dailyHistory ?? {}),
            [dailyDate]: nextEntry,
          },
        };
      });
    },
    []
  );

  const handleUnlimitedCompleted = useCallback(
    (_levelId: string, remainingHearts: 1 | 2 | 3) => {
      setSaveState((prev) => {
        const curSess = prev.activeUnlimitedSession;
        const nextRunScore = (curSess?.runScore ?? 0) + 1;
        const nextBest = Math.max(prev.unlimitedBestStreak ?? 0, nextRunScore);
        return {
          ...prev,
          unlimitedSolvedCount: (prev.unlimitedSolvedCount ?? 0) + 1,
          unlimitedBestStreak: nextBest,
          activeUnlimitedSession: curSess
            ? {
                ...curSess,
                heartsLeft: remainingHearts,
                runScore: nextRunScore,
                mistakeCells: [],
                awaitingNextBoard: true,
              }
            : undefined,
        };
      });
    },
    []
  );

  const handleUnlimitedMistake = useCallback(
    (remainingHearts: 0 | 1 | 2, mistakeCells: number[]) => {
      setSaveState((prev) => {
        if (remainingHearts === 0) {
          return {
            ...prev,
            activeUnlimitedSession: undefined,
          };
        }
        if (!prev.activeUnlimitedSession) return prev;
        const curProg = prev.activeUnlimitedSession.progress;
        const updatedCells =
          curProg.cells.length > 0 ? [...curProg.cells] : [];
        if (updatedCells.length > 0) {
          for (const mIdx of mistakeCells) {
            if (mIdx >= 0 && mIdx < updatedCells.length) {
              updatedCells[mIdx] = 2;
            }
          }
        }
        return {
          ...prev,
          activeUnlimitedSession: {
            ...prev.activeUnlimitedSession,
            heartsLeft: remainingHearts,
            mistakeCells,
            progress:
              updatedCells.length > 0
                ? { ...curProg, cells: updatedCells }
                : curProg,
          },
        };
      });
    },
    []
  );

  const handlePlayDaily = useCallback(
    async (mode: 'play' | 'view' | 'replay') => {
      const todayUtc = getTodayUtcDateString();
      // Warm daily leaderboard in parallel so View & Rank opens with 0ms wait
      void import('./services/communityService')
        .then((m) => m.fetchDailyLeaderboardWithRank(todayUtc))
        .catch(() => {});

      const cached = dailyLevelCacheRef.current.get(todayUtc);
      if (cached) {
        setScreen({
          view: 'play',
          levelId: cached.id,
          generatedLevel: cached,
          replay: mode === 'replay',
          autoOpenReveal: mode === 'view',
          runId: Date.now(),
        });
        return;
      }
      setGeneratingArena('daily');
      try {
        const { requestGeneratedPuzzle } = await import('./engine/workerClient');
        const res = await requestGeneratedPuzzle({
          kind: 'daily',
          dailyDate: todayUtc,
        });
        dailyLevelCacheRef.current.set(todayUtc, res.level);
        setScreen({
          view: 'play',
          levelId: res.level.id,
          generatedLevel: res.level,
          replay: mode === 'replay',
          autoOpenReveal: mode === 'view',
          runId: Date.now(),
        });
      } finally {
        setGeneratingArena(null);
      }
    },
    []
  );

  const handleChangeUnlimitedMode = useCallback((nextMode: UnlimitedModeChoice) => {
    setSaveState((prev) => {
      const cur = prev.unlimitedPrefs ?? {
        mode: 'random' as UnlimitedModeChoice,
        tier: 'random' as UnlimitedTierChoice,
        excludedModes: [],
        excludedTiers: [],
      };
      const nextExcluded =
        nextMode === 'random'
          ? cur.excludedModes
          : cur.excludedModes.filter((m) => m !== nextMode);
      return {
        ...prev,
        unlimitedPrefs: {
          ...cur,
          mode: nextMode,
          excludedModes: nextExcluded,
        },
      };
    });
  }, []);

  const handleChangeUnlimitedTier = useCallback((nextTier: UnlimitedTierChoice) => {
    setSaveState((prev) => {
      const cur = prev.unlimitedPrefs ?? {
        mode: 'random' as UnlimitedModeChoice,
        tier: 'random' as UnlimitedTierChoice,
        excludedModes: [],
        excludedTiers: [],
      };
      const nextExcluded =
        nextTier === 'random'
          ? cur.excludedTiers
          : cur.excludedTiers.filter((t) => t !== nextTier);
      return {
        ...prev,
        unlimitedPrefs: {
          ...cur,
          tier: nextTier,
          excludedTiers: nextExcluded,
        },
      };
    });
  }, []);

  const handleToggleExcludeMode = useCallback(
    (targetMode: GeneratableMode): boolean => {
      const curExcluded =
        latestSaveRef.current.unlimitedPrefs?.excludedModes ?? [];
      const alreadyExcluded = curExcluded.includes(targetMode);
      if (
        !alreadyExcluded &&
        curExcluded.length >= ALL_GENERATABLE_MODES.length - 1
      ) {
        return false;
      }

      setSaveState((prev) => {
        const cur = prev.unlimitedPrefs ?? {
          mode: 'random' as UnlimitedModeChoice,
          tier: 'random' as UnlimitedTierChoice,
          excludedModes: [],
          excludedTiers: [],
        };
        const exists = cur.excludedModes.includes(targetMode);
        if (
          !exists &&
          cur.excludedModes.length >= ALL_GENERATABLE_MODES.length - 1
        ) {
          return prev;
        }
        const nextExcluded = exists
          ? cur.excludedModes.filter((m) => m !== targetMode)
          : [...cur.excludedModes, targetMode];
        return {
          ...prev,
          unlimitedPrefs: {
            ...cur,
            mode: exists ? cur.mode : 'random',
            excludedModes: nextExcluded,
          },
        };
      });
      return true;
    },
    []
  );

  const handleToggleExcludeTier = useCallback(
    (targetTier: UnlimitedDifficultyTier): boolean => {
      const curExcluded =
        latestSaveRef.current.unlimitedPrefs?.excludedTiers ?? [];
      const alreadyExcluded = curExcluded.includes(targetTier);
      if (
        !alreadyExcluded &&
        curExcluded.length >= ALL_DIFFICULTY_TIERS.length - 1
      ) {
        return false;
      }

      setSaveState((prev) => {
        const cur = prev.unlimitedPrefs ?? {
          mode: 'random' as UnlimitedModeChoice,
          tier: 'random' as UnlimitedTierChoice,
          excludedModes: [],
          excludedTiers: [],
        };
        const exists = cur.excludedTiers.includes(targetTier);
        if (
          !exists &&
          cur.excludedTiers.length >= ALL_DIFFICULTY_TIERS.length - 1
        ) {
          return prev;
        }
        const nextExcluded = exists
          ? cur.excludedTiers.filter((t) => t !== targetTier)
          : [...cur.excludedTiers, targetTier];
        return {
          ...prev,
          unlimitedPrefs: {
            ...cur,
            tier: exists ? cur.tier : 'random',
            excludedTiers: nextExcluded,
          },
        };
      });
      return true;
    },
    []
  );

  const handleClearUnlimitedExclusions = useCallback(
    (scope: 'modes' | 'tiers' | 'all' = 'all') => {
      setSaveState((prev) => {
        const cur = prev.unlimitedPrefs ?? {
          mode: 'random' as UnlimitedModeChoice,
          tier: 'random' as UnlimitedTierChoice,
          excludedModes: [],
          excludedTiers: [],
        };
        return {
          ...prev,
          unlimitedPrefs: {
            ...cur,
            excludedModes: scope === 'tiers' ? cur.excludedModes : [],
            excludedTiers: scope === 'modes' ? cur.excludedTiers : [],
          },
        };
      });
    },
    []
  );

  const handleStartUnlimited = useCallback(
    async (opts: {
      mode: UnlimitedModeChoice;
      tier: UnlimitedTierChoice;
      excludedModes?: GeneratableMode[];
      excludedTiers?: UnlimitedDifficultyTier[];
      seedCode?: string;
      resumeActive?: boolean;
      continueRun?: boolean;
    }) => {
      const curSess = latestSaveRef.current.activeUnlimitedSession;
      if (opts.resumeActive && curSess && !curSess.awaitingNextBoard) {
        setScreen({
          view: 'play',
          levelId: curSess.level.id,
          generatedLevel: curSess.level,
          unlimitedHearts: curSess.heartsLeft ?? 3,
          unlimitedRunScore: curSess.runScore ?? 0,
          unlimitedMistakeCells: curSess.mistakeCells ?? [],
          runId: Date.now(),
        });
        return;
      }

      const carrySession =
        (opts.continueRun || (opts.resumeActive && curSess?.awaitingNextBoard)) &&
        curSess;
      const startHearts: 1 | 2 | 3 = carrySession
        ? curSess.heartsLeft ?? 3
        : 3;
      const startRunScore = carrySession ? curSess.runScore ?? 0 : 0;
      const curPrefs = latestSaveRef.current.unlimitedPrefs;
      const priorHashes = [
        ...(latestSaveRef.current.recentUnlimitedHashes ?? []),
        ...(curSess?.level.solutionHash ? [curSess.level.solutionHash] : []),
      ];
      const priorSubjects = [
        ...(latestSaveRef.current.recentUnlimitedSubjects ?? []),
        ...(curSess?.level.unlimitedMeta?.subjectKey
          ? [curSess.level.unlimitedMeta.subjectKey]
          : []),
      ];

      setGeneratingArena('unlimited');
      try {
        const { requestGeneratedPuzzle } = await import('./engine/workerClient');
        const res = await requestGeneratedPuzzle({
          kind: 'unlimited',
          mode: opts.mode,
          tier: opts.tier,
          excludedModes: opts.excludedModes ?? curPrefs?.excludedModes ?? [],
          excludedTiers: opts.excludedTiers ?? curPrefs?.excludedTiers ?? [],
          seedCode: opts.seedCode,
          avoidHashes: opts.seedCode ? undefined : priorHashes,
          avoidSubjects: opts.seedCode ? undefined : priorSubjects,
        });
        const newSubjectKey =
          res.level.unlimitedMeta?.subjectKey || res.level.reveal?.title;
        setSaveState((prev) => {
          const nextHashes = [
            ...(prev.recentUnlimitedHashes ?? []).filter(
              (h) => h !== res.level.solutionHash
            ),
            res.level.solutionHash,
          ].slice(-250);
          const nextSubjects = newSubjectKey
            ? [
                ...(prev.recentUnlimitedSubjects ?? []).filter(
                  (s) => s !== newSubjectKey
                ),
                newSubjectKey,
              ].slice(-160)
            : prev.recentUnlimitedSubjects ?? [];
          const nextSave: EligramSaveState = {
            ...prev,
            recentUnlimitedHashes: nextHashes,
            recentUnlimitedSubjects: nextSubjects,
            activeUnlimitedSession: {
              level: res.level,
              progress: {
                status: 'unstarted',
                cells: [],
                whatIfStack: [],
                manualClueStrikes: [],
                elapsedSeconds: 0,
              },
              heartsLeft: startHearts,
              runScore: startRunScore,
              mistakeCells: [],
              awaitingNextBoard: false,
            },
          };
          latestSaveRef.current = nextSave;
          return nextSave;
        });
        setScreen({
          view: 'play',
          levelId: res.level.id,
          generatedLevel: res.level,
          unlimitedHearts: startHearts,
          unlimitedRunScore: startRunScore,
          unlimitedMistakeCells: [],
          runId: Date.now(),
        });
      } finally {
        setGeneratingArena(null);
      }
    },
    []
  );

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

  const handleClaimDeviceLinkCode = useCallback(async (code: string) => {
    const svc = await import('./services/communityService');
    const claimed = await svc.claimDeviceLinkCode(code);
    const syncedSecret = ensureOrSyncSecret(claimed.syncSecret);
    const syncedFp = ensureOrSyncClientFp(claimed.clientId);

    const merged = mergeSaveStates(latestSaveRef.current, claimed.savePayload);
    const nextState: EligramSaveState = {
      ...merged,
      syncSecret: syncedSecret,
      clientFingerprint: syncedFp,
      deviceLinkCode: claimed.linkCode,
      displayName:
        claimed.displayName ||
        merged.displayName ||
        svc.getSavedPlayerNickname() ||
        undefined,
    };

    const mergedPayload = buildCloudSavePayload(nextState);
    lastCloudJsonRef.current = JSON.stringify(mergedPayload);
    latestSaveRef.current = nextState;
    setSaveState(nextState);
    await persistSaveState(nextState);

    // Push merged solves back so both devices immediately reflect the union of progress
    void svc
      .syncCloudSave({
        syncSecret: syncedSecret,
        clientId: syncedFp,
        displayName: nextState.displayName,
        savePayload: mergedPayload,
        push: true,
      })
      .catch(() => {});

    return claimed.linkCode;
  }, []);

  const handleRenameUsername = useCallback(async (newName: string) => {
    const svc = await import('./services/communityService');
    const res = await svc.updateMyDisplayName(
      newName,
      latestSaveRef.current.syncSecret
    );
    setSaveState((prev) => ({
      ...prev,
      displayName: res.displayName,
    }));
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
          onRenameUsername={handleRenameUsername}
          onPlayCommunityLevel={(record, mode = 'play') =>
            setScreen({
              view: 'play',
              levelId: record.level.id,
              communityRecord: record,
              replay: mode === 'replay',
              runId: Date.now(),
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
            key={`comm_${commRec.id}_${screen.runId ?? 0}`}
            level={commLevel}
            initialProgress={saveState.progressByLevel[commLevel.id]}
            replayMode={!!screen.replay}
            alreadyCleared={!!commRec.clearedByMe}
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

    if (screen.generatedLevel) {
      const genLevel = screen.generatedLevel;
      const isDaily = !!genLevel.dailyMeta;
      const dailyDate = genLevel.dailyMeta?.dailyDate;
      const dailyHistEntry = dailyDate
        ? saveState.dailyHistory?.[dailyDate]
        : undefined;

      const activeUnl =
        !isDaily && saveState.activeUnlimitedSession?.level.id === genLevel.id
          ? saveState.activeUnlimitedSession
          : undefined;

      const initProg: LevelProgress | undefined = isDaily
        ? saveState.progressByLevel[genLevel.id] ??
          (dailyHistEntry
            ? {
                status: 'solved',
                cells: [],
                whatIfStack: [],
                manualClueStrikes: [],
                elapsedSeconds: dailyHistEntry.seconds,
                hintsUsed: dailyHistEntry.hintsUsed,
                bestSeconds: dailyHistEntry.seconds,
                bestStars: dailyHistEntry.stars,
                solvedAt: dailyHistEntry.solvedAt,
                unlockedReveal: genLevel.reveal,
              }
            : undefined)
        : activeUnl?.progress;

      const liveDailyStreak = dailyDate
        ? computeDailyStreaks(saveState.dailyHistory, dailyDate).currentStreak
        : undefined;

      return (
        <Suspense fallback={<ScreenFallback />}>
          <PuzzleWorkspace
            key={`gen_${genLevel.id}_${screen.runId ?? 0}`}
            level={genLevel}
            initialProgress={initProg}
            replayMode={!!screen.replay}
            alreadyCleared={!!dailyHistEntry}
            autoOpenReveal={!!screen.autoOpenReveal}
            dailyStreak={liveDailyStreak}
            unlimitedHearts={activeUnl?.heartsLeft ?? screen.unlimitedHearts ?? 3}
            unlimitedRunScore={activeUnl?.runScore ?? screen.unlimitedRunScore ?? 0}
            unlimitedBestStreak={saveState.unlimitedBestStreak ?? 0}
            unlimitedMistakeCells={
              activeUnl?.mistakeCells ?? screen.unlimitedMistakeCells ?? []
            }
            assistProfile={saveState.assistProfile}
            seenTutorials={saveState.seenTutorials ?? []}
            closeLabel="Scrapbook Hub"
            onDailyCompleted={handleDailyCompleted}
            onUnlimitedCompleted={handleUnlimitedCompleted}
            onUnlimitedMistake={handleUnlimitedMistake}
            onUnlimitedNewRun={() => {
              void handleStartUnlimited({
                mode: unlimitedMode,
                tier: unlimitedTier,
                excludedModes: excludedUnlimitedModes,
                excludedTiers: excludedUnlimitedTiers,
              });
            }}
            onMarkTutorialSeen={handleMarkTutorialSeen}
            onChangeAssistProfile={handleChangeAssist}
            onSaveProgress={handleSaveGeneratedProgress}
            onBack={() => setScreen({ view: 'hub' })}
            onNextLevel={
              isDaily
                ? undefined
                : () => {
                    void handleStartUnlimited({
                      mode: unlimitedMode,
                      tier: unlimitedTier,
                      excludedModes: excludedUnlimitedModes,
                      excludedTiers: excludedUnlimitedTiers,
                      continueRun: true,
                    });
                  }
            }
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
    const nextLevel = findNextUnsolvedLevel(
      activeLevel,
      allLevels,
      saveState.progressByLevel,
      selectedChapterId
    );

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
        selectedChapterId={selectedChapterId}
        onSelectChapterId={setSelectedChapterId}
        onSelectLevel={(lvl) => setScreen({ view: 'play', levelId: lvl.id })}
        onPlayDaily={(mode) => {
          void handlePlayDaily(mode);
        }}
        onStartUnlimited={(opts) => {
          void handleStartUnlimited(opts);
        }}
        generatingArena={generatingArena}
        unlimitedMode={unlimitedMode}
        unlimitedTier={unlimitedTier}
        excludedUnlimitedModes={excludedUnlimitedModes}
        excludedUnlimitedTiers={excludedUnlimitedTiers}
        onChangeUnlimitedMode={handleChangeUnlimitedMode}
        onChangeUnlimitedTier={handleChangeUnlimitedTier}
        onToggleExcludeMode={handleToggleExcludeMode}
        onToggleExcludeTier={handleToggleExcludeTier}
        onClearUnlimitedExclusions={handleClearUnlimitedExclusions}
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
              lastCloudJsonRef.current = '';
              setSaveState(next);
              void pullAndMergeCloudSave();
              setShowSaveSync(false);
            }}
            onClaimDeviceLinkCode={handleClaimDeviceLinkCode}
            onRenameUsername={handleRenameUsername}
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
