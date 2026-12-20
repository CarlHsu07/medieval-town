import {
  BuildingInstance,
  BuildingRecipe,
  BuildingType,
  GameState,
  NamedBuildingRecipe,
  ResourceCost,
  ResourceType,
  StoragePoolType,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS, getResourceStoragePool, RESOURCES } from '../ResourceDef';

export const ALL_RESOURCE_KEYS = Object.keys(RESOURCES) as ResourceType[];

export function isWallLineBuildingType(type: BuildingType): boolean {
  return type === 'palisade' || type === 'stone_wall';
}

export function getActiveRecipe(
  b: BuildingInstance
): (BuildingRecipe | NamedBuildingRecipe) | undefined {
  const def = BUILDINGS[b.type];
  if (def.recipes && def.recipes.length > 0) {
    return def.recipes.find((r) => r.id === b.selectedRecipeId) ?? def.recipes[0];
  }
  return def.recipe;
}

export function getRecipeForSlot(
  b: BuildingInstance,
  slotIdx: number
): (BuildingRecipe | NamedBuildingRecipe) | undefined {
  const def = BUILDINGS[b.type];
  if (def.recipes && def.recipes.length > 0) {
    const slotId = b.slotRecipes?.[slotIdx];
    if (slotId) {
      const found = def.recipes.find((r) => r.id === slotId);
      if (found) return found;
    }
    return getActiveRecipe(b);
  }
  return def.recipe;
}

export function getActiveSlotRecipes(
  b: BuildingInstance
): Array<BuildingRecipe | NamedBuildingRecipe> {
  const def = BUILDINGS[b.type];
  if (!def.recipes || def.recipes.length === 0) {
    return def.recipe ? [def.recipe] : [];
  }
  const slotCount = Math.max(1, b.targetWorkers ?? def.workersNeeded ?? 1);
  const seen = new Set<string>();
  const out: Array<BuildingRecipe | NamedBuildingRecipe> = [];
  for (let i = 0; i < slotCount; i++) {
    const rec = getRecipeForSlot(b, i);
    if (!rec) continue;
    const key = 'id' in rec ? rec.id : '__single__';
    if (!seen.has(key)) {
      seen.add(key);
      out.push(rec);
    }
  }
  return out;
}

export function syncSlotRecipesLength(b: BuildingInstance): void {
  const def = BUILDINGS[b.type];
  if (!def.recipes || def.recipes.length <= 1) return;
  const target = Math.max(1, b.targetWorkers ?? def.workersNeeded ?? 1);
  const fallbackId = b.selectedRecipeId ?? def.recipes[0].id;
  if (!Array.isArray(b.slotRecipes)) {
    b.slotRecipes = Array.from({ length: target }, () => fallbackId);
    return;
  }
  while (b.slotRecipes.length < target) {
    b.slotRecipes.push(fallbackId);
  }
}

export interface AggregatedBuildingInputs {
  primary: Array<{ resource: ResourceType; amount: number }>;
  altPairs: Array<{ primary: ResourceType; alt: ResourceType; amount: number }>;
  allTracked: ResourceType[];
}

export function getBuildingRequiredInputs(b: BuildingInstance): AggregatedBuildingInputs {
  const active = getActiveSlotRecipes(b);
  const primaryMap = new Map<ResourceType, number>();
  const altPairs: Array<{ primary: ResourceType; alt: ResourceType; amount: number }> = [];
  const allSet = new Set<ResourceType>();

  for (const rec of active) {
    const ings = rec.inputs && rec.inputs.length > 0 ? rec.inputs : rec.input ? [rec.input] : [];
    for (const ing of ings) {
      primaryMap.set(ing.resource, Math.max(primaryMap.get(ing.resource) ?? 0, ing.amount));
      allSet.add(ing.resource);
    }
    if (rec.altInput) {
      const primRes = ings[0]?.resource;
      if (primRes) {
        altPairs.push({
          primary: primRes,
          alt: rec.altInput.resource,
          amount: rec.altInput.amount,
        });
      }
      allSet.add(rec.altInput.resource);
    }
  }

  return {
    primary: Array.from(primaryMap.entries()).map(([resource, amount]) => ({ resource, amount })),
    altPairs,
    allTracked: Array.from(allSet),
  };
}

