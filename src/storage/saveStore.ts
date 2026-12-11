import {
  DailyHistoryEntry,
  EligramLevel,
  EligramSaveState,
  LevelProgress,
} from '../types/eligram';

const DB_NAME = 'eligram_save_db';
const STORE_NAME = 'kv';
const SAVE_KEY = 'eligram_primary_state_v1';
const LS_MIRROR_KEY = 'eligram_state_mirror_v1';
const CLIENT_FP_KEY = 'eligram_client_fp_v1';
const SYNC_SECRET_KEY = 'eligram_sync_secret_v1';

export function ensureOrSyncClientFp(incomingFp?: string): string {
  try {
    if (incomingFp && incomingFp.length >= 12) {
      localStorage.setItem(CLIENT_FP_KEY, incomingFp);
      return incomingFp;
    }
    const existing = localStorage.getItem(CLIENT_FP_KEY);
    if (existing && existing.length >= 12) return existing;
    const rand =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `elg_${crypto.randomUUID()}`
        : `elg_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_FP_KEY, rand);
    return rand;
  } catch {
    return incomingFp || 'elg_ephemeral_session_id';
  }
}

export function ensureOrSyncSecret(incomingSecret?: string): string {
  try {
    if (incomingSecret && incomingSecret.length >= 20) {
      localStorage.setItem(SYNC_SECRET_KEY, incomingSecret);
      return incomingSecret;
    }
    const existing = localStorage.getItem(SYNC_SECRET_KEY);
    if (existing && existing.length >= 20) return existing;
    const partA =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    const partB =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).slice(2, 14);
    const secret = `elg_sync_${partA}_${partB}`;
    localStorage.setItem(SYNC_SECRET_KEY, secret);
    return secret;
  } catch {
    return incomingSecret || 'elg_sync_ephemeral_fallback_secret_key';
  }
}

export const DEFAULT_SAVE_STATE: EligramSaveState = {
  version: 1,
  assistProfile: 'cozy',
  theme: 'light',
  soundEnabled: true,
  giftMode: false,
  seenTutorials: [],
  progressByLevel: {},
  customLevels: [],
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSaveState(): Promise<EligramSaveState> {
  try {
    const db = await openDb();
    const fromIdb = await new Promise<EligramSaveState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SAVE_KEY);
      req.onsuccess = () => resolve(req.result as EligramSaveState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (fromIdb && fromIdb.version === 1) {
      const fp = ensureOrSyncClientFp(fromIdb.clientFingerprint);
      const syncSecret = ensureOrSyncSecret(fromIdb.syncSecret);
      return {
        ...DEFAULT_SAVE_STATE,
        ...fromIdb,
        clientFingerprint: fp,
        syncSecret,
      };
    }
  } catch {
    // Fallback to localStorage mirror below
  }

  try {
    const raw = localStorage.getItem(LS_MIRROR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EligramSaveState;
      if (parsed && parsed.version === 1) {
        const fp = ensureOrSyncClientFp(parsed.clientFingerprint);
        const syncSecret = ensureOrSyncSecret(parsed.syncSecret);
        return {
          ...DEFAULT_SAVE_STATE,
          ...parsed,
          clientFingerprint: fp,
          syncSecret,
        };
      }
    }
  } catch {
    // Ignore corrupt storage
  }

  return {
    ...DEFAULT_SAVE_STATE,
    clientFingerprint: ensureOrSyncClientFp(),
    syncSecret: ensureOrSyncSecret(),
  };
}

export async function persistSaveState(state: EligramSaveState): Promise<void> {
  try {
    localStorage.setItem(LS_MIRROR_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota limits if custom photos are large; IndexedDB handles full payload
  }

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(state, SAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Already mirrored to localStorage where possible
  }
}

export function encodePortableSaveCode(state: EligramSaveState): string {
  const withSecrets: EligramSaveState = {
    ...state,
    clientFingerprint: ensureOrSyncClientFp(state.clientFingerprint),
    syncSecret: ensureOrSyncSecret(state.syncSecret),
  };
  const json = JSON.stringify(withSecrets);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'ELIGRAM1:' + btoa(bin);
}

export function decodePortableSaveCode(code: string): EligramSaveState {
  const trimmed = code.trim();
  const payload = trimmed.startsWith('ELIGRAM1:')
    ? trimmed.slice('ELIGRAM1:'.length)
    : trimmed;
  let jsonStr = payload;
  if (!payload.startsWith('{')) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    jsonStr = new TextDecoder().decode(bytes);
  }
  const parsed = JSON.parse(jsonStr) as EligramSaveState;
  if (!parsed || parsed.version !== 1 || typeof parsed.progressByLevel !== 'object') {
    throw new Error('Invalid Eligram save backup.');
  }
  const fp = ensureOrSyncClientFp(parsed.clientFingerprint);
  const syncSecret = ensureOrSyncSecret(parsed.syncSecret);
  return {
    ...DEFAULT_SAVE_STATE,
    ...parsed,
    clientFingerprint: fp,
    syncSecret,
  };
}

function countNonZeroCells(cells?: number[]): number {
  if (!Array.isArray(cells)) return 0;
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 0) count++;
  }
  return count;
}

function mergeSingleLevelProgress(
  localProg: LevelProgress | undefined,
  remoteProg: LevelProgress | undefined
): LevelProgress | undefined {
  if (!localProg) return remoteProg;
  if (!remoteProg) return localProg;

  const localSolved = localProg.status === 'solved';
  const remoteSolved = remoteProg.status === 'solved';

  if (localSolved && !remoteSolved) return localProg;
  if (remoteSolved && !localSolved) return remoteProg;

  if (localSolved && remoteSolved) {
    const localBest =
      localProg.bestSeconds && localProg.bestSeconds > 0
        ? localProg.bestSeconds
        : localProg.elapsedSeconds > 0
        ? localProg.elapsedSeconds
        : Number.POSITIVE_INFINITY;
    const remoteBest =
      remoteProg.bestSeconds && remoteProg.bestSeconds > 0
        ? remoteProg.bestSeconds
        : remoteProg.elapsedSeconds > 0
        ? remoteProg.elapsedSeconds
        : Number.POSITIVE_INFINITY;

    const bestSeconds = Math.min(localBest, remoteBest);
    const hasExplicitStars =
      localProg.bestStars !== undefined || remoteProg.bestStars !== undefined;
    const bestStars = hasExplicitStars
      ? (Math.max(localProg.bestStars ?? 0, remoteProg.bestStars ?? 0) as
          | 1
          | 2
          | 3)
      : undefined;

    const base = remoteBest < localBest ? remoteProg : localProg;
    return {
      ...base,
      status: 'solved',
      bestSeconds: Number.isFinite(bestSeconds) ? bestSeconds : base.bestSeconds,
      bestStars,
      unlockedReveal: localProg.unlockedReveal ?? remoteProg.unlockedReveal,
      solvedAt: base.solvedAt ?? localProg.solvedAt ?? remoteProg.solvedAt,
    };
  }

  // Neither solved yet: keep whichever board has more marked cells (or elapsed time)
  const localMarks = countNonZeroCells(localProg.cells);
  const remoteMarks = countNonZeroCells(remoteProg.cells);
  if (remoteMarks > localMarks) return remoteProg;
  if (localMarks > remoteMarks) return localProg;
  return (remoteProg.elapsedSeconds ?? 0) > (localProg.elapsedSeconds ?? 0)
    ? remoteProg
    : localProg;
}

function stripCustomLevelsForCloud(levels: EligramLevel[]): EligramLevel[] {
  return levels.map((lvl) => {
    if (!lvl.reveal?.referencePhotoDataUrl) return lvl;
    const { referencePhotoDataUrl: _unused, ...cleanReveal } = lvl.reveal;
    return {
      ...lvl,
      reveal: cleanReveal,
    };
  });
}

export function buildCloudSavePayload(
  state: EligramSaveState
): Partial<EligramSaveState> {
  // Strip raw camera base64 photos & ephemeral Unlimited boards to keep cloud payload compact
  const compactProgress: Record<string, LevelProgress> = {};
  for (const [lvlId, prog] of Object.entries(state.progressByLevel)) {
    if (lvlId.startsWith('unl_')) continue;
    if (prog.status === 'unstarted' && countNonZeroCells(prog.cells) === 0) {
      continue;
    }
    if (prog.unlockedReveal?.referencePhotoDataUrl) {
      const { referencePhotoDataUrl: _r, ...cleanRev } = prog.unlockedReveal;
      compactProgress[lvlId] = { ...prog, unlockedReveal: cleanRev };
    } else {
      compactProgress[lvlId] = prog;
    }
  }

  return {
    version: 1,
    assistProfile: state.assistProfile,
    theme: state.theme,
    soundEnabled: state.soundEnabled,
    giftMode: state.giftMode,
    seenTutorials: state.seenTutorials ?? [],
    bookmarkedCommunityIds: state.bookmarkedCommunityIds ?? [],
    displayName: state.displayName,
    dailyHistory: state.dailyHistory ?? {},
    unlimitedSolvedCount: state.unlimitedSolvedCount ?? 0,
    unlimitedBestStreak: state.unlimitedBestStreak ?? 0,
    recentUnlimitedHashes: (state.recentUnlimitedHashes ?? []).slice(-250),
    recentUnlimitedSubjects: (state.recentUnlimitedSubjects ?? []).slice(-160),
    unlimitedPrefs: state.unlimitedPrefs,
    progressByLevel: compactProgress,
    customLevels: stripCustomLevelsForCloud(state.customLevels ?? []),
  };
}

export function mergeSaveStates(
  local: EligramSaveState,
  remote: Partial<EligramSaveState> | null | undefined
): EligramSaveState {
  if (!remote || typeof remote !== 'object') return local;

  const mergedProgress: Record<string, LevelProgress> = {};
  const allLevelKeys = new Set([
    ...Object.keys(local.progressByLevel ?? {}),
    ...Object.keys(remote.progressByLevel ?? {}),
  ]);
  for (const key of allLevelKeys) {
    const merged = mergeSingleLevelProgress(
      local.progressByLevel?.[key],
      remote.progressByLevel?.[key]
    );
    if (merged) {
      mergedProgress[key] = merged;
    }
  }

  // Merge custom levels by ID while preserving local referencePhotoDataUrl if present
  const localCustomById = new Map<string, EligramLevel>(
    (local.customLevels ?? []).map((l) => [l.id, l])
  );
  const mergedCustomMap = new Map<string, EligramLevel>(localCustomById);
  for (const rLvl of remote.customLevels ?? []) {
    if (!rLvl?.id) continue;
    const existingLocal = localCustomById.get(rLvl.id);
    if (!existingLocal) {
      mergedCustomMap.set(rLvl.id, rLvl);
    } else {
      const preservedPhoto = existingLocal.reveal?.referencePhotoDataUrl;
      mergedCustomMap.set(
        rLvl.id,
        preservedPhoto && rLvl.reveal && !rLvl.reveal.referencePhotoDataUrl
          ? {
              ...rLvl,
              reveal: {
                ...rLvl.reveal,
                referencePhotoDataUrl: preservedPhoto,
              },
            }
          : existingLocal
      );
    }
  }

  const seenTutorials = Array.from(
    new Set([...(local.seenTutorials ?? []), ...(remote.seenTutorials ?? [])])
  );
  const bookmarkedCommunityIds = Array.from(
    new Set([
      ...(local.bookmarkedCommunityIds ?? []),
      ...(remote.bookmarkedCommunityIds ?? []),
    ])
  );

  // Merge Daily History per UTC date, keeping higher stars and faster time
  const mergedDailyHistory: Record<string, DailyHistoryEntry> = {
    ...(remote.dailyHistory ?? {}),
  };
  for (const [dt, locEntry] of Object.entries(local.dailyHistory ?? {})) {
    const remEntry = mergedDailyHistory[dt];
    if (!remEntry) {
      mergedDailyHistory[dt] = locEntry;
    } else if (locEntry.stars > remEntry.stars) {
      mergedDailyHistory[dt] = locEntry;
    } else if (
      locEntry.stars === remEntry.stars &&
      locEntry.seconds < remEntry.seconds
    ) {
      mergedDailyHistory[dt] = locEntry;
    }
  }

  return {
    ...local,
    seenTutorials,
    bookmarkedCommunityIds,
    displayName: remote.displayName || local.displayName,
    dailyHistory: mergedDailyHistory,
    unlimitedSolvedCount: Math.max(
      local.unlimitedSolvedCount ?? 0,
      remote.unlimitedSolvedCount ?? 0
    ),
    unlimitedBestStreak: Math.max(
      local.unlimitedBestStreak ?? 0,
      remote.unlimitedBestStreak ?? 0
    ),
    recentUnlimitedHashes: Array.from(
      new Set([
        ...(remote.recentUnlimitedHashes ?? []),
        ...(local.recentUnlimitedHashes ?? []),
      ])
    ).slice(-250),
    recentUnlimitedSubjects: Array.from(
      new Set([
        ...(remote.recentUnlimitedSubjects ?? []),
        ...(local.recentUnlimitedSubjects ?? []),
      ])
    ).slice(-160),
    unlimitedPrefs: local.unlimitedPrefs ?? remote.unlimitedPrefs,
    progressByLevel: mergedProgress,
    customLevels: Array.from(mergedCustomMap.values()),
  };
}
