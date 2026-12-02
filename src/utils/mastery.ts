import {
  DailyHistoryEntry,
  EligramLevel,
  LevelProgress,
} from '../types/eligram';

/**
 * Computes the fair target Par Time (in seconds) required to earn the Time Star.
 * - On Community Levels (or Creator-Verified levels), uses the explicit parSeconds
 *   derived from the creator's 0-hint clear!
 * - On Built-in Campaign & unverified Scrapbook levels, scales smoothly by cell count,
 *   cognitive difficulty tier, and puzzle topology.
 */
export function getLevelParSeconds(level: EligramLevel): number {
  if (level.communityMeta?.parSeconds && level.communityMeta.parSeconds > 0) {
    return level.communityMeta.parSeconds;
  }
  if (level.parSeconds && level.parSeconds > 0) {
    return level.parSeconds;
  }

  const tier = level.difficulty.maxTier;
  const perCell = 0.95 + tier * 0.42;
  let modeBonus = 25;
  if (level.topology.kind === 'hex') modeBonus = 45;
  else if (level.topology.kind === 'dual') modeBonus = 50;
  else if (level.topology.wrapX || level.topology.wrapY) modeBonus = 40;
  else if (level.cages.length > 0 || level.rules.singleIsland) modeBonus = 35;

  const raw = Math.round(level.cellCount * perCell + modeBonus);
  // Round to nearest 15-second mark with a minimum of 60 seconds (1:00)
  return Math.max(60, Math.ceil(raw / 15) * 15);
}

/**
 * 3-Star Personal Mastery Rule:
 * - Start at 3★ on completion
 * - -1★ if any hint was used (hintsUsed > 0)
 * - -1★ if solved slower than required Par Time (elapsedSeconds > parSeconds)
 */
export function computeEarnedStars(
  elapsedSeconds: number,
  hintsUsed: number,
  parSeconds: number
): 1 | 2 | 3 {
  let stars = 3;
  if (hintsUsed > 0) stars -= 1;
  if (elapsedSeconds > parSeconds) stars -= 1;
  return Math.max(1, Math.min(3, stars)) as 1 | 2 | 3;
}

export function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Resolves the authoritative personal-best star rating and time when completing a puzzle:
 * - Higher star mastery (e.g. upgrading a hint-assisted 2★ run to a 0-hint 3★ run)
 *   always supersedes a lower-star clear's time so hint-assisted runs never pollute 3★ PBs.
 * - Equal star mastery keeps the faster (minimum) solve time.
 */
export function resolveBestRecord(
  prevProgress: LevelProgress | undefined,
  runSeconds: number,
  runStars: 1 | 2 | 3
): { bestSeconds: number; bestStars: 1 | 2 | 3 } {
  const cleanSec = Math.max(1, Math.floor(runSeconds));
  const hadGenuinePriorSolve =
    prevProgress?.status === 'solved' ||
    (prevProgress?.unlockedReveal !== undefined &&
      prevProgress?.bestSeconds !== undefined);

  if (!hadGenuinePriorSolve || prevProgress?.bestSeconds === undefined) {
    return { bestSeconds: cleanSec, bestStars: runStars };
  }

  const prevStars = prevProgress.bestStars ?? 1;
  const prevBestSec = Math.max(1, Math.floor(prevProgress.bestSeconds));

  if (runStars > prevStars) {
    return { bestSeconds: cleanSec, bestStars: runStars };
  }
  if (runStars === prevStars) {
    return {
      bestSeconds: Math.min(cleanSec, prevBestSec),
      bestStars: prevStars,
    };
  }
  return { bestSeconds: prevBestSec, bestStars: prevStars };
}

/**
 * One-time repair for save data affected by the unkeyed "Next Level" transition leak,
 * where advancing from Puzzle N to Puzzle N+1 copied Puzzle N's clear time into
 * Puzzle N+1's initial `bestSeconds` while keeping Puzzle N+1's true solve time
 * intact in `elapsedSeconds`.
 */
