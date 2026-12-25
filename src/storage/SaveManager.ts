import { DepositType, GameState, TerrainType, TileData } from '../core/types';
import { BUILDINGS, RESOURCE_LIST } from '../simulation/ResourceDef';
import { defaultDepositReserve } from '../world/WorldMap';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultAlmanacState,
  createDefaultDefenseState,
  createDefaultTradeState,
  pickFallbackTownName,
} from '../simulation/GameState';
import { ensureCharterState } from '../simulation/CharterSystem';
import { isValidFestivalChoiceId } from '../data/festivals';
import { compressStringToBase64, decompressBase64ToString } from './Compression';
import {
  SaveSlotMeta,
  StoredSaveRecord,
  SyncStatus,
  clearAllSaveRecords,
  deleteSaveRecord,
  getAllSaveRecords,
  getSaveRecord,
  migrateLegacyLocalStorage,
  putSaveRecord,
} from './LocalStore';

export type { SaveSlotMeta, SyncStatus };

export interface CloudSyncAdapter {
  isSignedIn: () => boolean;
  pushSave: (record: StoredSaveRecord) => Promise<boolean>;
  fetchMetas: () => Promise<Record<string, SaveSlotMeta>>;
  pullSave: (slotId: string) => Promise<StoredSaveRecord | null>;
  deleteSave: (slotId: string) => Promise<void>;
}

let cloudAdapter: CloudSyncAdapter | null = null;
const CLOUD_META_CACHE_TTL_MS = 15_000;
let cloudMetasCache: { ts: number; data: Record<string, SaveSlotMeta> } | null = null;

export function invalidateCloudMetaCache(): void {
  cloudMetasCache = null;
}

export function registerCloudSyncAdapter(adapter: CloudSyncAdapter | null): void {
  cloudAdapter = adapter;
  invalidateCloudMetaCache();
}

function isCloudSignedIn(): boolean {
  return Boolean(cloudAdapter?.isSignedIn());
}

interface PackedTilesV3 {
  t: string; // terrain + deposit single char per tile
  v: string; // variant 0..3
  r: string; // roadTier 0..2
  h: [number, number][]; // sparse [tileIdx, treeHealth] where forest & treeHealth < 100
  d?: [number, number, number, DepositType?][]; // sparse [tileIdx, depositAmount, depositMax, depositType?]
}

export interface SavePayload {
  meta: SaveSlotMeta;
  state: GameState;
}

export interface MergedSlotMeta extends SaveSlotMeta {
  cloudUpdatedAt?: number;
  cloudDay?: number;
  cloudPopulation?: number;
  cloudTownName?: string;
  hasConflict?: boolean;
  cloudIsNewer?: boolean;
}

export const MANUAL_SLOTS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'];
export const AUTOSAVE_SLOT = 'autosave';

