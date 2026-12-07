import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AssistProfile,
  BoardAssistTelemetry,
  CageConstraint,
  CellVal,
  EligramLevel,
  LevelProgress,
  PixelArtReveal,
  WhatIfLayer,
} from '../../types/eligram';
import { SquareTorusBoard } from '../board/SquareTorusBoard';
import { HexBoard } from '../board/HexBoard';
import { DualGridBoard } from '../board/DualGridBoard';
import { PixelArtRevealModal } from '../reveal/PixelArtRevealModal';
import {
  INTERACTIVE_TUTORIALS,
  getChapterTutorialKey,
} from '../tutorial/interactiveTutorials';
import { computeSolutionHash } from '../../engine/topology';
import { propagateLineExact } from '../../engine/linePropagator';
import { requestBoardAssist } from '../../engine/workerClient';
import { decryptRevealWithSolution } from '../../crypto/giftVault';
import { soundFX } from '../../utils/sound';
import {
  computeEarnedStars,
  formatClock,
  getLevelParSeconds,
  resolveBestRecord,
} from '../../utils/mastery';
import {
  getSavedPlayerNickname,
  recordCommunityPlay,
  submitCommunityClear,
  submitDailyClear,
} from '../../services/communityService';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Lightbulb,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FlaskConical,
  Check,
  X,
  Sparkles,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Star,
  ShieldCheck,
  Hand,
  Copy,
  Heart,
  Trophy,
} from 'lucide-react';

interface PuzzleWorkspaceProps {
  level: EligramLevel;
  initialProgress?: LevelProgress;
  replayMode?: boolean;
  alreadyCleared?: boolean;
  assistProfile: AssistProfile;
  seenTutorials: string[];
  verificationMode?: boolean;
  closeLabel?: string;
  initialLiked?: boolean;
  isBookmarked?: boolean;
  autoOpenReveal?: boolean;
  dailyStreak?: number;
  unlimitedHearts?: 1 | 2 | 3;
  unlimitedRunScore?: number;
  unlimitedBestStreak?: number;
  unlimitedMistakeCells?: number[];
  onLikeToggled?: (liked: boolean, likesCount: number) => void;
  onToggleBookmark?: () => void;
  onVerifiedClear?: (clearSeconds: number) => void;
  onDailyCompleted?: (
    dailyDate: string,
    clearSeconds: number,
    stars: 1 | 2 | 3,
    hintsUsed: number
  ) => void;
  onUnlimitedCompleted?: (levelId: string, remainingHearts: 1 | 2 | 3) => void;
  onUnlimitedMistake?: (
    remainingHearts: 0 | 1 | 2,
    mistakeCells: number[]
  ) => void;
  onUnlimitedNewRun?: () => void;
  onMarkTutorialSeen: (tutorialKey: string) => void;
  onChangeAssistProfile: (p: AssistProfile) => void;
  onSaveProgress: (levelId: string, progress: LevelProgress) => void;
  onBack: () => void;
  onNextLevel?: () => void;
}

interface BoardSnapshot {
  cells: number[];
  autoLocked: number[];
}

interface BoardHistory {
  cells: number[];
  autoLocked: Set<number>;
  past: BoardSnapshot[];
  future: BoardSnapshot[];
}

function isDualExclusiveLevel(level: EligramLevel): boolean {
  return (
    level.topology.kind === 'dual' &&
    (level.topology.linkMode === 'exclusive' ||
      !!(
        level.rules.mutuallyExclusivePairs &&
        level.rules.mutuallyExclusivePairs.length > 0
      ))
  );
}

function deriveInitialAutoLocks(
  level: EligramLevel,
  curCells: number[]
): Set<number> {
  const s = new Set<number>();
  if (!isDualExclusiveLevel(level) || level.topology.kind !== 'dual') return s;
  const N = level.topology.width * level.topology.height;
  for (let i = 0; i < N; i++) {
    if (curCells[i] === 1 && curCells[i + N] === 2) s.add(i + N);
    if (curCells[i + N] === 1 && curCells[i] === 2) s.add(i);
  }
  return s;
}

