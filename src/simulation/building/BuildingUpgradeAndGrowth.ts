import {
  BuildingInstance,
  GameState,
  isHousingBuildingType,
  ResourceCost,
  ResourceType,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { getSeasonModifiers } from '../SeasonSystem';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import { spawnTownie } from '../GameState';
import { tickWildlife } from '../../world/WorldMap';
import {
  syncSlotRecipesLength,
  getWarehouseCapacity,
  getPerResourceCap,
  canStoreResource,
} from './BuildingRecipesAndStorage';
import { getRequiredSiteMaterials, hasAllSiteMaterials, getMissingSiteMaterialHint } from './BuildingPlacement';
import {
  getCharterUpgradeDurationMult,
  getCharterWallHpMult,
  getDecreeBuildSpeedMult,
} from '../CharterSystem';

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
      const nextAmt = Math.max(0, (b.outputBuffer[r.resource] ?? 0) - take);
      if (nextAmt <= 0) {
        delete b.outputBuffer[r.resource];
      } else {
        b.outputBuffer[r.resource] = nextAmt;
      }
      b.constructionDelivered[r.resource] = (b.constructionDelivered[r.resource] ?? 0) + take;
      absorbed = true;
    }
  }
  return absorbed;
}

interface ForestTilesCacheEntry {
  indices: number[];
  tileLen: number;
  tick: number;
  dirty: boolean;
}

const forestTilesCache = new WeakMap<GameState, ForestTilesCacheEntry>();

export function invalidateForestTileCache(state: GameState): void {
  const entry = forestTilesCache.get(state);
  if (entry) entry.dirty = true;
}

function getForestTileIndicesCached(state: GameState): number[] {
  const tileLen = state.tiles.length;
  const cached = forestTilesCache.get(state);
  if (
    cached &&
    !cached.dirty &&
    cached.tileLen === tileLen &&
    state.tick > 0 &&
    Math.abs(state.tick - cached.tick) < 40
  ) {
    return cached.indices;
  }
  const indices: number[] = [];
  for (let i = 0; i < tileLen; i++) {
    if (state.tiles[i].terrain === 'forest') {
      indices.push(i);
    }
  }
  forestTilesCache.set(state, {
    indices,
    tileLen,
    tick: state.tick,
    dirty: false,
  });
  return indices;
}

export function tickEnvironmentRegrowth(state: GameState, dt: number, bus?: EventBus): void {
  const treeRate = getSeasonModifiers(state.season).treeRegrowMult;
  if (treeRate > 0) {
    const forestIndices = getForestTileIndicesCached(state);
    const gain = dt * 1.8 * treeRate;
    for (let i = 0; i < forestIndices.length; i++) {
      const tile = state.tiles[forestIndices[i]];
      if (tile && tile.terrain === 'forest' && tile.treeHealth < 100) {
        tile.treeHealth = Math.min(100, tile.treeHealth + gain);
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
          b.upgradeProgress = Math.min(
            1,
            (b.upgradeProgress ?? 0) + (dt / upgDur) * 0.65 * getDecreeBuildSpeedMult(state)
          );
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
  for (const [k, v] of Object.entries(def.cost) as [keyof ResourceCost, number | undefined][]) {
    if (!v || k === 'gold') continue;
    cost[k] = Math.max(2, Math.ceil(v * mult));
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

export function getUpgradeDurationSec(b: BuildingInstance, state?: GameState): number {
  const def = BUILDINGS[b.type];
  const lvl = b.level ?? 1;
  const base = Math.max(4, def.buildTimeSec);
  const raw = lvl === 1 ? base * 2.0 : base * 3.4;
  return Math.max(4, Math.round(raw * getCharterUpgradeDurationMult(state)));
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
  if (def.wallHp) {
    b.wallMaxHp = Math.round(
      def.wallHp * (1 + Math.max(0, b.level - 1) * 0.5) * getCharterWallHpMult(state)
    );
    b.wallHp = b.wallMaxHp;
  }
  if (def.workersNeeded > 0 && b.targetWorkers > 0) {
    b.targetWorkers = Math.min(getBuildingMaxWorkers(b), b.targetWorkers + 1);
  }
  syncSlotRecipesLength(b);
  b.statusText = def.isWall
    ? def.isGate
      ? '⛩️ 城門開啟（友軍通行／阻敵）'
      : '🛡️ 防線穩固'
    : b.targetWorkers === 0 && def.workersNeeded > 0
      ? '已停工（未指派人力）'
      : '待機中';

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
  b.upgradeDurationSec = getUpgradeDurationSec(b, state);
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

