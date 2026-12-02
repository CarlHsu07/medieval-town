import { GameState } from '../core/types';
import { BUILDINGS } from '../simulation/ResourceDef';
import { CURRENT_SCHEMA_VERSION } from '../simulation/GameState';

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  savedAt: string;
  day: number;
  population: number;
  gold: number;
  happiness: number;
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

export function saveToSlot(slotId: string, label: string, state: GameState): boolean {
  try {
    const payload: SavePayload = {
      meta: {
        slotId,
        label,
        savedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
        day: state.day,
        population: state.townies.length,
        gold: Math.floor(state.resources.gold),
        happiness: Math.round(state.economy.happiness),
      },
      state,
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
    const parsed = JSON.parse(raw) as SavePayload;
    if (!parsed?.state || !Array.isArray(parsed.state.tiles)) return null;
    return sanitizeLoadedState(parsed.state);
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
        const parsed = JSON.parse(raw) as SavePayload;
        if (!parsed?.state || !Array.isArray(parsed.state.tiles)) {
          result[id] = null;
        } else {
          result[id] = parsed.meta ?? null;
        }
      }
    } catch {
      result[id] = null;
    }
  }
  return result;
}

export function exportStateJson(state: GameState): string {
  return JSON.stringify(state);
}

export function importStateJson(jsonStr: string): GameState | null {
  try {
    const parsed = JSON.parse(jsonStr) as GameState;
    if (!parsed || !Array.isArray(parsed.tiles) || !Array.isArray(parsed.buildings)) {
      return null;
    }
    return sanitizeLoadedState(parsed);
  } catch {
    return null;
  }
}

/**
 * Ensures loaded state has clean schema version and valid interpolation coordinates.
 */
function sanitizeLoadedState(state: GameState): GameState {
  state.schemaVersion = CURRENT_SCHEMA_VERSION;
  state.wildlife ??= [];
  state.season ??= 'spring';
  state.year ??= 1;
  state.resourceCaps ??= {};
  state.dailyNetDelta ??= {};
  state.prevDaySnapshot ??= {};
  const r = state.resources as any;
  r.water = 0; // Water now lives at Wells/Fire Towers/workshops, not Warehouse
  r.stone ??= 0;
  r.charcoal ??= 0;
  r.iron_ore ??= 0;
  r.tools ??= 0;
  r.flour ??= 0;
  r.fish ??= 0;
  r.raw_meat ??= 0;
  r.cured_meat ??= 0;
  r.ale ??= 0;
  r.wool ??= 0;
  r.fabric ??= 0;
  r.clothes ??= r.cloth ?? 0;
  r.hide ??= 0;
  r.leather ??= 0;
  r.boots ??= 0;
  state.economy.civicBonus ??= 0;
  for (const tile of state.tiles) {
    if (tile.roadTier === undefined) {
      tile.roadTier = tile.hasRoad ? 1 : 0;
    }
  }
  for (const b of state.buildings) {
    b.level ??= 1;
    b.targetWorkers ??= BUILDINGS[b.type]?.workersNeeded ?? 0;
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
  }
  for (const w of state.wildlife) {
    w.prevX = w.x;
    w.prevY = w.y;
  }
  return state;
}
