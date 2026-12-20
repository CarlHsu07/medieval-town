import {
  BuildingInstance,
  BuildingRecipe,
  BuildingType,
  DepositType,
  GameState,
  isHousingBuildingType,
  isWallBuildingType,
  NamedBuildingRecipe,
  ResourceCost,
  ResourceType,
  StoragePoolType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { getSeasonModifiers } from './SeasonSystem';
import { BUILDINGS, getResourceStoragePool, RESOURCES } from './ResourceDef';
import { createBuildingInstance, spawnTownie } from './GameState';
import {
  getTile,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
  isNearDeposit,
  tickWildlife,
} from '../world/WorldMap';
import { getRoadTileCost } from '../world/Pathfinder';

const ALL_RESOURCE_KEYS = Object.keys(RESOURCES) as ResourceType[];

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

function purgeUnusedInputsOnRecipeChange(state: GameState, b: BuildingInstance): void {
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

export interface PlacementCheck {
  ok: boolean;
  reason?: string;
}

export function isRoadBuildingType(type: BuildingType): boolean {
  return type === 'road' || type === 'cobble_road';
}

export function getRequiredSiteMaterials(
  b: BuildingInstance
): Array<{ resource: ResourceType; required: number; delivered: number }> {
  const cost = b.constructionCost;
  if (!cost) return [];
  const res: Array<{ resource: ResourceType; required: number; delivered: number }> = [];
  for (const [k, v] of Object.entries(cost)) {
    if (!v || k === 'gold') continue;
    const rKey = k as ResourceType;
    res.push({
      resource: rKey,
      required: v,
      delivered: b.constructionDelivered?.[rKey] ?? 0,
    });
  }
  return res;
}

export function hasAllSiteMaterials(b: BuildingInstance): boolean {
  const reqs = getRequiredSiteMaterials(b);
  return reqs.every((r) => r.delivered >= r.required);
}

export function getMissingSiteMaterialHint(b: BuildingInstance): string {
  const reqs = getRequiredSiteMaterials(b);
  const missing = reqs
    .filter((r) => r.delivered < r.required)
    .map((r) => `${RESOURCES[r.resource].name} ${r.delivered}/${r.required}`);
  return missing.join(' · ');
}

function depositPromptReason(deposits: DepositType | DepositType[]): string {
  const arr = Array.isArray(deposits) ? deposits : [deposits];
  if (arr.includes('clay')) return '須建於河岸陶土礦床附近';
  if (arr.length === 1 && arr[0] === 'iron') return '須建於鐵礦脈附近';
  if (arr.length === 1 && arr[0] === 'gold') return '須建於金礦脈附近';
  return '須建於岩石礦脈附近';
}

export function checkPlacement(
  state: GameState,
  type: BuildingType,
  gx: number,
  gy: number
): PlacementCheck {
  const def = BUILDINGS[type];

  if (isRoadBuildingType(type)) {
    const targetTier: 1 | 2 = type === 'cobble_road' ? 2 : 1;
    if (!isInBounds(gx, gy, state.mapSize)) return { ok: false, reason: '超出地圖範圍' };
    const tile = getTile(state, gx, gy);
    if (!tile) return { ok: false, reason: '無效地塊' };
    if (tile.buildingId !== null) return { ok: false, reason: '已有建築物' };
    if (getTileRoadTier(tile) >= targetTier) return { ok: false, reason: '已有同級或更高級道路' };
    const cost = getRoadTileCost(tile.terrain === 'water', targetTier);
    if (
      state.resources.gold < cost.gold ||
      state.resources.log < cost.log ||
      state.resources.stone < cost.stone
    ) {
      return { ok: false, reason: tile.terrain === 'water' ? '造橋資源不足' : '資源不足' };
    }
    return { ok: true };
  }

  if (isWallLineBuildingType(type)) {
    if (!isInBounds(gx, gy, state.mapSize)) return { ok: false, reason: '超出地圖範圍' };
    const tile = getTile(state, gx, gy);
    if (!tile) return { ok: false, reason: '無效地塊' };
    if (tile.terrain === 'water') return { ok: false, reason: '無法在水上建牆' };
    if (getTileRoadTier(tile) > 0) return { ok: false, reason: '道路格請改建「⛩️ 城門」' };
    if (tile.buildingId !== null) {
      const existing = state.buildings.find((b) => b.id === tile.buildingId);
      if (type === 'stone_wall' && existing?.type === 'palisade') {
        if (!canAfford(state, def.cost)) return { ok: false, reason: '升級石城牆資源不足' };
        return { ok: true };
      }
      return { ok: false, reason: '地塊已被佔用' };
    }
    if (!canAfford(state, def.cost)) return { ok: false, reason: '建牆資源或金幣不足' };
    return { ok: true };
  }

  // Non-road blueprints only verify gold upfront; physical materials are hauled to site after placement
  if (def.cost.gold && state.resources.gold < def.cost.gold) {
    return { ok: false, reason: '金幣不足' };
  }

  for (let dy = 0; dy < def.height; dy++) {
    for (let dx = 0; dx < def.width; dx++) {
      const tx = gx + dx;
      const ty = gy + dy;
      if (!isInBounds(tx, ty, state.mapSize)) {
        return { ok: false, reason: '超出地圖範圍' };
      }
      const tile = getTile(state, tx, ty);
      if (!tile) return { ok: false, reason: '無效地塊' };
      if (tile.terrain === 'water') return { ok: false, reason: '無法在水上建造' };
      if (type === 'gatehouse') {
        if (tile.buildingId !== null) {
          const existing = state.buildings.find((b) => b.id === tile.buildingId);
          if (!existing || (existing.type !== 'palisade' && existing.type !== 'stone_wall')) {
            return { ok: false, reason: '城門僅可取代城牆或建於道路/空地' };
          }
        }
        continue;
      }
      if (tile.buildingId !== null) return { ok: false, reason: '地塊已被佔用' };
      if (getTileRoadTier(tile) > 0) return { ok: false, reason: '請先拆除道路或避開道路' };
    }
  }

  if (def.requiresWaterAdjacent && !isAdjacentToWater(state, gx, gy, def.width, def.height)) {
    return { ok: false, reason: '須緊鄰水域建造' };
  }

  if (def.requiresDeposit && !isNearDeposit(state, gx, gy, def.width, def.height, def.requiresDeposit, 3)) {
    return { ok: false, reason: depositPromptReason(def.requiresDeposit) };
  }

  return { ok: true };
}

export function completeBuildingConstruction(
  state: GameState,
  bus: EventBus,
  building: BuildingInstance
): void {
  if (building.isConstructed) return;
  const def = BUILDINGS[building.type];
  building.isConstructed = true;
  building.constructionProgress = 1;
  building.constructionCost = undefined;
  building.constructionDelivered = undefined;
  building.condition = 100;
  building.isWorking = false;

  if (
    building.type === 'well' ||
    building.type === 'herbary' ||
    building.type === 'church' ||
    building.type === 'festival_pillar' ||
    building.type === 'market' ||
    building.type === 'town_hall'
  ) {
    building.statusText = def.isPassiveProducer ? '汲水運作中' : '正常運作中';
  } else if (building.type === 'grand_plaza' || building.type === 'arena' || building.type === 'cathedral') {
    building.statusText = '待備慶典物資';
  } else if (building.type === 'labor_camp') {
    building.statusText = '工寮待命（就近歇息）';
  } else if (building.type === 'repair_workshop') {
    building.statusText = '巡檢修繕中';
  } else if (isWallBuildingType(building.type)) {
    building.statusText = def.isGate ? '⛩️ 城門開啟（友軍通行／阻敵）' : '🛡️ 防線穩固';
  } else if (building.type === 'barracks') {
    building.statusText = '⚔️ 準備訓練士兵';
  } else if (building.type === 'watchtower') {
    building.statusText = '🗼 待兵營調派完訓士兵';
  } else if (def.workersNeeded > 0 && building.targetWorkers === 0) {
    building.statusText = '已停工（未指派人力）';
  } else {
    building.statusText = '待機中';
  }

  const cx = building.x + def.width * 0.5;
  const cy = building.y + def.height * 0.5;

  if (def.housingCapacity > 0) {
    for (let i = 0; i < def.housingCapacity; i++) {
      state.townies.push(spawnTownie(state, building));
    }
    bus.emit('floating:spawn', {
      gx: cx,
      gy: cy,
      text: `+${def.housingCapacity} 居民`,
      color: '#d9f99d',
    });
    bus.emit('log:message', {
      message: `新建民宅竣工，迎來 ${def.housingCapacity} 位新居民（含勞工與家眷）`,
      category: 'production',
      gx: cx,
      gy: cy,
    });
  } else {
    bus.emit('floating:spawn', {
      gx: cx,
      gy: cy,
      text: `建成 ${def.name}`,
      color: '#fef08a',
    });
    bus.emit('log:message', {
      message: `「${def.name}」已竣工啟用！`,
      category: 'production',
      gx: cx,
      gy: cy,
    });
  }

  bus.emit('sound:play', 'build');
  bus.emit('hud:update');
}

function removeReplacedWallAtTile(state: GameState, gx: number, gy: number): void {
  const tile = getTile(state, gx, gy);
  if (!tile || !tile.buildingId) return;
  const idx = state.buildings.findIndex((b) => b.id === tile.buildingId);
  if (idx !== -1) {
    const old = state.buildings[idx];
    if (old.type === 'palisade' || old.type === 'stone_wall') {
      state.buildings.splice(idx, 1);
      tile.buildingId = null;
    }
  }
}

export function placeBuilding(
  state: GameState,
  bus: EventBus,
  type: BuildingType,
  gx: number,
  gy: number
): boolean {
  const check = checkPlacement(state, type, gx, gy);
  if (!check.ok) {
    bus.emit('log:message', { message: check.reason ?? '無法建造', category: 'alert' });
    bus.emit('sound:play', 'alert');
    return false;
  }

  const def = BUILDINGS[type];

  if (isRoadBuildingType(type)) {
    const targetTier: 1 | 2 = type === 'cobble_road' ? 2 : 1;
    const tile = getTile(state, gx, gy)!;
    const isWater = tile.terrain === 'water';
    const cost = getRoadTileCost(isWater, targetTier);
    state.resources.gold -= cost.gold;
    state.resources.log -= cost.log;
    state.resources.stone -= cost.stone;
    if (!isWater) {
      tile.terrain = 'grass';
      tile.treeHealth = 0;
    }
    tile.hasRoad = true;
    tile.roadTier = targetTier;
    bus.emit('sound:play', 'build');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
    return true;
  }

  if (isWallLineBuildingType(type)) {
    spendCost(state, def.cost);
    removeReplacedWallAtTile(state, gx, gy);
    const tile = getTile(state, gx, gy)!;
    tile.terrain = 'grass';
    tile.treeHealth = 0;
    const wall = createBuildingInstance(state, type, gx, gy, true);
    tile.buildingId = wall.id;
    state.buildings.push(wall);
    bus.emit('floating:spawn', { gx: gx + 0.5, gy: gy + 0.5, text: `${def.icon} ${def.name}`, color: '#cbd5e1' });
    bus.emit('sound:play', 'build');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
    return true;
  }

  if (type === 'gatehouse') {
    removeReplacedWallAtTile(state, gx, gy);
  }

  if (def.cost.gold) {
    state.resources.gold -= def.cost.gold;
  }

  const building = createBuildingInstance(state, type, gx, gy, false);
  const missingHint = getMissingSiteMaterialHint(building);
  building.statusText = missingHint
    ? `待運建材：${missingHint}`
    : '等待居民前往施工 (0%)';

  for (let dy = 0; dy < def.height; dy++) {
    for (let dx = 0; dx < def.width; dx++) {
      const tile = getTile(state, gx + dx, gy + dy)!;
      tile.terrain = 'grass';
      tile.treeHealth = 0;
      tile.buildingId = building.id;
    }
  }
  state.buildings.push(building);

  const cx = gx + def.width * 0.5;
  const cy = gy + def.height * 0.5;

  bus.emit('floating:spawn', {
    gx: cx,
    gy: cy,
    text: `📐 規劃 ${def.name}`,
    color: '#bae6fd',
  });
  bus.emit('log:message', {
    message: `已放置「${def.name}」藍圖，搬運齊全建材至工地後立即開工`,
    category: 'info',
    gx: cx,
    gy: cy,
  });

  bus.emit('sound:play', 'build');
  bus.emit('terrain:dirty');
  bus.emit('hud:update');
  return true;
}

export function placeWallBatch(
  state: GameState,
  bus: EventBus,
  tiles: { x: number; y: number }[],
  wallType: 'palisade' | 'stone_wall'
): number {
  const def = BUILDINGS[wallType];
  let built = 0;
  for (const pt of tiles) {
    const check = checkPlacement(state, wallType, pt.x, pt.y);
    if (!check.ok) {
      if (check.reason?.includes('不足')) {
        bus.emit('log:message', { message: `資源不足，部分${def.name}未能築起`, category: 'alert' });
        break;
      }
      continue;
    }
    spendCost(state, def.cost);
    removeReplacedWallAtTile(state, pt.x, pt.y);
    const tile = getTile(state, pt.x, pt.y)!;
    tile.terrain = 'grass';
    tile.treeHealth = 0;
    const wall = createBuildingInstance(state, wallType, pt.x, pt.y, true);
    tile.buildingId = wall.id;
    state.buildings.push(wall);
    built++;
  }

  if (built > 0) {
    const last = tiles[tiles.length - 1];
    bus.emit('floating:spawn', {
      gx: last.x + 0.5,
      gy: last.y + 0.5,
      text: `${def.icon} 築起 ${built} 格${def.name}`,
      color: '#cbd5e1',
    });
    bus.emit('log:message', {
      message: `已築起 ${built} 格「${def.name}」城防線`,
      category: 'production',
      gx: last.x + 0.5,
      gy: last.y + 0.5,
    });
    bus.emit('sound:play', 'build');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
  } else {
    bus.emit('log:message', { message: `此區段無法築起「${def.name}」`, category: 'info' });
  }
  return built;
}

export function placeRoadBatch(
  state: GameState,
  bus: EventBus,
  tiles: { x: number; y: number }[],
  roadType: 'road' | 'cobble_road' = 'road'
): number {
  const targetTier: 1 | 2 = roadType === 'cobble_road' ? 2 : 1;
  const label = targetTier === 2 ? '石板路' : '土路';
  const bridgeLabel = targetTier === 2 ? '石橋' : '木橋';

  let built = 0;
  let bridgesBuilt = 0;
  for (const pt of tiles) {
    const tile = getTile(state, pt.x, pt.y);
    if (!tile || tile.buildingId !== null) {
      continue;
    }
    if (getTileRoadTier(tile) >= targetTier) continue;

    const isWater = tile.terrain === 'water';
    const cost = getRoadTileCost(isWater, targetTier);
    if (
      state.resources.gold < cost.gold ||
      state.resources.log < cost.log ||
      state.resources.stone < cost.stone
    ) {
      bus.emit('log:message', {
        message: `資源不足，部分${isWater ? bridgeLabel : label}未能鋪設完成`,
        category: 'alert',
      });
      break;
    }
    state.resources.gold -= cost.gold;
    state.resources.log -= cost.log;
    state.resources.stone -= cost.stone;
    if (!isWater) {
      tile.terrain = 'grass';
      tile.treeHealth = 0;
    } else {
      bridgesBuilt++;
    }
    tile.hasRoad = true;
    tile.roadTier = targetTier;
    built++;
  }

  if (built > 0) {
    const last = tiles[tiles.length - 1];
    const landBuilt = built - bridgesBuilt;
    const summaryText =
      bridgesBuilt > 0 && landBuilt > 0
        ? `鋪設 ${landBuilt} ${label} ＋ ${bridgesBuilt} ${bridgeLabel}`
        : bridgesBuilt > 0
          ? `架設 ${bridgesBuilt} 格${bridgeLabel}`
          : `鋪設 ${built} 格${label}`;
    bus.emit('floating:spawn', {
      gx: last.x + 0.5,
      gy: last.y + 0.5,
      text: summaryText,
      color: '#fde68a',
    });
    bus.emit('log:message', {
      message: `已${summaryText}`,
      category: 'production',
      gx: last.x + 0.5,
      gy: last.y + 0.5,
    });
    bus.emit('sound:play', 'build');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
  } else {
    bus.emit('log:message', { message: `此區段沒有可新鋪設的${label}`, category: 'info' });
  }
  return built;
}

export function demolishAt(
  state: GameState,
  bus: EventBus,
  gx: number,
  gy: number,
  cancelTownieJob: (state: GameState, townieId: string) => void
): boolean {
  const tile = getTile(state, gx, gy);
  if (!tile) return false;

  if (getTileRoadTier(tile) > 0) {
    tile.hasRoad = false;
    tile.roadTier = 0;
    bus.emit('sound:play', 'demolish');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
    return true;
  }

  if (!tile.buildingId) return false;
  const idx = state.buildings.findIndex((b) => b.id === tile.buildingId);
  if (idx === -1) return false;

  const building = state.buildings[idx];
  if (building.type === 'warehouse') {
    const warehouseCount = state.buildings.filter((b) => b.type === 'warehouse').length;
    if (warehouseCount <= 1) {
      bus.emit('log:message', { message: '無法拆除城鎮最後一座倉庫', category: 'alert' });
      bus.emit('sound:play', 'alert');
      return false;
    }
  }

  const def = BUILDINGS[building.type];

  for (let dy = 0; dy < building.height; dy++) {
    for (let dx = 0; dx < building.width; dx++) {
      const t = getTile(state, building.x + dx, building.y + dy);
      if (t && t.buildingId === building.id) {
        t.buildingId = null;
      }
    }
  }

  for (const res of Object.keys(building.inputBuffer) as ResourceType[]) {
    const amt = building.inputBuffer[res] ?? 0;
    if (amt > 0 && !RESOURCES[res].nonWarehouse) state.resources[res] += amt;
  }
  for (const res of Object.keys(building.outputBuffer) as ResourceType[]) {
    const amt = building.outputBuffer[res] ?? 0;
    if (amt > 0 && !RESOURCES[res].nonWarehouse) state.resources[res] += amt;
  }

  for (let i = state.townies.length - 1; i >= 0; i--) {
    const townie = state.townies[i];
    if (townie.homeBuildingId === building.id) {
      cancelTownieJob(state, townie.id);
      if (townie.workBuildingId) {
        const wb = state.buildings.find((b) => b.id === townie.workBuildingId);
        if (wb) {
          wb.assignedWorkerIds = wb.assignedWorkerIds.filter((id) => id !== townie.id);
        }
      }
      state.townies.splice(i, 1);
      continue;
    }
    if (townie.workBuildingId === building.id) {
      townie.workBuildingId = null;
      cancelTownieJob(state, townie.id);
    } else if (
      townie.job &&
      (townie.job.sourceBuildingId === building.id || townie.job.targetBuildingId === building.id)
    ) {
      cancelTownieJob(state, townie.id);
    }
  }

  state.buildings.splice(idx, 1);

  if (!building.isConstructed) {
    if (building.constructionCost?.gold) {
      state.resources.gold += building.constructionCost.gold;
    }
    if (building.constructionDelivered) {
      for (const [k, amt] of Object.entries(building.constructionDelivered)) {
        if (!amt) continue;
        const rKey = k as ResourceType;
        if (!RESOURCES[rKey].nonWarehouse) state.resources[rKey] += amt;
      }
    }
    bus.emit('floating:spawn', {
      gx: building.x + building.width * 0.5,
      gy: building.y + building.height * 0.5,
      text: `取消 ${def.name}`,
      color: '#fde68a',
    });
    bus.emit('log:message', {
      message: `已取消「${def.name}」藍圖並全額退還金幣與已運建材`,
      category: 'info',
      gx: building.x + building.width * 0.5,
      gy: building.y + building.height * 0.5,
    });
  } else {
    if (building.isUpgrading) {
      if (building.constructionCost?.gold) {
        state.resources.gold += building.constructionCost.gold;
      }
      if (building.constructionDelivered) {
        for (const [k, amt] of Object.entries(building.constructionDelivered)) {
          if (!amt) continue;
          const rKey = k as ResourceType;
          if (!RESOURCES[rKey].nonWarehouse) state.resources[rKey] += amt;
        }
      }
    }
    refundHalfCost(state, def.cost);
    bus.emit('floating:spawn', {
      gx: building.x + building.width * 0.5,
      gy: building.y + building.height * 0.5,
      text: `拆除 ${def.name}`,
      color: '#fca5a5',
    });
    bus.emit('log:message', {
      message: `已拆除「${def.name}」並退還 50% 建材`,
      category: 'info',
      gx: building.x + building.width * 0.5,
      gy: building.y + building.height * 0.5,
    });
  }

  if (building.type === 'trading_post' && state.trade) {
    const stillHasPost = state.buildings.some((b) => b.type === 'trading_post');
    if (!stillHasPost) {
      state.trade.stagedTargets = {};
      state.trade.pendingDeliveries = [];
      for (const m of state.trade.activeMerchants ?? []) {
        m.awaitingDeparture = false;
      }
      if (state.trade.activeMerchant) {
        state.trade.activeMerchant.awaitingDeparture = false;
      }
    }
  }

  if (state.defense && (building.type === 'barracks' || building.type === 'watchtower')) {
    if (building.type === 'watchtower') {
      for (const s of state.defense.soldiers) {
        if (s.stationBuildingId === building.id) {
          s.stationBuildingId = null;
          if (s.state === 'GARRISON') s.state = 'PATROL';
        }
      }
    } else if (building.type === 'barracks') {
      const altBarracks = state.buildings.find((b) => b.type === 'barracks' && b.isConstructed);
      if (altBarracks) {
        for (const s of state.defense.soldiers) {
          if (s.barracksId === building.id) s.barracksId = altBarracks.id;
        }
      } else {
        state.defense.soldiers = state.defense.soldiers.filter((s) => s.barracksId !== building.id);
      }
    }
  }

  bus.emit('sound:play', 'demolish');
  bus.emit('terrain:dirty');
  bus.emit('hud:update');
  return true;
}

export function cancelBuildingUpgrade(
  state: GameState,
  bus: EventBus,
  buildingId: string,
  cancelTownieJob: (state: GameState, townieId: string) => void
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed || !b.isUpgrading) return false;

  for (const t of state.townies) {
    if (
      t.job &&
      (t.job.targetBuildingId === b.id || t.job.sourceBuildingId === b.id) &&
      (t.job.kind === 'build' || t.job.kind === 'haul')
    ) {
      cancelTownieJob(state, t.id);
    }
  }

  if (b.constructionCost?.gold) {
    state.resources.gold += b.constructionCost.gold;
  }
  if (b.constructionDelivered) {
    for (const [k, amt] of Object.entries(b.constructionDelivered)) {
      if (!amt) continue;
      const rKey = k as ResourceType;
      if (!RESOURCES[rKey].nonWarehouse) state.resources[rKey] += amt;
    }
  }

  b.isUpgrading = false;
  b.upgradeProgress = 0;
  b.upgradeDurationSec = 0;
  b.constructionCost = undefined;
  b.constructionDelivered = undefined;
  b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';

  const def = BUILDINGS[b.type];
  bus.emit('log:message', {
    message: `已取消「${def.name}」升級工程並全額退還升級款與已運建材`,
    category: 'info',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function getBuildingById(
  state: GameState,
  id: string | undefined,
  index?: { buildingsById: Map<string, BuildingInstance> }
): BuildingInstance | undefined {
  if (!id) return undefined;
  if (index) return index.buildingsById.get(id);
  return state.buildings.find((b) => b.id === id);
}

/**
 * Absorbs self-produced materials from outputBuffer into constructionDelivered for an upgrading site
 * so upgrades never wait solely on an idle carrier loop.
 */
export function absorbSelfUpgradeMaterials(b: BuildingInstance): boolean {
  if (!b.isConstructed || !b.isUpgrading) return false;
  const reqs = getRequiredSiteMaterials(b);
  if (!b.constructionDelivered) b.constructionDelivered = {};
  let absorbed = false;
  for (const r of reqs) {
    const rem = r.required - r.delivered;
    if (rem <= 0) continue;
    const availSelf = Math.max(0, (b.outputBuffer[r.resource] ?? 0) - (b.reservedOut[r.resource] ?? 0));
    if (availSelf > 0) {
      const take = Math.min(rem, availSelf);
      b.outputBuffer[r.resource] = Math.max(0, (b.outputBuffer[r.resource] ?? 0) - take);
      b.constructionDelivered[r.resource] = (b.constructionDelivered[r.resource] ?? 0) + take;
      absorbed = true;
    }
  }
  return absorbed;
}

export function tickEnvironmentRegrowth(state: GameState, dt: number, bus?: EventBus): void {
  const treeRate = getSeasonModifiers(state.season).treeRegrowMult;
  if (treeRate > 0) {
    for (const tile of state.tiles) {
      if (tile.terrain === 'forest' && tile.treeHealth < 100) {
        tile.treeHealth = Math.min(100, tile.treeHealth + dt * 1.8 * treeRate);
      }
    }
  }
  tickWildlife(state, dt);

  const safeBus = bus ?? new EventBus();

  for (const b of state.buildings) {
    if (b.unreachableCooldown > 0) {
      b.unreachableCooldown = Math.max(0, b.unreachableCooldown - dt);
      if (b.unreachableCooldown === 0 && b.statusText.includes('無法抵達')) {
        b.statusText = b.isConstructed ? '待機中' : '等待施工';
      }
    }
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;

    // Background upgrade self-supply & autonomous progression once materials arrive
    if (b.isUpgrading) {
      absorbSelfUpgradeMaterials(b);
      if (hasAllSiteMaterials(b)) {
        const hasActiveBuilder = state.townies.some(
          (t) => t.state === 'BUILDING' && t.job?.targetBuildingId === b.id
        );
        if (!hasActiveBuilder) {
          const upgDur = Math.max(4, b.upgradeDurationSec ?? 10);
          b.upgradeProgress = Math.min(1, (b.upgradeProgress ?? 0) + (dt / upgDur) * 0.65);
          b.statusText = `⬆️ 升級施工中 (${Math.min(99, Math.floor((b.upgradeProgress ?? 0) * 100))}%)`;
          if ((b.upgradeProgress ?? 0) >= 1) {
            completeBuildingUpgrade(state, safeBus, b);
            continue;
          }
        }
      } else {
        const missing = getMissingSiteMaterialHint(b);
        if (missing) {
          b.statusText = `⬆️ 升級備料：${missing}`;
        }
      }
    }

    const def = BUILDINGS[b.type];
    if (def.isPassiveProducer && def.recipe?.output) {
      const out = def.recipe.output;
      const levelOutMax = def.outputMax + Math.max(0, (b.level ?? 1) - 1) * 3;
      const curOut = b.outputBuffer[out.resource] ?? 0;
      if (!RESOURCES[out.resource].nonWarehouse && !canStoreResource(state, out.resource)) {
        b.isWorking = false;
        b.statusText = '倉庫已滿，暫停生產';
      } else if (curOut + out.amount <= levelOutMax) {
        const levelMult = 1 + Math.max(0, (b.level ?? 1) - 1) * 0.25;
        b.isWorking = true;
        b.statusText = RESOURCES[out.resource].nonWarehouse
          ? `現場蓄水中 (${curOut}/${levelOutMax} 桶)`
          : `穩定產出 (${RESOURCES[out.resource].name})`;
        b.productionProgress += dt / (def.recipe.durationSec / levelMult);
        if (b.productionProgress >= 1) {
          b.productionProgress -= 1;
          b.outputBuffer[out.resource] = curOut + out.amount;
        }
      } else {
        b.isWorking = false;
        b.statusText = RESOURCES[out.resource].nonWarehouse
          ? `水井滿溢 (${curOut}/${levelOutMax}，按需取用)`
          : '產物已滿，等待搬運';
      }
    } else if (b.type === 'festival_pillar') {
      const fab = b.inputBuffer.fabric ?? 0;
      const herb = b.inputBuffer.herbs ?? 0;
      if (fab >= 1 && herb >= 1) {
        const springMult = state.season === 'spring' ? 1.4 : 1.0;
        b.isWorking = true;
        b.statusText =
          state.season === 'spring'
            ? '🌸 春季主場花柱舞會 (1.4×)'
            : '🎋 季節節慶柱慶典中';
        b.productionProgress += (dt * springMult) / (def.recipe?.durationSec ?? 18);
        if (b.productionProgress >= 1) {
          b.productionProgress = 0;
          b.inputBuffer.fabric = fab - 1;
          b.inputBuffer.herbs = herb - 1;
          state.festivalBuffDays = Math.max(state.festivalBuffDays ?? 0, 1);
          if (!state.festivalTheme) {
            state.festivalTheme = state.season === 'spring' ? '春神花柱舞會' : '花柱節慶';
          }
          if (state.almanac) {
            state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
          }
          for (const t of state.townies) {
            t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 25);
          }
        }
      } else {
        b.isWorking = false;
        b.statusText = '🎋 常駐賜福 (+8民心，待布料/藥草辦舞會)';
      }
    }
  }
}

export const MAX_BUILDING_LEVEL = 3;

export function getBuildingMaxWorkers(b: BuildingInstance): number {
  const def = BUILDINGS[b.type];
  if (def.workersNeeded <= 0) return 0;
  return def.workersNeeded + Math.max(0, (b.level ?? 1) - 1);
}

export function setBuildingTargetWorkers(
  state: GameState,
  bus: EventBus,
  buildingId: string,
  target: number
): void {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed) return;
  const maxW = getBuildingMaxWorkers(b);
  const clamped = Math.max(0, Math.min(maxW, target));
  b.targetWorkers = clamped;
  syncSlotRecipesLength(b);
  if (clamped === 0) {
    b.isWorking = false;
    b.productionProgress = 0;
    b.statusText = '已停工（未指派人力）';
  } else {
    b.statusText = '待機中';
  }
  bus.emit('hud:update');
}

export function getUpgradeCost(b: BuildingInstance): ResourceCost {
  const def = BUILDINGS[b.type];
  const lvl = b.level ?? 1;
  const mult = lvl === 1 ? 1.25 : 2.1;
  const cost: ResourceCost = {};
  for (const [k, v] of Object.entries(def.cost)) {
    if (!v || k === 'gold') continue;
    (cost as any)[k] = Math.max(2, Math.ceil(v * mult));
  }
  if (!cost.plank && (def.cost.plank || def.cost.log)) {
    cost.plank = lvl === 1 ? 4 : 8;
  }
  if (!cost.stone) {
    cost.stone = lvl === 1 ? 2 : 5;
  }
  if (b.type === 'grand_plaza' || b.type === 'arena' || b.type === 'cathedral') {
    cost.pottery = Math.max(cost.pottery ?? 0, lvl === 1 ? 2 : 4);
    cost.furniture = Math.max(cost.furniture ?? 0, lvl === 1 ? 1 : 2);
    if (b.type === 'cathedral') {
      cost.gold_bar = Math.max(cost.gold_bar ?? 0, lvl === 1 ? 2 : 4);
    }
  }
  if (lvl >= 2) {
    cost.tools = Math.max(cost.tools ?? 0, 2);
    cost.iron_goods = Math.max(cost.iron_goods ?? 0, 2);
    if (isHousingBuildingType(b.type)) {
      cost.furniture = Math.max(cost.furniture ?? 0, 1);
    }
  }
  cost.gold = Math.max(
    lvl === 1 ? 35 : 70,
    Math.ceil((def.cost.gold ?? 20) * (lvl === 1 ? 1.5 : 2.5))
  );
  return cost;
}

export function getUpgradeDurationSec(b: BuildingInstance): number {
  const def = BUILDINGS[b.type];
  const lvl = b.level ?? 1;
  const base = Math.max(4, def.buildTimeSec);
  return lvl === 1 ? Math.round(base * 2.0) : Math.round(base * 3.4);
}

export function completeBuildingUpgrade(
  state: GameState,
  bus: EventBus,
  b: BuildingInstance
): void {
  const curLvl = b.level ?? 1;
  b.level = Math.min(MAX_BUILDING_LEVEL, curLvl + 1);
  b.isUpgrading = false;
  b.upgradeProgress = 0;
  b.upgradeDurationSec = 0;
  b.constructionCost = undefined;
  b.constructionDelivered = undefined;
  b.condition = 100;
  b.isWorking = false;

  const def = BUILDINGS[b.type];
  if (def.workersNeeded > 0 && b.targetWorkers > 0) {
    b.targetWorkers = Math.min(getBuildingMaxWorkers(b), b.targetWorkers + 1);
  }
  syncSlotRecipesLength(b);
  b.statusText = b.targetWorkers === 0 && def.workersNeeded > 0 ? '已停工（未指派人力）' : '待機中';

  if (def.housingCapacity > 0) {
    const newResidents = Math.max(1, Math.ceil(def.housingCapacity * 0.5));
    for (let i = 0; i < newResidents; i++) {
      state.townies.push(spawnTownie(state, b));
    }
    bus.emit('floating:spawn', {
      gx: b.x + b.width * 0.5,
      gy: b.y + b.height * 0.5,
      text: `Lv.${b.level} (+${newResidents} 居民)`,
      color: '#d9f99d',
    });
  } else {
    bus.emit('floating:spawn', {
      gx: b.x + b.width * 0.5,
      gy: b.y + b.height * 0.5,
      text: `升級至 Lv.${b.level}!`,
      color: '#fde047',
    });
  }

  bus.emit('log:message', {
    message: `「${def.name}」已升級至 Lv.${b.level}！`,
    category: 'production',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'build');
  bus.emit('hud:update');
}

export function upgradeBuilding(
  state: GameState,
  bus: EventBus,
  buildingId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed || b.isDamaged || b.isOnFire || b.isUpgrading) return false;
  const curLvl = b.level ?? 1;
  if (curLvl >= MAX_BUILDING_LEVEL) {
    bus.emit('log:message', { message: '此建築已達最高等級 Lv.3', category: 'info' });
    return false;
  }

  const cost = getUpgradeCost(b);
  if (cost.gold && state.resources.gold < cost.gold) {
    bus.emit('log:message', { message: `升級需要 💰${cost.gold} 金幣`, category: 'alert' });
    bus.emit('sound:play', 'alert');
    return false;
  }

  if (cost.gold) {
    state.resources.gold -= cost.gold;
  }
  b.isUpgrading = true;
  b.upgradeProgress = 0;
  b.upgradeDurationSec = getUpgradeDurationSec(b);
  b.constructionCost = cost;
  b.constructionDelivered = {};
  b.unreachableCooldown = 0;
  absorbSelfUpgradeMaterials(b);
  for (const wid of b.assignedWorkerIds) {
    const w = state.townies.find((t) => t.id === wid);
    if (w && w.state === 'IDLE') {
      w.idleCooldown = 0;
    }
  }
  const missingHint = getMissingSiteMaterialHint(b);
  b.statusText = missingHint ? `⬆️ 升級備料：${missingHint}` : '⬆️ 升級施工準備中';

  const def = BUILDINGS[b.type];
  bus.emit('log:message', {
    message: `「${def.name}」已預約升級至 Lv.${curLvl + 1}，待搬運材料到場後施工（約 ${b.upgradeDurationSec} 秒）`,
    category: 'info',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function setCustomResourceCap(
  state: GameState,
  bus: EventBus,
  res: ResourceType,
  cap: number | null
): void {
  if (!state.resourceCaps) state.resourceCaps = {};
  if (!state.resourceManualCaps) state.resourceManualCaps = {};
  if (cap === null || cap <= 0) {
    if (state.resourceCaps[res] !== undefined) {
      state.resourceManualCaps[res] = state.resourceCaps[res];
    }
    delete state.resourceCaps[res];
  } else {
    const val = Math.max(1, Math.min(getWarehouseCapacity(state), Math.round(cap)));
    state.resourceCaps[res] = val;
    state.resourceManualCaps[res] = val;
  }
  bus.emit('hud:update');
}

export function toggleResourceCapAuto(
  state: GameState,
  bus: EventBus,
  res: ResourceType
): boolean {
  state.resourceCaps ??= {};
  state.resourceManualCaps ??= {};
  if (state.resourceCaps[res] !== undefined) {
    // Switch Manual -> Auto while remembering last manual value
    state.resourceManualCaps[res] = state.resourceCaps[res];
    delete state.resourceCaps[res];
    bus.emit('hud:update');
    return false; // now auto
  } else {
    // Switch Auto -> Manual restoring remembered manual value (or auto default)
    const maxCap = getWarehouseCapacity(state);
    const remembered = Math.max(
      1,
      Math.min(maxCap, state.resourceManualCaps[res] ?? getPerResourceCap(state))
    );
    state.resourceCaps[res] = remembered;
    state.resourceManualCaps[res] = remembered;
    bus.emit('hud:update');
    return true; // now manual
  }
}

export function getFireProtectionRadius(b: BuildingInstance): number {
  const base = BUILDINGS[b.type].fireProtectionRadius ?? 0;
  if (!base) return 0;
  return base + Math.max(0, (b.level ?? 1) - 1) * 2;
}

export function isProtectedByFireTower(
  state: GameState,
  target: BuildingInstance
): boolean {
  const tx = target.x + target.width * 0.5;
  const ty = target.y + target.height * 0.5;
  for (const tower of state.buildings) {
    if (
      tower.type !== 'fire_tower' ||
      !tower.isConstructed ||
      tower.isOnFire ||
      tower.isDamaged ||
      tower.assignedWorkerIds.length <= 0
    ) {
      continue;
    }
    const cx = tower.x + tower.width * 0.5;
    const cy = tower.y + tower.height * 0.5;
    const r = getFireProtectionRadius(tower);
    const dx = tx - cx;
    const dy = ty - cy;
    if (dx * dx + dy * dy <= r * r) {
      return true;
    }
  }
  return false;
}

export function igniteBuilding(
  _state: GameState,
  bus: EventBus,
  b: BuildingInstance,
  reason = '火災突發'
): boolean {
  if (
    !b.isConstructed ||
    b.isOnFire ||
    b.isDamaged ||
    b.type === 'road' ||
    b.type === 'cobble_road' ||
    b.type === 'well' ||
    b.type === 'fire_tower'
  ) {
    return false;
  }
  b.isOnFire = true;
  b.fireProgress = 12;
  b.isWorking = false;
  b.statusText = '🔥 失火中！急需滅火';
  const def = BUILDINGS[b.type];
  bus.emit('floating:spawn', {
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
    text: '🔥 失火！',
    color: '#ef4444',
  });
  bus.emit('log:message', {
    message: `🔥 警報：「${def.name}」${reason}，請消防員與居民儘速撲滅！`,
    category: 'alert',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'alert');
  bus.emit('hud:update');
  return true;
}

export interface BuildingAgeInfo {
  label: string;
  taxMult: number;
  fireMult: number;
  moodPenalty: number;
}

export function getAgeStageInfo(condition = 100): BuildingAgeInfo {
  if (condition >= 75) {
    return { label: '✨ 狀態良好', taxMult: 1.0, fireMult: 1.0, moodPenalty: 0 };
  }
  if (condition >= 45) {
    return { label: '🕰️ 略顯陳舊', taxMult: 0.9, fireMult: 1.35, moodPenalty: 0 };
  }
  if (condition >= 20) {
    return { label: '⚠️ 年久失修', taxMult: 0.7, fireMult: 2.0, moodPenalty: 2 };
  }
  return { label: '🏚️ 破敗危樓', taxMult: 0.5, fireMult: 3.0, moodPenalty: 5 };
}

export function completeBuildingRepair(
  bus: EventBus,
  b: BuildingInstance
): void {
  b.isDamaged = false;
  b.repairProgress = 0;
  b.isOnFire = false;
  b.fireProgress = 0;
  b.condition = 100;
  if (b.wallMaxHp && b.wallMaxHp > 0) {
    b.wallHp = b.wallMaxHp;
  }
  b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
  const def = BUILDINGS[b.type];
  bus.emit('floating:spawn', {
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
    text: '🛠️ 修復翻新',
    color: '#86efac',
  });
  bus.emit('log:message', {
    message: `「${def.name}」已完成修繕，耐久度恢復 100%！`,
    category: 'production',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'build');
  bus.emit('hud:update');
}

export const QUICK_REPAIR_COST: ResourceCost = { plank: 2, gold: 8 };

export function getManualRepairCost(b: BuildingInstance): ResourceCost {
  if (b.isDamaged) return { plank: 2, stone: 1, gold: 8 };
  const cond = b.condition ?? 100;
  if (cond < 45) return { plank: 2, gold: 6 };
  return { plank: 1, gold: 4 };
}

export function getArtisanRepairCost(b: BuildingInstance): ResourceCost {
  if (b.isDamaged || (b.condition ?? 100) < 20) {
    return { plank: 2, stone: 1, gold: 5 };
  }
  return { plank: 1, gold: 2 };
}

export function repairDamagedBuilding(
  state: GameState,
  bus: EventBus,
  buildingId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed || b.isOnFire) return false;
  const needsRepair = b.isDamaged || (b.condition ?? 100) < 98;
  if (!needsRepair) return false;

  const cost = getManualRepairCost(b);
  if (!canAfford(state, cost)) {
    bus.emit('log:message', {
      message: `修繕需要 ${cost.plank ?? 1} 木板${cost.stone ? `、${cost.stone} 石材` : ''}與 ${cost.gold ?? 4} 金幣`,
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }
  spendCost(state, cost);
  completeBuildingRepair(bus, b);
  if (state.almanac) state.almanac.repairsCompleted += 1;
  return true;
}

export function tickFires(
  state: GameState,
  bus: EventBus,
  dt: number
): void {
  let hasActiveFire = false;

  for (const b of state.buildings) {
    if (b.isConstructed && !b.isDamaged && !b.isOnFire && !isRoadBuildingType(b.type)) {
      const def = BUILDINGS[b.type];
      const baseWear =
        b.type === 'town_hall' ||
        b.type === 'church' ||
        b.type === 'cathedral' ||
        b.type === 'grand_plaza' ||
        b.type === 'arena' ||
        b.type === 'warehouse' ||
        b.type === 'quarry' ||
        b.type === 'well' ||
        b.type === 'fire_tower' ||
        b.type === 'repair_workshop'
          ? 0.025
          : (def.fireRisk ?? 0) >= 1.1
            ? 0.055
            : 0.04;
      b.condition = Math.max(0, (b.condition ?? 100) - dt * baseWear);
    }

    if (!b.isOnFire) continue;
    hasActiveFire = true;
    b.fireProgress = Math.min(100, (b.fireProgress ?? 0) + dt * 2.2);
    if (b.fireProgress >= 100) {
      b.isOnFire = false;
      b.fireProgress = 0;
      b.isDamaged = true;
      b.condition = Math.min(b.condition ?? 100, 35);
      b.repairProgress = 0;
      b.isWorking = false;
      b.productionProgress = 0;
      b.statusText = '🛠️ 受損停工（待修復）';
      const def = BUILDINGS[b.type];
      bus.emit('floating:spawn', {
        gx: b.x + b.width * 0.5,
        gy: b.y + b.height * 0.5,
        text: '⚠️ 受損停工',
        color: '#f97316',
      });
      bus.emit('log:message', {
        message: `⚠️ 「${def.name}」火勢未及撲滅，已受損停工！須待修繕後方可恢復運作。`,
        category: 'alert',
        gx: b.x + b.width * 0.5,
        gy: b.y + b.height * 0.5,
      });
      bus.emit('sound:play', 'alert');
      bus.emit('hud:update');
    }
  }

  if (hasActiveFire || state.day < 2) return;

  const seasonMods = getSeasonModifiers(state.season);
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const def = BUILDINGS[b.type];
    const ageMult = getAgeStageInfo(b.condition ?? 100).fireMult;
    const baseRisk = def.fireRisk ?? (ageMult > 1.3 ? 0.25 : 0);
    if (baseRisk <= 0) continue;
    if (!b.isWorking && !isHousingBuildingType(b.type) && ageMult < 2.0) continue;
    const protection = isProtectedByFireTower(state, b) ? 0.25 : 1;
    const prob = baseRisk * 0.0005 * seasonMods.fireRiskMult * ageMult * protection * dt;
    if (Math.random() < prob) {
      igniteBuilding(state, bus, b, ageMult >= 2.0 ? '建物年久失修走火' : '用火不慎起火');
      break;
    }
  }
}

export type HotspotKind =
  | 'fire'
  | 'damaged'
  | 'aging'
  | 'blocked_carrier'
  | 'missing_input'
  | 'output_full'
  | 'unreachable';

export interface BuildingHotspot {
  buildingId: string;
  type: BuildingType;
  name: string;
  icon: string;
  gx: number;
  gy: number;
  kind: HotspotKind;
  priority: number;
  detail: string;
}

export function scanBuildingHotspots(state: GameState): BuildingHotspot[] {
  const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
  const freeCarriers = workers.filter((t) => t.workBuildingId === null).length;
  const list: BuildingHotspot[] = [];

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    const gx = b.x + b.width * 0.5;
    const gy = b.y + b.height * 0.5;
    const base = { buildingId: b.id, type: b.type, name: def.name, icon: def.icon, gx, gy };

    if (b.isOnFire) {
      list.push({ ...base, kind: 'fire', priority: 1, detail: '🔥 失火中！急需滅火' });
      continue;
    }
    if (b.isDamaged) {
      list.push({ ...base, kind: 'damaged', priority: 2, detail: '🛠️ 受損停工（待修繕）' });
      continue;
    }
    if (b.isConstructed && !isRoadBuildingType(b.type) && (b.condition ?? 100) < 45) {
      list.push({
        ...base,
        kind: 'aging',
        priority: 3,
        detail: `🏚️ 耐久度 ${Math.round(b.condition ?? 100)}%（年久失修）`,
      });
      continue;
    }
    if (b.isConstructed && (b.pestDaysLeft ?? 0) > 0) {
      list.push({
        ...base,
        kind: 'aging',
        priority: 3,
        detail: `🐛 農田發生病蟲害（剩 ${b.pestDaysLeft} 天 · 可用藥草驅蟲）`,
      });
      continue;
    }
    if (
      (!b.isConstructed || b.isUpgrading) &&
      !hasAllSiteMaterials(b) &&
      freeCarriers === 0 &&
      (!b.isConstructed || b.assignedWorkerIds.length === 0)
    ) {
      list.push({
        ...base,
        kind: 'blocked_carrier',
        priority: 4,
        detail: '📦 待運建材卡關（無自由搬運工）',
      });
      continue;
    }
    if (b.isConstructed && b.type === 'watchtower' && (b.assignedSoldierIds?.length ?? 0) === 0 && !state.defense?.peaceMode) {
      list.push({
        ...base,
        kind: 'missing_input',
        priority: 5,
        detail: '🗼 哨塔尚無駐軍（請至兵營訓練士兵）',
      });
      continue;
    }
    if (b.unreachableCooldown > 0) {
      list.push({ ...base, kind: 'unreachable', priority: 5, detail: '🚫 無法抵達（請檢查道路）' });
      continue;
    }
    if (b.isConstructed && b.statusText.includes('枯竭')) {
      list.push({ ...base, kind: 'missing_input', priority: 5, detail: b.statusText });
      continue;
    }
    if (b.isConstructed && (b.statusText.includes('等待原料') || b.statusText.includes('缺'))) {
      list.push({ ...base, kind: 'missing_input', priority: 6, detail: b.statusText });
      continue;
    }
    if (b.isConstructed && b.statusText.includes('已滿')) {
      list.push({ ...base, kind: 'output_full', priority: 7, detail: b.statusText });
    }
  }

  list.sort((a, b) => a.priority - b.priority);
  return list;
}

/**
 * Automatically rotates seasonal entertainment & festival venues (and tavern side-dish pairings)
 * cleanly by season when season transitions or when the active recipe lacks ingredients while another is stocked.
 */
export function syncSeasonalFestivalRotation(
  state: GameState,
  forceSeasonAlign = false
): void {
  const hasStock = (r: ResourceType, amt: number, b: BuildingInstance) =>
    (state.resources[r] ?? 0) + (b.inputBuffer[r] ?? 0) >= amt;

  const currentReady = (b: BuildingInstance): boolean => {
    const rec = getActiveRecipe(b);
    if (!rec) return true;
    if (rec.inputs && rec.inputs.length > 0) {
      return rec.inputs.every((ing) => hasStock(ing.resource, ing.amount, b));
    }
    if (rec.input) {
      if (hasStock(rec.input.resource, rec.input.amount, b)) return true;
      if (rec.altInput && hasStock(rec.altInput.resource, rec.altInput.amount, b)) return true;
      return false;
    }
    return true;
  };

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const prevId = b.selectedRecipeId;
    if (b.type === 'arena') {
      const joustOk =
        hasStock('sword', 1, b) && hasStock('armor', 1, b) && hasStock('ale', 1, b);
      const archeryOk = hasStock('arrows', 3, b) && hasStock('sausage', 1, b);
      if (forceSeasonAlign) {
        b.selectedRecipeId =
          state.season === 'summer'
            ? joustOk || !archeryOk
              ? 'arena_joust'
              : 'arena_archery'
            : archeryOk || !joustOk
              ? 'arena_archery'
              : 'arena_joust';
      } else if (!currentReady(b)) {
        if (b.selectedRecipeId === 'arena_joust' && archeryOk) b.selectedRecipeId = 'arena_archery';
        else if (b.selectedRecipeId === 'arena_archery' && joustOk) b.selectedRecipeId = 'arena_joust';
      }
    } else if (b.type === 'grand_plaza') {
      const feastOk =
        hasStock('bread', 2, b) && hasStock('ale', 1, b) && hasStock('pottery', 1, b);
      const galaOk =
        hasStock('sausage', 2, b) && hasStock('clothes', 1, b) && hasStock('jewelry', 1, b);
      if (forceSeasonAlign) {
        b.selectedRecipeId =
          state.season === 'winter' || state.season === 'spring'
            ? galaOk || !feastOk
              ? 'plaza_gala'
              : 'plaza_feast'
            : feastOk || !galaOk
              ? 'plaza_feast'
              : 'plaza_gala';
      } else if (!currentReady(b)) {
        if (b.selectedRecipeId === 'plaza_feast' && galaOk) b.selectedRecipeId = 'plaza_gala';
        else if (b.selectedRecipeId === 'plaza_gala' && feastOk) b.selectedRecipeId = 'plaza_feast';
      }
    } else if (b.type === 'tavern') {
      const sausOk = hasStock('ale', 1, b) && hasStock('sausage', 1, b);
      const curedOk = hasStock('ale', 1, b) && hasStock('cured_meat', 1, b);
      const aleOrWheatOk = hasStock('ale', 1, b) || hasStock('wheat', 1, b);
      if (forceSeasonAlign || !currentReady(b)) {
        b.selectedRecipeId = sausOk
          ? 'tavern_sausage'
          : curedOk
            ? 'tavern_cured_meat'
            : aleOrWheatOk
              ? 'tavern_ale'
              : b.selectedRecipeId ?? 'tavern_ale';
      }
    } else if (b.type === 'bathhouse') {
      const soapOk =
        hasStock('soap', 1, b) && (hasStock('charcoal', 1, b) || hasStock('log', 2, b));
      const basicOk = hasStock('log', 2, b);
      if (forceSeasonAlign || !currentReady(b)) {
        b.selectedRecipeId = soapOk
          ? 'bath_soap'
          : basicOk
            ? 'bath_basic'
            : b.selectedRecipeId ?? 'bath_soap';
      }
    }
    if (b.selectedRecipeId && b.selectedRecipeId !== prevId && b.slotRecipes) {
      b.slotRecipes = b.slotRecipes.map(() => b.selectedRecipeId!);
    }
  }
}
