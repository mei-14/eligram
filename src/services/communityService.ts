import { createClient } from '@supabase/supabase-js';
import {
  CageConstraint,
  EligramLevel,
  EligramSaveState,
  EncryptedPayload,
  GlobalRules,
  LineConstraint,
  ModeTag,
  TopologySpec,
} from '../types/eligram';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env
  .VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const supabaseInstance =
  SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      })
    : null;

function getSupabase() {
  if (!supabaseInstance) {
    throw new Error(
      'Community Vault requires VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return supabaseInstance;
}

const CLIENT_FP_KEY = 'eligram_client_fp_v1';
const PLAYER_NICK_KEY = 'eligram_player_nickname_v1';
const CREATOR_NICK_KEY = 'eligram_creator_nickname_v1';
const OFFLINE_VAULT_KEY = 'eligram_offline_vault_v1';
const PENDING_CLEARS_KEY = 'eligram_pending_clears_v1';

let offlineVaultFallbackActive = false;

export function isUsingOfflineVaultFallback(): boolean {
  return offlineVaultFallbackActive;
}

export function getClientFingerprint(): string {
  try {
    const existing = localStorage.getItem(CLIENT_FP_KEY);
    if (existing && existing.length >= 12) return existing;
    const rand =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `elg_${crypto.randomUUID()}`
        : `elg_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_FP_KEY, rand);
    return rand;
  } catch {
    return 'elg_ephemeral_session_id';
  }
}

export function getSavedPlayerNickname(): string {
  try {
    return (
      localStorage.getItem(PLAYER_NICK_KEY) ||
      localStorage.getItem(CREATOR_NICK_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

export function savePlayerNickname(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(PLAYER_NICK_KEY, trimmed);
    localStorage.setItem(CREATOR_NICK_KEY, trimmed);
  } catch {
    // ignore storage errors
  }
}

export function getSavedCreatorNickname(): string {
  try {
    return (
      localStorage.getItem(CREATOR_NICK_KEY) ||
      localStorage.getItem(PLAYER_NICK_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

export function saveCreatorNickname(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(CREATOR_NICK_KEY, trimmed);
    localStorage.setItem(PLAYER_NICK_KEY, trimmed);
  } catch {
    // ignore storage errors
  }
}

interface StoredCommunityLevelSpec {
  topology: TopologySpec;
  cellCount: number;
  lines: LineConstraint[];
  cages: CageConstraint[];
  rules: GlobalRules;
  encryptedReveal: EncryptedPayload;
}

interface CommunityLevelRow {
  id: string;
  short_code: string;
  public_title: string;
  creator_name: string;
  is_verified?: boolean;
  solution_hash: string;
  mode_tag: ModeTag;
  grid_label: string;
  difficulty_tier: 1 | 2 | 3 | 4 | 5;
  difficulty_label: 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster';
  level_spec: StoredCommunityLevelSpec;
  creator_clear_seconds: number;
  par_seconds: number;
  plays_count: number;
  clears_count: number;
  likes_count: number;
  comments_count: number;
  fastest_clear_seconds: number | null;
  fastest_player_name: string | null;
  created_at: string;
}

export interface CommunityLevelRecord {
  id: string;
  shortCode: string;
  publicTitle: string;
  creatorName: string;
  isVerified: boolean;
  solutionHash: string;
  modeTag: ModeTag;
  gridLabel: string;
  difficultyTier: 1 | 2 | 3 | 4 | 5;
  difficultyLabel: 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster';
  creatorClearSeconds: number;
  parSeconds: number;
  playsCount: number;
  clearsCount: number;
  likesCount: number;
  commentsCount: number;
  fastestClearSeconds: number | null;
  fastestPlayerName: string | null;
  createdAt: string;
  likedByMe: boolean;
  clearedByMe: boolean;
  isMine: boolean;
  level: EligramLevel;
}

export interface CommunityCommentEntry {
  id: number;
  parentId: number | null;
  authorName: string;
  body: string;
  isSpoiler: boolean;
  likesCount: number;
  createdAt: string;
  isMe: boolean;
  isCreator: boolean;
  likedByMe: boolean;
}

export interface LeaderboardEntry {
  id: number;
  playerName: string;
  clearSeconds: number;
  stars: 1 | 2 | 3;
  createdAt: string;
  isMe: boolean;
}

export interface PersonalLeaderboardRank {
  id: number;
  playerName: string;
  clearSeconds: number;
  stars: 1 | 2 | 3;
  createdAt: string;
  rank: number;
  totalEntries: number;
}

export type CommunitySortBy = 'newest' | 'most_liked' | 'most_played' | 'hardest';

// Fast in-memory Stale-While-Revalidate (SWR) caches for 0ms Vault & Leaderboard opens
const vaultFeedCache = new Map<CommunitySortBy, CommunityLevelRecord[]>();
const inFlightVaultFetches = new Map<
  CommunitySortBy,
  Promise<CommunityLevelRecord[]>
>();
const leaderboardCache = new Map<string, LeaderboardEntry[]>();
const myRankCache = new Map<string, PersonalLeaderboardRank | null>();
const inFlightLevelLeaderboard = new Map<
  string,
  Promise<{ entries: LeaderboardEntry[]; myRank: PersonalLeaderboardRank | null }>
>();
const inFlightCommunitySubmits = new Map<
  string,
  Promise<{ stars: 0 | 1 | 2 | 3; postedToLeaderboard: boolean }>
>();
const commentsCache = new Map<string, CommunityCommentEntry[]>();

export function getCachedCommunityLevels(
  sortBy: CommunitySortBy = 'newest'
): CommunityLevelRecord[] | null {
  return vaultFeedCache.get(sortBy) ?? null;
}

export function getCachedLeaderboard(
  levelDbId: string
): LeaderboardEntry[] | null {
  return leaderboardCache.get(levelDbId) ?? null;
}

export function getCachedMyLeaderboardRank(
  levelDbId: string
): PersonalLeaderboardRank | null {
  return myRankCache.get(levelDbId) ?? null;
}

export function getCachedThreadComments(
  levelDbId: string
): CommunityCommentEntry[] | null {
  return commentsCache.get(levelDbId) ?? null;
}

export function warmCommunityVaultCache(): void {
  if (!supabaseInstance) return;
  void flushPendingCommunityClears().catch(() => {});
  void flushPendingDailyClears().catch(() => {});
  void fetchCommunityLevels({ sortBy: 'newest' }).catch(() => {});
}

export function warmDailyLeaderboardCache(dailyDate: string): void {
  if (!supabaseInstance) return;
  void flushPendingDailyClears()
    .catch(() => {})
    .then(() => fetchDailyLeaderboardWithRank(dailyDate))
    .catch(() => {});
}

export function prefetchThreadComments(levelDbId: string): void {
  if (!supabaseInstance || commentsCache.has(levelDbId)) return;
  void fetchThreadComments(levelDbId).catch(() => {});
}

function hydrateCommunityRow(
  row: CommunityLevelRow,
  idx: number,
  likedSet: Set<string>,
  clearedSet: Set<string>,
  mineSet: Set<string>
): CommunityLevelRecord {
  const spec = row.level_spec;
  const isVerified = row.is_verified !== false;
  const communityMeta = {
    dbId: row.id,
    shortCode: row.short_code,
    publicTitle: row.public_title,
    creatorName: row.creator_name,
    isVerified,
    creatorClearSeconds: row.creator_clear_seconds,
    parSeconds: row.par_seconds,
    playsCount: row.plays_count,
    clearsCount: row.clears_count,
    likesCount: row.likes_count,
    commentsCount: row.comments_count ?? 0,
    fastestClearSeconds: isVerified ? row.fastest_clear_seconds : null,
    fastestPlayerName: isVerified ? row.fastest_player_name : null,
  };

  const level: EligramLevel = {
    id: `comm_${row.id}`,
    chapterId: 'community_vault',
    order: idx + 1,
    titlePreview: row.public_title,
    modeTag: row.mode_tag,
    topology: spec.topology,
    cellCount: spec.cellCount,
    lines: spec.lines,
    cages: spec.cages ?? [],
    rules: spec.rules ?? {},
    difficulty: {
      maxTier: row.difficulty_tier,
      label: row.difficulty_label,
    },
    parSeconds: isVerified ? row.par_seconds : undefined,
    creatorVerifiedSeconds: isVerified ? row.creator_clear_seconds : undefined,
    communityMeta,
    solutionHash: row.solution_hash,
    encryptedReveal: spec.encryptedReveal,
  };

  return {
    id: row.id,
    shortCode: row.short_code,
    publicTitle: row.public_title,
    creatorName: row.creator_name,
    isVerified,
    solutionHash: row.solution_hash,
    modeTag: row.mode_tag,
    gridLabel: row.grid_label,
    difficultyTier: row.difficulty_tier,
    difficultyLabel: row.difficulty_label,
    creatorClearSeconds: row.creator_clear_seconds,
    parSeconds: row.par_seconds,
    playsCount: row.plays_count,
    clearsCount: row.clears_count,
    likesCount: row.likes_count,
    commentsCount: row.comments_count ?? 0,
    fastestClearSeconds: isVerified ? row.fastest_clear_seconds : null,
    fastestPlayerName: isVerified ? row.fastest_player_name : null,
    createdAt: row.created_at,
    likedByMe: likedSet.has(row.id),
    clearedByMe: clearedSet.has(row.id),
    isMine: mineSet.has(row.id),
    level,
  };
}

interface RawPersonalRank {
  id: number;
  player_name: string;
  clear_seconds: number;
  stars: 1 | 2 | 3;
  created_at: string;
  rank: number;
  total_entries: number;
}

interface VaultSnapshotResponse {
  levels: CommunityLevelRow[];
  liked_ids: string[];
  cleared_ids: string[];
  my_level_ids?: string[];
  leaderboards: Record<
    string,
    {
      id: number;
      player_name: string;
      clear_seconds: number;
      stars: 1 | 2 | 3;
      created_at: string;
      is_me: boolean;
    }[]
  >;
  my_ranks?: Record<string, RawPersonalRank>;
}

function sortRecordsLocally(
  records: CommunityLevelRecord[],
  sortBy: CommunitySortBy
): CommunityLevelRecord[] {
  const copy = [...records];
  if (sortBy === 'most_liked') {
    return copy.sort(
      (a, b) =>
        b.likesCount - a.likesCount ||
        b.createdAt.localeCompare(a.createdAt)
    );
  }
  if (sortBy === 'most_played') {
    return copy.sort(
      (a, b) =>
        b.playsCount - a.playsCount ||
        b.createdAt.localeCompare(a.createdAt)
    );
  }
  if (sortBy === 'hardest') {
    return copy.sort(
      (a, b) =>
        b.difficultyTier - a.difficultyTier ||
        b.likesCount - a.likesCount ||
        b.createdAt.localeCompare(a.createdAt)
    );
  }
  return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function hydrateVaultSnapshot(
  snap: VaultSnapshotResponse
): CommunityLevelRecord[] {
  const likedSet = new Set<string>(snap.liked_ids ?? []);
  const clearedSet = new Set<string>(snap.cleared_ids ?? []);
  const mineSet = new Set<string>(snap.my_level_ids ?? []);

  if (snap.leaderboards) {
    for (const [lvlId, rawEntries] of Object.entries(snap.leaderboards)) {
      leaderboardCache.set(
        lvlId,
        (rawEntries ?? []).map((row) => ({
          id: row.id,
          playerName: row.player_name,
          clearSeconds: row.clear_seconds,
          stars: row.stars,
          createdAt: row.created_at,
          isMe: !!row.is_me,
        }))
      );
      const rawRank = snap.my_ranks?.[lvlId];
      myRankCache.set(
        lvlId,
        rawRank
          ? {
              id: rawRank.id,
              playerName: rawRank.player_name,
              clearSeconds: rawRank.clear_seconds,
              stars: rawRank.stars,
              createdAt: rawRank.created_at,
              rank: rawRank.rank,
              totalEntries: rawRank.total_entries,
            }
          : null
      );
    }
  }

  return (snap.levels ?? []).map((r, idx) =>
    hydrateCommunityRow(r, idx, likedSet, clearedSet, mineSet)
  );
}

function readOfflineVaultSnapshot(): VaultSnapshotResponse | null {
  try {
    const raw = localStorage.getItem(OFFLINE_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultSnapshotResponse;
    if (!parsed || !Array.isArray(parsed.levels)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function fetchCommunityLevels(opts?: {
  sortBy?: CommunitySortBy;
  onlyIds?: string[];
}): Promise<CommunityLevelRecord[]> {
  if (opts?.onlyIds && opts.onlyIds.length === 0) {
    return [];
  }
  const sortBy = opts?.sortBy ?? 'newest';

  let pending = inFlightVaultFetches.get(sortBy);
  if (!pending) {
    pending = (async () => {
      try {
        const clientId = getClientFingerprint();
        const sb = getSupabase();
        const { data, error } = await sb.rpc('get_community_vault_snapshot', {
          p_client_id: clientId,
          p_sort_by: sortBy,
        });

        if (error) {
          throw new Error(error.message);
        }

        const snap = (data ?? {
          levels: [],
          liked_ids: [],
          cleared_ids: [],
          leaderboards: {},
        }) as VaultSnapshotResponse;

        offlineVaultFallbackActive = false;
        try {
          localStorage.setItem(OFFLINE_VAULT_KEY, JSON.stringify(snap));
        } catch {
          // ignore localStorage quota errors
        }

        const hydrated = hydrateVaultSnapshot(snap);
        vaultFeedCache.set(sortBy, hydrated);
        return hydrated;
      } catch (networkErr) {
        const offlineSnap = readOfflineVaultSnapshot();
        if (offlineSnap) {
          offlineVaultFallbackActive = true;
          const hydrated = sortRecordsLocally(
            hydrateVaultSnapshot(offlineSnap),
            sortBy
          );
          vaultFeedCache.set(sortBy, hydrated);
          return hydrated;
        }
        throw networkErr;
      }
    })().finally(() => {
      inFlightVaultFetches.delete(sortBy);
    });
    inFlightVaultFetches.set(sortBy, pending);
  }

  const allRecords = await pending;
  if (opts?.onlyIds) {
    const filterSet = new Set(opts.onlyIds);
    return allRecords.filter((r) => filterSet.has(r.id));
  }
  return allRecords;
}

export async function fetchLevelLeaderboardWithRank(levelDbId: string): Promise<{
  entries: LeaderboardEntry[];
  myRank: PersonalLeaderboardRank | null;
}> {
  const existing = inFlightLevelLeaderboard.get(levelDbId);
  if (existing) return existing;

  const task = (async () => {
    const pendingSubmit = inFlightCommunitySubmits.get(levelDbId);
    if (pendingSubmit) {
      await pendingSubmit.catch(() => {});
    }

    const clientId = getClientFingerprint();
    const { data, error } = await getSupabase().rpc(
      'get_level_leaderboard_with_my_rank',
      {
        p_level_id: levelDbId,
        p_client_id: clientId,
      }
    );

    if (error) {
      throw new Error(error.message);
    }

    const payload = (data ?? { entries: [], my_rank: null }) as {
      entries: {
        id: number;
        player_name: string;
        clear_seconds: number;
        stars: 1 | 2 | 3;
        created_at: string;
        is_me: boolean;
      }[];
      my_rank: RawPersonalRank | null;
    };

    const entries: LeaderboardEntry[] = (payload.entries ?? []).map((row) => ({
      id: row.id,
      playerName: row.player_name,
      clearSeconds: row.clear_seconds,
      stars: row.stars,
      createdAt: row.created_at,
      isMe: !!row.is_me,
    }));

    const myRank: PersonalLeaderboardRank | null = payload.my_rank
      ? {
          id: payload.my_rank.id,
          playerName: payload.my_rank.player_name,
          clearSeconds: payload.my_rank.clear_seconds,
          stars: payload.my_rank.stars,
          createdAt: payload.my_rank.created_at,
          rank: payload.my_rank.rank,
          totalEntries: payload.my_rank.total_entries,
        }
      : null;

    leaderboardCache.set(levelDbId, entries);
    myRankCache.set(levelDbId, myRank);
    return { entries, myRank };
  })().finally(() => {
    inFlightLevelLeaderboard.delete(levelDbId);
  });

  inFlightLevelLeaderboard.set(levelDbId, task);
  return task;
}

export async function fetchLevelLeaderboard(
  levelDbId: string
): Promise<LeaderboardEntry[]> {
  const res = await fetchLevelLeaderboardWithRank(levelDbId);
  return res.entries;
}

export function describeLevelGridLabel(level: EligramLevel): string {
  if (level.topology.kind === 'hex') {
    return `Hex R${level.topology.radius}`;
  }
  if (level.topology.kind === 'dual') {
    return `Dual ${level.topology.width}×${level.topology.height}`;
  }
  const parts = [`${level.topology.width}×${level.topology.height}`];
  if (level.topology.wrapX || level.topology.wrapY) parts.push('Torus ↻');
  if (level.cages.length > 0) parts.push(`${level.cages.length} Cages`);
  if (level.rules.forbid2x2Filled) parts.push('No 2×2');
  return parts.join(' • ');
}

export async function publishLevelToCommunity(params: {
  draftLevel: EligramLevel;
  encryptedReveal: EncryptedPayload;
  publicTitle: string;
  creatorName: string;
  isVerified: boolean;
  creatorClearSeconds?: number;
  parSeconds?: number;
}): Promise<{
  id: string;
  shortCode: string;
  parSeconds: number;
  isVerified: boolean;
}> {
  const clientId = getClientFingerprint();
  const levelSpec: StoredCommunityLevelSpec = {
    topology: params.draftLevel.topology,
    cellCount: params.draftLevel.cellCount,
    lines: params.draftLevel.lines,
    cages: params.draftLevel.cages,
    rules: params.draftLevel.rules,
    encryptedReveal: params.encryptedReveal,
  };

  const { data, error } = await getSupabase().rpc('publish_community_level', {
    p_public_title: params.publicTitle.trim(),
    p_creator_name: params.creatorName.trim(),
    p_pin: clientId,
    p_solution_hash: params.draftLevel.solutionHash,
    p_mode_tag: params.draftLevel.modeTag,
    p_grid_label: describeLevelGridLabel(params.draftLevel),
    p_difficulty_tier: params.draftLevel.difficulty.maxTier,
    p_difficulty_label: params.draftLevel.difficulty.label,
    p_level_spec: levelSpec,
    p_creator_clear_seconds: params.isVerified
      ? Math.max(1, params.creatorClearSeconds ?? 60)
      : 0,
    p_par_seconds: params.isVerified
      ? Math.max(1, params.parSeconds ?? 120)
      : 60,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  saveCreatorNickname(params.creatorName);
  savePlayerNickname(params.creatorName);
  vaultFeedCache.clear();

  const res = data as {
    id: string;
    short_code: string;
    par_seconds: number;
    is_verified?: boolean;
  };
  return {
    id: res.id,
    shortCode: res.short_code,
    parSeconds: res.par_seconds,
    isVerified: res.is_verified ?? params.isVerified,
  };
}

export async function unpublishCommunityLevel(params: {
  levelDbId: string;
}): Promise<void> {
  const clientId = getClientFingerprint();
  const { error } = await getSupabase().rpc('unpublish_community_level', {
    p_level_id: params.levelDbId,
    p_creator_name: getSavedCreatorNickname(),
    p_pin: clientId,
  });
  if (error) {
    throw new Error(error.message);
  }
  vaultFeedCache.clear();
  leaderboardCache.delete(params.levelDbId);
  commentsCache.delete(params.levelDbId);
}

export async function updateCommunityLevelMeta(params: {
  levelDbId: string;
  publicTitle: string;
  parSeconds: number;
}): Promise<void> {
  const clientId = getClientFingerprint();
  const { error } = await getSupabase().rpc('update_community_level_meta', {
    p_level_id: params.levelDbId,
    p_creator_name: getSavedCreatorNickname(),
    p_pin: clientId,
    p_public_title: params.publicTitle.trim(),
    p_par_seconds: params.parSeconds,
  });
  if (error) {
    throw new Error(error.message);
  }
  vaultFeedCache.clear();
}

export async function recordCommunityPlay(levelDbId: string): Promise<void> {
  const clientId = getClientFingerprint();
  await getSupabase().rpc('record_community_play', {
    p_level_id: levelDbId,
    p_client_id: clientId,
  });
}

interface PendingCommunityClear {
  levelDbId: string;
  playerName?: string;
  clearSeconds: number;
  hintsUsed: number;
  solutionHash: string;
}

function readPendingClears(): PendingCommunityClear[] {
  try {
    const raw = localStorage.getItem(PENDING_CLEARS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingCommunityClear[]) : [];
  } catch {
    return [];
  }
}

function writePendingClears(items: PendingCommunityClear[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(PENDING_CLEARS_KEY);
    else localStorage.setItem(PENDING_CLEARS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export async function flushPendingCommunityClears(): Promise<void> {
  if (!supabaseInstance) return;
  const queued = readPendingClears();
  if (queued.length === 0) return;

  const clientId = getClientFingerprint();
  const remaining: PendingCommunityClear[] = [];
  for (const item of queued) {
    try {
      const { error } = await supabaseInstance.rpc('submit_community_clear', {
        p_level_id: item.levelDbId,
        p_client_id: clientId,
        p_player_name: item.playerName?.trim() || null,
        p_clear_seconds: Math.max(1, Math.round(item.clearSeconds)),
        p_hints_used: item.hintsUsed,
        p_solution_hash: item.solutionHash,
        p_increment_clear: true,
      });
      if (error) remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  writePendingClears(remaining);
  if (remaining.length < queued.length) {
    vaultFeedCache.clear();
  }
  await flushPendingDailyClears();
}

export async function submitCommunityClear(params: {
  levelDbId: string;
  playerName?: string;
  clearSeconds: number;
  hintsUsed: number;
  solutionHash: string;
  incrementClear?: boolean;
}): Promise<{ stars: 0 | 1 | 2 | 3; postedToLeaderboard: boolean }> {
  const clientId = getClientFingerprint();
  if (params.playerName && params.playerName.trim().length >= 2) {
    savePlayerNickname(params.playerName);
  }
  leaderboardCache.delete(params.levelDbId);
  myRankCache.delete(params.levelDbId);

  const task = (async () => {
    try {
      const { data, error } = await getSupabase().rpc('submit_community_clear', {
        p_level_id: params.levelDbId,
        p_client_id: clientId,
        p_player_name: params.playerName?.trim() || null,
        p_clear_seconds: Math.max(1, Math.round(params.clearSeconds)),
        p_hints_used: params.hintsUsed,
        p_solution_hash: params.solutionHash,
        p_increment_clear: params.incrementClear ?? true,
      });

      if (error) {
        throw new Error(error.message);
      }

      const res = data as { stars: 0 | 1 | 2 | 3; posted_to_leaderboard: boolean };
      vaultFeedCache.clear();
      leaderboardCache.delete(params.levelDbId);
      myRankCache.delete(params.levelDbId);
      return {
        stars: res.stars,
        postedToLeaderboard: res.posted_to_leaderboard,
      };
    } catch (err) {
      // Queue clear locally if offline so it syncs automatically when back online!
      const existing = readPendingClears().filter(
        (q) => q.levelDbId !== params.levelDbId
      );
      existing.push({
        levelDbId: params.levelDbId,
        playerName: params.playerName,
        clearSeconds: params.clearSeconds,
        hintsUsed: params.hintsUsed,
        solutionHash: params.solutionHash,
      });
      writePendingClears(existing);
      throw err;
    }
  })().finally(() => {
    inFlightCommunitySubmits.delete(params.levelDbId);
  });

  inFlightCommunitySubmits.set(params.levelDbId, task);
  return task;
}

const PENDING_DAILY_CLEARS_KEY = 'eligram_pending_daily_clears_v1';
const dailyLeaderboardCache = new Map<string, LeaderboardEntry[]>();
const myDailyRankCache = new Map<string, PersonalLeaderboardRank | null>();
const inFlightDailyLeaderboard = new Map<
  string,
  Promise<{ entries: LeaderboardEntry[]; myRank: PersonalLeaderboardRank | null }>
>();
const inFlightDailySubmits = new Map<
  string,
  Promise<{ stars: 1 | 2 | 3; postedToLeaderboard: boolean }>
>();

interface PendingDailyClear {
  dailyDate: string;
  playerName?: string;
  clearSeconds: number;
  hintsUsed: number;
  parSeconds: number;
  solutionHash: string;
}

function readPendingDailyClears(): PendingDailyClear[] {
  try {
    const raw = localStorage.getItem(PENDING_DAILY_CLEARS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingDailyClear[]) : [];
  } catch {
    return [];
  }
}

function writePendingDailyClears(items: PendingDailyClear[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(PENDING_DAILY_CLEARS_KEY);
    else localStorage.setItem(PENDING_DAILY_CLEARS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

async function flushPendingDailyClears(): Promise<void> {
  if (!supabaseInstance) return;
  const queued = readPendingDailyClears();
  if (queued.length === 0) return;
  const clientId = getClientFingerprint();
  const remaining: PendingDailyClear[] = [];
  for (const item of queued) {
    try {
      const { error } = await supabaseInstance.rpc('submit_daily_clear', {
        p_daily_date: item.dailyDate,
        p_client_id: clientId,
        p_player_name: item.playerName?.trim() || null,
        p_clear_seconds: Math.max(1, Math.round(item.clearSeconds)),
        p_hints_used: item.hintsUsed,
        p_par_seconds: item.parSeconds,
        p_solution_hash: item.solutionHash,
      });
      if (error) remaining.push(item);
      else dailyLeaderboardCache.delete(item.dailyDate);
    } catch {
      remaining.push(item);
    }
  }
  writePendingDailyClears(remaining);
}

export function getCachedDailyLeaderboard(
  dailyDate: string
): LeaderboardEntry[] | null {
  return dailyLeaderboardCache.get(dailyDate) ?? null;
}

export function getCachedMyDailyRank(
  dailyDate: string
): PersonalLeaderboardRank | null {
  return myDailyRankCache.get(dailyDate) ?? null;
}

export async function fetchDailyLeaderboardWithRank(dailyDate: string): Promise<{
  entries: LeaderboardEntry[];
  myRank: PersonalLeaderboardRank | null;
}> {
  const existing = inFlightDailyLeaderboard.get(dailyDate);
  if (existing) return existing;

  const task = (async () => {
    const pendingSubmit = inFlightDailySubmits.get(dailyDate);
    if (pendingSubmit) {
      await pendingSubmit.catch(() => {});
    }

    const clientId = getClientFingerprint();
    const { data, error } = await getSupabase().rpc(
      'get_daily_leaderboard_with_my_rank',
      {
        p_daily_date: dailyDate,
        p_client_id: clientId,
      }
    );
    if (error) {
      throw new Error(error.message);
    }
    const payload = (data ?? { entries: [], my_rank: null }) as {
      entries: {
        id: number;
        player_name: string;
        clear_seconds: number;
        stars: 1 | 2 | 3;
        created_at: string;
        is_me: boolean;
      }[];
      my_rank: RawPersonalRank | null;
    };
    const entries: LeaderboardEntry[] = (payload.entries ?? []).map((row) => ({
      id: row.id,
      playerName: row.player_name,
      clearSeconds: row.clear_seconds,
      stars: row.stars,
      createdAt: row.created_at,
      isMe: !!row.is_me,
    }));
    const myRank: PersonalLeaderboardRank | null = payload.my_rank
      ? {
          id: payload.my_rank.id,
          playerName: payload.my_rank.player_name,
          clearSeconds: payload.my_rank.clear_seconds,
          stars: payload.my_rank.stars,
          createdAt: payload.my_rank.created_at,
          rank: payload.my_rank.rank,
          totalEntries: payload.my_rank.total_entries,
        }
      : null;

    dailyLeaderboardCache.set(dailyDate, entries);
    myDailyRankCache.set(dailyDate, myRank);
    return { entries, myRank };
  })().finally(() => {
    inFlightDailyLeaderboard.delete(dailyDate);
  });

  inFlightDailyLeaderboard.set(dailyDate, task);
  return task;
}

export async function submitDailyClear(params: {
  dailyDate: string;
  playerName?: string;
  clearSeconds: number;
  hintsUsed: number;
  parSeconds: number;
  solutionHash: string;
}): Promise<{ stars: 1 | 2 | 3; postedToLeaderboard: boolean }> {
  const clientId = getClientFingerprint();
  if (params.playerName && params.playerName.trim().length >= 2) {
    savePlayerNickname(params.playerName);
  }
  dailyLeaderboardCache.delete(params.dailyDate);
  myDailyRankCache.delete(params.dailyDate);

  const task = (async () => {
    try {
      const { data, error } = await getSupabase().rpc('submit_daily_clear', {
        p_daily_date: params.dailyDate,
        p_client_id: clientId,
        p_player_name: params.playerName?.trim() || null,
        p_clear_seconds: Math.max(1, Math.round(params.clearSeconds)),
        p_hints_used: params.hintsUsed,
        p_par_seconds: Math.max(30, Math.round(params.parSeconds)),
        p_solution_hash: params.solutionHash,
      });
      if (error) {
        throw new Error(error.message);
      }
      const res = data as { stars: 1 | 2 | 3; posted_to_leaderboard: boolean };
      dailyLeaderboardCache.delete(params.dailyDate);
      myDailyRankCache.delete(params.dailyDate);
      return {
        stars: res.stars,
        postedToLeaderboard: res.posted_to_leaderboard,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isValidationErr =
        msg.includes('already taken') ||
        msg.includes('username') ||
        msg.includes('Future daily') ||
        msg.includes('Solution hash');
      if (!isValidationErr) {
        const existing = readPendingDailyClears().filter(
          (q) => q.dailyDate !== params.dailyDate
        );
        existing.push({
          dailyDate: params.dailyDate,
          playerName: params.playerName,
          clearSeconds: params.clearSeconds,
          hintsUsed: params.hintsUsed,
          parSeconds: params.parSeconds,
          solutionHash: params.solutionHash,
        });
        writePendingDailyClears(existing);
      }
      throw err;
    }
  })().finally(() => {
    inFlightDailySubmits.delete(params.dailyDate);
  });

  inFlightDailySubmits.set(params.dailyDate, task);
  return task;
}

export async function toggleCommunityLike(
  levelDbId: string
): Promise<{ liked: boolean; likesCount: number }> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('toggle_community_like', {
    p_level_id: levelDbId,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { liked: boolean; likes_count: number };
  vaultFeedCache.forEach((list, key) => {
    vaultFeedCache.set(
      key,
      list.map((item) =>
        item.id === levelDbId
          ? {
              ...item,
              likedByMe: res.liked,
              likesCount: res.likes_count,
              level: {
                ...item.level,
                communityMeta: item.level.communityMeta
                  ? { ...item.level.communityMeta, likesCount: res.likes_count }
                  : undefined,
              },
            }
          : item
      )
    );
  });
  return {
    liked: res.liked,
    likesCount: res.likes_count,
  };
}

interface RawThreadComment {
  id: number;
  parent_id: number | null;
  author_name: string;
  body: string;
  is_spoiler: boolean;
  likes_count: number;
  created_at: string;
  is_me: boolean;
  is_creator: boolean;
  liked_by_me: boolean;
}

function mapRawComment(c: RawThreadComment): CommunityCommentEntry {
  return {
    id: c.id,
    parentId: c.parent_id ?? null,
    authorName: c.author_name,
    body: c.body,
    isSpoiler: !!c.is_spoiler,
    likesCount: c.likes_count ?? 0,
    createdAt: c.created_at,
    isMe: !!c.is_me,
    isCreator: !!c.is_creator,
    likedByMe: !!c.liked_by_me,
  };
}

export async function fetchThreadComments(
  levelDbId: string
): Promise<CommunityCommentEntry[]> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('list_thread_comments', {
    p_level_id: levelDbId,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const mapped = ((data ?? []) as RawThreadComment[]).map(mapRawComment);
  commentsCache.set(levelDbId, mapped);
  return mapped;
}

export async function addThreadComment(params: {
  levelDbId: string;
  parentId?: number | null;
  authorName: string;
  body: string;
  isSpoiler?: boolean;
}): Promise<{ comment: CommunityCommentEntry; commentsCount: number }> {
  const clientId = getClientFingerprint();
  savePlayerNickname(params.authorName);
  const { data, error } = await getSupabase().rpc('add_thread_comment', {
    p_level_id: params.levelDbId,
    p_parent_id: params.parentId ?? null,
    p_client_id: clientId,
    p_author_name: params.authorName.trim(),
    p_body: params.body.trim(),
    p_is_spoiler: !!params.isSpoiler,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { comment: RawThreadComment; comments_count: number };
  const newComment = mapRawComment(res.comment);
  const prevCached = commentsCache.get(params.levelDbId);
  if (prevCached) {
    commentsCache.set(params.levelDbId, [...prevCached, newComment]);
  }
  vaultFeedCache.clear();
  return {
    comment: newComment,
    commentsCount: res.comments_count,
  };
}

export async function toggleThreadCommentLike(
  commentId: number
): Promise<{ liked: boolean; likesCount: number }> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('toggle_thread_comment_like', {
    p_comment_id: commentId,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { liked: boolean; likes_count: number };
  commentsCache.forEach((list, key) => {
    commentsCache.set(
      key,
      list.map((c) =>
        c.id === commentId
          ? { ...c, likedByMe: res.liked, likesCount: res.likes_count }
          : c
      )
    );
  });
  return {
    liked: res.liked,
    likesCount: res.likes_count,
  };
}

export async function deleteOwnThreadComment(params: {
  commentId: number;
  levelDbId: string;
}): Promise<{ commentsCount: number }> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('delete_own_thread_comment', {
    p_comment_id: params.commentId,
    p_level_id: params.levelDbId,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { removed: boolean; comments_count: number };
  commentsCache.delete(params.levelDbId);
  vaultFeedCache.clear();
  return { commentsCount: res.comments_count };
}

export async function moderateThreadComment(params: {
  commentId: number;
  levelDbId: string;
}): Promise<{ commentsCount: number }> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('moderate_thread_comment', {
    p_comment_id: params.commentId,
    p_level_id: params.levelDbId,
    p_creator_name: getSavedCreatorNickname(),
    p_pin: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { removed: boolean; comments_count: number };
  commentsCache.delete(params.levelDbId);
  vaultFeedCache.clear();
  return { commentsCount: res.comments_count };
}

export async function updateMyDisplayName(
  newName: string,
  syncSecret?: string
): Promise<{
  displayName: string;
  levelsUpdated: number;
  scoresUpdated: number;
  commentsUpdated: number;
}> {
  const trimmed = newName.trim();
  if (trimmed.length < 2 || trimmed.length > 24) {
    throw new Error('Username must be between 2 and 24 characters.');
  }
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase().rpc('update_my_display_name', {
    p_client_id: clientId,
    p_new_name: trimmed,
    p_sync_secret: syncSecret ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  savePlayerNickname(trimmed);
  vaultFeedCache.clear();
  leaderboardCache.clear();
  myRankCache.clear();
  commentsCache.clear();

  const res = data as {
    display_name: string;
    levels_updated: number;
    scores_updated: number;
    comments_updated: number;
  };
  return {
    displayName: res.display_name,
    levelsUpdated: res.levels_updated ?? 0,
    scoresUpdated: res.scores_updated ?? 0,
    commentsUpdated: res.comments_updated ?? 0,
  };
}

export interface CloudSaveSyncResponse {
  linkCode: string;
  clientId: string;
  displayName: string | null;
  savePayload: Partial<EligramSaveState>;
  updatedAt: string;
}

export async function syncCloudSave(params: {
  syncSecret: string;
  clientId?: string;
  displayName?: string;
  savePayload?: Partial<EligramSaveState>;
  push?: boolean;
}): Promise<CloudSaveSyncResponse | null> {
  if (!supabaseInstance) return null;
  const clientId = params.clientId || getClientFingerprint();
  const { data, error } = await supabaseInstance.rpc('sync_cloud_save', {
    p_sync_secret: params.syncSecret,
    p_client_id: clientId,
    p_display_name: params.displayName?.trim() || null,
    p_save_payload: params.savePayload ?? null,
    p_push: !!params.push,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = data as {
    link_code: string;
    client_id: string;
    display_name: string | null;
    save_payload: Partial<EligramSaveState>;
    updated_at: string;
  };

  if (row.display_name) {
    savePlayerNickname(row.display_name);
  }

  return {
    linkCode: row.link_code,
    clientId: row.client_id,
    displayName: row.display_name,
    savePayload: row.save_payload ?? {},
    updatedAt: row.updated_at,
  };
}

export async function claimDeviceLinkCode(linkCode: string): Promise<{
  syncSecret: string;
  linkCode: string;
  clientId: string;
  displayName: string | null;
  savePayload: Partial<EligramSaveState>;
  updatedAt: string;
}> {
  const { data, error } = await getSupabase().rpc('claim_device_link_code', {
    p_link_code: linkCode.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = data as {
    sync_secret: string;
    link_code: string;
    client_id: string;
    display_name: string | null;
    save_payload: Partial<EligramSaveState>;
    updated_at: string;
  };

  if (row.display_name) {
    savePlayerNickname(row.display_name);
  }
  vaultFeedCache.clear();
  leaderboardCache.clear();
  myRankCache.clear();
  commentsCache.clear();

  return {
    syncSecret: row.sync_secret,
    linkCode: row.link_code,
    clientId: row.client_id,
    displayName: row.display_name,
    savePayload: row.save_payload ?? {},
    updatedAt: row.updated_at,
  };
}