export function purgeUnusedInputsOnRecipeChange(state: GameState, b: BuildingInstance): void {
  const stillNeeded = new Set(getBuildingRequiredInputs(b).allTracked);
  for (const [k, amt] of Object.entries(b.inputBuffer)) {
    const r = k as ResourceType;
    if (!stillNeeded.has(r) && amt && amt > 0 && !RESOURCES[r].nonWarehouse) {
      state.resources[r] += amt;
      delete b.inputBuffer[r];
    }
  }
}

export function setBuildingRecipe(
  state: GameState,
  bus: EventBus,
  buildingId: string,
  recipeId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return false;
  const def = BUILDINGS[b.type];
  if (!def.recipes || !def.recipes.some((r) => r.id === recipeId)) return false;

  const target = Math.max(1, b.targetWorkers ?? def.workersNeeded ?? 1);
  const alreadyAllMatch =
    b.selectedRecipeId === recipeId &&
    (!b.slotRecipes ||
      (b.slotRecipes.length >= target &&
        b.slotRecipes.slice(0, target).every((id) => id === recipeId)));
  if (alreadyAllMatch) return true;

  // Sync primary & all active slots to this recipe for backward-compatible whole-building switching
  b.selectedRecipeId = recipeId;
  if (def.recipes.length > 1) {
    b.slotRecipes = Array.from({ length: Math.max(target, b.slotRecipes?.length ?? 0) }, () => recipeId);
  }
  purgeUnusedInputsOnRecipeChange(state, b);
  b.productionProgress = 0;
  b.isWorking = false;
  const nextRecipe = def.recipes.find((r) => r.id === recipeId)!;
  b.statusText = `已切換：${nextRecipe.label}`;
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function setBuildingSlotRecipe(
  state: GameState,
  bus: EventBus,
  buildingId: string,
  slotIdx: number,
  recipeId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || slotIdx < 0) return false;
  const def = BUILDINGS[b.type];
  if (!def.recipes || !def.recipes.some((r) => r.id === recipeId)) return false;

  syncSlotRecipesLength(b);
  if (!b.slotRecipes) b.slotRecipes = [];
  while (b.slotRecipes.length <= slotIdx) {
    b.slotRecipes.push(b.selectedRecipeId ?? def.recipes[0].id);
  }
  if (b.slotRecipes[slotIdx] === recipeId) return true;

  b.slotRecipes[slotIdx] = recipeId;
  if (slotIdx === 0) {
    b.selectedRecipeId = recipeId;
  }
  purgeUnusedInputsOnRecipeChange(state, b);
  if (slotIdx === 0) {
    b.productionProgress = 0;
  }
  const nextRecipe = def.recipes.find((r) => r.id === recipeId)!;
  b.statusText = `崗位 ${slotIdx + 1}：${nextRecipe.label}`;
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export interface StoragePoolBreakdown {
  general: { used: number; cap: number };
  grain: { used: number; cap: number };
  cellar: { used: number; cap: number };
  metal: { used: number; cap: number };
  totalUsed: number;
  totalCap: number;
}

export function getStoragePoolBreakdown(state: GameState): StoragePoolBreakdown {
  const caps: Record<StoragePoolType, number> = {
    general: 0,
    grain: 0,
    cellar: 0,
    metal: 0,
  };
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    const def = BUILDINGS[b.type];
    const base = def.storageCapacity ?? 0;
    if (base <= 0) continue;
    const pool = def.storagePool ?? 'general';
    const step =
      b.type === 'warehouse'
        ? 160
        : b.type === 'granary'
          ? 180
          : b.type === 'cellar'
            ? 130
            : b.type === 'treasury_vault'
              ? 140
              : 80;
    caps[pool] += base + Math.max(0, (b.level ?? 1) - 1) * step;
  }
  caps.general = Math.max(320, caps.general);

  const rawUsed: Record<StoragePoolType, number> = {
    general: 0,
    grain: 0,
    cellar: 0,
    metal: 0,
  };
  for (const r of ALL_RESOURCE_KEYS) {
    if (RESOURCES[r].nonWarehouse) continue;
    const pool = getResourceStoragePool(r);
    rawUsed[pool] += state.resources[r] ?? 0;
  }

  const grainOverflow = Math.max(0, rawUsed.grain - caps.grain);
  const cellarOverflow = Math.max(0, rawUsed.cellar - caps.cellar);
  const metalOverflow = Math.max(0, rawUsed.metal - caps.metal);
  const generalEffective = rawUsed.general + grainOverflow + cellarOverflow + metalOverflow;
  const totalUsed = rawUsed.general + rawUsed.grain + rawUsed.cellar + rawUsed.metal;
  const totalCap = caps.general + caps.grain + caps.cellar + caps.metal;

  return {
    general: { used: generalEffective, cap: caps.general },
    grain: { used: Math.min(rawUsed.grain, caps.grain), cap: caps.grain },
    cellar: { used: Math.min(rawUsed.cellar, caps.cellar), cap: caps.cellar },
    metal: { used: Math.min(rawUsed.metal, caps.metal), cap: caps.metal },
    totalUsed,
    totalCap,
  };
}

