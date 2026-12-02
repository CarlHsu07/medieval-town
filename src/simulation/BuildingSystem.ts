import {
  BuildingInstance,
  BuildingType,
  GameState,
  ResourceCost,
  ResourceType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { getSeasonModifiers } from './SeasonSystem';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import { createBuildingInstance, spawnTownie } from './GameState';
import {
  getTile,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
  isNearStoneVein,
  tickWildlife,
} from '../world/WorldMap';

const ALL_RESOURCE_KEYS = Object.keys(RESOURCES) as ResourceType[];

export function getWarehouseCapacity(state: GameState): number {
  let cap = 0;
  for (const b of state.buildings) {
    if (b.type === 'warehouse' && b.isConstructed !== false) {
      const base = BUILDINGS.warehouse.storageCapacity ?? 180;
      cap += base + Math.max(0, (b.level ?? 1) - 1) * 100;
    }
  }
  return Math.max(180, cap);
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
  return Math.max(45, Math.floor(getWarehouseCapacity(state) * 0.35));
}

export function canStoreResource(state: GameState, res: ResourceType): boolean {
  if (RESOURCES[res].nonWarehouse) return true;
  const effectiveCap = Math.min(
    getPerResourceCap(state),
    state.resourceCaps?.[res] ?? Infinity
  );
  return (
    getTotalStoredResources(state) < getWarehouseCapacity(state) &&
    (state.resources[res] ?? 0) < effectiveCap
  );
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
    } else if (state.resources[key as ResourceType] < val) {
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

export function checkPlacement(
  state: GameState,
  type: BuildingType,
  gx: number,
  gy: number
): PlacementCheck {
  const def = BUILDINGS[type];

  if (!canAfford(state, def.cost)) {
    return { ok: false, reason: '資源不足' };
  }

  if (isRoadBuildingType(type)) {
    const targetTier = type === 'cobble_road' ? 2 : 1;
    if (!isInBounds(gx, gy, state.mapSize)) return { ok: false, reason: '超出地圖範圍' };
    const tile = getTile(state, gx, gy);
    if (!tile) return { ok: false, reason: '無效地塊' };
    if (tile.terrain === 'water' || tile.terrain === 'stone') return { ok: false, reason: '地形無法鋪路' };
    if (tile.buildingId !== null) return { ok: false, reason: '已有建築物' };
    if (getTileRoadTier(tile) >= targetTier) return { ok: false, reason: '已有同級或更高級道路' };
    return { ok: true };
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
      if (tile.terrain === 'stone') return { ok: false, reason: '請建在岩脈旁的空地上' };
      if (tile.buildingId !== null) return { ok: false, reason: '地塊已被佔用' };
      if (getTileRoadTier(tile) > 0) return { ok: false, reason: '請先拆除道路或避開道路' };
    }
  }

  if (def.requiresWaterAdjacent && !isAdjacentToWater(state, gx, gy, def.width, def.height)) {
    return { ok: false, reason: '須緊鄰水域建造' };
  }

  if (def.requiresStoneNearby && !isNearStoneVein(state, gx, gy, def.width, def.height, 3)) {
    return { ok: false, reason: '須建於岩石礦脈附近' };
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
  building.isWorking = false;

  if (
    building.type === 'well' ||
    building.type === 'herbary' ||
    building.type === 'church' ||
    building.type === 'market' ||
    building.type === 'town_hall'
  ) {
    building.statusText = def.isPassiveProducer ? '汲水運作中' : '正常運作中';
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
      message: `新建民宅竣工，迎來 ${def.housingCapacity} 位新居民`,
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
  spendCost(state, def.cost);

  if (isRoadBuildingType(type)) {
    const tile = getTile(state, gx, gy)!;
    tile.terrain = 'grass';
    tile.treeHealth = 0;
    tile.hasRoad = true;
    tile.roadTier = type === 'cobble_road' ? 2 : 1;
    bus.emit('sound:play', 'build');
    bus.emit('terrain:dirty');
    bus.emit('hud:update');
    return true;
  }

  const building = createBuildingInstance(state, type, gx, gy, false);
  building.statusText = '等待居民前往施工 (0%)';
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
    text: `🏗️ 開始建造 ${def.name}`,
    color: '#bae6fd',
  });
  bus.emit('log:message', {
    message: `開始建造「${def.name}」，等待居民前往施工`,
    category: 'info',
    gx: cx,
    gy: cy,
  });

  bus.emit('sound:play', 'build');
  bus.emit('terrain:dirty');
  bus.emit('hud:update');
  return true;
}

/**
 * Builds a batch of planned road tiles (dirt or cobble), skipping tiles already at or above target tier.
 */
export function placeRoadBatch(
  state: GameState,
  bus: EventBus,
  tiles: { x: number; y: number }[],
  roadType: 'road' | 'cobble_road' = 'road'
): number {
  const targetTier: 1 | 2 = roadType === 'cobble_road' ? 2 : 1;
  const goldCost = targetTier === 2 ? 2 : 1;
  const stoneCost = targetTier === 2 ? 1 : 0;
  const label = targetTier === 2 ? '石板路' : '土路';

  let built = 0;
  for (const pt of tiles) {
    const tile = getTile(state, pt.x, pt.y);
    if (!tile || tile.terrain === 'water' || tile.terrain === 'stone' || tile.buildingId !== null) {
      continue;
    }
    if (getTileRoadTier(tile) >= targetTier) continue;

    if (state.resources.gold < goldCost || state.resources.stone < stoneCost) {
      bus.emit('log:message', { message: `資源不足，部分${label}未能鋪設完成`, category: 'alert' });
      break;
    }
    state.resources.gold -= goldCost;
    state.resources.stone -= stoneCost;
    tile.terrain = 'grass';
    tile.treeHealth = 0;
    tile.hasRoad = true;
    tile.roadTier = targetTier;
    built++;
  }

  if (built > 0) {
    const last = tiles[tiles.length - 1];
    bus.emit('floating:spawn', {
      gx: last.x + 0.5,
      gy: last.y + 0.5,
      text: `鋪設 ${built} 格${label}`,
      color: '#fde68a',
    });
    bus.emit('log:message', {
      message: `已鋪設 ${built} 格${label}`,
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
    if (amt > 0) state.resources[res] += amt;
  }
  for (const res of Object.keys(building.outputBuffer) as ResourceType[]) {
    const amt = building.outputBuffer[res] ?? 0;
    if (amt > 0) state.resources[res] += amt;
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
  bus.emit('sound:play', 'demolish');
  bus.emit('terrain:dirty');
  bus.emit('hud:update');
  return true;
}

export function getBuildingById(
  state: GameState,
  id: string | undefined
): BuildingInstance | undefined {
  if (!id) return undefined;
  return state.buildings.find((b) => b.id === id);
}

export function tickEnvironmentRegrowth(state: GameState, dt: number): void {
  const treeRate = getSeasonModifiers(state.season).treeRegrowMult;
  if (treeRate > 0) {
    for (const tile of state.tiles) {
      if (tile.terrain === 'forest' && tile.treeHealth < 100) {
        tile.treeHealth = Math.min(100, tile.treeHealth + dt * 1.8 * treeRate);
      }
    }
  }
  tickWildlife(state, dt);

  for (const b of state.buildings) {
    if (b.unreachableCooldown > 0) {
      b.unreachableCooldown = Math.max(0, b.unreachableCooldown - dt);
    }
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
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
  const mult = lvl === 1 ? 0.8 : 1.4;
  const cost: ResourceCost = {};
  for (const [k, v] of Object.entries(def.cost)) {
    if (!v) continue;
    (cost as any)[k] = Math.max(1, Math.ceil(v * mult));
  }
  if (!cost.gold) cost.gold = 20 * lvl;
  return cost;
}

export function upgradeBuilding(
  state: GameState,
  bus: EventBus,
  buildingId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed) return false;
  const curLvl = b.level ?? 1;
  if (curLvl >= MAX_BUILDING_LEVEL) {
    bus.emit('log:message', { message: '此建築已達最高等級 Lv.3', category: 'info' });
    return false;
  }

  const cost = getUpgradeCost(b);
  if (!canAfford(state, cost)) {
    bus.emit('log:message', { message: '升級資源不足', category: 'alert' });
    bus.emit('sound:play', 'alert');
    return false;
  }

  spendCost(state, cost);
  b.level = curLvl + 1;
  const def = BUILDINGS[b.type];

  if (def.workersNeeded > 0 && b.targetWorkers > 0) {
    b.targetWorkers = Math.min(getBuildingMaxWorkers(b), b.targetWorkers + 1);
  }

  if (def.housingCapacity > 0) {
    const newResidents = 2;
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
    message: `「${def.name}」已升級至 Lv.${b.level}`,
    category: 'production',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'build');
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
  if (cap === null || cap <= 0) {
    delete state.resourceCaps[res];
  } else {
    state.resourceCaps[res] = Math.round(cap);
  }
  bus.emit('hud:update');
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
  state: GameState,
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

export function completeBuildingRepair(
  bus: EventBus,
  b: BuildingInstance
): void {
  b.isDamaged = false;
  b.repairProgress = 0;
  b.isOnFire = false;
  b.fireProgress = 0;
  b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
  const def = BUILDINGS[b.type];
  bus.emit('floating:spawn', {
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
    text: '🛠️ 修復完成',
    color: '#86efac',
  });
  bus.emit('log:message', {
    message: `「${def.name}」已完成修復並恢復運作！`,
    category: 'production',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
  bus.emit('sound:play', 'build');
  bus.emit('hud:update');
}

export const QUICK_REPAIR_COST: ResourceCost = { plank: 2, gold: 8 };

export function repairDamagedBuilding(
  state: GameState,
  bus: EventBus,
  buildingId: string
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !b.isConstructed || !b.isDamaged) return false;
  if (!canAfford(state, QUICK_REPAIR_COST)) {
    bus.emit('log:message', {
      message: '急修需要 2 木板與 8 金幣（亦可等待居民免費修復）',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
    return false;
  }
  spendCost(state, QUICK_REPAIR_COST);
  completeBuildingRepair(bus, b);
  return true;
}

export function tickFires(
  state: GameState,
  bus: EventBus,
  dt: number
): void {
  let hasActiveFire = false;

  for (const b of state.buildings) {
    if (!b.isOnFire) continue;
    hasActiveFire = true;
    b.fireProgress = Math.min(100, (b.fireProgress ?? 0) + dt * 2.2);
    if (b.fireProgress >= 100) {
      b.isOnFire = false;
      b.fireProgress = 0;
      b.isDamaged = true;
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
        message: `⚠️ 「${def.name}」火勢未及撲滅，已受損停工！須待修復後方可恢復運作。`,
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
    const baseRisk = def.fireRisk ?? 0;
    if (baseRisk <= 0) continue;
    if (!b.isWorking && b.type !== 'townhouse') continue;
    const protection = isProtectedByFireTower(state, b) ? 0.25 : 1;
    const prob = baseRisk * 0.0005 * seasonMods.fireRiskMult * protection * dt;
    if (Math.random() < prob) {
      igniteBuilding(state, bus, b, '用火不慎起火');
      break;
    }
  }
}

