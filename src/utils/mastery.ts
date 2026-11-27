import { EligramLevel } from '../types/eligram';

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