export function getWarehouseCapacity(state: GameState): number {
  return getStoragePoolBreakdown(state).totalCap;
}

export function getTotalStoredResources(state: GameState): number {
  let total = 0;
  for (const r of ALL_RESOURCE_KEYS) {
    if (RESOURCES[r].nonWarehouse) continue;
    total += state.resources[r] ?? 0;
  }
  return total;
}

export function getPerResourceCap(state: GameState): number {
  return Math.max(80, Math.floor(getWarehouseCapacity(state) * 0.35));
}

export function canStoreResource(state: GameState, res: ResourceType): boolean {
  if (RESOURCES[res].nonWarehouse) return true;
  const effectiveCap = Math.min(
    getPerResourceCap(state),
    state.resourceCaps?.[res] ?? Infinity
  );
  if ((state.resources[res] ?? 0) >= effectiveCap) return false;

  const breakdown = getStoragePoolBreakdown(state);
  const pool = getResourceStoragePool(res);
  if (pool !== 'general' && breakdown[pool].cap > 0 && breakdown[pool].used < breakdown[pool].cap) {
    return true;
  }
  return breakdown.general.used < breakdown.general.cap;
}

export interface StoragePoolFitResult {
  ok: boolean;
  overflowRes?: ResourceType;
  generalFreeAfter: number;
  poolFreeAfter: Record<StoragePoolType, number>;
}

/**
 * Validates whether a simultaneous batch of incoming (buy) and outgoing (sell)
 * resources fits into specialized storage pools plus general warehouse overflow.
 * Specialized goods (grain/cellar/metal) may overflow into general; general goods cannot use specialized pools.
 */
export function canBatchFitStoragePools(
  state: GameState,
  buyMap: Partial<Record<ResourceType, number>> = {},
  sellMap: Partial<Record<ResourceType, number>> = {}
): StoragePoolFitResult {
  const breakdown = getStoragePoolBreakdown(state);
  const rawUsed: Record<StoragePoolType, number> = {
    general: 0,
    grain: 0,
    cellar: 0,
    metal: 0,
  };
  for (const r of ALL_RESOURCE_KEYS) {
    if (RESOURCES[r].nonWarehouse) continue;
    const pool = getResourceStoragePool(r);
    const cur = state.resources[r] ?? 0;
    const sold = Math.max(0, Math.floor(sellMap[r] ?? 0));
    const bought = Math.max(0, Math.floor(buyMap[r] ?? 0));
    rawUsed[pool] += Math.max(0, cur - sold) + bought;
  }

  const caps: Record<StoragePoolType, number> = {
    general: breakdown.general.cap,
    grain: breakdown.grain.cap,
    cellar: breakdown.cellar.cap,
    metal: breakdown.metal.cap,
  };
  const grainOverflow = Math.max(0, rawUsed.grain - caps.grain);
  const cellarOverflow = Math.max(0, rawUsed.cellar - caps.cellar);
  const metalOverflow = Math.max(0, rawUsed.metal - caps.metal);
  const generalEffective = rawUsed.general + grainOverflow + cellarOverflow + metalOverflow;

  const generalFreeAfter = caps.general - generalEffective;
  const poolFreeAfter: Record<StoragePoolType, number> = {
    general: generalFreeAfter,
    grain: Math.max(0, caps.grain - rawUsed.grain),
    cellar: Math.max(0, caps.cellar - rawUsed.cellar),
    metal: Math.max(0, caps.metal - rawUsed.metal),
  };

  if (generalEffective <= caps.general) {
    return { ok: true, generalFreeAfter, poolFreeAfter };
  }

  let overflowRes: ResourceType | undefined;
  for (const [k, rawQty] of Object.entries(buyMap)) {
    const qty = Math.floor(rawQty ?? 0);
    if (qty <= 0) continue;
    const r = k as ResourceType;
    if (RESOURCES[r].nonWarehouse) continue;
    overflowRes = r;
    if (getResourceStoragePool(r) === 'general') break;
  }

  return { ok: false, overflowRes, generalFreeAfter, poolFreeAfter };
}

