import { EligramSaveState } from '../types/eligram';

const DB_NAME = 'eligram_save_db';
const STORE_NAME = 'kv';
const SAVE_KEY = 'eligram_primary_state_v1';
const LS_MIRROR_KEY = 'eligram_state_mirror_v1';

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
      return { ...DEFAULT_SAVE_STATE, ...fromIdb };
    }
  } catch {
    // Fallback to localStorage mirror below
  }

  try {
    const raw = localStorage.getItem(LS_MIRROR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EligramSaveState;
      if (parsed && parsed.version === 1) {
        return { ...DEFAULT_SAVE_STATE, ...parsed };
      }
    }
  } catch {
    // Ignore corrupt storage
  }

  return { ...DEFAULT_SAVE_STATE };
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
  const json = JSON.stringify(state);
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
  return { ...DEFAULT_SAVE_STATE, ...parsed };
}
