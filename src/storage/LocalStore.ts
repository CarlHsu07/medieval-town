import { DifficultyPreset } from '../core/types';
import { compressStringToBase64 } from './Compression';

export type SyncStatus = 'local' | 'synced' | 'pending' | 'cloud_only';

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  townName?: string;
  mapSize?: number;
  difficulty?: DifficultyPreset;
  savedAt: string;
  updatedAt?: number;
  day: number;
  population: number;
  gold: number;
  happiness: number;
  syncStatus?: SyncStatus;
  byteSize?: number;
}

export interface StoredSaveRecord {
  slotId: string;
  meta: SaveSlotMeta;
  payloadGz: string;
}

const DB_NAME = 'medieval_town_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const LEGACY_PREFIX = 'townsmen_mvp_save_';
const LEGACY_SLOTS = ['autosave', 'slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'];

// In-memory fallback when IndexedDB is unavailable (e.g. Node.js unit tests)
const memoryStore = new Map<string, StoredSaveRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let migrationPromise: Promise<void> | null = null;

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDB()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('IndexedDB open failed, falling back to in-memory store:', req.error);
        dbPromise = null;
        resolve(null);
      };
    } catch (err) {
      console.warn('IndexedDB open threw, falling back to in-memory store:', err);
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

export async function putSaveRecord(record: StoredSaveRecord): Promise<void> {
  const db = await openDb();
  if (!db) {
    memoryStore.set(record.slotId, record);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      memoryStore.set(record.slotId, record);
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSaveRecord(slotId: string): Promise<StoredSaveRecord | null> {
  const db = await openDb();
  if (!db) {
    return memoryStore.get(slotId) ?? null;
  }
  return new Promise<StoredSaveRecord | null>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(slotId);
    req.onsuccess = () => {
      const res = (req.result as StoredSaveRecord | undefined) ?? null;
      if (res) memoryStore.set(slotId, res);
      resolve(res);
    };
    req.onerror = () => resolve(memoryStore.get(slotId) ?? null);
  });
}

export async function getAllSaveRecords(): Promise<StoredSaveRecord[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryStore.values());
  }
  return new Promise<StoredSaveRecord[]>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const list = (req.result as StoredSaveRecord[]) ?? [];
      for (const rec of list) memoryStore.set(rec.slotId, rec);
      resolve(list);
    };
    req.onerror = () => resolve(Array.from(memoryStore.values()));
  });
}

export async function deleteSaveRecord(slotId: string): Promise<void> {
  memoryStore.delete(slotId);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`${LEGACY_PREFIX}${slotId}`);
    } catch {
      // ignore
    }
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(slotId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function clearAllSaveRecords(): Promise<void> {
  memoryStore.clear();
  if (typeof localStorage !== 'undefined') {
    for (const id of LEGACY_SLOTS) {
      try {
        localStorage.removeItem(`${LEGACY_PREFIX}${id}`);
      } catch {
        // ignore
      }
    }
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Migrates any legacy localStorage saves into compressed IndexedDB records once.
 */
export function migrateLegacyLocalStorage(): Promise<void> {
  if (migrationPromise) return migrationPromise;
  migrationPromise = (async () => {
    if (typeof localStorage === 'undefined') return;

    for (const slotId of LEGACY_SLOTS) {
      try {
        const key = `${LEGACY_PREFIX}${slotId}`;
        const raw = localStorage.getItem(key);
        if (!raw) continue;

        const existing = await getSaveRecord(slotId);
        if (existing) {
          localStorage.removeItem(key);
          continue;
        }

        interface LegacySaveState {
          townName?: string;
          mapSize?: number;
          difficulty?: SaveSlotMeta['difficulty'];
          day?: number;
          townies?: unknown[];
          resources?: { gold?: number };
          economy?: { happiness?: number };
        }
        const parsed = JSON.parse(raw) as { meta?: Partial<SaveSlotMeta>; state?: LegacySaveState };
        if (!parsed?.state) continue;

        const stateJson = JSON.stringify(parsed.state);
        const payloadGz = await compressStringToBase64(stateJson);
        const meta: SaveSlotMeta = {
          slotId,
          label: parsed.meta?.label ?? (slotId === 'autosave' ? '自動存檔' : slotId),
          townName: parsed.meta?.townName?.trim() || parsed.state?.townName?.trim() || undefined,
          mapSize: Number(parsed.meta?.mapSize ?? parsed.state?.mapSize ?? 48),
          difficulty: parsed.meta?.difficulty ?? parsed.state?.difficulty ?? 'normal',
          savedAt: parsed.meta?.savedAt ?? new Date().toLocaleString('zh-TW', { hour12: false }),
          updatedAt: parsed.meta?.updatedAt ?? Date.now(),
          day: Number(parsed.meta?.day ?? parsed.state?.day ?? 1),
          population: Number(parsed.meta?.population ?? parsed.state?.townies?.length ?? 0),
          gold: Number(parsed.meta?.gold ?? Math.floor(parsed.state?.resources?.gold ?? 0)),
          happiness: Number(parsed.meta?.happiness ?? Math.round(parsed.state?.economy?.happiness ?? 75)),
          syncStatus: 'local',
          byteSize: payloadGz.length,
        };
        await putSaveRecord({ slotId, meta, payloadGz });
        localStorage.removeItem(key);
      } catch (err) {
        console.warn(`Failed to migrate legacy save ${slotId}:`, err);
      }
    }
  })();
  return migrationPromise;
}
