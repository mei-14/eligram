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
  ModeTutorialModal,
  resolveTutorialCategory,
  TutorialCategory,
} from '../tutorial/ModeTutorialModal';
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
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Star,
  ShieldCheck,
  Hand,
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
  onLikeToggled?: (liked: boolean, likesCount: number) => void;
  onToggleBookmark?: () => void;
  onVerifiedClear?: (clearSeconds: number) => void;
  onMarkTutorialSeen: (category: TutorialCategory) => void;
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
  onLikeToggled,
  onToggleBookmark,
  onVerifiedClear,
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

  const tutorialCategory = useMemo(
    () => resolveTutorialCategory(level),
    [level]
  );
  const [showTutorial, setShowTutorial] = useState<boolean>(
    () => !verificationMode && !seenTutorials.includes(resolveTutorialCategory(level))
  );
  // Single atomic history object so rapid Undo/Redo spam never drops a click!
  const [history, setHistory] = useState<BoardHistory>(() => {
    const startCells =
      !replayMode &&
      initialProgress?.cells &&
      initialProgress.cells.length === level.cellCount
        ? [...initialProgress.cells]
        : Array(level.cellCount).fill(0);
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

  // Single simplified Trial Mode snapshot (null = normal ink, number[] = pre-trial confirmed board)
  const [trialBaseCells, setTrialBaseCells] = useState<number[] | null>(() =>
    !replayMode &&
    initialProgress?.whatIfStack &&
    initialProgress.whatIfStack.length > 0
      ? [...initialProgress.whatIfStack[0].snapshotCells]
      : null
  );

  const [manualStrikes, setManualStrikes] = useState<Set<string>>(
    () => new Set(replayMode ? [] : initialProgress?.manualClueStrikes ?? [])
  );
  const [elapsed, setElapsed] = useState<number>(
    () => (replayMode ? 0 : initialProgress?.elapsedSeconds ?? 0)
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
  const [showRevealModal, setShowRevealModal] = useState<boolean>(false);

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
    (replayMode ? 0 : initialProgress?.elapsedSeconds ?? 0) * 1000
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
    const cat = resolveTutorialCategory(level);
    setShowTutorial(!verificationMode && !seenTutorials.includes(cat));
  }, [level.id]);

  // Exact wall-clock timer while unsolved & visible (pauses cleanly on Rules modal or hidden tab)
  useEffect(() => {
    if (isSolved || showTutorial) {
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
  }, [isSolved, showTutorial, getLiveElapsedSeconds]);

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
      onSaveProgress(level.id, snap);
    }, 350);
    return () => clearTimeout(saveTimer);
  }, [cells, whatIfStack, manualStrikes, isSolved, level.id, onSaveProgress]);

  // Periodic 10s checkpoint + tab hide/refresh + unmount flush (preserves prior solved state on mid-replay quit!)
  useEffect(() => {
    const boundLevelId = level.id;
    const flushNow = () => {
      if (mountedLevelIdRef.current !== boundLevelId) return;
      if (isSolvedRef.current) {
        if (solvedSnapshotRef.current) {
          onSaveProgress(boundLevelId, solvedSnapshotRef.current);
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
      onSaveProgress(boundLevelId, snap);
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
  }, [level.id, onSaveProgress]);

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

  const handleUndo = useCallback(() => {
    if (isSolvedRef.current) return;
    setHintOpen(false);
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const prevSnap = h.past[h.past.length - 1];
    const nextHist: BoardHistory = {
      cells: prevSnap.cells,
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
    if (isSolvedRef.current) return;
    setHintOpen(false);
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const nxtSnap = h.future[h.future.length - 1];
    const nextHist: BoardHistory = {
      cells: nxtSnap.cells,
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
    [level, parSeconds, verificationMode, onVerifiedClear, onSaveProgress]
  );

  const handleApplyCells = useCallback(
    (updates: { cell: number; state: CellVal }[]) => {
      if (isSolvedRef.current || updates.length === 0) return;
      setHintOpen(false);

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

      for (const { cell, state } of updates) {
        const prevState = next[cell];
        if (prevState !== state) {
          next[cell] = state;
          nextAutoLocked.delete(cell);
          changed = true;
          if (state === 1) {
            placedFill = true;
            justFilledCells.add(cell);
          }
          if (state === 2) placedCross = true;

          if (dualExcl) {
            const partner = cell < dualN ? cell + dualN : cell - dualN;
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

      if (!changed) return;

      if (level.communityMeta && !playRecordedRef.current) {
        playRecordedRef.current = true;
        recordCommunityPlay(level.communityMeta.dbId).catch(() => {});
      }

      let autoCrossedLine = false;
      if (assistProfile !== 'pure' && placedFill) {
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

      const nextHist: BoardHistory = {
        cells: next,
        autoLocked: nextAutoLocked,
        past: [
          ...h.past.slice(-120),
          { cells: prev, autoLocked: Array.from(h.autoLocked) },
        ],
        future: [],
      };
      historyRef.current = nextHist;
      setHistory(nextHist);

      if (autoCrossedLine) soundFX.playLineComplete();
      else if (placedFill) soundFX.playFill();
      else if (placedCross) soundFX.playCross();

      void checkSolutionAndComplete(next);
    },
    [assistProfile, level, checkSolutionAndComplete]
  );

  const executeFullRestart = () => {
    const freshCells = Array(level.cellCount).fill(0);
    const prevProg = initialProgressRef.current;
    const priorSolved = hadPriorSolveRef.current;

    if (priorSolved) {
      setIsReplaySession(true);
    }

    solvedSnapshotRef.current = null;
    isSolvedRef.current = false;
    setIsSolved(false);
    accumulatedMsRef.current = 0;
    activeSinceMsRef.current =
      !showTutorial && document.visibilityState !== 'hidden'
        ? performance.now()
        : null;
    elapsedRef.current = 0;
    setElapsed(0);
    hintsUsedRef.current = 0;
    setHintsUsed(0);
    hintChargedStepRef.current = -1;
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

  // --- Simplified Zero-Confusion Trial Mode ---
  const startTrialMode = () => {
    if (isSolved || trialBaseCells !== null) return;
    setTrialBaseCells([...cells]);
  };

  const lockInTrialMarks = () => {
    // Simply turns all temporary teal trial marks into permanent marks!
    setTrialBaseCells(null);
  };

  const clearTrialMarks = () => {
    if (!trialBaseCells) return;
    const restored = [...trialBaseCells];
    setTrialBaseCells(null);
    const h = historyRef.current;
    const nextHist: BoardHistory = {
      cells: restored,
      autoLocked: deriveInitialAutoLocks(level, restored),
      past: [
        ...h.past,
        { cells: h.cells, autoLocked: Array.from(h.autoLocked) },
      ],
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
  const hintFocusLines = useMemo(
    () => new Set(hintOpen && curHint ? curHint.focusLineIds : []),
    [hintOpen, curHint]
  );
  const hintFocusCages = useMemo(
    () => new Set(hintOpen && curHint ? curHint.focusCageIds : []),
    [hintOpen, curHint]
  );
  const hintPreviewCells = useMemo(() => {
    const m = new Map<number, 1 | 2>();
    if (hintOpen && curHint) {
      curHint.deductions.forEach((d) => m.set(d.cell, d.state));
    }
    return m;
  }, [hintOpen, curHint]);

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

  const hasRuleBanner = !!(
    level.rules.singleIsland || level.rules.forbid2x2Filled
  );
  const hasAnyBanner =
    hasRuleBanner ||
    trialBaseCells !== null ||
    confirmingHint ||
    !!(hintOpen && curHint);

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[var(--paper-bg)] text-[var(--ink-primary)]">
      {/* Top Workspace Header */}
      <header className="shrink-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-b border-[var(--paper-border)] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleBackClick}
            className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] transition"
            title="Back to Scrapbook Hub"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">
                {verificationMode
                  ? 'Creator Verification Run'
                  : isSolved && activeReveal
                  ? activeReveal.title
                  : level.communityMeta
                  ? `${level.communityMeta.shortCode} • ${level.communityMeta.publicTitle}`
                  : `Puzzle #${level.order}`}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/15 text-[var(--accent-primary)]">
                {level.difficulty.label} • Tier {level.difficulty.maxTier}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              {level.communityMeta ? `By @${level.communityMeta.creatorName} • ` : ''}
              {level.topology.kind === 'hex'
                ? `Hex Radius ${level.topology.radius}`
                : level.topology.kind === 'dual'
                ? `Dual ${level.topology.width}×${level.topology.height}`
                : `${level.topology.width}×${level.topology.height}${
                    isTorus ? ' Torus ↻' : ''
                  }`}
            </p>
          </div>
        </div>

        {/* Assist Profile Switcher & Timer */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center rounded-xl p-0.5 bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs">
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

          <div
            className="flex items-center gap-2 px-3 py-1 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs"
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
                <span className="text-[var(--ink-muted)] font-mono text-[11px]">
                  / {formatClock(parSeconds)}
                </span>
                <span className="inline-flex items-center gap-0.5">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`w-3.5 h-3.5 ${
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

          <button
            onClick={() => setShowTutorial(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] transition"
            title="How to Play This Puzzle Mode"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Rules
          </button>

          {verificationMode ? (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              0-Hint Verification
            </span>
          ) : (
            <button
              onClick={handleToggleHint}
              disabled={isSolved || !curHint}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-[var(--accent-amber)] text-xs font-semibold hover:bg-amber-500/25 disabled:opacity-40 transition"
              title={
                isUnverifiedCommunity
                  ? 'Show next logical step'
                  : hintsUsed === 0
                  ? 'Using a hint deducts 1★ and disqualifies this run from the No-Hint Leaderboard'
                  : `${hintsUsed} hint(s) used`
              }
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {hintOpen ? 'Hide Hint' : hintsUsed > 0 ? `Hint (${hintsUsed})` : 'Hint'}
            </button>
          )}

          {isSolved && activeReveal && (
            <>
              <button
                onClick={executeFullRestart}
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
      </header>

      {/* Mode Rule & Pedagogical Hint Banner (Zero delayed layout shift!) */}
      {hasAnyBanner && (
        <div className="shrink-0 px-4 pt-2 flex flex-col items-center gap-1.5">
          {hasRuleBanner && (
            <div className="flex flex-wrap items-center gap-3 px-3.5 py-1 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] text-xs">
              {level.rules.singleIsland && (
                <span
                  className={`font-semibold ${
                    telemetry?.islandsCount === 1
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--ink-primary)]'
                  }`}
                >
                  Single Island:{' '}
                  {!telemetry || telemetry.islandsCount === 0
                    ? 'Place first square'
                    : telemetry.islandsCount === 1
                    ? '1 Connected Shape ✓'
                    : `${telemetry.islandsCount} Separate Islands (Must Connect)`}
                </span>
              )}
              {level.rules.forbid2x2Filled && (
                <span
                  className={`font-mono ${
                    (telemetry?.violations2x2.length ?? 0) > 0
                      ? 'text-[var(--accent-warm)] font-bold'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {(telemetry?.violations2x2.length ?? 0) > 0
                    ? '⚠ 2×2 Solid Block Forbidden!'
                    : 'No 2×2 Solid Blocks ✓'}
                </span>
              )}
            </div>
          )}

          {trialBaseCells !== null && (
            <div className="px-3.5 py-1 rounded-full bg-teal-500/15 text-[var(--accent-primary)] text-xs font-medium">
              Trial Mode Active — temporary test marks appear in teal
            </div>
          )}

          {confirmingHint && (
            <div className="max-w-2xl w-full rounded-xl bg-amber-500/12 border border-amber-500/35 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[var(--ink-primary)]">
                {level.communityMeta && !isReplaySession
                  ? 'Using a hint deducts 1★ and closes Leaderboard entry once finished. (You can still Reset 0:00 before finishing to stay eligible.)'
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
                  className="px-2.5 py-1 rounded-lg border border-[var(--paper-border)] bg-[var(--paper-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {hintOpen && curHint && (
            <div className="max-w-2xl w-full rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2 text-xs flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-bold text-[var(--accent-amber)]">
                  {curHint.title}
                </div>
                <p className="text-[var(--ink-primary)] leading-relaxed">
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
        className="flex-1 min-h-0 min-w-0 overflow-auto flex p-1.5 sm:p-3"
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
              manualStrikes={manualStrikes}
              activeTool={activeTool}
              zoom={zoom}
              panMode={panMode}
              viewportWidth={stageViewport.w}
              viewportHeight={stageViewport.h}
              hintFocusLines={hintFocusLines}
              hintPreviewCells={hintPreviewCells}
              onApplyCells={handleApplyCells}
              onToggleClueStrike={toggleClueStrike}
            />
          )}
        </div>
      </main>

      {/* Bottom Ergonomic Thumb Dock (Consistent Left Tools + Right Utility Palette on ALL Puzzles!) */}
      <footer className="shrink-0 z-30 bg-[var(--paper-surface)]/95 backdrop-blur border-t border-[var(--paper-border)] px-2.5 sm:px-6 py-2">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* Left Cluster: Primary Fill / Cross / Pan + Trial + Torus Seam Pad */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setPanMode(false);
                  setActiveTool(1);
                }}
                className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                  !panMode && activeTool === 1
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] shadow'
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
                  <span className="hidden sm:inline">Pan</span>
                </button>
              )}
            </div>

            {/* Clean Trial Mode Controls */}
            {trialBaseCells === null ? (
              <button
                onClick={startTrialMode}
                disabled={isSolved}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-[var(--paper-border)] text-xs font-medium hover:bg-[var(--paper-elevated)] disabled:opacity-40 transition"
                title="Sketch temporary teal test marks that you can clear or lock in anytime"
              >
                <FlaskConical className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Trial</span>
                <span className="hidden sm:inline">Mode</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-teal-500/10 border border-teal-500/30 text-xs">
                <button
                  onClick={lockInTrialMarks}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-600 text-white font-semibold hover:bg-teal-700 transition"
                  title="Convert temporary teal marks into permanent marks"
                >
                  <Check className="w-3.5 h-3.5" /> Lock In
                </button>
                <button
                  onClick={clearTrialMarks}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--paper-surface)] border border-[var(--paper-border)] text-[var(--ink-primary)] font-semibold hover:bg-[var(--paper-elevated)] transition"
                  title="Erase all temporary trial marks back to your confirmed board"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              </div>
            )}

            {/* Torus Seam Pan Pad (when Torus active) */}
            {isTorus && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs">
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
            )}
          </div>

          {/* Right Cluster: Undo / Redo / Zoom / Reset — Always Bottom Right (`ml-auto`) */}
          <div className="flex items-center gap-1 ml-auto">
            <button
              onClick={handleUndo}
              disabled={history.past.length === 0 || isSolved}
              className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] active:scale-95 disabled:opacity-35 transition-transform"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={history.future.length === 0 || isSolved}
              className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] active:scale-95 disabled:opacity-35 transition-transform"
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
              className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
              title="Zoom Out (-10%)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setZoom(1);
                setPanMode(false);
              }}
              className={`min-w-[48px] px-2 py-1.5 rounded-xl border border-[var(--paper-border)] text-[11px] font-mono font-bold tabular-nums text-center transition ${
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
              className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
              title="Zoom In (+10%)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {confirmingReset ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={executeFullRestart}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setConfirmingReset(false)}
                  className="p-2 rounded-xl border border-[var(--paper-border)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--paper-elevated)] transition"
                  title="Cancel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={handleResetClick}
                className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
                title={
                  isSolved
                    ? 'Replay Puzzle from 0:00'
                    : 'Reset Grid & Timer (0:00)'
                }
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </footer>

      {showTutorial && (
        <ModeTutorialModal
          category={tutorialCategory}
          level={level}
          verificationMode={verificationMode}
          onClose={() => {
            if (!verificationMode) {
              onMarkTutorialSeen(tutorialCategory);
            }
            setShowTutorial(false);
          }}
        />
      )}

      {showRevealModal && activeReveal && (
        <PixelArtRevealModal
          level={level}
          reveal={activeReveal}
          elapsedSeconds={Math.max(1, elapsed)}
          hintsUsed={hintsUsed}
          earnedStars={lastEarnedStars}
          isReplayRun={isReplaySession}
          closeLabel={closeLabel}
          initialLiked={initialLiked}
          isBookmarked={isBookmarked}
          onLikeToggled={onLikeToggled}
          onToggleBookmark={onToggleBookmark}
          onReplayLevel={executeFullRestart}
          onCloseToHub={onBack}
          onNextLevel={onNextLevel}
        />
      )}
    </div>
  );
};
