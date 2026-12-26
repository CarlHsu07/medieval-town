import {
  BuildingInstance,
  BuildingType,
  DepositType,
  GameState,
  isWallBuildingType,
  ResourceType,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import { createBuildingInstance, spawnTownie } from '../GameState';
import {
  getTile,
  getTileRoadTier,
  isAdjacentToWater,
  isInBounds,
  isNearDeposit,
} from '../../world/WorldMap';
import { getRoadTileCost } from '../../world/Pathfinder';
import {
  isWallLineBuildingType,
  canAfford,
  spendCost,
  refundHalfCost,
} from './BuildingRecipesAndStorage';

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

export function depositPromptReason(deposits: DepositType | DepositType[]): string {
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

  if (def.requiresBorderZone && !isInBorderZone(state.mapSize, gx, gy, def.width, def.height)) {
    const depth = getBorderZoneDepth(state.mapSize);
    return { ok: false, reason: `須建於地圖邊境地帶（距邊界 ≤ ${depth} 格）` };
  }

  return { ok: true };
}

export function getBorderZoneDepth(mapSize: number): number {
  return Math.max(10, Math.floor(mapSize * 0.22));
}

export function isInBorderZone(
  mapSize: number,
  gx: number,
  gy: number,
  width = 1,
  height = 1
): boolean {
  const depth = getBorderZoneDepth(mapSize);
  const cx = gx + width * 0.5;
  const cy = gy + height * 0.5;
  const distEdge = Math.min(cx, cy, mapSize - cx, mapSize - cy);
  return distEdge <= depth;
}

export function getWindPumpRadius(b: BuildingInstance): number {
  const base = BUILDINGS[b.type]?.irrigationRadius ?? 10;
  return base + Math.max(0, (b.level ?? 1) - 1) * 3;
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
  } else if (building.type === 'wind_pump') {
    building.statusText = `🎡 水車灌溉中（半徑 ${getWindPumpRadius(building)} 格）`;
  } else if (building.type === 'river_dock') {
    building.statusText = '⚓ 河運碼頭啟用（商隊與遠征加成）';
  } else if (building.type === 'mountain_beacon') {
    building.statusText = '🔥 烽火警戒中（敵襲預警提前至 2 天）';
  } else if (building.type === 'border_outpost') {
    building.statusText = '🚩 待兵營調派邊境駐軍';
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
  } else if (def.isDecor) {
    building.statusText = '✨ 造景魅力生效中（免人力）';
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

export function removeReplacedWallAtTile(state: GameState, gx: number, gy: number): void {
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
    bus.emit('terrain:dirty', { gx, gy });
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
    bus.emit('terrain:dirty', { gx, gy });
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
  bus.emit('terrain:dirty', { gx, gy });
  bus.emit('hud:update');
  return true;
}

function emitBatchTerrainDirty(bus: EventBus, tiles: { x: number; y: number }[]): void {
  const seenChunks = new Set<number>();
  for (const pt of tiles) {
    const ck = ((pt.y >> 4) << 8) | (pt.x >> 4);
    if (seenChunks.has(ck)) continue;
    seenChunks.add(ck);
    bus.emit('terrain:dirty', { gx: pt.x, gy: pt.y });
  }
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
    emitBatchTerrainDirty(bus, tiles);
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
    emitBatchTerrainDirty(bus, tiles);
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
    bus.emit('terrain:dirty', { gx, gy });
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
      townie.tenureDays = 0;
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

  if (
    state.defense &&
    (building.type === 'barracks' ||
      building.type === 'watchtower' ||
      building.type === 'border_outpost')
  ) {
    if (building.type === 'watchtower' || building.type === 'border_outpost') {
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
  bus.emit('terrain:dirty', { gx: building.x, gy: building.y });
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
