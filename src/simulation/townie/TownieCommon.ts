import {
  BuildingInstance,
  GameState,
  GridPoint,
  TownieInstance,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import { SimIndex, lookupTownie } from '../SimIndex';
import { getBuildingById } from '../BuildingSystem';
import { getSeasonModifiers } from '../SeasonSystem';
import { getNearestWarehouse, releaseJobReservations } from '../LogisticsManager';
import { getProductivityMultiplier, getWeatherInfo } from '../EconomySystem';
import { getBuildingAccessTiles, getTile, getTileRoadTier } from '../../world/WorldMap';
import { findPathToAny } from '../../world/Pathfinder';
import { getFestivalCropMult } from '../../data/festivals';

export interface TownieTenureInfo {
  days: number;
  tier: 'novice' | 'skilled' | 'master';
  label: string;
  badge: string;
  mult: number;
}

export function getTownieTenureInfo(tenureDays = 0): TownieTenureInfo {
  const days = Math.max(0, Math.floor(tenureDays));
  if (days >= 10) {
    return { days, tier: 'master', label: '匠師', badge: '👑匠師', mult: 1.16 };
  }
  if (days >= 4) {
    return { days, tier: 'skilled', label: '熟手', badge: '⭐熟手', mult: 1.08 };
  }
  return { days, tier: 'novice', label: '見習', badge: '', mult: 1.0 };
}

export const BASE_WALK_SPEED = 2.5; // tiles per second on grass

export function isBuildingIsolated(state: GameState, b: BuildingInstance, access: GridPoint[]): boolean {
  if (access.length === 0) return true;
  const hub =
    state.buildings.find((x) => x.id !== b.id && x.type === 'town_hall' && x.isConstructed) ??
    getNearestWarehouse(state, b.x, b.y);
  if (!hub || hub.id === b.id) return false;
  const hubAccess = getBuildingAccessTiles(state, hub);
  if (hubAccess.length === 0) return false;
  return findPathToAny(state, hubAccess[0], access) === null;
}

export function cancelTownieJob(state: GameState, townieId: string, index?: SimIndex): void {
  const townie = lookupTownie(state, townieId, index);
  if (!townie) return;
  releaseJobReservations(state, townie, index);

  if (townie.carrying) {
    if (!RESOURCES[townie.carrying.resource].nonWarehouse) {
      state.resources[townie.carrying.resource] += townie.carrying.amount;
    }
    townie.carrying = null;
  }

  if (
    townie.job?.kind === 'eat' &&
    townie.job.preDeducted &&
    townie.job.resource &&
    townie.job.amount
  ) {
    state.resources[townie.job.resource] =
      (state.resources[townie.job.resource] ?? 0) + townie.job.amount;
  }

  if (
    (townie.job?.kind === 'work' || townie.job?.kind === 'build') &&
    townie.job.targetBuildingId
  ) {
    const b = getBuildingById(state, townie.job.targetBuildingId, index);
    if (b) b.isWorking = false;
  }

  townie.job = null;
  townie.path = [];
  townie.state = 'IDLE';
  townie.actionTimer = 0;
  townie.idleCooldown = 0.5;
}

export function advanceAlongPath(state: GameState, townie: TownieInstance, dt: number): boolean {
  if (townie.path.length === 0) return true;

  const currentTile = getTile(state, Math.round(townie.x), Math.round(townie.y));
  const roadTier = getTileRoadTier(currentTile);
  const roadBonus = roadTier === 2 ? 1.9 : roadTier === 1 ? 1.5 : 1.0;
  const bootsBonus = (state.resources.boots ?? 0) > 0 ? 1.15 : 1.0;
  const cartBonus = townie.carrying && (state.resources.carts ?? 0) > 0 ? 1.12 : 1.0;
  const moodMult = getProductivityMultiplier(state);
  const sickMult = townie.isSick ? 0.55 : 1.0;
  let remainingMove = BASE_WALK_SPEED * roadBonus * bootsBonus * cartBonus * moodMult * sickMult * dt;

  while (remainingMove > 0 && townie.path.length > 0) {
    const next = townie.path[0];
    const dx = next.x - townie.x;
    const dy = next.y - townie.y;
    const dist = Math.hypot(dx, dy);

    if (Math.abs(dx) > 0.001) {
      townie.facing = dx - dy >= 0 ? 1 : -1;
    }

    if (dist <= remainingMove) {
      townie.x = next.x;
      townie.y = next.y;
      townie.path.shift();
      remainingMove -= dist;
    } else {
      townie.x += (dx / dist) * remainingMove;
      townie.y += (dy / dist) * remainingMove;
      remainingMove = 0;
    }
    townie.walkPhase += dt * 10 * roadBonus * bootsBonus * cartBonus;
  }

  return townie.path.length === 0;
}

export function findNearestBuildingOfTypes(
  state: GameState,
  gx: number,
  gy: number,
  types: string[],
  filter?: (b: BuildingInstance) => boolean
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire || b.unreachableCooldown > 0) continue;
    if (!types.includes(b.type)) continue;
    if (filter && !filter(b)) continue;
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

export function getTownieFatigueDrain(
  state: GameState,
  townie: TownieInstance,
  index?: SimIndex
): number {
  if (
    townie.state === 'WALK_TO_BUILD' ||
    townie.state === 'BUILDING' ||
    townie.state === 'WALK_TO_CHOP' ||
    townie.state === 'CHOPPING' ||
    townie.state === 'WALK_TO_EXTINGUISH' ||
    townie.state === 'EXTINGUISHING'
  ) {
    return 3.0;
  }
  if (townie.workBuildingId) {
    const wb = getBuildingById(state, townie.workBuildingId, index);
    if (wb) {
      const tier = BUILDINGS[wb.type].fatigueTier ?? 'medium';
      if (tier === 'heavy') return 3.0;
      if (tier === 'light') return 1.2;
      return 2.0;
    }
  }
  return 2.0;
}

export function releaseDepletedMineWorkers(
  state: GameState,
  wb: BuildingInstance,
  bus?: EventBus,
  index?: SimIndex
): void {
  const hadWorkers = (wb.targetWorkers ?? 0) > 0 || wb.assignedWorkerIds.length > 0;
  wb.isWorking = false;
  wb.targetWorkers = 0;
  wb.statusText = '⛔ 周邊礦脈已枯竭（已自動釋出人力）';
  for (const wid of wb.assignedWorkerIds) {
    const worker = lookupTownie(state, wid, index);
    if (worker && worker.workBuildingId === wb.id) {
      worker.workBuildingId = null;
    }
  }
  wb.assignedWorkerIds = [];
  if (hadWorkers && bus) {
    bus.emit('log:message', {
      message: `⛏️ 「${BUILDINGS[wb.type].name}」周邊礦脈已採盡，已自動釋出人力投入其他工作！`,
      category: 'info',
      gx: wb.x + wb.width * 0.5,
      gy: wb.y + wb.height * 0.5,
    });
    bus.emit('hud:update');
  }
}

export function isSoilCropBuilding(type: BuildingInstance['type']): boolean {
  return type === 'farm' || type === 'herb_garden' || type === 'vineyard';
}

export function hasWindPumpIrrigation(state: GameState, wb: BuildingInstance): boolean {
  const cx = wb.x + wb.width * 0.5;
  const cy = wb.y + wb.height * 0.5;
  for (const b of state.buildings) {
    if (b.type !== 'wind_pump' || !b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const rad = (BUILDINGS.wind_pump.irrigationRadius ?? 10) + Math.max(0, (b.level ?? 1) - 1) * 3;
    if (Math.hypot(b.x + b.width * 0.5 - cx, b.y + b.height * 0.5 - cy) <= rad) {
      return true;
    }
  }
  return false;
}

export function getCropSiteModifiers(
  state: GameState,
  wb: BuildingInstance
): {
  isCrop: boolean;
  isSoilCrop: boolean;
  seasonRate: number;
  speedMult: number;
  yieldMult: number;
  hasWellIrrigation: boolean;
  hasWindPumpIrrigation: boolean;
} {
  const isSoil = isSoilCropBuilding(wb.type);
  const isCrop = isSoil || wb.type === 'apiary';
  if (!isCrop) {
    return {
      isCrop: false,
      isSoilCrop: false,
      seasonRate: 1,
      speedMult: 1,
      yieldMult: 1,
      hasWellIrrigation: false,
      hasWindPumpIrrigation: false,
    };
  }
  const baseSeasonRate = getSeasonModifiers(state.season).cropRateMult;
  const bloomMult = state.almanac?.activeEvent?.id === 'spring_bloom' ? 1.15 : 1.0;
  if (baseSeasonRate <= 0) {
    return {
      isCrop: true,
      isSoilCrop: isSoil,
      seasonRate: 0,
      speedMult: 0,
      yieldMult: 1,
      hasWellIrrigation: false,
      hasWindPumpIrrigation: false,
    };
  }
  if (!isSoil) {
    const festCropMult = getFestivalCropMult(state);
    return {
      isCrop: true,
      isSoilCrop: false,
      seasonRate: baseSeasonRate * bloomMult,
      speedMult: baseSeasonRate * bloomMult * festCropMult,
      yieldMult: 1,
      hasWellIrrigation: false,
      hasWindPumpIrrigation: false,
    };
  }

  const fertility = wb.soilFertility ?? 80;
  const soilSpeedMult = fertility >= 85 ? 1.15 : fertility < 45 ? 0.75 : 1.0;
  let yieldMult = fertility >= 85 ? 1.5 : fertility < 45 ? 0.5 : 1.0;
  if ((wb.pestDaysLeft ?? 0) > 0) {
    yieldMult *= 0.5;
  }

  const weather = getWeatherInfo(state.weather);
  let weatherMult = weather.cropSpeedMult;
  const hasPump = hasWindPumpIrrigation(state, wb);
  let hasWellIrrigation = false;
  if (state.weather === 'drought') {
    if (hasPump) {
      weatherMult = 1.0;
    } else {
      const cx = wb.x + wb.width * 0.5;
      const cy = wb.y + wb.height * 0.5;
      hasWellIrrigation = state.buildings.some(
        (b) =>
          b.type === 'well' &&
          b.isConstructed &&
          !b.isDamaged &&
          Math.hypot(b.x + 0.5 - cx, b.y + 0.5 - cy) <= 6.5
      );
      if (hasWellIrrigation) weatherMult = 0.92;
    }
  }

  const pumpSpeedMult = hasPump ? 1.15 : 1.0;
  const festCropMult = getFestivalCropMult(state);

  return {
    isCrop: true,
    isSoilCrop: true,
    seasonRate: baseSeasonRate * bloomMult,
    speedMult: baseSeasonRate * bloomMult * weatherMult * soilSpeedMult * pumpSpeedMult * festCropMult,
    yieldMult,
    hasWellIrrigation,
    hasWindPumpIrrigation: hasPump,
  };
}