export function repairTimerLeakProgress(
  progressByLevel: Record<string, LevelProgress>,
  allLevels: EligramLevel[]
): Record<string, LevelProgress> {
  const levelIndexMap = new Map<string, number>();
  allLevels.forEach((l, i) => levelIndexMap.set(l.id, i));

  const repaired: Record<string, LevelProgress> = {};
  for (const [levelId, prog] of Object.entries(progressByLevel)) {
    if (!prog) continue;

    if (prog.status !== 'solved') {
      if (
        !prog.unlockedReveal &&
        (prog.bestSeconds !== undefined || prog.bestStars !== undefined)
      ) {
        repaired[levelId] = {
          ...prog,
          bestSeconds: undefined,
          bestStars: undefined,
          solvedAt: undefined,
        };
      } else {
        repaired[levelId] = prog;
      }
      continue;
    }

    const idx = levelIndexMap.get(levelId);
    const lvl = idx !== undefined ? allLevels[idx] : undefined;
    const prevLvl = idx !== undefined && idx > 0 ? allLevels[idx - 1] : undefined;
    const origPrevProg = prevLvl ? progressByLevel[prevLvl.id] : undefined;

    const realElapsed = Math.max(
      1,
      Math.floor(prog.elapsedSeconds || prog.bestSeconds || 1)
    );
    const curBest = prog.bestSeconds;

    const leakedFromPrev =
      curBest !== undefined &&
      curBest < realElapsed &&
      ((origPrevProg !== undefined &&
        (curBest === origPrevProg.elapsedSeconds ||
          curBest === origPrevProg.bestSeconds)) ||
        (curBest * 2 <= realElapsed &&
          Object.entries(progressByLevel).some(
            ([otherId, otherProg]) =>
              otherId !== levelId &&
              otherProg?.status === 'solved' &&
              (otherProg.elapsedSeconds === curBest ||
                otherProg.bestSeconds === curBest)
          )));

    const impossiblyFastGhost =
      lvl !== undefined &&
      curBest !== undefined &&
      curBest < realElapsed &&
      lvl.cellCount >= 64 &&
      curBest < Math.max(10, Math.floor(lvl.cellCount * 0.25));

    if (leakedFromPrev || impossiblyFastGhost || curBest === undefined) {
      const par = lvl ? getLevelParSeconds(lvl) : 120;
      const trueStars = computeEarnedStars(
        realElapsed,
        prog.hintsUsed ?? 0,
        par
      );
      repaired[levelId] = {
        ...prog,
        elapsedSeconds: realElapsed,
        bestSeconds: realElapsed,
        bestStars: trueStars,
      };
    } else {
      repaired[levelId] = prog;
    }
  }

  return repaired;
}

/**
 * Ensures every solved level's `bestStars` is at least as high as the stars
 * earned by its recorded `(bestSeconds ?? elapsedSeconds, hintsUsed ?? 0)`.
 * Repairs legacy pre-star solves that had `bestStars: undefined` accidentally
 * coerced to `1` during cloud sync merges.
 */
export function ensureAccurateSolvedStars(
  progressByLevel: Record<string, LevelProgress>,
  allLevels: EligramLevel[]
): Record<string, LevelProgress> {
  const levelById = new Map<string, EligramLevel>();
  for (const lvl of allLevels) {
    levelById.set(lvl.id, lvl);
  }

  let anyChanged = false;
  const next: Record<string, LevelProgress> = {};

  for (const [levelId, prog] of Object.entries(progressByLevel)) {
    if (!prog || prog.status !== 'solved') {
      next[levelId] = prog;
      continue;
    }

    const lvl = levelById.get(levelId);
    if (!lvl) {
      // For community levels not in allLevels, strip any bogus bestStars=1 when hintsUsed is 0/undefined
      if (prog.bestStars === 1 && (prog.hintsUsed ?? 0) === 0) {
        anyChanged = true;
        next[levelId] = { ...prog, bestStars: undefined };
      } else {
        next[levelId] = prog;
      }
      continue;
    }

    const par = getLevelParSeconds(lvl);
    const sec = Math.max(
      1,
      Math.floor(prog.bestSeconds ?? prog.elapsedSeconds ?? par)
    );
    const earned = computeEarnedStars(sec, prog.hintsUsed ?? 0, par);
    if (prog.bestStars === undefined || prog.bestStars < earned) {
      anyChanged = true;
      next[levelId] = {
        ...prog,
        bestSeconds: prog.bestSeconds ?? sec,
        bestStars: earned,
      };
    } else {
      next[levelId] = prog;
    }
  }

  return anyChanged ? next : progressByLevel;
}