export const INITIAL_GOLD_CAPACITY = 1000;

export function getGoldCapacity(state: GameState): number {
  let cap = INITIAL_GOLD_CAPACITY;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    const lvl = b.level ?? 1;
    if (b.type === 'town_hall') {
      cap += 2000 * Math.pow(2, Math.max(0, lvl - 1));
    } else if (b.type === 'treasury_vault') {
      cap += 6000 * Math.pow(2, Math.max(0, lvl - 1));
    }
  }
  return cap;
}

export function addGoldCapped(
  state: GameState,
  bus: EventBus | undefined,
  amount: number
): { added: number; overflow: number } {
  if (amount <= 0) {
    state.resources.gold = Math.max(0, state.resources.gold + amount);
    return { added: amount, overflow: 0 };
  }
  const cap = getGoldCapacity(state);
  const space = Math.max(0, cap - state.resources.gold);
  const added = Math.min(amount, space);
  const overflow = amount - added;
  state.resources.gold += added;
  if (overflow > 0) {
    state.economy.inflationPct = Math.min(60, (state.economy.inflationPct ?? 0) + Math.min(2, overflow * 0.02));
    if (bus && state.tick % 20 === 0) {
      bus.emit('log:message', {
        message: `🏦 金幣已達庫容上限 (${cap}💰)！多餘的 ${Math.round(overflow)} 金幣溢流無法入庫，請興建「皇家金庫」或透過「度支財政署」重鑄金條！`,
        category: 'alert',
      });
    }
  }
  return { added, overflow };
}

export function treatCropPest(
  state: GameState,
  bus: EventBus,
  buildingId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || (b.pestDaysLeft ?? 0) <= 0) return false;
  if ((state.resources.herbs ?? 0) < 1) {
    bus.emit('log:message', {
      message: '🌿 藥草庫存不足（需要 1 藥草方可替農田驅蟲）',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }
  state.resources.herbs -= 1;
  b.pestDaysLeft = 0;
  if (b.statusText.includes('蟲害')) {
    b.statusText = '🌿 已完成藥草驅蟲';
  }
  bus.emit('floating:spawn', {
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
    text: '🌿 驅蟲成功!',
    color: '#86efac',
  });
  bus.emit('log:message', {
    message: `🌿 已使用 1 份藥草為「${BUILDINGS[b.type].name}」徹底清除病蟲害！`,
    category: 'production',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function discardResource(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  amount: number
): number {
  const cur = state.resources[res] ?? 0;
  const drop = Math.min(cur, Math.max(0, Math.floor(amount)));
  if (drop <= 0) return 0;
  state.resources[res] = cur - drop;
  bus.emit('log:message', {
    message: `🗑️ 已從倉庫丟棄 ${drop} 份「${RESOURCES[res].name}」以釋出空間`,
    category: 'info',
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return drop;
}

export function canAfford(state: GameState, cost: ResourceCost): boolean {
  for (const [key, val] of Object.entries(cost)) {
    if (!val) continue;
    if (key === 'gold') {
      if (state.resources.gold < val) return false;
    } else if ((state.resources[key as ResourceType] ?? 0) < val) {
      return false;
    }
  }
  return true;
}

export function spendCost(state: GameState, cost: ResourceCost): void {
  for (const [key, val] of Object.entries(cost)) {
    if (!val) continue;
    if (key === 'gold') state.resources.gold -= val;
    else state.resources[key as ResourceType] -= val;
  }
}

export function refundHalfCost(state: GameState, cost: ResourceCost): void {
  for (const [key, val] of Object.entries(cost)) {
    if (!val) continue;
    const refund = Math.floor(val * 0.5);
    if (key === 'gold') state.resources.gold += refund;
    else state.resources[key as ResourceType] += refund;
  }
}

