import {
  BuildingInstance,
  BuildingType,
  GameState,
  ResourceCost,
  ResourceType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { BUILDINGS } from './ResourceDef';
import { createBuildingInstance, spawnTownie } from './GameState';
import {
  getTile,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
  isNearStoneVein,
} from '../world/WorldMap';

export function canAfford(state: GameState, cost: ResourceCost): boolean {
  if (cost.gold && state.resources.gold < cost.gold) return false;
  if (cost.log && state.resources.log < cost.log) return false;
  if (cost.plank && state.resources.plank < cost.plank) return false;
  if (cost.stone && state.resources.stone < cost.stone) return false;
  if (cost.wheat && state.resources.wheat < cost.wheat) return false;
  if (cost.flour && state.resources.flour < cost.flour) return false;
  if (cost.bread && state.resources.bread < cost.bread) return false;
  if (cost.fish && state.resources.fish < cost.fish) return false;
  return true;
}

export function spendCost(state: GameState, cost: ResourceCost): void {
  if (cost.gold) state.resources.gold -= cost.gold;
  if (cost.log) state.resources.log -= cost.log;
  if (cost.plank) state.resources.plank -= cost.plank;
  if (cost.stone) state.resources.stone -= cost.stone;
  if (cost.wheat) state.resources.wheat -= cost.wheat;
  if (cost.flour) state.resources.flour -= cost.flour;
  if (cost.bread) state.resources.bread -= cost.bread;
  if (cost.fish) state.resources.fish -= cost.fish;
}

export function refundHalfCost(state: GameState, cost: ResourceCost): void {
  if (cost.gold) state.resources.gold += Math.floor(cost.gold * 0.5);
  if (cost.log) state.resources.log += Math.floor(cost.log * 0.5);
  if (cost.plank) state.resources.plank += Math.floor(cost.plank * 0.5);
  if (cost.stone) state.resources.stone += Math.floor(cost.stone * 0.5);
  if (cost.wheat) state.resources.wheat += Math.floor(cost.wheat * 0.5);
  if (cost.flour) state.resources.flour += Math.floor(cost.flour * 0.5);
  if (cost.bread) state.resources.bread += Math.floor(cost.bread * 0.5);
  if (cost.fish) state.resources.fish += Math.floor(cost.fish * 0.5);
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

  const building = createBuildingInstance(state, type, gx, gy);
  if (type === 'well' || type === 'church' || type === 'market') {
    building.statusText = '正常運作中';
  }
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
      message: `新建民宅完成，迎來 ${def.housingCapacity} 位新居民`,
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
      message: `已建成「${def.name}」`,
      category: 'production',
      gx: cx,
      gy: cy,
    });
  }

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
  for (const tile of state.tiles) {
    if (tile.terrain === 'forest' && tile.treeHealth < 100) {
      tile.treeHealth = Math.min(100, tile.treeHealth + dt * 1.4);
    }
  }
  for (const b of state.buildings) {
    if (b.unreachableCooldown > 0) {
      b.unreachableCooldown = Math.max(0, b.unreachableCooldown - dt);
    }
  }
}