/**
 * Finds the next unsolved puzzle after `activeLevel`:
 * 1. Scans forward within `activeLevel`'s chapter, skipping already-solved puzzles.
 * 2. Wraps to earlier unsolved puzzles in the same chapter so skipped puzzles aren't missed.
 * 3. When browsing "All Chapters" (`selectedChapterId === 'all'`) on a built-in campaign
 *    chapter, continues scanning subsequent (and then earlier) campaign chapters.
 * 4. Returns `undefined` when no unsolved puzzles remain in the active list/scope.
 */
export function findNextUnsolvedLevel(
  activeLevel: EligramLevel,
  allLevels: EligramLevel[],
  progressByLevel: Record<string, LevelProgress>,
  selectedChapterId: string = 'all'
): EligramLevel | undefined {
  const isUnsolved = (lvl: EligramLevel) =>
    lvl.id !== activeLevel.id && progressByLevel[lvl.id]?.status !== 'solved';

  const sameChapter = allLevels.filter(
    (l) => l.chapterId === activeLevel.chapterId
  );
  const posInChapter = sameChapter.findIndex((l) => l.id === activeLevel.id);

  if (posInChapter >= 0) {
    for (let i = posInChapter + 1; i < sameChapter.length; i++) {
      if (isUnsolved(sameChapter[i])) return sameChapter[i];
    }
    for (let i = 0; i < posInChapter; i++) {
      if (isUnsolved(sameChapter[i])) return sameChapter[i];
    }
  }

  // If filtered to a single chapter or playing a personal Custom Puzzle, stop when that chapter is complete
  if (
    selectedChapterId !== 'all' ||
    activeLevel.chapterId === 'ch7_keepsakes'
  ) {
    return undefined;
  }

  const campaignPool = allLevels.filter(
    (l) => l.chapterId !== 'ch7_keepsakes'
  );
  const posInPool = campaignPool.findIndex((l) => l.id === activeLevel.id);
  if (posInPool >= 0) {
    for (let i = posInPool + 1; i < campaignPool.length; i++) {
      if (isUnsolved(campaignPool[i])) return campaignPool[i];
    }
    for (let i = 0; i < posInPool; i++) {
      if (isUnsolved(campaignPool[i])) return campaignPool[i];
    }
  }

  return undefined;
}

/**
 * Computes the player's current and all-time best Daily Puzzle streak
 * deterministically from solved UTC date keys (`YYYY-MM-DD`).
 */
export function computeDailyStreaks(
  dailyHistory: Record<string, DailyHistoryEntry> | undefined,
  todayUtc: string
): {
  currentStreak: number;
  bestStreak: number;
  totalSolved: number;
  solvedToday: boolean;
} {
  const dates = Object.keys(dailyHistory ?? {})
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (dates.length === 0) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      totalSolved: 0,
      solvedToday: false,
    };
  }

  const dateSet = new Set(dates);
  const stepDay = (utcStr: string, delta: number): string => {
    const [y, m, d] = utcStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + delta);
    const ny = dt.getUTCFullYear();
    const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const nd = String(dt.getUTCDate()).padStart(2, '0');
    return `${ny}-${nm}-${nd}`;
  };

  let bestStreak = 1;
  let run = 1;
  for (let i = 1; i < dates.length; i++) {
    if (stepDay(dates[i - 1], 1) === dates[i]) {
      run++;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 1;
    }
  }

  const solvedToday = dateSet.has(todayUtc);
  const yesterdayUtc = stepDay(todayUtc, -1);
  let currentStreak = 0;
  let cursor = solvedToday
    ? todayUtc
    : dateSet.has(yesterdayUtc)
    ? yesterdayUtc
    : '';
  while (cursor && dateSet.has(cursor)) {
    currentStreak++;
    cursor = stepDay(cursor, -1);
  }

  return {
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    totalSolved: dates.length,
    solvedToday,
  };
}
