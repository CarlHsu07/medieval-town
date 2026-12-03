import { DepositType, GameState, TerrainType, TileData } from '../core/types';
import { BUILDINGS, RESOURCE_LIST } from '../simulation/ResourceDef';
import { defaultDepositReserve } from '../world/WorldMap';
import {
  CURRENT_SCHEMA_VERSION,
  createDefaultAlmanacState,
  createDefaultTradeState,
} from '../simulation/GameState';

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  townName?: string;
  savedAt: string;
  day: number;
  population: number;
  gold: number;
  happiness: number;
}

interface PackedTilesV3 {
  t: string; // terrain + deposit single char per tile
  v: string; // variant 0..3
  r: string; // roadTier 0..2
  h: [number, number][]; // sparse [tileIdx, treeHealth] where forest & treeHealth < 100
  d?: [number, number, number][]; // sparse [tileIdx, depositAmount, depositMax] for finite mineral deposits
}

export interface SavePayload {
  meta: SaveSlotMeta;
  state: GameState;
}

const STORAGE_PREFIX = 'townsmen_mvp_save_';
export const MANUAL_SLOTS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'];
export const AUTOSAVE_SLOT = 'autosave';

function storageKey(slotId: string): string {
  return `${STORAGE_PREFIX}${slotId}`;
}