export async function initSaveStorage(): Promise<void> {
  await migrateLegacyLocalStorage();
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const slotLocks = new Map<string, Promise<unknown>>();

function runWithSlotLock<T>(slotId: string, fn: () => Promise<T>): Promise<T> {
  const prev = slotLocks.get(slotId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  slotLocks.set(slotId, next);
  return next.finally(() => {
    if (slotLocks.get(slotId) === next) {
      slotLocks.delete(slotId);
    }
  });
}

function encodeTileChar(t: TileData): string {
  if (t.terrain === 'water') return 'w';
  if (t.terrain === 'forest') return 'f';
  if (t.terrain === 'clay' || t.depositType === 'clay') return 'c';
  if (t.terrain === 'stone' || t.depositType === 'stone' || t.depositType === 'iron' || t.depositType === 'gold') {
    if (t.depositType === 'iron') return 'i';
    if (t.depositType === 'gold') return 'o';
    return 's';
  }
  return 'g';
}

function decodeTileChar(ch: string): { terrain: TerrainType; depositType?: DepositType } {
  switch (ch) {
    case 'w':
      return { terrain: 'water' };
    case 'f':
      return { terrain: 'forest' };
    case 'c':
      return { terrain: 'clay', depositType: 'clay' };
    case 'i':
      return { terrain: 'stone', depositType: 'iron' };
    case 'o':
      return { terrain: 'stone', depositType: 'gold' };
    case 's':
      return { terrain: 'stone', depositType: 'stone' };
    default:
      return { terrain: 'grass' };
  }
}

function packStateForSave(state: GameState): Record<string, unknown> {
  const n = state.mapSize;
  const tChars: string[] = [];
  const vChars: string[] = [];
  const rChars: string[] = [];
  const hSparse: [number, number][] = [];
  const dSparse: [number, number, number, DepositType?][] = [];

  for (let i = 0; i < state.tiles.length; i++) {
    const tile = state.tiles[i];
    tChars.push(encodeTileChar(tile));
    vChars.push(String(tile.variant & 3));
    rChars.push(String(tile.roadTier ?? (tile.hasRoad ? 1 : 0)));
    if (tile.terrain === 'forest' && tile.treeHealth < 100) {
      hSparse.push([i, Math.round(tile.treeHealth * 10) / 10]);
    }
    if (tile.depositType) {
      const defAmt = defaultDepositReserve(tile.depositType, tile.variant);
      const rawAmt = Number.isFinite(tile.depositAmount) ? (tile.depositAmount as number) : defAmt;
      const amt = Math.max(0, Math.round(rawAmt));
      const rawMax = Number.isFinite(tile.depositMax) ? (tile.depositMax as number) : defAmt;
      const maxAmt = Math.max(amt, Math.round(rawMax));
      // Always persist depositType in the 4th tuple slot for every terrain (grass, forest, etc.)
      dSparse.push([i, amt, maxAmt, tile.depositType]);
    }
  }

  const packed: PackedTilesV3 = {
    t: tChars.join(''),
    v: vChars.join(''),
    r: rChars.join(''),
    h: hSparse,
    d: dSparse,
  };

  const { tiles: _omitTiles, ...rest } = state;
  return {
    ...rest,
    mapSize: n,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    packedTiles: packed,
  };
}

function isValidDepositType(v: unknown): v is DepositType {
  return v === 'stone' || v === 'clay' || v === 'iron' || v === 'gold';
}

function unpackTiles(rawState: Record<string, unknown>): TileData[] | null {
  if (Array.isArray(rawState.tiles)) {
    return rawState.tiles as TileData[];
  }
  const packed = rawState.packedTiles as PackedTilesV3 | undefined;
  const size = Number(rawState.mapSize);
  if (!packed || typeof packed.t !== 'string' || !Number.isFinite(size) || size <= 0) return null;
  if (packed.t.length !== size * size) return null;

  const healthMap = new Map<number, number>();
  if (Array.isArray(packed.h)) {
    for (const pair of packed.h) {
      if (Array.isArray(pair) && pair.length === 2) {
        const idx = Number(pair[0]);
        const hp = Number(pair[1]);
        if (Number.isInteger(idx) && Number.isFinite(hp)) {
          healthMap.set(idx, Math.max(0, hp));
        }
      }
    }
  }

  const depositMap = new Map<number, [number, number, DepositType?]>();
  if (Array.isArray(packed.d)) {
    for (const entry of packed.d) {
      if (Array.isArray(entry) && entry.length >= 2) {
        const idx = Number(entry[0]);
        const rawAmt = Number(entry[1]);
        const rawMax = Number(entry[2] ?? rawAmt);
        const amt = Number.isFinite(rawAmt) ? Math.max(0, rawAmt) : 0;
        const maxAmt = Number.isFinite(rawMax) ? Math.max(amt, rawMax) : amt;
        const depOverride = isValidDepositType(entry[3]) ? entry[3] : undefined;
        if (Number.isInteger(idx)) {
          depositMap.set(idx, [amt, maxAmt, depOverride]);
        }
      }
    }
  }

  const tiles: TileData[] = new Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const decoded = decodeTileChar(packed.t[i]);
    const terrain: TerrainType =
      decoded.terrain === 'stone' || decoded.terrain === 'clay' ? 'grass' : decoded.terrain;
    const parsedRoad = Number(packed.r?.[i] ?? 0);
    const roadTier = (parsedRoad === 1 || parsedRoad === 2 ? parsedRoad : 0) as 0 | 1 | 2;
    const parsedVar = Number(packed.v?.[i] ?? 0);
    const variant = Number.isFinite(parsedVar) ? parsedVar & 3 : 0;
    const depEntry = depositMap.get(i);
    const depositType = depEntry?.[2] ?? decoded.depositType;
    const defaultDep = depositType ? defaultDepositReserve(depositType, variant) : undefined;
    tiles[i] = {
      x,
      y,
      terrain,
      depositType,
      depositAmount: depEntry ? depEntry[0] : defaultDep,
      depositMax: depEntry ? depEntry[1] : defaultDep,
      variant,
      treeHealth: terrain === 'forest' ? (healthMap.get(i) ?? 100) : 0,
      buildingId: null,
      hasRoad: roadTier > 0,
      roadTier,
    };
  }

  // Re-link building footprints deterministically (skipping invalid building entries)
  if (Array.isArray(rawState.buildings)) {
    for (const rawB of rawState.buildings) {
      if (!isPlainObject(rawB)) continue;
      const bType = rawB.type;
      if (typeof bType !== 'string' || !(bType in BUILDINGS)) continue;
      const bId = typeof rawB.id === 'string' ? rawB.id : '';
      if (!bId) continue;
      const bw = Math.max(1, Number(rawB.width ?? 1) || 1);
      const bh = Math.max(1, Number(rawB.height ?? 1) || 1);
      const bx = Number(rawB.x ?? 0) || 0;
      const by = Number(rawB.y ?? 0) || 0;
      for (let dy = 0; dy < bh; dy++) {
        for (let dx = 0; dx < bw; dx++) {
          const tx = bx + dx;
          const ty = by + dy;
          if (tx >= 0 && ty >= 0 && tx < size && ty < size) {
            tiles[ty * size + tx].buildingId = bId;
          }
        }
      }
    }
  }

  return tiles;
}

async function decodeStoredRecord(record: StoredSaveRecord): Promise<GameState | null> {
  const jsonStr = await decompressBase64ToString(record.payloadGz);
  const parsed: unknown = JSON.parse(jsonStr);
  if (!isPlainObject(parsed) || !Array.isArray(parsed.buildings)) return null;
  const tiles = unpackTiles(parsed);
  if (!tiles) return null;
  parsed.tiles = tiles;
  delete parsed.packedTiles;
  return sanitizeLoadedState(parsed as unknown as GameState);
}

export async function saveToSlot(
  slotId: string,
  label: string,
  state: GameState
): Promise<boolean> {
  // Capture snapshot synchronously before queueing async compression & cloud I/O
  let payloadJson: string;
  let metaBase: Omit<SaveSlotMeta, 'syncStatus' | 'byteSize'>;
  try {
    const packed = packStateForSave(state);
    payloadJson = JSON.stringify(packed);
    metaBase = {
      slotId,
      label,
      townName: state.townName?.trim() || pickFallbackTownName(slotId),
      mapSize: state.mapSize,
      difficulty: state.difficulty ?? 'normal',
      savedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      updatedAt: Date.now(),
      day: state.day,
      population: state.townies.length,
      gold: Math.floor(Number.isFinite(state.resources.gold) ? state.resources.gold : 0),
      happiness: Math.round(Number.isFinite(state.economy.happiness) ? state.economy.happiness : 0),
    };
  } catch (err) {
    console.error('Failed to pack slot state:', err);
    return false;
  }

  return runWithSlotLock(slotId, async () => {
    try {
      await migrateLegacyLocalStorage();
      const payloadGz = await compressStringToBase64(payloadJson);
      const signedIn = isCloudSignedIn();
      const meta: SaveSlotMeta = {
        ...metaBase,
        syncStatus: signedIn ? 'pending' : 'local',
        byteSize: payloadGz.length,
      };
      const record: StoredSaveRecord = { slotId, meta, payloadGz };
      await putSaveRecord(record);

      if (signedIn && cloudAdapter) {
        try {
          const pushed = await cloudAdapter.pushSave(record);
          if (pushed) {
            record.meta.syncStatus = 'synced';
            await putSaveRecord(record);
          }
        } catch (cloudErr) {
          console.warn('Cloud push deferred (offline or error):', cloudErr);
        }
      }
      invalidateCloudMetaCache();
      return true;
    } catch (err) {
      console.error('Failed to save slot:', err);
      return false;
    }
  });
}

export async function loadFromSlot(slotId: string): Promise<GameState | null> {
  try {
    await migrateLegacyLocalStorage();
    let record = await getSaveRecord(slotId);
    if (!record && isCloudSignedIn() && cloudAdapter) {
      record = await cloudAdapter.pullSave(slotId);
      if (record) {
        await putSaveRecord(record);
      }
    }
    if (!record) return null;
    return await decodeStoredRecord(record);
  } catch (err) {
    console.error('Failed to load slot:', err);
    return null;
  }
}

export async function loadFromCloudSlot(slotId: string): Promise<GameState | null> {
  try {
    if (!cloudAdapter) return null;
    const record = await cloudAdapter.pullSave(slotId);
    if (!record) return null;
    await putSaveRecord(record);
    invalidateCloudMetaCache();
    return await decodeStoredRecord(record);
  } catch (err) {
    console.error('Failed to load cloud slot:', err);
    return null;
  }
}

export async function pushLocalSlotToCloud(slotId: string): Promise<boolean> {
  return runWithSlotLock(slotId, async () => {
    if (!isCloudSignedIn() || !cloudAdapter) return false;
    const record = await getSaveRecord(slotId);
    if (!record) return false;
    const pushed = await cloudAdapter.pushSave(record);
    if (pushed) {
      record.meta.syncStatus = 'synced';
      await putSaveRecord(record);
      invalidateCloudMetaCache();
    }
    return pushed;
  });
}

export async function syncAllPendingSlots(): Promise<{ uploaded: number; failed: number }> {
  if (!isCloudSignedIn() || !cloudAdapter) return { uploaded: 0, failed: 0 };
  await migrateLegacyLocalStorage();
  const records = await getAllSaveRecords();
  let uploaded = 0;
  let failed = 0;
  for (const rec of records) {
    if (rec.meta.syncStatus === 'synced') continue;
    const slotId = rec.slotId;
    try {
      const ok = await runWithSlotLock(slotId, async () => {
        const fresh = await getSaveRecord(slotId);
        if (!fresh || fresh.meta.syncStatus === 'synced' || !cloudAdapter) return false;
        const pushed = await cloudAdapter.pushSave(fresh);
        if (pushed) {
          fresh.meta.syncStatus = 'synced';
          await putSaveRecord(fresh);
        }
        return pushed;
      });
      if (ok) uploaded++;
    } catch (err) {
      console.warn(`Failed to sync slot ${slotId} to cloud:`, err);
      failed++;
    }
  }
  if (uploaded > 0) invalidateCloudMetaCache();
  return { uploaded, failed };
}

export async function saveAndSyncNow(
  slotId: string,
  label: string,
  state: GameState
): Promise<{ ok: boolean; cloudSynced: boolean; pendingRemaining: number }> {
  const ok = await saveToSlot(slotId, label, state);
  if (!ok) {
    return { ok: false, cloudSynced: false, pendingRemaining: 0 };
  }
  if (!isCloudSignedIn() || !cloudAdapter) {
    return { ok: true, cloudSynced: false, pendingRemaining: 0 };
  }
  const flushRes = await syncAllPendingSlots();
  const savedRec = await getSaveRecord(slotId);
  const cloudSynced = savedRec?.meta.syncStatus === 'synced';
  return {
    ok: true,
    cloudSynced,
    pendingRemaining: flushRes.failed + (cloudSynced ? 0 : 1),
  };
}

export async function deleteSlot(slotId: string): Promise<void> {
  return runWithSlotLock(slotId, async () => {
    await deleteSaveRecord(slotId);
    if (isCloudSignedIn() && cloudAdapter) {
      try {
        await cloudAdapter.deleteSave(slotId);
      } catch (err) {
        console.warn('Cloud delete failed:', err);
      }
    }
    invalidateCloudMetaCache();
  });
}

export async function clearAllSaves(): Promise<void> {
  const allSlots = [AUTOSAVE_SLOT, ...MANUAL_SLOTS];
  await Promise.all(
    allSlots.map((id) =>
      runWithSlotLock(id, async () => {
        await deleteSaveRecord(id);
        if (isCloudSignedIn() && cloudAdapter) {
          try {
            await cloudAdapter.deleteSave(id);
          } catch (err) {
            console.warn(`Cloud delete failed for ${id} during clearAllSaves:`, err);
          }
        }
      })
    )
  );
  await clearAllSaveRecords();
  invalidateCloudMetaCache();
}

export async function listAllSlotMeta(forceRefreshCloud = false): Promise<Record<string, MergedSlotMeta | null>> {
  await migrateLegacyLocalStorage();
  const localRecords = await getAllSaveRecords();
  const localMap = new Map<string, StoredSaveRecord>();
  for (const rec of localRecords) {
    localMap.set(rec.slotId, rec);
  }

  let cloudMap: Record<string, SaveSlotMeta> = {};
  if (isCloudSignedIn() && cloudAdapter) {
    const now = Date.now();
    if (!forceRefreshCloud && cloudMetasCache && now - cloudMetasCache.ts < CLOUD_META_CACHE_TTL_MS) {
      cloudMap = cloudMetasCache.data;
    } else {
      try {
        cloudMap = await cloudAdapter.fetchMetas();
        cloudMetasCache = { ts: now, data: cloudMap };
      } catch (err) {
        console.warn('Failed to fetch cloud metas:', err);
      }
    }
  }

  const result: Record<string, MergedSlotMeta | null> = {};
  for (const id of [AUTOSAVE_SLOT, ...MANUAL_SLOTS]) {
    const localRec = localMap.get(id);
    const cloudMeta = cloudMap[id];

    if (!localRec && !cloudMeta) {
      result[id] = null;
      continue;
    }

    if (!localRec && cloudMeta) {
      result[id] = {
        ...cloudMeta,
        townName: cloudMeta.townName?.trim() || pickFallbackTownName(id),
        syncStatus: 'cloud_only',
        cloudUpdatedAt: cloudMeta.updatedAt,
        cloudDay: cloudMeta.day,
        cloudPopulation: cloudMeta.population,
        cloudTownName: cloudMeta.townName?.trim() || pickFallbackTownName(id),
      };
      continue;
    }

    const localMeta = localRec!.meta;
    const localTs = localMeta.updatedAt ?? 0;
    const cloudTs = cloudMeta?.updatedAt ?? 0;
    const cloudIsNewer = Boolean(cloudMeta && cloudTs > localTs + 1500);
    const hasConflict = Boolean(cloudMeta && Math.abs(cloudTs - localTs) > 1500);

    result[id] = {
      ...localMeta,
      townName: localMeta.townName?.trim() || pickFallbackTownName(id),
      cloudUpdatedAt: cloudMeta?.updatedAt,
      cloudDay: cloudMeta?.day,
      cloudPopulation: cloudMeta?.population,
      cloudTownName: cloudMeta?.townName?.trim() || (cloudMeta ? pickFallbackTownName(id) : undefined),
      hasConflict,
      cloudIsNewer,
    };
  }
  return result;
}

const CLOCK_SKEW_TOLERANCE_MS = 1500;

export function pickPreferredContinueMeta(
  metas: Record<string, MergedSlotMeta | null>
): MergedSlotMeta | null {
  let best: MergedSlotMeta | null = null;
  let bestTs = -1;
  let bestDay = -1;
  let bestPop = -1;
  for (const id of [AUTOSAVE_SLOT, ...MANUAL_SLOTS]) {
    const m = metas[id];
    if (!m) continue;
    const effectiveTs = Math.max(m.updatedAt ?? 0, m.cloudUpdatedAt ?? 0);
    const effectiveDay = m.cloudIsNewer ? (m.cloudDay ?? m.day ?? 0) : (m.day ?? 0);
    const effectivePop = m.cloudIsNewer ? (m.cloudPopulation ?? m.population ?? 0) : (m.population ?? 0);
    const isClearlyNewer = best === null || effectiveTs > bestTs + CLOCK_SKEW_TOLERANCE_MS;
    const isWithinSkewAndAhead =
      best !== null &&
      Math.abs(effectiveTs - bestTs) <= CLOCK_SKEW_TOLERANCE_MS &&
      (effectiveDay > bestDay ||
        (effectiveDay === bestDay && effectivePop > bestPop) ||
        (effectiveDay === bestDay && effectivePop === bestPop && effectiveTs > bestTs));
    if (isClearlyNewer || isWithinSkewAndAhead) {
      best = m;
      bestTs = effectiveTs;
      bestDay = effectiveDay;
      bestPop = effectivePop;
    }
  }
  return best;
}

export function exportStateJson(state: GameState): string {
  return JSON.stringify(packStateForSave(state));
}

export function importStateJson(jsonStr: string): GameState | null {
  try {
    const parsed: unknown = JSON.parse(jsonStr);
    if (!isPlainObject(parsed) || !Array.isArray(parsed.buildings)) {
      return null;
    }
    const tiles = unpackTiles(parsed);
    if (!tiles) return null;
    parsed.tiles = tiles;
    delete parsed.packedTiles;
    return sanitizeLoadedState(parsed as unknown as GameState);
  } catch {
    return null;
  }
}

function scrubNumericMap(map: Partial<Record<string, number>> | undefined): void {
  if (!map) return;
  for (const key of Object.keys(map)) {
    const val = map[key];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
      delete map[key];
    }
  }
}