export const PuzzleWorkspace: React.FC<PuzzleWorkspaceProps> = ({
  level,
  initialProgress,
  replayMode = false,
  alreadyCleared = false,
  assistProfile,
  seenTutorials,
  verificationMode = false,
  closeLabel,
  initialLiked = false,
  isBookmarked = false,
  autoOpenReveal = false,
  dailyStreak,
  unlimitedHearts = 3,
  unlimitedRunScore = 0,
  unlimitedBestStreak = 0,
  unlimitedMistakeCells = [],
  onLikeToggled,
  onToggleBookmark,
  onVerifiedClear,
  onDailyCompleted,
  onUnlimitedCompleted,
  onUnlimitedMistake,
  onUnlimitedNewRun,
  onMarkTutorialSeen,
  onChangeAssistProfile,
  onSaveProgress,
  onBack,
  onNextLevel,
}) => {
  const hadPriorSolve =
    alreadyCleared ||
    initialProgress?.status === 'solved' ||
    (initialProgress?.unlockedReveal !== undefined &&
      initialProgress?.bestSeconds !== undefined);

  const tutorialSpec = INTERACTIVE_TUTORIALS[level.id];
  const tutorialStorageKey = getChapterTutorialKey(level.chapterId);
  const shouldAutoStartTutorial =
    !verificationMode &&
    !!tutorialSpec &&
    !hadPriorSolve &&
    !seenTutorials.includes(tutorialStorageKey);

  const [tutorialActive, setTutorialActive] = useState<boolean>(
    () => shouldAutoStartTutorial
  );
  const [tutorialStepIdx, setTutorialStepIdx] = useState<number>(0);
  const [tutorialNudge, setTutorialNudge] = useState<string>('');
  const activeTutorialStep =
    tutorialActive && tutorialSpec
      ? tutorialSpec.steps[tutorialStepIdx] ?? null
      : null;
  const isGuidedTutorialStep =
    !!activeTutorialStep && activeTutorialStep.kind !== 'free_finish';

  // Single atomic history object so rapid Undo/Redo spam never drops a click!
  const [history, setHistory] = useState<BoardHistory>(() => {
    const startCells =
      !replayMode &&
      !shouldAutoStartTutorial &&
      initialProgress?.cells &&
      initialProgress.cells.length === level.cellCount
        ? [...initialProgress.cells]
        : Array(level.cellCount).fill(0);
    if (level.unlimitedMeta && unlimitedMistakeCells.length > 0) {
      for (const mIdx of unlimitedMistakeCells) {
        if (mIdx >= 0 && mIdx < startCells.length) {
          startCells[mIdx] = 2;
        }
      }
    }
    return {
      cells: startCells,
      autoLocked: deriveInitialAutoLocks(level, startCells),
      past: [],
      future: [],
    };
  });
  const cells = history.cells;
  const historyRef = useRef<BoardHistory>(history);
  historyRef.current = history;

  const mountedLevelIdRef = useRef<string>(level.id);
  const initialProgressRef = useRef<LevelProgress | undefined>(initialProgress);
  initialProgressRef.current = initialProgress;
  const hadPriorSolveRef = useRef<boolean>(hadPriorSolve);
  hadPriorSolveRef.current = hadPriorSolve;
  const solvedSnapshotRef = useRef<LevelProgress | null>(null);
  const trialBaseHistoryLenRef = useRef<number>(0);

  // Single simplified Trial Mode snapshot (null = normal ink, number[] = pre-trial confirmed board)
  const [trialBaseCells, setTrialBaseCells] = useState<number[] | null>(() =>
    !replayMode &&
    !shouldAutoStartTutorial &&
    initialProgress?.whatIfStack &&
    initialProgress.whatIfStack.length > 0
      ? [...initialProgress.whatIfStack[0].snapshotCells]
      : null
  );

  const [manualStrikes, setManualStrikes] = useState<Set<string>>(
    () =>
      new Set(
        replayMode || shouldAutoStartTutorial
          ? []
          : initialProgress?.manualClueStrikes ?? []
      )
  );
  const [elapsed, setElapsed] = useState<number>(() =>
    replayMode || shouldAutoStartTutorial
      ? 0
      : initialProgress?.elapsedSeconds ?? 0
  );
  const [hintsUsed, setHintsUsed] = useState<number>(
    () => (replayMode ? 0 : initialProgress?.hintsUsed ?? 0)
  );
  const [lastEarnedStars, setLastEarnedStars] = useState<1 | 2 | 3 | undefined>(
    () => (replayMode ? undefined : initialProgress?.bestStars)
  );
  const [isSolved, setIsSolved] = useState<boolean>(
    () => !replayMode && initialProgress?.status === 'solved'
  );
  const [activeReveal, setActiveReveal] = useState<PixelArtReveal | null>(
    () => initialProgress?.unlockedReveal ?? level.reveal ?? null
  );
  const [showRevealModal, setShowRevealModal] = useState<boolean>(
    () => autoOpenReveal && !replayMode && initialProgress?.status === 'solved'
  );
  const [copiedSeed, setCopiedSeed] = useState<boolean>(false);

  const isUnlimitedMode = !!level.unlimitedMeta;
  const [heartsLeft, setHeartsLeft] = useState<0 | 1 | 2 | 3>(unlimitedHearts);
  const heartsLeftRef = useRef<0 | 1 | 2 | 3>(unlimitedHearts);
  heartsLeftRef.current = heartsLeft;
  const mistakeLockedRef = useRef<Set<number>>(
    new Set(unlimitedMistakeCells)
  );
  const correctFilledLockedRef = useRef<Set<number>>((() => {
    const s = new Set<number>();
    const sol = level.unlimitedMeta?.solutionBits;
    if (sol) {
      const confirmedBase = trialBaseCells ?? history.cells;
      for (let i = 0; i < confirmedBase.length; i++) {
        if (confirmedBase[i] === 1 && sol[i] === 1) {
          s.add(i);
        }
      }
    }
    return s;
  })());
  const [unlimitedLockedCells, setUnlimitedLockedCells] = useState<
    ReadonlySet<number>
  >(
    () =>
      new Set([
        ...unlimitedMistakeCells,
        ...Array.from(correctFilledLockedRef.current),
      ])
  );
  const syncUnlimitedLockedState = useCallback(() => {
    setUnlimitedLockedCells(
      new Set([
        ...Array.from(mistakeLockedRef.current),
        ...Array.from(correctFilledLockedRef.current),
      ])
    );
  }, []);
  const lastMistakeTimeRef = useRef<number>(-10000);
  const [cancelDragToken, setCancelDragToken] = useState<number>(0);
  const [mistakeNotice, setMistakeNotice] = useState<string>('');

  useEffect(() => {
    if (!mistakeNotice) return;
    const t = setTimeout(() => setMistakeNotice(''), 2800);
    return () => clearTimeout(t);
  }, [mistakeNotice]);
  const [completedRunScore, setCompletedRunScore] = useState<number | null>(
    null
  );
  const isUnlimitedRunOver = isUnlimitedMode && heartsLeft === 0;
  const displayedRunScore = completedRunScore ?? unlimitedRunScore;

  const [activeTool, setActiveTool] = useState<1 | 2>(1);
  const [panMode, setPanMode] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ r: number; c: number }>({
    r: 0,
    c: 0,
  });
  const stageRef = useRef<HTMLElement | null>(null);
  const stageDragRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [stageViewport, setStageViewport] = useState<{
    w: number;
    h: number;
    ready: boolean;
  }>({ w: 0, h: 0, ready: false });

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const padX =
        (parseFloat(style.paddingLeft) || 0) +
        (parseFloat(style.paddingRight) || 0);
      const padY =
        (parseFloat(style.paddingTop) || 0) +
        (parseFloat(style.paddingBottom) || 0);
      const w = Math.max(180, Math.floor(rect.width - padX - 4));
      const h = Math.max(180, Math.floor(rect.height - padY - 4));
      setStageViewport((prev) =>
        prev.ready && Math.abs(prev.w - w) <= 1 && Math.abs(prev.h - h) <= 1
          ? prev
          : { w, h, ready: true }
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((prev) => {
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        const next = Math.min(3, Math.max(0.5, +(prev + delta).toFixed(2)));
        if (next <= 1) setPanMode(false);
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const [telemetry, setTelemetry] = useState<BoardAssistTelemetry | null>(null);
  const [hintOpen, setHintOpen] = useState<boolean>(false);
  const [confirmingHint, setConfirmingHint] = useState<boolean>(false);
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);
  const [isReplaySession, setIsReplaySession] = useState<boolean>(
    () => replayMode && hadPriorSolve
  );

  // Convert single trialBaseCells into compatible 1-item array for board visual tinting
  const whatIfStack: WhatIfLayer[] = useMemo(
    () =>
      trialBaseCells
        ? [
            {
              id: 1,
              label: 'Trial',
              seedCell: 0,
              seedState: 1,
              snapshotCells: trialBaseCells,
            },
          ]
        : [],
    [trialBaseCells]
  );

  const accumulatedMsRef = useRef<number>(
    (replayMode || shouldAutoStartTutorial
      ? 0
      : initialProgress?.elapsedSeconds ?? 0) * 1000
  );
  const activeSinceMsRef = useRef<number | null>(null);

  const getLiveElapsedSeconds = useCallback((): number => {
    const extra =
      activeSinceMsRef.current !== null
        ? Math.max(0, performance.now() - activeSinceMsRef.current)
        : 0;
    return Math.floor((accumulatedMsRef.current + extra) / 1000);
  }, []);

  // Reset state if level changes without remounting
  useEffect(() => {
    if (mountedLevelIdRef.current === level.id) return;
    mountedLevelIdRef.current = level.id;
    solvedSnapshotRef.current = null;
    const startCells =
      initialProgress?.cells && initialProgress.cells.length === level.cellCount
        ? [...initialProgress.cells]
        : Array(level.cellCount).fill(0);
    const nextMistakeSet = new Set(
      level.unlimitedMeta ? unlimitedMistakeCells : []
    );
    for (const mIdx of nextMistakeSet) {
      if (mIdx >= 0 && mIdx < startCells.length) {
        startCells[mIdx] = 2;
      }
    }
    const nextTrialBase =
      initialProgress?.whatIfStack && initialProgress.whatIfStack.length > 0
        ? [...initialProgress.whatIfStack[0].snapshotCells]
        : null;
    const nextCorrectSet = new Set<number>();
    const nextSol = level.unlimitedMeta?.solutionBits;
    if (nextSol) {
      const confirmedBase = nextTrialBase ?? startCells;
      for (let i = 0; i < confirmedBase.length; i++) {
        if (confirmedBase[i] === 1 && nextSol[i] === 1) {
          nextCorrectSet.add(i);
          startCells[i] = 1;
        }
      }
    }
    mistakeLockedRef.current = nextMistakeSet;
    correctFilledLockedRef.current = nextCorrectSet;
    setUnlimitedLockedCells(
      new Set([
        ...Array.from(nextMistakeSet),
        ...Array.from(nextCorrectSet),
      ])
    );
    heartsLeftRef.current = unlimitedHearts;
    setHeartsLeft(unlimitedHearts);
    setMistakeNotice('');
    setCompletedRunScore(null);
    const freshHistory: BoardHistory = {
      cells: startCells,
      autoLocked: deriveInitialAutoLocks(level, startCells),
      past: [],
      future: [],
    };
    historyRef.current = freshHistory;
    setHistory(freshHistory);
    setTrialBaseCells(
      initialProgress?.whatIfStack && initialProgress.whatIfStack.length > 0
        ? [...initialProgress.whatIfStack[0].snapshotCells]
        : null
    );
    setManualStrikes(new Set(initialProgress?.manualClueStrikes ?? []));
    const startSec = initialProgress?.elapsedSeconds ?? 0;
    accumulatedMsRef.current = startSec * 1000;
    activeSinceMsRef.current = null;
    elapsedRef.current = startSec;
    setElapsed(startSec);
    setHintsUsed(initialProgress?.hintsUsed ?? 0);
    hintsUsedRef.current = initialProgress?.hintsUsed ?? 0;
    setLastEarnedStars(initialProgress?.bestStars);
    hintChargedStepRef.current = -1;
    playRecordedRef.current = false;
    const alreadySolved = initialProgress?.status === 'solved';
    isSolvedRef.current = alreadySolved;
    setIsSolved(alreadySolved);
    setActiveReveal(initialProgress?.unlockedReveal ?? level.reveal ?? null);
    setShowRevealModal(false);
    setPanOffset({ r: 0, c: 0 });
    setZoom(1);
    setPanMode(false);
    setHintOpen(false);
    trialBaseHistoryLenRef.current = 0;
    const nextSpec = INTERACTIVE_TUTORIALS[level.id];
    const autoTut =
      !verificationMode &&
      !!nextSpec &&
      !alreadySolved &&
      !seenTutorials.includes(getChapterTutorialKey(level.chapterId));
    setTutorialActive(autoTut);
    setTutorialStepIdx(0);
    setTutorialNudge('');
  }, [level.id]);

  // Exact wall-clock timer while unsolved & visible (pauses cleanly during guided tutorial steps or hidden tab)
  useEffect(() => {
    if (isSolved || isGuidedTutorialStep) {
      if (activeSinceMsRef.current !== null) {
        accumulatedMsRef.current += Math.max(
          0,
          performance.now() - activeSinceMsRef.current
        );
        activeSinceMsRef.current = null;
      }
      return;
    }

    const pauseClock = () => {
      if (activeSinceMsRef.current !== null) {
        accumulatedMsRef.current += Math.max(
          0,
          performance.now() - activeSinceMsRef.current
        );
        activeSinceMsRef.current = null;
        const sec = Math.floor(accumulatedMsRef.current / 1000);
        elapsedRef.current = sec;
        setElapsed((prev) => (prev === sec ? prev : sec));
      }
    };

    const resumeClock = () => {
      if (
        document.visibilityState !== 'hidden' &&
        activeSinceMsRef.current === null
      ) {
        activeSinceMsRef.current = performance.now();
      }
    };

    resumeClock();

    const onVis = () => {
      if (document.visibilityState === 'hidden') pauseClock();
      else resumeClock();
    };
    document.addEventListener('visibilitychange', onVis);

    const t = setInterval(() => {
      if (activeSinceMsRef.current === null) return;
      const sec = getLiveElapsedSeconds();
      elapsedRef.current = sec;
      setElapsed((prev) => (prev === sec ? prev : sec));
    }, 250);

    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      pauseClock();
    };
  }, [isSolved, isGuidedTutorialStep, getLiveElapsedSeconds]);

  // Auto-advance Chapter 3's Seam-Pan step when the player shifts the Torus seam
  useEffect(() => {
    if (
      tutorialActive &&
      tutorialSpec &&
      activeTutorialStep?.kind === 'pan_torus' &&
      (panOffset.r !== 0 || panOffset.c !== 0)
    ) {
      soundFX.playLineComplete();
      const nextIdx = tutorialStepIdx + 1;
      setTutorialNudge('');
      if (nextIdx >= tutorialSpec.steps.length) {
        onMarkTutorialSeen(tutorialStorageKey);
        setTutorialActive(false);
      } else {
        if (tutorialSpec.steps[nextIdx].kind === 'free_finish') {
          onMarkTutorialSeen(tutorialStorageKey);
        }
        setTutorialStepIdx(nextIdx);
      }
    }
  }, [
    panOffset.r,
    panOffset.c,
    tutorialActive,
    tutorialSpec,
    activeTutorialStep?.kind,
    tutorialStepIdx,
    onMarkTutorialSeen,
    tutorialStorageKey,
  ]);

  // Clear tool-mismatch nudge automatically once the player switches to the requested tool
  useEffect(() => {
    if (!tutorialNudge) return;
    setTutorialNudge('');
  }, [activeTool]);

  // Debounced off-thread solver telemetry so spamming Undo/Redo stays silky-smooth
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      requestBoardAssist(level, cells).then((res) => {
        if (!cancelled) setTelemetry(res);
      });
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [level, cells]);

  // Keep latest elapsed & progress in refs so Back, unmount, and tab close ALWAYS save the exact current second!
  const elapsedRef = useRef<number>(elapsed);
  elapsedRef.current = elapsed;

  const hintsUsedRef = useRef<number>(hintsUsed);
  hintsUsedRef.current = hintsUsed;
  const hintChargedStepRef = useRef<number>(-1);
  const playRecordedRef = useRef<boolean>(replayMode || hadPriorSolve);

  const isSolvedRef = useRef<boolean>(isSolved);
  isSolvedRef.current = isSolved;

  const parSeconds = useMemo(() => getLevelParSeconds(level), [level]);
  const isUnverifiedCommunity =
    !!level.communityMeta && level.communityMeta.isVerified === false;

  const buildProgressSnapshot = useCallback(
    (overrideElapsed?: number): LevelProgress => {
      if (solvedSnapshotRef.current && isSolvedRef.current) {
        return solvedSnapshotRef.current;
      }
      const curSec =
        overrideElapsed ??
        (isSolvedRef.current ? elapsedRef.current : getLiveElapsedSeconds());
      const curHints = hintsUsedRef.current;
      const anyMark = cells.some((v) => v !== 0);
      const status = isSolved ? 'solved' : anyMark ? 'in_progress' : 'unstarted';
      const hadGenuinePriorSolve =
        initialProgress?.status === 'solved' ||
        (initialProgress?.unlockedReveal !== undefined &&
          initialProgress?.bestSeconds !== undefined);

      if (isSolved) {
        const finalSec = Math.max(1, curSec);
        const runStars = computeEarnedStars(finalSec, curHints, parSeconds);
        const best = resolveBestRecord(initialProgress, finalSec, runStars);
        return {
          status: 'solved',
          cells,
          whatIfStack,
          manualClueStrikes: Array.from(manualStrikes),
          elapsedSeconds: finalSec,
          hintsUsed: curHints,
          bestSeconds: best.bestSeconds,
          bestStars: best.bestStars,
          solvedAt: initialProgress?.solvedAt ?? new Date().toISOString(),
          unlockedReveal: activeReveal ?? level.reveal,
        };
      }

      return {
        status,
        cells,
        whatIfStack,
        manualClueStrikes: Array.from(manualStrikes),
        elapsedSeconds: curSec,
        hintsUsed: curHints,
        bestSeconds: hadGenuinePriorSolve
          ? initialProgress?.bestSeconds
          : undefined,
        bestStars: hadGenuinePriorSolve ? initialProgress?.bestStars : undefined,
        solvedAt: hadGenuinePriorSolve ? initialProgress?.solvedAt : undefined,
        unlockedReveal: hadGenuinePriorSolve
          ? initialProgress?.unlockedReveal
          : undefined,
      };
    },
    [
      cells,
      whatIfStack,
      manualStrikes,
      isSolved,
      activeReveal,
      level.reveal,
      parSeconds,
      initialProgress,
      getLiveElapsedSeconds,
    ]
  );

  const latestSnapshotGetterRef = useRef(buildProgressSnapshot);
  latestSnapshotGetterRef.current = buildProgressSnapshot;
  const onSaveProgressRef = useRef(onSaveProgress);
  onSaveProgressRef.current = onSaveProgress;

  // If opening "View" on a cloud-cleared community puzzle whose board wasn't cached locally yet, hydrate it cleanly
  useEffect(() => {
    if (
      replayMode ||
      verificationMode ||
      !alreadyCleared ||
      initialProgress?.status === 'solved'
    ) {
      return;
    }
    let cancelled = false;
    import('../../engine/workerClient')
      .then(({ requestSolveLevel }) => requestSolveLevel(level))
      .then(async (rep) => {
        if (cancelled || !rep.solved) return;
        const solvedCells = rep.board.map((v) => (v === 1 ? 1 : 2));
        const binary = rep.board.map((v) => (v === 1 ? 1 : 0));
        let rev = level.reveal ?? null;
        if (!rev && level.encryptedReveal) {
          rev = await decryptRevealWithSolution(level.encryptedReveal, binary);
        }
        if (
          rev &&
          level.communityMeta &&
          (!rev.title?.trim() ||
            rev.title.trim() === 'Our Favorite Memory' ||
            rev.title.trim() === 'Untitled Puzzle')
        ) {
          rev = { ...rev, title: level.communityMeta.publicTitle };
        }
        if (cancelled) return;
        isSolvedRef.current = true;
        setIsSolved(true);
        const solvedHist: BoardHistory = {
          cells: solvedCells,
          autoLocked: new Set(),
          past: [],
          future: [],
        };
        historyRef.current = solvedHist;
        setHistory(solvedHist);
        if (rev) setActiveReveal(rev);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [replayMode, verificationMode, alreadyCleared, initialProgress?.status, level]);

  // Debounced save on board actions (never overwrites a solved puzzle mid-replay!)
  useEffect(() => {
    if (mountedLevelIdRef.current !== level.id) return;
    if (isSolved || hadPriorSolveRef.current) return;
    const saveTimer = setTimeout(() => {
      if (
        mountedLevelIdRef.current !== level.id ||
        isSolvedRef.current ||
        hadPriorSolveRef.current
      ) {
        return;
      }
      const snap = latestSnapshotGetterRef.current();
      if (
        snap.status === 'unstarted' &&
        snap.elapsedSeconds === 0 &&
        !initialProgressRef.current
      ) {
        return;
      }
      onSaveProgressRef.current(level.id, snap);
    }, 350);
    return () => clearTimeout(saveTimer);
  }, [cells, whatIfStack, manualStrikes, isSolved, level.id]);

  // Periodic 10s checkpoint + tab hide/refresh + unmount flush (preserves prior solved state on mid-replay quit!)
  useEffect(() => {
    const boundLevelId = level.id;
    const flushNow = () => {
      if (mountedLevelIdRef.current !== boundLevelId) return;
      if (isSolvedRef.current) {
        if (solvedSnapshotRef.current) {
          onSaveProgressRef.current(boundLevelId, solvedSnapshotRef.current);
        }
        return;
      }
      if (hadPriorSolveRef.current) {
        return;
      }
      const snap = latestSnapshotGetterRef.current();
      if (
        snap.status === 'unstarted' &&
        snap.elapsedSeconds === 0 &&
        !initialProgressRef.current
      ) {
        return;
      }
      onSaveProgressRef.current(boundLevelId, snap);
    };
    const checkpoint = setInterval(() => {
      if (!isSolvedRef.current && !hadPriorSolveRef.current) flushNow();
    }, 10000);
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      clearInterval(checkpoint);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
      flushNow();
    };
  }, [level.id]);

  const handleBackClick = useCallback(() => {
    if (isSolvedRef.current && solvedSnapshotRef.current) {
      onSaveProgress(level.id, solvedSnapshotRef.current);
    } else if (!hadPriorSolveRef.current) {
      const snap = latestSnapshotGetterRef.current();
      if (
        snap.status !== 'unstarted' ||
        snap.elapsedSeconds > 0 ||
        initialProgressRef.current !== undefined
      ) {
        onSaveProgress(level.id, snap);
      }
    }
    onBack();
  }, [level.id, onSaveProgress, onBack]);

  const isGuidedStepRef = useRef<boolean>(isGuidedTutorialStep);
  isGuidedStepRef.current = isGuidedTutorialStep;
  const trialActiveRef = useRef<boolean>(trialBaseCells !== null);
  trialActiveRef.current = trialBaseCells !== null;

  const handleUndo = useCallback(() => {
    if (isSolvedRef.current || isGuidedStepRef.current) return;
    setHintOpen(false);
    const h = historyRef.current;
    if (h.past.length === 0) return;
    if (
      trialActiveRef.current &&
      h.past.length <= trialBaseHistoryLenRef.current
    ) {
      return;
    }
    const prevSnap = h.past[h.past.length - 1];
    const restoredCells = [...prevSnap.cells];
    if (mistakeLockedRef.current.size > 0) {
      for (const mIdx of mistakeLockedRef.current) {
        if (mIdx >= 0 && mIdx < restoredCells.length) {
          restoredCells[mIdx] = 2;
        }
      }
    }
    if (correctFilledLockedRef.current.size > 0) {
      for (const cIdx of correctFilledLockedRef.current) {
        if (cIdx >= 0 && cIdx < restoredCells.length) {
          restoredCells[cIdx] = 1;
        }
      }
    }
    const nextHist: BoardHistory = {
      cells: restoredCells,
      autoLocked: new Set(prevSnap.autoLocked),
      past: h.past.slice(0, -1),
      future: [
        ...h.future,
        { cells: h.cells, autoLocked: Array.from(h.autoLocked) },
      ],
    };
    historyRef.current = nextHist;
    setHistory(nextHist);
  }, []);

  const handleRedo = useCallback(() => {
    if (isSolvedRef.current || isGuidedStepRef.current) return;
    setHintOpen(false);
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const nxtSnap = h.future[h.future.length - 1];
    const restoredCells = [...nxtSnap.cells];
    if (mistakeLockedRef.current.size > 0) {
      for (const mIdx of mistakeLockedRef.current) {
        if (mIdx >= 0 && mIdx < restoredCells.length) {
          restoredCells[mIdx] = 2;
        }
      }
    }
    if (correctFilledLockedRef.current.size > 0) {
      for (const cIdx of correctFilledLockedRef.current) {
        if (cIdx >= 0 && cIdx < restoredCells.length) {
          restoredCells[cIdx] = 1;
        }
      }
    }
    const nextHist: BoardHistory = {
      cells: restoredCells,
      autoLocked: new Set(nxtSnap.autoLocked),
      past: [
        ...h.past,
        { cells: h.cells, autoLocked: Array.from(h.autoLocked) },
      ],
      future: h.future.slice(0, -1),
    };
    historyRef.current = nextHist;
    setHistory(nextHist);
  }, []);

  // Stable keyboard shortcuts (supports fast OS key-repeat on Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === '1' || e.key.toLowerCase() === 'f')
      ) {
        setPanMode(false);
        setActiveTool(1);
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === '2' || e.key.toLowerCase() === 'x')
      ) {
        setPanMode(false);
        setActiveTool(2);
      } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p') {
        setPanMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const manualStrikesRef = useRef<Set<string>>(manualStrikes);
  manualStrikesRef.current = manualStrikes;

  const checkSolutionAndComplete = useCallback(
    async (nextCells: number[]) => {
      if (isSolvedRef.current) return false;
      const binary = nextCells.map((v) => (v === 1 ? 1 : 0));
      if (computeSolutionHash(binary) !== level.solutionHash) return false;

      // Freeze exact active wall-clock solve duration immediately
      if (activeSinceMsRef.current !== null) {
        accumulatedMsRef.current += Math.max(
          0,
          performance.now() - activeSinceMsRef.current
        );
        activeSinceMsRef.current = null;
      }
      const finalSec = Math.max(
        1,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      accumulatedMsRef.current = finalSec * 1000;
      elapsedRef.current = finalSec;
      setElapsed(finalSec);

      const finalHints = hintsUsedRef.current;
      const stars = computeEarnedStars(finalSec, finalHints, parSeconds);

      const cleaned = nextCells.map((v) => (v === 1 ? 1 : 2));
      isSolvedRef.current = true;
      setIsSolved(true);
      const solvedHist: BoardHistory = {
        ...historyRef.current,
        cells: cleaned,
      };
      historyRef.current = solvedHist;
      setHistory(solvedHist);
      setTrialBaseCells(null);
      setLastEarnedStars(stars);
      setTutorialActive(false);
      setTutorialNudge('');
      if (tutorialSpec) {
        onMarkTutorialSeen(tutorialStorageKey);
      }
      soundFX.playRevealBloom();

      if (verificationMode && onVerifiedClear) {
        onVerifiedClear(finalSec);
        return true;
      }

      if (level.communityMeta) {
        const savedNick = getSavedPlayerNickname();
        submitCommunityClear({
          levelDbId: level.communityMeta.dbId,
          clearSeconds: finalSec,
          hintsUsed: finalHints,
          solutionHash: level.solutionHash,
          playerName:
            !isUnverifiedCommunity && finalHints === 0 && savedNick.length >= 2
              ? savedNick
              : undefined,
          incrementClear: !hadPriorSolveRef.current,
        }).catch(() => {});
      }

      if (level.dailyMeta) {
        const savedNick = getSavedPlayerNickname();
        submitDailyClear({
          dailyDate: level.dailyMeta.dailyDate,
          clearSeconds: finalSec,
          hintsUsed: finalHints,
          parSeconds,
          solutionHash: level.solutionHash,
          playerName:
            finalHints === 0 && savedNick.length >= 2 ? savedNick : undefined,
        }).catch(() => {});
        onDailyCompleted?.(
          level.dailyMeta.dailyDate,
          finalSec,
          stars,
          finalHints
        );
      }

      if (level.unlimitedMeta && !hadPriorSolveRef.current) {
        setCompletedRunScore(unlimitedRunScore + 1);
        onUnlimitedCompleted?.(
          level.id,
          Math.max(1, heartsLeftRef.current) as 1 | 2 | 3
        );
      }

      let rev = level.reveal ?? null;
      if (!rev && level.encryptedReveal) {
        rev = await decryptRevealWithSolution(level.encryptedReveal, binary);
      }
      if (
        rev &&
        level.communityMeta &&
        (!rev.title?.trim() ||
          rev.title.trim() === 'Our Favorite Memory' ||
          rev.title.trim() === 'Untitled Puzzle')
      ) {
        rev = { ...rev, title: level.communityMeta.publicTitle };
      }
      if (!rev) {
        rev = {
          title: level.titlePreview || 'Completed Artwork',
          collection: 'Eligram Vault',
          palette: ['#FAF8F5', '#1C1917'],
          colorGrid: binary,
        };
      }

      const prevProg = initialProgressRef.current;
      const best = resolveBestRecord(prevProg, finalSec, stars);
      const solvedSnap: LevelProgress = {
        status: 'solved',
        cells: cleaned,
        whatIfStack: [],
        manualClueStrikes: Array.from(manualStrikesRef.current),
        elapsedSeconds: finalSec,
        hintsUsed: finalHints,
        bestSeconds: best.bestSeconds,
        bestStars: isUnverifiedCommunity ? undefined : best.bestStars,
        solvedAt: prevProg?.solvedAt ?? new Date().toISOString(),
        unlockedReveal: rev,
      };
      hadPriorSolveRef.current = true;
      initialProgressRef.current = solvedSnap;
      solvedSnapshotRef.current = solvedSnap;
      if (mountedLevelIdRef.current === level.id) {
        onSaveProgress(level.id, solvedSnap);
      }

      setActiveReveal(rev);
      setShowRevealModal(true);
      return true;
    },
    [
      level,
      parSeconds,
      verificationMode,
      onVerifiedClear,
      onSaveProgress,
      tutorialSpec,
      onMarkTutorialSeen,
      tutorialStorageKey,
    ]
  );

  const handleApplyCells = useCallback(
    (rawUpdates: { cell: number; state: CellVal }[]) => {
      if (
        isSolvedRef.current ||
        rawUpdates.length === 0 ||
        (isUnlimitedMode && heartsLeftRef.current === 0)
      ) {
        return;
      }
      setHintOpen(false);

      let updates = rawUpdates;
      if (tutorialActive && activeTutorialStep) {
        if (activeTutorialStep.kind === 'pan_torus') {
          setTutorialNudge(
            'Use the Shift Seam (◀ ▶ ▲ ▼) arrows at the bottom toolbar for this step (or click Skip Tutorial).'
          );
          return;
        }
        if (
          activeTutorialStep.kind === 'fill' ||
          activeTutorialStep.kind === 'cross'
        ) {
          const expectedState: CellVal =
            activeTutorialStep.kind === 'fill' ? 1 : 2;
          if (activeTool !== expectedState) {
            setTutorialNudge(
              expectedState === 1
                ? 'Switch to Fill (■) at the bottom-left (or press 1 / F) first!'
                : 'Switch to Cross (×) at the bottom-left (or press 2 / X) first!'
            );
            return;
          }
          const targetSet = new Set(activeTutorialStep.targetCells ?? []);
          updates = rawUpdates.filter(
            (u) =>
              targetSet.has(u.cell) &&
              u.state === expectedState &&
              historyRef.current.cells[u.cell] !== expectedState
          );
          if (updates.length === 0) {
            const touchedCompletedTarget = rawUpdates.some(
              (u) =>
                targetSet.has(u.cell) &&
                historyRef.current.cells[u.cell] === expectedState
            );
            if (!touchedCompletedTarget) {
              setTutorialNudge(
                'Mark the highlighted glowing squares for this step first (or click Skip Tutorial).'
              );
            }
            return;
          }
          setTutorialNudge('');
        }
      }

      const h = historyRef.current;
      const prev = h.cells;
      const next = [...prev];
      const nextAutoLocked = new Set(h.autoLocked);
      let changed = false;
      let placedFill = false;
      let placedCross = false;
      const justFilledCells = new Set<number>();
      const dualExcl =
        assistProfile !== 'pure' &&
        isDualExclusiveLevel(level) &&
        level.topology.kind === 'dual';
      const dualN =
        level.topology.kind === 'dual'
          ? level.topology.width * level.topology.height
          : 0;
      const unlSolution = level.unlimitedMeta?.solutionBits;
      const inTrialMode = trialActiveRef.current;
      let hitMistake = false;
      let lockedNewUnlimitedCells = false;

      for (const { cell, state } of updates) {
        if (
          isUnlimitedMode &&
          (mistakeLockedRef.current.has(cell) ||
            correctFilledLockedRef.current.has(cell))
        ) {
          continue;
        }

        // Unlimited 3-Heart Rule (outside Trial Mode): shading a wrong box deducts 1 heart, reveals ×, and stops the drag!
        if (
          isUnlimitedMode &&
          !inTrialMode &&
          unlSolution &&
          state === 1 &&
          unlSolution[cell] === 0
        ) {
          const nowMs = performance.now();
          // 450ms multi-event shield so queued high-Hz pointer/palm events never burn multiple hearts at once
          if (nowMs - lastMistakeTimeRef.current < 450) {
            setCancelDragToken((t) => t + 1);
            hitMistake = true;
            break;
          }
          lastMistakeTimeRef.current = nowMs;

          next[cell] = 2;
          nextAutoLocked.delete(cell);
          mistakeLockedRef.current.add(cell);
          lockedNewUnlimitedCells = true;
          changed = true;
          hitMistake = true;

          const newHearts = Math.max(0, heartsLeftRef.current - 1) as
            | 0
            | 1
            | 2;
          heartsLeftRef.current = newHearts;
          setHeartsLeft(newHearts);
          setCancelDragToken((t) => t + 1);
          if (newHearts === 0) {
            soundFX.playGameOver();
            setMistakeNotice('');
          } else {
            soundFX.playMistake();
            setMistakeNotice(
              `Wrong box shaded! -1 Heart (${newHearts} remaining)`
            );
          }
          onUnlimitedMistake?.(
            newHearts,
            Array.from(mistakeLockedRef.current)
          );
          break;
        }

        const prevState = next[cell];
        if (prevState !== state) {
          next[cell] = state;
          nextAutoLocked.delete(cell);
          changed = true;
          if (state === 1) {
            placedFill = true;
            justFilledCells.add(cell);
            if (
              isUnlimitedMode &&
              !inTrialMode &&
              unlSolution &&
              unlSolution[cell] === 1
            ) {
              correctFilledLockedRef.current.add(cell);
              lockedNewUnlimitedCells = true;
            }
          }
          if (state === 2) placedCross = true;

          if (dualExcl) {
            const partner = cell < dualN ? cell + dualN : cell - dualN;
            if (
              !isUnlimitedMode ||
              (!mistakeLockedRef.current.has(partner) &&
                !correctFilledLockedRef.current.has(partner))
            ) {
              if (state === 1) {
                if (next[partner] === 0 || next[partner] === 1) {
                  next[partner] = 2;
                  nextAutoLocked.add(partner);
                }
              } else if (prevState === 1) {
                if (next[partner] === 2 && nextAutoLocked.has(partner)) {
                  next[partner] = 0;
                  nextAutoLocked.delete(partner);
                }
              }
            }
          }
        }
      }

      if (lockedNewUnlimitedCells) {
        syncUnlimitedLockedState();
      }

      if (!changed) return !hitMistake;

      if (level.communityMeta && !playRecordedRef.current) {
        playRecordedRef.current = true;
        recordCommunityPlay(level.communityMeta.dbId).catch(() => {});
      }

      let autoCrossedLine = false;
      if (assistProfile !== 'pure' && placedFill && !isGuidedTutorialStep) {
        const boardArr = new Uint8Array(next);
        for (const line of level.lines) {
          if (!line.cells.some((idx) => justFilledCells.has(idx))) continue;
          const hasEmpty = line.cells.some((idx) => boardArr[idx] === 0);
          if (!hasEmpty) continue;

          let targetSum: number | undefined = line.totalSum;
          if (
            targetSum === undefined &&
            line.tokens &&
            line.tokens.every((t) => t.type === 'exact')
          ) {
            targetSum = line.tokens.reduce(
              (s, t) => s + (t.type === 'exact' ? t.length : 0),
              0
            );
          }
          if (targetSum !== undefined && targetSum > 0) {
            const curOnes = line.cells.reduce(
              (s, idx) => s + (boardArr[idx] === 1 ? 1 : 0),
              0
            );
            if (curOnes === targetSum) {
              const check = propagateLineExact(boardArr, line);
              if (!check.contradiction) {
                for (const idx of line.cells) {
                  if (next[idx] === 0) {
                    next[idx] = 2;
                    boardArr[idx] = 2;
                    autoCrossedLine = true;
                  }
                }
              }
            }
          }
        }
      }

      let pastSnapshots = h.past.slice(-120).map((snap) => {
        if (!lockedNewUnlimitedCells) return snap;
        const copy = [...snap.cells];
        for (const mIdx of mistakeLockedRef.current) {
          copy[mIdx] = 2;
        }
        for (const cIdx of correctFilledLockedRef.current) {
          copy[cIdx] = 1;
        }
        return { cells: copy, autoLocked: snap.autoLocked };
      });
      const prevForHistory = [...prev];
      if (lockedNewUnlimitedCells) {
        for (const mIdx of mistakeLockedRef.current) {
          prevForHistory[mIdx] = 2;
        }
        for (const cIdx of correctFilledLockedRef.current) {
          prevForHistory[cIdx] = 1;
        }
      }
      const hasUndoableDelta = prevForHistory.some((v, idx) => v !== next[idx]);
      if (hasUndoableDelta) {
        pastSnapshots = [
          ...pastSnapshots,
          { cells: prevForHistory, autoLocked: Array.from(h.autoLocked) },
        ];
      }

      const nextHist: BoardHistory = {
        cells: next,
        autoLocked: nextAutoLocked,
        past: pastSnapshots,
        future: [],
      };
      historyRef.current = nextHist;
      setHistory(nextHist);

      let advancedTutorial = false;
      if (
        tutorialActive &&
        tutorialSpec &&
        activeTutorialStep &&
        (activeTutorialStep.kind === 'fill' ||
          activeTutorialStep.kind === 'cross') &&
        activeTutorialStep.targetCells
      ) {
        const expectedState: CellVal =
          activeTutorialStep.kind === 'fill' ? 1 : 2;
        const stepComplete = activeTutorialStep.targetCells.every(
          (idx) => next[idx] === expectedState
        );
        if (stepComplete) {
          advancedTutorial = true;
          const nextStepIdx = tutorialStepIdx + 1;
          setTutorialNudge('');
          if (nextStepIdx >= tutorialSpec.steps.length) {
            onMarkTutorialSeen(tutorialStorageKey);
            setTutorialActive(false);
          } else {
            if (tutorialSpec.steps[nextStepIdx].kind === 'free_finish') {
              onMarkTutorialSeen(tutorialStorageKey);
            }
            setTutorialStepIdx(nextStepIdx);
          }
        }
      }

      if (hitMistake) {
        // Mistake sound already played above
      } else if (autoCrossedLine || advancedTutorial) soundFX.playLineComplete();
      else if (placedFill) soundFX.playFill();
      else if (placedCross) soundFX.playCross();

      void checkSolutionAndComplete(next);
      return !hitMistake;
    },
    [
      assistProfile,
      level,
      isUnlimitedMode,
      syncUnlimitedLockedState,
      onUnlimitedMistake,
      checkSolutionAndComplete,
      tutorialActive,
      tutorialSpec,
      activeTutorialStep,
      activeTool,
      isGuidedTutorialStep,
      tutorialStepIdx,
      onMarkTutorialSeen,
      tutorialStorageKey,
    ]
  );

  const executeFullRestart = (launchTutorial = false) => {
    const freshCells = Array(level.cellCount).fill(0);
    const prevProg = initialProgressRef.current;
    const priorSolved = hadPriorSolveRef.current;

    if (priorSolved) {
      setIsReplaySession(true);
    }

    const runTut =
      launchTutorial ||
      (!!tutorialSpec &&
        !verificationMode &&
        !seenTutorials.includes(tutorialStorageKey));

    solvedSnapshotRef.current = null;
    isSolvedRef.current = false;
    setIsSolved(false);
    accumulatedMsRef.current = 0;
    activeSinceMsRef.current =
      !runTut && document.visibilityState !== 'hidden'
        ? performance.now()
        : null;
    elapsedRef.current = 0;
    setElapsed(0);
    hintsUsedRef.current = 0;
    setHintsUsed(0);
    hintChargedStepRef.current = -1;
    trialBaseHistoryLenRef.current = 0;
    setShowRevealModal(false);
    const resetHist: BoardHistory = {
      cells: freshCells,
      autoLocked: new Set(),
      past: [],
      future: [],
    };
    historyRef.current = resetHist;
    setHistory(resetHist);
    setTrialBaseCells(null);
    setManualStrikes(new Set());
    setPanOffset({ r: 0, c: 0 });
    setHintOpen(false);
    setConfirmingHint(false);
    setConfirmingReset(false);
    setTutorialNudge('');
    if (runTut && tutorialSpec) {
      setActiveTool(tutorialSpec.steps[0]?.kind === 'cross' ? 2 : 1);
      setTutorialStepIdx(0);
      setTutorialActive(true);
    } else {
      setTutorialActive(false);
    }

    // Only clear stored progress if the puzzle has NOT already been solved!
    // During a Replay of an already-solved puzzle, keep the saved solved record untouched.
    if (!priorSolved) {
      onSaveProgress(level.id, {
        status: 'unstarted',
        cells: freshCells,
        whatIfStack: [],
        manualClueStrikes: [],
        elapsedSeconds: 0,
        hintsUsed: 0,
        bestSeconds: prevProg?.bestSeconds,
        bestStars: prevProg?.bestStars,
        solvedAt: prevProg?.solvedAt,
        unlockedReveal: prevProg?.unlockedReveal,
      });
    }
  };

  const handleResetClick = () => {
    setConfirmingHint(false);
    if (isSolved) {
      executeFullRestart();
      return;
    }
    const hasProgress = cells.some((v) => v !== 0) || elapsed >= 3;
    if (!hasProgress) {
      executeFullRestart();
    } else {
      setConfirmingReset((cur) => !cur);
    }
  };

  const skipInteractiveTutorial = () => {
    setTutorialActive(false);
    setTutorialNudge('');
    onMarkTutorialSeen(tutorialStorageKey);
  };

  // --- Simplified Zero-Confusion Trial Mode (Works in Campaign, Daily, Vault & Unlimited!) ---
  const startTrialMode = () => {
    if (
      isSolved ||
      isUnlimitedRunOver ||
      isGuidedTutorialStep ||
      trialBaseCells !== null
    ) {
      return;
    }
    trialBaseHistoryLenRef.current = historyRef.current.past.length;
    setTrialBaseCells([...cells]);
  };

  const lockInTrialMarks = () => {
    if (!trialBaseCells) return;
    const unlSolution = level.unlimitedMeta?.solutionBits;
    if (!isUnlimitedMode || !unlSolution) {
      setTrialBaseCells(null);
      return;
    }

    // In 3-Heart Unlimited Mode, committing Trial marks verifies any newly shaded squares:
    // correct fills lock permanently, while wrong fills turn into locked rose × and deduct hearts!
    const h = historyRef.current;
    const nextCells = [...h.cells];
    let wrongCommitted = 0;
    let lockedChanged = false;

    for (let i = 0; i < nextCells.length; i++) {
      if (
        mistakeLockedRef.current.has(i) ||
        correctFilledLockedRef.current.has(i)
      ) {
        continue;
      }
      if (nextCells[i] === 1) {
        if (unlSolution[i] === 1) {
          correctFilledLockedRef.current.add(i);
          lockedChanged = true;
        } else {
          nextCells[i] = 2;
          mistakeLockedRef.current.add(i);
          lockedChanged = true;
          wrongCommitted++;
        }
      }
    }

    setTrialBaseCells(null);
    if (lockedChanged) {
      syncUnlimitedLockedState();
      const updatedPast = h.past
        .slice(0, Math.min(trialBaseHistoryLenRef.current, h.past.length))
        .map((snap) => {
          const copy = [...snap.cells];
          for (const mIdx of mistakeLockedRef.current) copy[mIdx] = 2;
          for (const cIdx of correctFilledLockedRef.current) copy[cIdx] = 1;
          return { cells: copy, autoLocked: snap.autoLocked };
        });
      const nextHist: BoardHistory = {
        cells: nextCells,
        autoLocked: deriveInitialAutoLocks(level, nextCells),
        past: updatedPast,
        future: [],
      };
      historyRef.current = nextHist;
      setHistory(nextHist);
    }

    if (wrongCommitted > 0) {
      const newHearts = Math.max(
        0,
        heartsLeftRef.current - wrongCommitted
      ) as 0 | 1 | 2;
      heartsLeftRef.current = newHearts;
      setHeartsLeft(newHearts);
      if (newHearts === 0) {
        soundFX.playGameOver();
        setMistakeNotice('');
      } else {
        soundFX.playMistake();
        setMistakeNotice(
          wrongCommitted === 1
            ? `1 wrong Trial square shaded! -1 Heart (${newHearts} remaining)`
            : `${wrongCommitted} wrong Trial squares shaded! -${wrongCommitted} Hearts (${newHearts} remaining)`
        );
      }
      onUnlimitedMistake?.(newHearts, Array.from(mistakeLockedRef.current));
      if (newHearts === 0) return;
    }

    void checkSolutionAndComplete(nextCells);
  };

  const clearTrialMarks = () => {
    if (!trialBaseCells) return;
    const restored = [...trialBaseCells];
    for (const mIdx of mistakeLockedRef.current) {
      if (mIdx >= 0 && mIdx < restored.length) restored[mIdx] = 2;
    }
    for (const cIdx of correctFilledLockedRef.current) {
      if (cIdx >= 0 && cIdx < restored.length) restored[cIdx] = 1;
    }
    const baseLen = Math.min(
      trialBaseHistoryLenRef.current,
      historyRef.current.past.length
    );
    setTrialBaseCells(null);
    const h = historyRef.current;
    const nextHist: BoardHistory = {
      cells: restored,
      autoLocked: deriveInitialAutoLocks(level, restored),
      past: h.past.slice(0, baseLen),
      future: [],
    };
    historyRef.current = nextHist;
    setHistory(nextHist);
  };

  const cellsRef = useRef<number[]>(cells);
  cellsRef.current = cells;

  const handleFillCageRemainder = useCallback(
    (cage: CageConstraint) => {
      const curCells = cellsRef.current;
      const updates: { cell: number; state: CellVal }[] = [];
      for (const idx of cage.cells) {
        if (curCells[idx] === 0) updates.push({ cell: idx, state: 2 });
      }
      if (updates.length > 0) {
        soundFX.playLineComplete();
        handleApplyCells(updates);
      }
    },
    [handleApplyCells]
  );

  const toggleClueStrike = useCallback((lineId: string) => {
    setManualStrikes((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  }, []);

  const curHint = telemetry?.nextHint;
  const hintFocusLines = useMemo(() => {
    if (activeTutorialStep?.focusLineIds) {
      return new Set(activeTutorialStep.focusLineIds);
    }
    return new Set(hintOpen && curHint ? curHint.focusLineIds : []);
  }, [activeTutorialStep, hintOpen, curHint]);

  const hintFocusCages = useMemo(() => {
    if (activeTutorialStep?.focusCageIds) {
      return new Set(activeTutorialStep.focusCageIds);
    }
    return new Set(hintOpen && curHint ? curHint.focusCageIds : []);
  }, [activeTutorialStep, hintOpen, curHint]);

  const hintPreviewCells = useMemo(() => {
    const m = new Map<number, 1 | 2>();
    if (
      activeTutorialStep &&
      (activeTutorialStep.kind === 'fill' ||
        activeTutorialStep.kind === 'cross') &&
      activeTutorialStep.targetCells
    ) {
      const targetVal: 1 | 2 = activeTutorialStep.kind === 'fill' ? 1 : 2;
      for (const idx of activeTutorialStep.targetCells) {
        if (cells[idx] !== targetVal) {
          m.set(idx, targetVal);
        }
      }
      return m;
    }
    if (hintOpen && curHint) {
      curHint.deductions.forEach((d) => m.set(d.cell, d.state));
    }
    return m;
  }, [activeTutorialStep, cells, hintOpen, curHint]);

  const revealHintConfirmed = () => {
    setConfirmingHint(false);
    setHintOpen(true);
    if (hintChargedStepRef.current !== history.past.length) {
      hintChargedStepRef.current = history.past.length;
      setHintsUsed((c) => {
        const nxt = c + 1;
        hintsUsedRef.current = nxt;
        return nxt;
      });
    }
  };

  const handleToggleHint = () => {
    if (verificationMode || isSolved || !curHint) return;
    if (hintOpen) {
      setHintOpen(false);
      return;
    }
    // Warn before the first hint on any puzzle with stars / leaderboard!
    if (hintsUsedRef.current === 0 && !isUnverifiedCommunity) {
      setConfirmingReset(false);
      setConfirmingHint((v) => !v);
      return;
    }
    revealHintConfirmed();
  };

  const applyCurrentHint = () => {
    if (!curHint || verificationMode) return;
    if (hintsUsedRef.current === 0) {
      setHintsUsed(1);
      hintsUsedRef.current = 1;
    }
    handleApplyCells(
      curHint.deductions.map((d) => ({ cell: d.cell, state: d.state }))
    );
    setHintOpen(false);
  };

  const liveStars = isSolved
    ? lastEarnedStars ?? computeEarnedStars(Math.max(1, elapsed), hintsUsed, parSeconds)
    : computeEarnedStars(elapsed, hintsUsed, parSeconds);

  const canWrapX =
    level.topology.kind === 'square' && !!level.topology.wrapX;
  const canWrapY =
    level.topology.kind === 'square' && !!level.topology.wrapY;
  const isTorus = canWrapX || canWrapY;

  const minutes = Math.floor(elapsed / 60);
  const seconds = (elapsed % 60).toString().padStart(2, '0');

  const twoFingerPanRef = useRef<{
    midX: number;
    midY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const hasRuleBanner = !!(
    level.rules.singleIsland || level.rules.forbid2x2Filled
  );

  const gridSizeLabel =
    level.topology.kind === 'hex'
      ? `Hex R${level.topology.radius}`
      : level.topology.kind === 'dual'
      ? `Dual ${level.topology.width}×${level.topology.height}`
      : `${level.topology.width}×${level.topology.height}${
          isTorus ? ' Torus ↻' : ''
        }`;

  const headerTitle = verificationMode
    ? 'Creator Verification'
    : isSolved && activeReveal
    ? activeReveal.title
    : level.communityMeta
    ? `${level.communityMeta.shortCode} • ${level.communityMeta.publicTitle}`
    : level.dailyMeta
    ? `Daily • ${level.dailyMeta.dailyDate}`
    : level.unlimitedMeta
    ? 'Unlimited'
    : `Puzzle #${level.order}`;

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[var(--paper-bg)] text-[var(--ink-primary)]">
      {/* Top Workspace Header — Crisp Single Row on md+, Clean Symmetric 2-Row Grid on Mobile */}
      <header className="shrink-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-b border-[var(--paper-border)] px-2.5 sm:px-5 py-1.5 sm:py-2 space-y-1.5 md:space-y-0">
        {/* Row 1: Back + Truncated Title/Meta on Left, Status/Hearts/Timer (+ Assist & Actions on md+) on Right */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              onClick={handleBackClick}
              className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] transition shrink-0"
              title="Back to Scrapbook Hub"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs sm:text-sm font-bold truncate">
                  {headerTitle}
                </span>
                {level.unlimitedMeta && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(level.unlimitedMeta!.seedCode)
                        .then(() => {
                          setCopiedSeed(true);
                          setTimeout(() => setCopiedSeed(false), 1800);
                        })
                        .catch(() => {});
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-lg border border-[var(--paper-border)] text-[10px] sm:text-[11px] font-mono font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)] transition"
                    title={`Copy Seed: ${level.unlimitedMeta.seedCode}`}
                  >
                    {copiedSeed ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span className="hidden sm:inline">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span className="hidden lg:inline">
                          {level.unlimitedMeta.seedCode}
                        </span>
                        <span className="hidden sm:inline lg:hidden">Seed</span>
                      </>
                    )}
                  </button>
                )}
                <span
                  className="shrink-0 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-teal-500/15 text-[var(--accent-primary)]"
                  title={`${level.difficulty.label} • Tier ${level.difficulty.maxTier}`}
                >
                  <span className="hidden sm:inline">
                    {level.difficulty.label} • Tier {level.difficulty.maxTier}
                  </span>
                  <span className="sm:hidden">T{level.difficulty.maxTier}</span>
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] truncate">
                {level.communityMeta
                  ? `By @${level.communityMeta.creatorName} • `
                  : level.dailyMeta
                  ? `${level.dailyMeta.dayTheme} • `
                  : ''}
                {gridSizeLabel}
              </p>
            </div>
          </div>

          {/* Right Cluster on Row 1 */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Assist Profile Switcher (Desktop/Tablet md+) */}
            <div className="hidden md:flex items-center rounded-xl p-0.5 bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs">
              {(['cozy', 'classic', 'pure'] as AssistProfile[]).map((prof) => (
                <button
                  key={prof}
                  onClick={() => onChangeAssistProfile(prof)}
                  className={`px-2.5 py-1 rounded-lg font-medium capitalize transition ${
                    assistProfile === prof
                      ? 'bg-[var(--paper-surface)] text-[var(--ink-primary)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {prof === 'cozy'
                    ? 'Cozy Glow'
                    : prof === 'classic'
                    ? 'Classic'
                    : 'Pure'}
                </button>
              ))}
            </div>

            {isUnlimitedMode ? (
              <div className="flex items-center gap-1.5">
                <div
                  className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-[11px] sm:text-xs whitespace-nowrap"
                  title="Current Unlimited Run Streak & All-Time High"
                >
                  <span className="font-semibold text-[var(--ink-primary)]">
                    Run <strong className="font-mono">{displayedRunScore}</strong>
                  </span>
                  <span className="text-[var(--ink-muted)]">•</span>
                  <span className="inline-flex items-center gap-0.5 text-[var(--ink-muted)] font-medium">
                    <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="hidden sm:inline">Best</span>
                    <strong className="font-mono text-[var(--ink-primary)]">
                      {Math.max(unlimitedBestStreak, displayedRunScore)}
                    </strong>
                  </span>
                </div>
                <div
                  className="flex items-center gap-0.5 sm:gap-1 px-2 py-1 rounded-xl bg-rose-500/10 border border-rose-500/25 shrink-0"
                  title={`${heartsLeft} of 3 hearts remaining (shading a wrong square deducts 1 heart)`}
                >
                  {[1, 2, 3].map((n) => (
                    <Heart
                      key={n}
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform ${
                        n <= heartsLeft
                          ? 'fill-rose-500 text-rose-500 scale-100'
                          : 'text-stone-300 dark:text-zinc-700 scale-90'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs whitespace-nowrap"
                title={
                  isUnverifiedCommunity
                    ? 'Elapsed time (Unverified community puzzle — no star rating or leaderboard)'
                    : `3★ Mastery: Finish (1★) + Zero Hints (1★) + Within ${formatClock(parSeconds)} Time Goal (1★)`
                }
              >
                <span className="font-mono font-semibold tabular-nums">
                  {minutes}:{seconds}
                </span>
                {!verificationMode && !isUnverifiedCommunity && (
                  <>
                    <span className="hidden sm:inline text-[var(--ink-muted)] font-mono text-[11px]">
                      / {formatClock(parSeconds)}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                            n <= liveStars
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-stone-300 dark:text-zinc-700'
                          }`}
                        />
                      ))}
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Desktop/Tablet Action Buttons (md+) */}
            <div className="hidden md:flex items-center gap-1.5">
              {tutorialSpec && !verificationMode && (
                <button
                  onClick={() => executeFullRestart(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${
                    tutorialActive
                      ? 'border-teal-500/40 bg-teal-500/15 text-[var(--accent-primary)]'
                      : 'border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]'
                  }`}
                  title="Start or restart the interactive step-by-step tutorial"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  {tutorialActive ? 'Restart Guide' : 'Tutorial'}
                </button>
              )}

              {verificationMode ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  0-Hint Verification
                </span>
              ) : !isUnlimitedMode ? (
                <button
                  onClick={handleToggleHint}
                  disabled={isSolved || isGuidedTutorialStep || !curHint}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-[var(--accent-amber)] text-xs font-semibold hover:bg-amber-500/25 disabled:opacity-40 transition"
                  title={
                    isGuidedTutorialStep
                      ? 'Follow or skip the interactive tutorial first'
                      : isUnverifiedCommunity
                      ? 'Show next logical step'
                      : hintsUsed === 0
                      ? 'Using a hint deducts 1★ and disqualifies this run from the No-Hint Leaderboard'
                      : `${hintsUsed} hint(s) used`
                  }
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {hintOpen ? 'Hide Hint' : hintsUsed > 0 ? `Hint (${hintsUsed})` : 'Hint'}
                </button>
              ) : null}

              {isSolved && activeReveal && !isUnlimitedMode && (
                <>
                  <button
                    onClick={() => executeFullRestart(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
                    title="Play again from a fresh blank grid"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Replay
                  </button>
                  <button
                    onClick={() => setShowRevealModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-semibold"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    View Art
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Row 2 (Mobile Only < md): Symmetric Full-Width Assist Bar + Aligned Action Buttons */}
        <div className="md:hidden flex items-center justify-between gap-1.5">
          <div className="flex-1 grid grid-cols-3 rounded-xl p-0.5 bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-[11px]">
            {(['cozy', 'classic', 'pure'] as AssistProfile[]).map((prof) => (
              <button
                key={prof}
                onClick={() => onChangeAssistProfile(prof)}
                className={`py-1 px-1.5 rounded-lg font-semibold text-center transition truncate ${
                  assistProfile === prof
                    ? 'bg-[var(--paper-surface)] text-[var(--ink-primary)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {prof === 'cozy'
                  ? 'Cozy'
                  : prof === 'classic'
                  ? 'Classic'
                  : 'Pure'}
              </button>
            ))}
          </div>

          {tutorialSpec && !verificationMode && (
            <button
              onClick={() => executeFullRestart(true)}
              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition ${
                tutorialActive
                  ? 'border-teal-500/40 bg-teal-500/15 text-[var(--accent-primary)]'
                  : 'border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              {tutorialActive ? 'Restart' : 'Guide'}
            </button>
          )}

          {verificationMode ? (
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verify
            </span>
          ) : !isUnlimitedMode ? (
            <button
              onClick={handleToggleHint}
              disabled={isSolved || isGuidedTutorialStep || !curHint}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/15 text-[var(--accent-amber)] text-[11px] font-semibold hover:bg-amber-500/25 disabled:opacity-40 transition"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {hintOpen ? 'Hide' : hintsUsed > 0 ? `Hint (${hintsUsed})` : 'Hint'}
            </button>
          ) : null}

          {isSolved && activeReveal && !isUnlimitedMode && (
            <button
              onClick={() => setShowRevealModal(true)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-[11px] font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Art
            </button>
          )}
        </div>
      </header>

      {/* Interactive Step-by-Step Teacher Card (Only active during Chapter #1 Tutorial) */}
      {activeTutorialStep && tutorialSpec && (
        <div className="shrink-0 px-2.5 sm:px-4 pt-1.5 flex justify-center">
          <div className="max-w-2xl w-full rounded-2xl bg-teal-500/10 border border-teal-500/35 px-3 sm:px-4 py-2 text-xs shadow-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-600 text-white text-[10px] font-bold">
                  <GraduationCap className="w-3 h-3" />
                  Step {tutorialStepIdx + 1}/{tutorialSpec.steps.length}
                </span>
                <span className="font-bold text-[var(--ink-primary)] truncate">
                  {activeTutorialStep.title}
                </span>
              </div>
              <button
                onClick={skipInteractiveTutorial}
                className="shrink-0 px-2 py-0.5 rounded-lg border border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] text-[11px] font-semibold transition"
              >
                Skip
              </button>
            </div>
            <p className="text-[var(--ink-primary)] leading-snug">
              {activeTutorialStep.instruction}
            </p>
            {(activeTutorialStep.targetCells || tutorialNudge) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {activeTutorialStep.targetCells &&
                  (activeTutorialStep.kind === 'fill' ||
                    activeTutorialStep.kind === 'cross') && (
                    <span className="font-mono font-semibold text-[var(--accent-primary)]">
                      Progress:{' '}
                      {
                        activeTutorialStep.targetCells.filter(
                          (idx) =>
                            cells[idx] ===
                            (activeTutorialStep.kind === 'fill' ? 1 : 2)
                        ).length
                      }
                      /{activeTutorialStep.targetCells.length}
                    </span>
                  )}
                {tutorialNudge && (
                  <span className="font-semibold text-[var(--accent-amber)]">
                    {tutorialNudge}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fixed-Height Single-Line Rule Guide Bar (NEVER wraps or shifts the grid vertically while dragging!) */}
      {hasRuleBanner && (
        <div className="shrink-0 h-8 px-2.5 sm:px-4 flex items-center justify-center overflow-hidden">
          <div className="h-6 px-3 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[11px] sm:text-xs inline-flex items-center gap-2.5 whitespace-nowrap max-w-full overflow-hidden">
            {level.rules.singleIsland && (
              <span
                className={`font-semibold truncate ${
                  telemetry?.islandsCount === 1
                    ? 'text-[var(--accent-primary)]'
                    : (telemetry?.islandsCount ?? 0) > 1
                    ? 'text-[var(--accent-amber)]'
                    : 'text-[var(--ink-primary)]'
                }`}
              >
                {!telemetry || telemetry.islandsCount === 0
                  ? '1 Island: Start anywhere'
                  : telemetry.islandsCount === 1
                  ? '1 Connected Island ✓'
                  : `${telemetry.islandsCount} Islands (Connect)`}
              </span>
            )}
            {level.rules.singleIsland && level.rules.forbid2x2Filled && (
              <span className="text-[var(--paper-border)]">•</span>
            )}
            {level.rules.forbid2x2Filled && (
              <span
                className={`font-mono shrink-0 ${
                  (telemetry?.violations2x2.length ?? 0) > 0
                    ? 'text-[var(--accent-warm)] font-bold'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {(telemetry?.violations2x2.length ?? 0) > 0
                  ? '⚠ No 2×2 Block!'
                  : 'No 2×2 ✓'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Stage Wrapper with Floating Non-Shifting Overlay Toasts */}
      <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
        {(mistakeNotice || confirmingHint || (hintOpen && curHint)) && (
          <div className="pointer-events-none absolute top-2 inset-x-2.5 z-40 flex flex-col items-center gap-1.5">
            {mistakeNotice && (
              <div className="px-3.5 py-1 rounded-full bg-[var(--paper-surface)]/95 backdrop-blur shadow-md border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-bold">
                {mistakeNotice}
              </div>
            )}

            {confirmingHint && (
              <div className="pointer-events-auto max-w-xl w-full rounded-xl bg-[var(--paper-surface)]/95 backdrop-blur shadow-lg border border-amber-500/45 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--ink-primary)]">
                  {(level.communityMeta || level.dailyMeta) && !isReplaySession
                    ? 'Using a hint deducts 1★ and closes Leaderboard entry once finished.'
                    : 'Using a hint deducts 1★ on this run (max 2★).'}
                </span>
                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    onClick={revealHintConfirmed}
                    className="px-3 py-1 rounded-lg bg-[var(--accent-amber)] text-white font-bold hover:opacity-90 transition"
                  >
                    Use Hint
                  </button>
                  <button
                    onClick={() => setConfirmingHint(false)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--paper-border)] bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {hintOpen && curHint && (
              <div className="pointer-events-auto max-w-xl w-full rounded-xl bg-[var(--paper-surface)]/95 backdrop-blur shadow-lg border border-amber-500/40 px-3.5 py-2 text-xs flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-[var(--accent-amber)]">
                    {curHint.title}
                  </div>
                  <p className="text-[var(--ink-primary)] leading-snug">
                    {curHint.explanation}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  <button
                    onClick={applyCurrentHint}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent-amber)] text-white font-semibold hover:opacity-90 transition"
                  >
                    Apply
                  </button>
                  <button
                    onClick={() => setHintOpen(false)}
                    className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    title="Dismiss Hint"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Adaptive Fit-to-Screen / Zoomable Board Stage */}
        <main
          ref={stageRef}
          className="flex-1 min-h-0 min-w-0 overflow-auto overscroll-contain flex p-1.5 sm:p-3"
          style={{ WebkitOverflowScrolling: 'touch' }}
          onMouseDown={(e) => {
            if (!panMode || !stageRef.current) return;
            stageDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: stageRef.current.scrollLeft,
              scrollTop: stageRef.current.scrollTop,
            };
          }}
          onMouseMove={(e) => {
            if (!panMode || !stageDragRef.current || !stageRef.current) return;
            stageRef.current.scrollLeft =
              stageDragRef.current.scrollLeft -
              (e.clientX - stageDragRef.current.startX);
            stageRef.current.scrollTop =
              stageDragRef.current.scrollTop -
              (e.clientY - stageDragRef.current.startY);
          }}
          onMouseUp={() => {
            stageDragRef.current = null;
          }}
          onMouseLeave={() => {
            stageDragRef.current = null;
          }}
          onTouchStart={(e) => {
            if (e.touches.length >= 2 && stageRef.current) {
              setCancelDragToken((t) => t + 1);
              const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
              const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
              twoFingerPanRef.current = {
                midX,
                midY,
                scrollLeft: stageRef.current.scrollLeft,
                scrollTop: stageRef.current.scrollTop,
              };
            }
          }}
          onTouchMove={(e) => {
            if (
              e.touches.length >= 2 &&
              twoFingerPanRef.current &&
              stageRef.current
            ) {
              const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
              const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
              stageRef.current.scrollLeft =
                twoFingerPanRef.current.scrollLeft -
                (midX - twoFingerPanRef.current.midX);
              stageRef.current.scrollTop =
                twoFingerPanRef.current.scrollTop -
                (midY - twoFingerPanRef.current.midY);
            }
          }}
          onTouchEnd={() => {
            twoFingerPanRef.current = null;
          }}
        >
          <div className="m-auto">
            {stageViewport.ready && level.topology.kind === 'square' && (
              <SquareTorusBoard
                level={level}
                cells={cells}
                assistProfile={assistProfile}
                telemetry={telemetry}
                whatIfStack={whatIfStack}
                manualStrikes={manualStrikes}
                activeTool={activeTool}
                panOffset={panOffset}
                zoom={zoom}
                panMode={panMode}
                viewportWidth={stageViewport.w}
                viewportHeight={stageViewport.h}
                hintFocusLines={hintFocusLines}
                hintFocusCages={hintFocusCages}
                hintPreviewCells={hintPreviewCells}
                lockedCells={isUnlimitedMode ? unlimitedLockedCells : undefined}
                cancelDragToken={cancelDragToken}
                onApplyCells={handleApplyCells}
                onToggleClueStrike={toggleClueStrike}
                onFillCageRemainder={handleFillCageRemainder}
              />
            )}

            {stageViewport.ready && level.topology.kind === 'hex' && (
              <HexBoard
                level={level}
                cells={cells}
                assistProfile={assistProfile}
                telemetry={telemetry}
                whatIfStack={whatIfStack}
                manualStrikes={manualStrikes}
                activeTool={activeTool}
                zoom={zoom}
                panMode={panMode}
                viewportWidth={stageViewport.w}
                viewportHeight={stageViewport.h}
                hintFocusLines={hintFocusLines}
                hintPreviewCells={hintPreviewCells}
                lockedCells={isUnlimitedMode ? unlimitedLockedCells : undefined}
                cancelDragToken={cancelDragToken}
                onApplyCells={handleApplyCells}
                onToggleClueStrike={toggleClueStrike}
              />
            )}

            {stageViewport.ready && level.topology.kind === 'dual' && (
              <DualGridBoard
                level={level}
                cells={cells}
                assistProfile={assistProfile}
                telemetry={telemetry}
                whatIfStack={whatIfStack}
                manualStrikes={manualStrikes}
                activeTool={activeTool}
                zoom={zoom}
                panMode={panMode}
                viewportWidth={stageViewport.w}
                viewportHeight={stageViewport.h}
                hintFocusLines={hintFocusLines}
                hintPreviewCells={hintPreviewCells}
                lockedCells={isUnlimitedMode ? unlimitedLockedCells : undefined}
                cancelDragToken={cancelDragToken}
                onApplyCells={handleApplyCells}
                onToggleClueStrike={toggleClueStrike}
              />
            )}
          </div>
        </main>
      </div>

      {/* Bottom Ergonomic Thumb Dock — Cleanly Aligned on Mobile, Tablet, and PC */}
      <footer className="shrink-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-t border-[var(--paper-border)] px-2.5 sm:px-6 py-1.5 sm:py-2">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2">
          {/* Primary Drawing + Trial Cluster (Full-width aligned row on mobile, left cluster on sm+) */}
          <div className="flex items-center justify-between sm:justify-start gap-1.5">
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setPanMode(false);
                  setActiveTool(1);
                }}
                className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  !panMode && activeTool === 1
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] shadow'
                    : activeTutorialStep?.kind === 'fill'
                    ? 'bg-amber-500/15 text-[var(--accent-amber)] ring-2 ring-amber-500/60'
                    : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)]'
                }`}
              >
                <span>■</span> Fill <span className="hidden sm:inline">(1)</span>
              </button>
              <button
                onClick={() => {
                  setPanMode(false);
                  setActiveTool(2);
                }}
                className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  !panMode && activeTool === 2
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] shadow'
                    : activeTutorialStep?.kind === 'cross'
                    ? 'bg-amber-500/15 text-[var(--accent-amber)] ring-2 ring-amber-500/60'
                    : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)]'
                }`}
              >
                <span>×</span> Cross <span className="hidden sm:inline">(2)</span>
              </button>
              {zoom > 1 && (
                <button
                  onClick={() => setPanMode((v) => !v)}
                  className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 ${
                    panMode
                      ? 'bg-teal-600 text-white shadow'
                      : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)]'
                  }`}
                  title="Drag to scroll around zoomed board without marking squares (P)"
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>Pan</span>
                </button>
              )}
            </div>

            {/* Trial Mode Controls (Fixed height so toggling Trial causes 0px footer/grid shift!) */}
            {trialBaseCells === null ? (
              <button
                onClick={startTrialMode}
                disabled={isSolved || isUnlimitedRunOver || isGuidedTutorialStep}
                className="h-8 sm:h-9 inline-flex items-center gap-1 px-2.5 sm:px-3 rounded-xl border border-[var(--paper-border)] text-xs font-medium hover:bg-[var(--paper-elevated)] disabled:opacity-40 transition"
                title="Sketch temporary teal test marks that you can clear or lock in anytime"
              >
                <FlaskConical className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Trial</span>
                <span className="hidden md:inline">Mode</span>
              </button>
            ) : (
              <div className="h-8 sm:h-9 flex items-center gap-1 px-1 rounded-xl bg-teal-500/10 border border-teal-500/30 text-xs">
                <button
                  onClick={lockInTrialMarks}
                  className="h-6 sm:h-7 inline-flex items-center gap-1 px-2 rounded-lg bg-teal-600 text-white font-semibold hover:bg-teal-700 transition"
                  title="Commit temporary teal marks as permanent marks"
                >
                  <Check className="w-3.5 h-3.5" /> Lock In
                </button>
                <button
                  onClick={clearTrialMarks}
                  className="h-6 sm:h-7 inline-flex items-center gap-1 px-2 rounded-lg bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-primary)] font-semibold hover:bg-[var(--paper-elevated)] transition"
                  title="Erase all temporary trial marks back to your confirmed board"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              </div>
            )}
          </div>

          {/* Navigation, Torus Seam Pad & History/Zoom Cluster (Aligned edge-to-edge on mobile, right cluster on sm+) */}
          <div className="flex items-center justify-between sm:justify-end gap-1 sm:ml-auto">
            {/* Torus Seam Pan Pad (when Torus active) */}
            {isTorus ? (
              <div
                className={`flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-xl border text-xs transition ${
                  activeTutorialStep?.kind === 'pan_torus'
                    ? 'bg-amber-500/15 border-amber-500 ring-2 ring-amber-500/50'
                    : 'bg-[var(--paper-elevated)] border-[var(--paper-border)]'
                }`}
              >
                <span className="font-mono text-[var(--ink-muted)] mr-0.5">
                  ↻:
                </span>
                {canWrapX && (
                  <>
                    <button
                      onClick={() =>
                        setPanOffset((p) => ({ ...p, c: p.c - 1 }))
                      }
                      className="p-1 rounded hover:bg-[var(--paper-surface)]"
                      title="Shift Torus Left"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setPanOffset((p) => ({ ...p, c: p.c + 1 }))
                      }
                      className="p-1 rounded hover:bg-[var(--paper-surface)]"
                      title="Shift Torus Right"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {canWrapY && (
                  <>
                    <button
                      onClick={() =>
                        setPanOffset((p) => ({ ...p, r: p.r - 1 }))
                      }
                      className="p-1 rounded hover:bg-[var(--paper-surface)]"
                      title="Shift Torus Up"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setPanOffset((p) => ({ ...p, r: p.r + 1 }))
                      }
                      className="p-1 rounded hover:bg-[var(--paper-surface)]"
                      title="Shift Torus Down"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="sm:hidden" />
            )}

            <div className="flex items-center gap-1 ml-auto sm:ml-0">
              <button
                onClick={handleUndo}
                disabled={
                  history.past.length === 0 ||
                  isSolved ||
                  isUnlimitedRunOver ||
                  isGuidedTutorialStep ||
                  (trialBaseCells !== null &&
                    history.past.length <= trialBaseHistoryLenRef.current)
                }
                className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] active:scale-95 disabled:opacity-35 transition-transform"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                onClick={handleRedo}
                disabled={
                  history.future.length === 0 ||
                  isSolved ||
                  isUnlimitedRunOver ||
                  isGuidedTutorialStep
                }
                className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] active:scale-95 disabled:opacity-35 transition-transform"
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  const next = Math.max(0.5, +(zoom - 0.1).toFixed(2));
                  setZoom(next);
                  if (next <= 1) setPanMode(false);
                }}
                className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
                title="Zoom Out (-10%)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setZoom(1);
                  setPanMode(false);
                }}
                className={`min-w-[46px] px-2 py-1 sm:py-1.5 rounded-xl border border-[var(--paper-border)] text-[11px] font-mono font-bold tabular-nums text-center transition ${
                  zoom === 1
                    ? 'text-[var(--ink-muted)] cursor-default'
                    : 'text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)]'
                }`}
                title={
                  zoom === 1
                    ? 'Zoom: 100% (Fit to Screen)'
                    : 'Click to reset Zoom to 100%'
                }
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                onClick={() =>
                  setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))
                }
                className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
                title="Zoom In (+10%)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {!isUnlimitedMode &&
                (confirmingReset ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => executeFullRestart(false)}
                      className="px-2.5 py-1 sm:py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => setConfirmingReset(false)}
                      className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)] transition"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleResetClick}
                    className="p-1.5 sm:p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
                    title={
                      isSolved
                        ? 'Replay Puzzle from 0:00'
                        : 'Reset Grid & Timer (0:00)'
                    }
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      </footer>

      {isUnlimitedRunOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="animate-polaroid max-w-sm w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-6 flex flex-col items-center text-center space-y-4">
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((n) => (
                <Heart
                  key={n}
                  className="w-7 h-7 text-stone-300 dark:text-zinc-700"
                />
              ))}
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-[var(--ink-primary)]">
                Run Over
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                All 3 hearts were lost on this board.
              </p>
            </div>

            <div className="w-full grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3">
                <div className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  Cleared This Run
                </div>
                <div className="text-2xl font-mono font-black text-[var(--ink-primary)] mt-0.5">
                  {unlimitedRunScore}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3">
                <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                  <Trophy className="w-3 h-3" />
                  All-Time High
                </div>
                <div className="text-2xl font-mono font-black text-[var(--ink-primary)] mt-0.5">
                  {Math.max(unlimitedBestStreak, unlimitedRunScore)}
                </div>
              </div>
            </div>

            <div className="w-full flex items-center gap-2 pt-1">
              <button
                onClick={onBack}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--paper-border)] text-xs sm:text-sm font-semibold hover:bg-[var(--paper-elevated)] transition"
              >
                {closeLabel ?? 'Scrapbook Hub'}
              </button>
              {onUnlimitedNewRun && (
                <button
                  onClick={onUnlimitedNewRun}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs sm:text-sm font-bold hover:opacity-90 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  New Run
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showRevealModal && activeReveal && (
        <PixelArtRevealModal
          level={level}
          reveal={activeReveal}
          elapsedSeconds={Math.max(1, elapsed)}
          hintsUsed={hintsUsed}
          earnedStars={lastEarnedStars}
          isReplayRun={isReplaySession}
          dailyStreak={dailyStreak}
          unlimitedHearts={Math.max(1, heartsLeft) as 1 | 2 | 3}
          unlimitedRunScore={displayedRunScore}
          unlimitedBestStreak={Math.max(
            unlimitedBestStreak,
            displayedRunScore
          )}
          closeLabel={closeLabel}
          initialLiked={initialLiked}
          isBookmarked={isBookmarked}
          onLikeToggled={onLikeToggled}
          onToggleBookmark={onToggleBookmark}
          onReplayLevel={
            isUnlimitedMode ? undefined : () => executeFullRestart(false)
          }
          onCloseToHub={onBack}
          onNextLevel={onNextLevel}
        />
      )}
    </div>
  );
};