function encodeTileChar(t: TileData): string {
  if (t.terrain === 'water') return 'w';
  if (t.terrain === 'forest') return 'f';
  if (t.terrain === 'clay' || t.depositType === 'clay') return 'c';
  if (t.terrain === 'stone') {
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
  const dSparse: [number, number, number][] = [];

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
      const amt = Math.max(0, Math.round(tile.depositAmount ?? defAmt));
      const maxAmt = Math.max(amt, Math.round(tile.depositMax ?? defAmt));
      dSparse.push([i, amt, maxAmt]);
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

function unpackTiles(rawState: any): TileData[] | null {
  if (Array.isArray(rawState.tiles)) {
    return rawState.tiles as TileData[];
  }
  const packed = rawState.packedTiles as PackedTilesV3 | undefined;
  const size = Number(rawState.mapSize);
  if (!packed || typeof packed.t !== 'string' || !size) return null;
  if (packed.t.length !== size * size) return null;

  const healthMap = new Map<number, number>();
  if (Array.isArray(packed.h)) {
    for (const pair of packed.h) {
      if (Array.isArray(pair) && pair.length === 2) {
        healthMap.set(Number(pair[0]), Number(pair[1]));
      }
    }
  }

  const depositMap = new Map<number, [number, number]>();
  if (Array.isArray(packed.d)) {
    for (const entry of packed.d) {
      if (Array.isArray(entry) && entry.length >= 2) {
        const idx = Number(entry[0]);
        const amt = Math.max(0, Number(entry[1]));
        const maxAmt = Math.max(amt, Number(entry[2] ?? amt));
        depositMap.set(idx, [amt, maxAmt]);
      }
    }
  }

  const tiles: TileData[] = new Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const { terrain, depositType } = decodeTileChar(packed.t[i]);
    const roadTier = (Number(packed.r?.[i] ?? 0) as 0 | 1 | 2) || 0;
    const variant = Number(packed.v?.[i] ?? 0);
    const depPair = depositType ? depositMap.get(i) : undefined;
    const defaultDep = depositType ? defaultDepositReserve(depositType, variant) : undefined;
    tiles[i] = {
      x,
      y,
      terrain,
      depositType,
      depositAmount: depPair ? depPair[0] : defaultDep,
      depositMax: depPair ? depPair[1] : defaultDep,
      variant,
      treeHealth: terrain === 'forest' ? (healthMap.get(i) ?? 100) : 0,
      buildingId: null,
      hasRoad: roadTier > 0,
      roadTier,
    };
  }

  // Re-link building footprints deterministically
  if (Array.isArray(rawState.buildings)) {
    for (const b of rawState.buildings) {
      for (let dy = 0; dy < (b.height ?? 1); dy++) {
        for (let dx = 0; dx < (b.width ?? 1); dx++) {
          const tx = (b.x ?? 0) + dx;
          const ty = (b.y ?? 0) + dy;
          if (tx >= 0 && ty >= 0 && tx < size && ty < size) {
            tiles[ty * size + tx].buildingId = b.id;
          }
        }
      }
    }
  }

  return tiles;
}

export function saveToSlot(slotId: string, label: string, state: GameState): boolean {
  try {
    const payload = {
      meta: {
        slotId,
        label,
        townName: state.townName?.trim() || '橡木谷鎮',
        savedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
        day: state.day,
        population: state.townies.length,
        gold: Math.floor(state.resources.gold),
        happiness: Math.round(state.economy.happiness),
      },
      state: packStateForSave(state),
    };
    localStorage.setItem(storageKey(slotId), JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error('Failed to save slot:', err);
    return false;
  }
}

export function loadFromSlot(slotId: string): GameState | null {
  try {
    const raw = localStorage.getItem(storageKey(slotId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { meta?: SaveSlotMeta; state?: any };
    if (!parsed?.state) return null;
    const tiles = unpackTiles(parsed.state);
    if (!tiles) return null;
    parsed.state.tiles = tiles;
    delete parsed.state.packedTiles;
    return sanitizeLoadedState(parsed.state as GameState);
  } catch (err) {
    console.error('Failed to load slot:', err);
    return null;
  }
}

export function deleteSlot(slotId: string): void {
  localStorage.removeItem(storageKey(slotId));
}

export function clearAllSaves(): void {
  for (const id of [AUTOSAVE_SLOT, ...MANUAL_SLOTS]) {
    localStorage.removeItem(storageKey(id));
  }
}

export function hasRawSlot(slotId: string): boolean {
  try {
    return localStorage.getItem(storageKey(slotId)) !== null;
  } catch {
    return false;
  }
}

export function listAllSlotMeta(): Record<string, SaveSlotMeta | null> {
  const result: Record<string, SaveSlotMeta | null> = {};
  for (const id of [AUTOSAVE_SLOT, ...MANUAL_SLOTS]) {
    try {
      const raw = localStorage.getItem(storageKey(id));
      if (!raw) {
        result[id] = null;
      } else {
        const parsed = JSON.parse(raw) as { meta?: SaveSlotMeta; state?: any };
        if (
          !parsed?.state ||
          (!Array.isArray(parsed.state.tiles) && !parsed.state.packedTiles)
        ) {
          result[id] = null;
        } else {
          result[id] = parsed.meta
            ? {
                ...parsed.meta,
                townName: parsed.meta.townName?.trim() || parsed.state?.townName?.trim() || '橡木谷鎮',
              }
            : null;
        }
      }
    } catch {
      result[id] = null;
    }
  }
  return result;
}

export function exportStateJson(state: GameState): string {
  return JSON.stringify(packStateForSave(state));
}

export function importStateJson(jsonStr: string): GameState | null {
  try {
    const parsed = JSON.parse(jsonStr) as any;
    if (!parsed || !Array.isArray(parsed.buildings)) {
      return null;
    }
    const tiles = unpackTiles(parsed);
    if (!tiles) return null;
    parsed.tiles = tiles;
    delete parsed.packedTiles;
    return sanitizeLoadedState(parsed as GameState);
  } catch {
    return null;
  }
}

/**
 * Ensures loaded state has clean schema version and valid interpolation coordinates.
 */
function sanitizeLoadedState(state: GameState): GameState {
  state.schemaVersion = CURRENT_SCHEMA_VERSION;
  state.townName = state.townName?.trim() || '橡木谷鎮';
  state.wildlife ??= [];
  state.season ??= 'spring';
  state.year ??= 1;
  state.resourceCaps ??= {};
  state.resourceManualCaps ??= { ...state.resourceCaps };
  state.dailyNetDelta ??= {};
  state.prevDaySnapshot ??= {};

  const r = state.resources as any;
  r.water = 0; // Water now lives at Wells/Fire Towers/workshops, not Warehouse
  r.clothes ??= r.cloth ?? 0;
  for (const resKey of RESOURCE_LIST) {
    if (resKey === 'water') continue;
    r[resKey] ??= 0;
  }

  state.economy.civicBonus ??= 0;
  state.economy.toolWearAccum ??= 0;
  state.economy.totalTaxCollected ??= 0;
  state.economy.totalTradeGold ??= 0;
  state.trade ??= createDefaultTradeState(state.day ?? 1);
  state.trade.nextArrivalDay ??= (state.day ?? 1) + 1;
  if (!state.trade.activeMerchants) {
    state.trade.activeMerchants = state.trade.activeMerchant ? [state.trade.activeMerchant] : [];
  }
  state.trade.activeMerchant = state.trade.activeMerchants[0] ?? null;
  state.trade.pendingDeliveries ??= [];
  state.trade.stagedTargets ??= {};
  state.trade.autoStageExcess ??= true;
  state.trade.rules ??= {};
  state.trade.offers ??= [];
  state.trade.dailyUnitsUsed ??= 0;
  for (const r of RESOURCE_LIST) {
    state.resources[r] ??= 0;
  }
  state.almanac ??= createDefaultAlmanacState(state.townies?.length ?? 6);
  state.almanac.unlockedMilestones ??= ['hamlet'];
  state.almanac.unlockedAchievements ??= [];
  state.almanac.eventsLog ??= [];

  for (const tile of state.tiles) {
    if (tile.roadTier === undefined) {
      tile.roadTier = tile.hasRoad ? 1 : 0;
    }
    if (tile.terrain === 'stone' && !tile.depositType) {
      tile.depositType = 'stone';
    }
    if (tile.terrain === 'clay' && !tile.depositType) {
      tile.depositType = 'clay';
    }
    if (tile.depositType) {
      const defAmt = defaultDepositReserve(tile.depositType, tile.variant);
      tile.depositAmount ??= defAmt;
      tile.depositMax ??= Math.max(tile.depositAmount, defAmt);
    }
  }
  for (const b of state.buildings) {
    b.level ??= 1;
    b.targetWorkers ??= BUILDINGS[b.type]?.workersNeeded ?? 0;
    const def = BUILDINGS[b.type];
    if (def?.recipes && !b.selectedRecipeId) {
      b.selectedRecipeId = def.recipes[0]?.id;
    }
    if (def?.recipes && def.recipes.length > 1) {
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
    b.condition ??= 100;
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
  }
  for (let i = 0; i < state.townies.length; i++) {
    const t = state.townies[i];
    t.prevX = t.x;
    t.prevY = t.y;
    t.energy ??= 55 + ((i * 19) % 45);
    t.roleType ??= i % 3 === 2 ? 'homemaker' : 'worker';
    t.leisureNeed ??= (i * 11) % 35;
    t.isSick ??= false;
    t.sickDays ??= t.isSick ? 1 : 0;
    t.herbShieldDays ??= 0;
  }
  for (const w of state.wildlife) {
    w.prevX = w.x;
    w.prevY = w.y;
  }
  state.festivalBuffDays ??= 0;
  if (state.almanac) {
    state.almanac.festivalsHosted ??= 0;
    state.almanac.tournamentsHeld ??= 0;
  }
  return state;
}
