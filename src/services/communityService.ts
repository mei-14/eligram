import { createClient } from '@supabase/supabase-js';
import {
  CageConstraint,
  EligramLevel,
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
    return localStorage.getItem(PLAYER_NICK_KEY) || '';
  } catch {
    return '';
  }
}

export function savePlayerNickname(name: string): void {
  try {
    localStorage.setItem(PLAYER_NICK_KEY, name.trim());
  } catch {
    // ignore storage errors
  }
}

export function getSavedCreatorNickname(): string {
  try {
    return localStorage.getItem(CREATOR_NICK_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCreatorNickname(name: string): void {
  try {
    localStorage.setItem(CREATOR_NICK_KEY, name.trim());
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

export type CommunitySortBy = 'newest' | 'most_liked' | 'most_played' | 'hardest';

function hydrateCommunityRow(
  row: CommunityLevelRow,
  idx: number,
  likedSet: Set<string>,
  clearedSet: Set<string>
): CommunityLevelRecord {
  const spec = row.level_spec;
  const communityMeta = {
    dbId: row.id,
    shortCode: row.short_code,
    publicTitle: row.public_title,
    creatorName: row.creator_name,
    creatorClearSeconds: row.creator_clear_seconds,
    parSeconds: row.par_seconds,
    playsCount: row.plays_count,
    clearsCount: row.clears_count,
    likesCount: row.likes_count,
    commentsCount: row.comments_count ?? 0,
    fastestClearSeconds: row.fastest_clear_seconds,
    fastestPlayerName: row.fastest_player_name,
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
    parSeconds: row.par_seconds,
    creatorVerifiedSeconds: row.creator_clear_seconds,
    communityMeta,
    solutionHash: row.solution_hash,
    encryptedReveal: spec.encryptedReveal,
  };

  return {
    id: row.id,
    shortCode: row.short_code,
    publicTitle: row.public_title,
    creatorName: row.creator_name,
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
    fastestClearSeconds: row.fastest_clear_seconds,
    fastestPlayerName: row.fastest_player_name,
    createdAt: row.created_at,
    likedByMe: likedSet.has(row.id),
    clearedByMe: clearedSet.has(row.id),
    level,
  };
}

export async function fetchCommunityLevels(opts?: {
  sortBy?: CommunitySortBy;
  onlyIds?: string[];
}): Promise<CommunityLevelRecord[]> {
  if (opts?.onlyIds && opts.onlyIds.length === 0) {
    return [];
  }
  const clientId = getClientFingerprint();
  const sortBy = opts?.sortBy ?? 'newest';

  const sb = getSupabase();
  let query = sb
    .from('community_levels')
    .select(
      'id, short_code, public_title, creator_name, solution_hash, mode_tag, grid_label, difficulty_tier, difficulty_label, level_spec, creator_clear_seconds, par_seconds, plays_count, clears_count, likes_count, comments_count, fastest_clear_seconds, fastest_player_name, created_at'
    )
    .eq('is_published', true);

  if (opts?.onlyIds) {
    query = query.in('id', opts.onlyIds);
  }

  if (sortBy === 'most_liked') {
    query = query.order('likes_count', { ascending: false }).order('created_at', { ascending: false });
  } else if (sortBy === 'most_played') {
    query = query.order('plays_count', { ascending: false }).order('created_at', { ascending: false });
  } else if (sortBy === 'hardest') {
    query = query.order('difficulty_tier', { ascending: false }).order('likes_count', { ascending: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }

  const [{ data: rows, error }, { data: myLikes }, { data: myClears }] =
    await Promise.all([
      query.limit(100),
      sb
        .from('community_likes')
        .select('level_id')
        .eq('client_id', clientId)
        .eq('is_active', true),
      sb
        .from('community_plays')
        .select('level_id')
        .eq('client_id', clientId)
        .eq('has_cleared', true),
    ]);

  if (error) {
    throw new Error(error.message);
  }

  const likedSet = new Set<string>(
    (myLikes ?? []).map((l: { level_id: string }) => l.level_id)
  );
  const clearedSet = new Set<string>(
    (myClears ?? []).map((p: { level_id: string }) => p.level_id)
  );

  return ((rows ?? []) as unknown as CommunityLevelRow[]).map((r, idx) =>
    hydrateCommunityRow(r, idx, likedSet, clearedSet)
  );
}

export async function fetchLevelLeaderboard(
  levelDbId: string
): Promise<LeaderboardEntry[]> {
  const clientId = getClientFingerprint();
  const { data, error } = await getSupabase()
    .from('community_leaderboard')
    .select('id, client_id, player_name, clear_seconds, stars, created_at')
    .eq('level_id', levelDbId)
    .order('clear_seconds', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id as number,
    playerName: row.player_name as string,
    clearSeconds: row.clear_seconds as number,
    stars: row.stars as 1 | 2 | 3,
    createdAt: row.created_at as string,
    isMe: row.client_id === clientId,
  }));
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
  pin: string;
  creatorClearSeconds: number;
  parSeconds: number;
}): Promise<{ id: string; shortCode: string; parSeconds: number }> {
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
    p_pin: params.pin.trim(),
    p_solution_hash: params.draftLevel.solutionHash,
    p_mode_tag: params.draftLevel.modeTag,
    p_grid_label: describeLevelGridLabel(params.draftLevel),
    p_difficulty_tier: params.draftLevel.difficulty.maxTier,
    p_difficulty_label: params.draftLevel.difficulty.label,
    p_level_spec: levelSpec,
    p_creator_clear_seconds: params.creatorClearSeconds,
    p_par_seconds: params.parSeconds,
    p_client_id: clientId,
  });

  if (error) {
    throw new Error(error.message);
  }

  saveCreatorNickname(params.creatorName);
  savePlayerNickname(params.creatorName);

  const res = data as { id: string; short_code: string; par_seconds: number };
  return {
    id: res.id,
    shortCode: res.short_code,
    parSeconds: res.par_seconds,
  };
}

export async function unpublishCommunityLevel(params: {
  levelDbId: string;
  creatorName: string;
  pin: string;
}): Promise<void> {
  const { error } = await getSupabase().rpc('unpublish_community_level', {
    p_level_id: params.levelDbId,
    p_creator_name: params.creatorName.trim(),
    p_pin: params.pin.trim(),
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateCommunityLevelMeta(params: {
  levelDbId: string;
  creatorName: string;
  pin: string;
  publicTitle: string;
  parSeconds: number;
}): Promise<void> {
  const { error } = await getSupabase().rpc('update_community_level_meta', {
    p_level_id: params.levelDbId,
    p_creator_name: params.creatorName.trim(),
    p_pin: params.pin.trim(),
    p_public_title: params.publicTitle.trim(),
    p_par_seconds: params.parSeconds,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function recordCommunityPlay(levelDbId: string): Promise<void> {
  const clientId = getClientFingerprint();
  await getSupabase().rpc('record_community_play', {
    p_level_id: levelDbId,
    p_client_id: clientId,
  });
}

export async function submitCommunityClear(params: {
  levelDbId: string;
  playerName?: string;
  clearSeconds: number;
  hintsUsed: number;
  solutionHash: string;
  incrementClear?: boolean;
}): Promise<{ stars: 1 | 2 | 3; postedToLeaderboard: boolean }> {
  const clientId = getClientFingerprint();
  if (params.playerName && params.playerName.trim().length >= 2) {
    savePlayerNickname(params.playerName);
  }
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

  const res = data as { stars: 1 | 2 | 3; posted_to_leaderboard: boolean };
  return {
    stars: res.stars,
    postedToLeaderboard: res.posted_to_leaderboard,
  };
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

  return ((data ?? []) as RawThreadComment[]).map(mapRawComment);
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
  return {
    comment: mapRawComment(res.comment),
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
  return { commentsCount: res.comments_count };
}

export async function moderateThreadComment(params: {
  commentId: number;
  levelDbId: string;
  creatorName: string;
  pin: string;
}): Promise<{ commentsCount: number }> {
  const { data, error } = await getSupabase().rpc('moderate_thread_comment', {
    p_comment_id: params.commentId,
    p_level_id: params.levelDbId,
    p_creator_name: params.creatorName.trim(),
    p_pin: params.pin.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { removed: boolean; comments_count: number };
  return { commentsCount: res.comments_count };
}
