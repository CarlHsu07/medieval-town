import {
  BuildingInstance,
  GameState,
  isHousingBuildingType,
  isWallBuildingType,
  ResourceCost,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { getSeasonModifiers } from '../SeasonSystem';
import { BUILDINGS } from '../ResourceDef';
import { canAfford, spendCost } from './BuildingRecipesAndStorage';
import { isRoadBuildingType } from './BuildingPlacement';
import { getCharterWallRepairCostMult } from '../CharterSystem';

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
    b.type === 'fire_tower' ||
    BUILDINGS[b.type].isDecor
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

export function isWallNeedingRepair(b: BuildingInstance): boolean {
  return (
    isWallBuildingType(b.type) &&
    typeof b.wallMaxHp === 'number' &&
    b.wallMaxHp > 0 &&
    (b.wallHp ?? b.wallMaxHp) < b.wallMaxHp
  );
}

export function needsBuildingRepair(b: BuildingInstance): boolean {
  if (!b.isConstructed || b.isOnFire || BUILDINGS[b.type].isDecor) return false;
  return Boolean(b.isDamaged) || (b.condition ?? 100) < 98 || isWallNeedingRepair(b);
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
  const def = BUILDINGS[b.type];
  b.statusText = isWallBuildingType(b.type)
    ? def.isGate
      ? '⛩️ 城門開啟（友軍通行／阻敵）'
      : '🛡️ 防線穩固'
    : b.targetWorkers === 0
      ? '已停工（未指派人力）'
      : '待機中';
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

export function getManualRepairCost(b: BuildingInstance, state?: GameState): ResourceCost {
  const applyWallDiscount = (cost: ResourceCost): ResourceCost => {
    if (!isWallBuildingType(b.type) || !state) return cost;
    const mult = getCharterWallRepairCostMult(state);
    if (mult >= 1) return cost;
    const out: ResourceCost = {};
    for (const [k, v] of Object.entries(cost) as [keyof ResourceCost, number | undefined][]) {
      if (typeof v === 'number' && v > 0) {
        out[k] = Math.max(1, Math.round(v * mult));
      }
    }
    return out;
  };
  if (isWallBuildingType(b.type) && !b.isDamaged && (b.condition ?? 100) >= 98 && isWallNeedingRepair(b)) {
    return applyWallDiscount(b.type === 'palisade' ? { log: 1, gold: 2 } : { stone: 1, gold: 3 });
  }
  if (b.isDamaged) return applyWallDiscount({ plank: 2, stone: 1, gold: 8 });
  const cond = b.condition ?? 100;
  if (cond < 45) return applyWallDiscount({ plank: 2, gold: 6 });
  return applyWallDiscount({ plank: 1, gold: 4 });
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
  if (!b || !needsBuildingRepair(b)) return false;

  const cost = getManualRepairCost(b, state);
  if (!canAfford(state, cost)) {
    const parts: string[] = [];
    if (cost.log) parts.push(`${cost.log} 原木`);
    if (cost.plank) parts.push(`${cost.plank} 木板`);
    if (cost.stone) parts.push(`${cost.stone} 石材`);
    if (cost.gold) parts.push(`${cost.gold} 金幣`);
    bus.emit('log:message', {
      message: `修繕需要 ${parts.join('、')}`,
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
    if (
      b.isConstructed &&
      !b.isDamaged &&
      !b.isOnFire &&
      !isRoadBuildingType(b.type) &&
      !BUILDINGS[b.type].isDecor
    ) {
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
    if (def.isDecor) continue;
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