/**
 * Ensures loaded state has clean schema version and valid interpolation coordinates.
 */
function sanitizeLoadedState(state: GameState): GameState {
  state.schemaVersion = CURRENT_SCHEMA_VERSION;
  state.townName =
    state.townName?.trim() ||
    pickFallbackTownName(`${state.mapSize ?? 48}_${state.day ?? 1}_${state.buildings?.length ?? 0}`);
  state.wildlife ??= [];
  state.season ??= 'spring';
  state.weather ??= 'clear';
  state.weatherRainStreak ??= 0;
  state.year ??= 1;
  state.resourceCaps ??= {};
  state.resourceManualCaps ??= { ...state.resourceCaps };
  state.dailyNetDelta ??= {};
  state.prevDaySnapshot ??= {};

  const legacyResources = state.resources as Partial<Record<string, number>> & { cloth?: number };
  state.resources.water = 0; // Water now lives at Wells/Fire Towers/workshops, not Warehouse
  if (legacyResources.clothes === undefined && typeof legacyResources.cloth === 'number') {
    state.resources.clothes = Number.isFinite(legacyResources.cloth)
      ? Math.max(0, legacyResources.cloth)
      : 0;
  }
  for (const resKey of RESOURCE_LIST) {
    if (resKey === 'water') continue;
    const rawVal = state.resources[resKey];
    state.resources[resKey] =
      typeof rawVal === 'number' && Number.isFinite(rawVal) ? Math.max(0, rawVal) : 0;
  }
  const rawGold = state.resources.gold;
  state.resources.gold =
    typeof rawGold === 'number' && Number.isFinite(rawGold) ? Math.max(0, rawGold) : 0;

  const isPre280Save = state.economy.lastDaySalaries === undefined;
  state.economy.civicBonus ??= 0;
  state.economy.toolWearAccum ??= 0;
  state.economy.basketWearAccum ??= 0;
  state.economy.cartWearAccum ??= 0;
  state.economy.inflationPct ??= 0;
  state.economy.sanitationPct ??= 100;
  state.economy.autoRecastThresholdPct ??= 0;
  state.economy.recastBatchCount ??= 1;
  state.economy.lastDaySalaries ??= 0;
  state.economy.unpaidSalaryDays ??= 0;
  state.economy.lastWinterUnheated ??= false;
  if (state.economy.taxRatePct === undefined) {
    const lvlMap: Record<string, number> = {
      very_low: 50,
      low: 75,
      normal: 100,
      high: 130,
      very_high: 160,
    };
    state.economy.taxRatePct = lvlMap[state.economy.taxLevel ?? 'normal'] ?? 100;
  }
  state.economy.totalTaxCollected ??= 0;
  state.economy.totalTradeGold ??= 0;
  state.trade ??= createDefaultTradeState(state.day ?? 1);
  state.trade.nextArrivalDay ??= (state.day ?? 1) + 1;
  if (!state.trade.activeMerchants) {
    state.trade.activeMerchants = state.trade.activeMerchant ? [state.trade.activeMerchant] : [];
  }
  state.trade.activeMerchant = state.trade.activeMerchants[0] ?? null;
  state.trade.activeExpeditions ??= [];
  state.trade.autoExpedition ??= {
    enabled: false,
    sellAbove: {},
    buyBelow: {},
    minReserveGold: 150,
  };
  state.trade.pendingDeliveries ??= [];
  state.trade.stagedTargets ??= {};
  state.trade.autoStageExcess ??= true;
  state.trade.rules ??= {};
  state.trade.requestedResources ??= [];
  state.trade.offers ??= [];
  state.trade.dailyUnitsUsed ??= 0;
  state.almanac ??= createDefaultAlmanacState(state.townies?.length ?? 6, state.townName);
  state.almanac.unlockedMilestones ??= ['hamlet'];
  state.almanac.unlockedAchievements ??= [];
  state.almanac.eventsLog ??= [];
  ensureCharterState(state);

  // Filter out any unknown building types from corrupted or retired-schema saves
  const validBuildings = state.buildings.filter((b) => b && typeof b.type === 'string' && b.type in BUILDINGS);
  const validBuildingIds = new Set(validBuildings.map((b) => b.id));
  state.buildings = validBuildings;

  for (const tile of state.tiles) {
    if (tile.buildingId && !validBuildingIds.has(tile.buildingId)) {
      tile.buildingId = null;
    }
    if (tile.roadTier === undefined) {
      tile.roadTier = tile.hasRoad ? 1 : 0;
    }
    if (tile.terrain === 'stone' && !tile.depositType) {
      tile.depositType = 'stone';
    }
    if (tile.terrain === 'clay' && !tile.depositType) {
      tile.depositType = 'clay';
    }
    if (tile.terrain === 'stone' || tile.terrain === 'clay') {
      tile.terrain = 'grass';
    }
    if (tile.depositType) {
      const defAmt = defaultDepositReserve(tile.depositType, tile.variant);
      const amt = Number.isFinite(tile.depositAmount) ? Math.max(0, tile.depositAmount as number) : defAmt;
      tile.depositAmount = amt;
      const maxAmt = Number.isFinite(tile.depositMax) ? (tile.depositMax as number) : defAmt;
      tile.depositMax = Math.max(amt, maxAmt);
    }
  }
  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    b.level ??= 1;
    b.targetWorkers ??= def.workersNeeded ?? 0;
    if (isPre280Save && b.type === 'town_hall' && b.targetWorkers === 0) {
      b.targetWorkers = BUILDINGS.town_hall.workersNeeded;
    }
    b.inputBuffer ??= {};
    b.outputBuffer ??= {};
    b.reservedIn ??= {};
    b.reservedOut ??= {};
    scrubNumericMap(b.inputBuffer);
    scrubNumericMap(b.outputBuffer);
    scrubNumericMap(b.reservedIn);
    scrubNumericMap(b.reservedOut);
    if (b.constructionDelivered) {
      scrubNumericMap(b.constructionDelivered);
    }
    if (def.recipes && !b.selectedRecipeId) {
      b.selectedRecipeId = def.recipes[0]?.id;
    }
    if (def.recipes && def.recipes.length > 1) {
      const fallbackId = b.selectedRecipeId ?? def.recipes[0].id;
      const validIds = new Set(def.recipes.map((r) => r.id));
      const target = Math.max(1, b.targetWorkers || def.workersNeeded || 1);
      if (!Array.isArray(b.slotRecipes) || b.slotRecipes.length === 0) {
        b.slotRecipes = Array.from({ length: target }, () => fallbackId);
      } else {
        b.slotRecipes = Array.from({ length: Math.max(target, b.slotRecipes.length) }, (_, idx) => {
          const rid = b.slotRecipes![idx];
          return rid && validIds.has(rid) ? rid : fallbackId;
        });
      }
    }
    if (b.isConstructed === undefined) {
      b.isConstructed = true;
      b.constructionProgress = 1;
    }
    const rawCond = b.condition;
    b.condition =
      typeof rawCond === 'number' && Number.isFinite(rawCond)
        ? Math.max(0, Math.min(100, rawCond))
        : 100;
    if (b.type === 'farm' || b.type === 'vineyard' || b.type === 'herb_garden') {
      b.soilFertility ??= 80;
      b.pestDaysLeft ??= 0;
    }
    b.isUpgrading ??= false;
    b.upgradeProgress ??= 0;
    b.upgradeDurationSec ??= 0;
    if ((!b.isConstructed || b.isUpgrading) && !b.constructionDelivered) {
      b.constructionDelivered = {};
    }
    b.isOnFire ??= false;
    b.fireProgress ??= 0;
    b.isDamaged ??= false;
    b.repairProgress ??= 0;
    if (def.wallHp) {
      b.wallMaxHp ??= def.wallHp;
      b.wallHp ??= def.wallHp;
    }
    if (b.type === 'barracks') {
      b.soldierTargets ??= { archer: 2, swordsman: 2, heavy_guard: 1 };
      b.trainingProgress ??= 0;
      b.assignedSoldierIds ??= [];
    } else if (b.type === 'watchtower' || b.type === 'border_outpost') {
      b.assignedSoldierIds ??= [];
    }
  }
  for (let i = 0; i < state.townies.length; i++) {
    const t = state.townies[i];
    t.prevX = t.x;
    t.prevY = t.y;
    t.energy ??= 55 + ((i * 19) % 45);
    t.roleType ??= i % 3 === 2 ? 'homemaker' : 'worker';
    t.leisureNeed ??= (i * 11) % 35;
    t.shiftSlot ??= i % 2 === 0 ? 0 : 1;
    t.isSick ??= false;
    t.sickDays ??= t.isSick ? 1 : 0;
    t.herbShieldDays ??= 0;
    t.tenureDays =
      typeof t.tenureDays === 'number' && Number.isFinite(t.tenureDays)
        ? Math.max(0, Math.floor(t.tenureDays))
        : 0;
  }
  for (const w of state.wildlife) {
    w.prevX = w.x;
    w.prevY = w.y;
  }
  state.festivalBuffDays ??= 0;
  if (state.almanac) {
    state.almanac.festivalsHosted ??= 0;
    state.almanac.tournamentsHeld ??= 0;
    state.almanac.raidsDefended ??= 0;
    state.almanac.pendingFestivalChoice = Boolean(state.almanac.pendingFestivalChoice);
    if (
      state.almanac.activeFestivalChoice &&
      (!isValidFestivalChoiceId(state.almanac.activeFestivalChoice.id) ||
        !Number.isFinite(state.almanac.activeFestivalChoice.daysLeft) ||
        state.almanac.activeFestivalChoice.daysLeft <= 0)
    ) {
      state.almanac.activeFestivalChoice = null;
    }
  }
  if (!state.defense) {
    // Legacy pre-v3.0.0 saves default to Peace Mode (no enemies)
    state.defense = createDefaultDefenseState(true, 0);
  }
  state.defense.tributeCount =
    typeof state.defense.tributeCount === 'number' && Number.isFinite(state.defense.tributeCount)
      ? Math.max(0, Math.floor(state.defense.tributeCount))
      : 0;
  state.defense.raidPlunderCount ??= 0;
  state.defense.raidEscapedWithLootCount ??= 0;
  state.defense.soldiers ??= [];
  state.defense.raiders ??= [];
  state.defense.recentReports ??= [];
  for (const s of state.defense.soldiers) {
    s.prevX = s.x;
    s.prevY = s.y;
  }
  for (const rd of state.defense.raiders) {
    rd.prevX = rd.x;
    rd.prevY = rd.y;
  }
  return state;
}
