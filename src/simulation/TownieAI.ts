import { BuildingInstance, GameState, GridPoint, isHousingBuildingType, ResourceType, TownieInstance } from '../core/types';
import { EventBus } from '../core/EventBus';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import {
  addGoldCapped,
  canAfford,
  canStoreResource,
  completeBuildingConstruction,
  completeBuildingRepair,
  completeBuildingUpgrade,
  getArtisanRepairCost,
  getBuildingById,
  getMissingSiteMaterialHint,
  getRecipeForSlot,
  getRequiredSiteMaterials,
  hasAllSiteMaterials,
  isRoadBuildingType,
  spendCost,
  syncSeasonalFestivalRotation,
} from './BuildingSystem';
import { getSeasonModifiers } from './SeasonSystem';
import {
  absorbSelfUpgradeMaterials,
  addBufferAmount,
  findBestHaulJob,
  findBuildingToConstruct,
  findMilitarySupplyJob,
  findOwnBuildingSupplyJob,
  findSiteSupplyJob,
  findTradingPostStagingJob,
  getBufferAmount,
  getNearestFoodHub,
  getNearestWarehouse,
  rebalanceWorkers,
  reconcileLogisticsReservations,
  releaseJobReservations,
  tryCreateSupplyJob,
} from './LogisticsManager';
import { onTradingPostDeliveryArrived } from './TradeSystem';
import { getProductivityMultiplier, getToolsEfficiencyInfo, getWeatherInfo } from './EconomySystem';
import {
  canTakeRoutineBreak,
  pickReliefCoverBuilding,
  tryAssignShelter,
} from './townie/TownieShiftsAndDefense';
import {
  consumeNearbyDeposit,
  findNearestForestTile,
  findNearestWalkableTile,
  findNearestWildlife,
  getBuildingAccessTiles,
  getNearbyDepositSummary,
  getTile,
  getTileRoadTier,
  isTileWalkable,
} from '../world/WorldMap';
import { findPathToAny } from '../world/Pathfinder';

const BASE_WALK_SPEED = 2.5; // tiles per second on grass

function isBuildingIsolated(state: GameState, b: BuildingInstance, access: GridPoint[]): boolean {
  if (access.length === 0) return true;
  const hub =
    state.buildings.find((x) => x.id !== b.id && x.type === 'town_hall' && x.isConstructed) ??
    getNearestWarehouse(state, b.x, b.y);
  if (!hub || hub.id === b.id) return false;
  const hubAccess = getBuildingAccessTiles(state, hub);
  if (hubAccess.length === 0) return false;
  return findPathToAny(state, hubAccess[0], access) === null;
}

export function cancelTownieJob(state: GameState, townieId: string): void {
  const townie = state.townies.find((t) => t.id === townieId);
  if (!townie) return;
  releaseJobReservations(state, townie);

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
    const b = getBuildingById(state, townie.job.targetBuildingId);
    if (b) b.isWorking = false;
  }

  townie.job = null;
  townie.path = [];
  townie.state = 'IDLE';
  townie.actionTimer = 0;
  townie.idleCooldown = 0.5;
}

function advanceAlongPath(state: GameState, townie: TownieInstance, dt: number): boolean {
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

function findNearestBuildingOfTypes(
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

function getTownieFatigueDrain(state: GameState, townie: TownieInstance): number {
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
    const wb = getBuildingById(state, townie.workBuildingId);
    if (wb) {
      const tier = BUILDINGS[wb.type].fatigueTier ?? 'medium';
      if (tier === 'heavy') return 3.0;
      if (tier === 'light') return 1.2;
      return 2.0;
    }
  }
  return 2.0;
}

function releaseDepletedMineWorkers(
  state: GameState,
  wb: BuildingInstance,
  bus?: EventBus
): void {
  const hadWorkers = (wb.targetWorkers ?? 0) > 0 || wb.assignedWorkerIds.length > 0;
  wb.isWorking = false;
  wb.targetWorkers = 0;
  wb.statusText = '⛔ 周邊礦脈已枯竭（已自動釋出人力）';
  for (const wid of wb.assignedWorkerIds) {
    const worker = state.townies.find((t) => t.id === wid);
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

function isSoilCropBuilding(type: BuildingInstance['type']): boolean {
  return type === 'farm' || type === 'herb_garden' || type === 'vineyard';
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
} {
  const isSoil = isSoilCropBuilding(wb.type);
  const isCrop = isSoil || wb.type === 'apiary';
  if (!isCrop) {
    return { isCrop: false, isSoilCrop: false, seasonRate: 1, speedMult: 1, yieldMult: 1, hasWellIrrigation: false };
  }
  const baseSeasonRate = getSeasonModifiers(state.season).cropRateMult;
  const bloomMult = state.almanac?.activeEvent?.id === 'spring_bloom' ? 1.15 : 1.0;
  if (baseSeasonRate <= 0) {
    return { isCrop: true, isSoilCrop: isSoil, seasonRate: 0, speedMult: 0, yieldMult: 1, hasWellIrrigation: false };
  }
  if (!isSoil) {
    return {
      isCrop: true,
      isSoilCrop: false,
      seasonRate: baseSeasonRate * bloomMult,
      speedMult: baseSeasonRate * bloomMult,
      yieldMult: 1,
      hasWellIrrigation: false,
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
  let hasWellIrrigation = false;
  if (state.weather === 'drought') {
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

  return {
    isCrop: true,
    isSoilCrop: true,
    seasonRate: baseSeasonRate * bloomMult,
    speedMult: baseSeasonRate * bloomMult * weatherMult * soilSpeedMult,
    yieldMult,
    hasWellIrrigation,
  };
}

function tryDispatchHaulWithFallback(
  state: GameState,
  townie: TownieInstance,
  buildJob: (excludeSrcIds: Set<string>) => ReturnType<typeof findBestHaulJob>
): boolean {
  const excludeSrcIds = new Set<string>();
  for (let attempt = 0; attempt < 3; attempt++) {
    const job = buildJob(excludeSrcIds);
    if (!job || !job.sourceBuildingId) return false;
    const src = getBuildingById(state, job.sourceBuildingId);
    if (!src) {
      townie.job = job;
      releaseJobReservations(state, townie);
      townie.job = null;
      excludeSrcIds.add(job.sourceBuildingId);
      continue;
    }
    const access = getBuildingAccessTiles(state, src);
    const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
    if (path !== null) {
      townie.job = job;
      townie.path = path;
      townie.state = 'WALK_TO_PICKUP';
      return true;
    }
    townie.job = job;
    releaseJobReservations(state, townie);
    townie.job = null;
    excludeSrcIds.add(src.id);
    if (isBuildingIsolated(state, src, access)) {
      src.unreachableCooldown = 4;
    }
  }
  return false;
}

function assignNextTask(state: GameState, townie: TownieInstance, bus?: EventBus): void {
  const rx = Math.round(townie.x);
  const ry = Math.round(townie.y);
  if (!isTileWalkable(state, rx, ry)) {
    const safe = findNearestWalkableTile(state, townie.x, townie.y, 4);
    if (safe) {
      townie.x = safe.x;
      townie.y = safe.y;
      townie.prevX = safe.x;
      townie.prevY = safe.y;
    }
  }
  const isWorker = (townie.roleType ?? 'worker') === 'worker';

  // 1. Hunger check: eat most perishable food first (raw_meat -> fish -> bread -> sausage -> cured_meat -> smoked_fish)
  if (townie.hunger >= 80) {
    const hub = getNearestFoodHub(state, townie.x, townie.y);
    const eatOrder: ResourceType[] = [
      'milk',
      'grapes',
      'raw_meat',
      'fish',
      'grape_juice',
      'bread',
      'sausage',
      'cheese',
      'cured_meat',
      'smoked_fish',
      'honey',
    ];
    const resMap = state.resources as Record<ResourceType, number>;
    const foodRes = eatOrder.find((r) => (resMap[r] ?? 0) > 0);
    if (hub && foodRes) {
      const access = getBuildingAccessTiles(state, hub);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        resMap[foodRes] = Math.max(0, (resMap[foodRes] ?? 0) - 1);
        townie.job = {
          kind: 'eat',
          targetBuildingId: hub.id,
          resource: foodRes,
          amount: 1,
          preDeducted: true,
        };
        townie.path = path;
        townie.state = 'WALK_TO_EAT';
        bus?.emit('hud:update');
        return;
      }
    } else {
      state.economy.hungryCountThisDay += 1;
      townie.hunger = 55;
      if (!townie.isSick && state.day >= 2 && (townie.herbShieldDays ?? 0) <= 0 && Math.random() < 0.05) {
        townie.isSick = true;
      }
    }
  }

  // 1.1. Sickness check -> seek Infirmary first, else fallback to buying herbs at Herbary
  if (townie.isSick) {
    const infirmary = findNearestBuildingOfTypes(
      state,
      townie.x,
      townie.y,
      ['infirmary'],
      (b) =>
        b.assignedWorkerIds.length > 0 &&
        ((b.inputBuffer.herbs ?? 0) > 0 || (state.resources.herbs ?? 0) > 0)
    );
    if (infirmary) {
      const access = getBuildingAccessTiles(state, infirmary);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'heal', targetBuildingId: infirmary.id };
        townie.path = path;
        townie.state = 'WALK_TO_HEAL';
        return;
      }
    }

    const herbary = findNearestBuildingOfTypes(
      state,
      townie.x,
      townie.y,
      ['herbary'],
      (b) => (b.inputBuffer.herbs ?? 0) > 0 && b.assignedWorkerIds.length > 0 && (b.targetWorkers ?? 2) > 0
    );
    if (herbary) {
      const access = getBuildingAccessTiles(state, herbary);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'herbary', targetBuildingId: herbary.id };
        townie.path = path;
        townie.state = 'WALK_TO_HERBARY';
        return;
      }
    }
  }

  // 1.12. Town alarm active -> non-combat citizens head to nearest shelter
  if (state.defense?.alarmActive && tryAssignShelter(state, townie)) {
    return;
  }

  // 1.15. Citizens visit Herbary on their own to buy preventative herbs
  if (!townie.isSick && (townie.herbShieldDays ?? 0) <= 0 && Math.random() < (isWorker ? 0.15 : 0.35)) {
    const herbary = findNearestBuildingOfTypes(
      state,
      townie.x,
      townie.y,
      ['herbary'],
      (b) => (b.inputBuffer.herbs ?? 0) > 0 && b.assignedWorkerIds.length > 0 && (b.targetWorkers ?? 2) > 0
    );
    if (herbary) {
      const access = getBuildingAccessTiles(state, herbary);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'herbary', targetBuildingId: herbary.id };
        townie.path = path;
        townie.state = 'WALK_TO_HERBARY';
        return;
      }
    }
  }

  // Homemakers stay around home / neighborhood & fetch household heating fuel (charcoal/log) directly from warehouse
  if (!isWorker) {
    const home = getBuildingById(state, townie.homeBuildingId);
    if (home && home.isConstructed && !home.isDamaged && !home.isOnFire && home.unreachableCooldown <= 0) {
      const fuelCap = 4 + Math.max(0, (home.level ?? 1) - 1) * 2;
      const curFuel =
        (home.inputBuffer.charcoal ?? 0) +
        (home.inputBuffer.log ?? 0) +
        (home.reservedIn.charcoal ?? 0) +
        (home.reservedIn.log ?? 0);
      if (curFuel < fuelCap) {
        const isWinter = state.season === 'winter';
        const fuelRes =
          (state.resources.charcoal ?? 0) > (isWinter ? 0 : 8)
            ? 'charcoal'
            : (state.resources.log ?? 0) > (isWinter ? 10 : 18)
              ? 'log'
              : null;
        if (fuelRes) {
          const wh = getNearestWarehouse(state, townie.x, townie.y);
          if (wh) {
            const access = getBuildingAccessTiles(state, wh);
            const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
            if (path !== null) {
              const takeAmt = Math.min(2, fuelCap - curFuel, state.resources[fuelRes] ?? 0);
              if (takeAmt > 0) {
                addBufferAmount(home.reservedIn, fuelRes, takeAmt);
                townie.job = {
                  kind: 'haul',
                  sourceBuildingId: wh.id,
                  targetBuildingId: home.id,
                  resource: fuelRes,
                  amount: takeAmt,
                };
                townie.path = path;
                townie.state = 'WALK_TO_PICKUP';
                return;
              }
            }
          }
        }
      }

      const distHome = Math.hypot(home.x + 1 - townie.x, home.y + 1 - townie.y);
      if (distHome > 4) {
        const access = getBuildingAccessTiles(state, home);
        const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
        if (path !== null) {
          townie.job = { kind: 'rest', targetBuildingId: home.id };
          townie.path = path;
          townie.state = 'WALK_TO_REST';
          return;
        }
      }
    }
    townie.energy = Math.min(100, (townie.energy ?? 100) + 10);
    townie.idleCooldown = 2.0;
    return;
  }

  // 1.2. Fire emergency dispatch
  const myWork = townie.workBuildingId ? getBuildingById(state, townie.workBuildingId) : undefined;
  const burning = state.buildings.find((b) => b.isOnFire);
  if (burning) {
    const isFirefighter =
      myWork?.type === 'fire_tower' &&
      myWork.isConstructed &&
      !myWork.isDamaged &&
      !myWork.isOnFire;
    const activeExtinguishers = state.townies.filter(
      (t) =>
        (t.state === 'WALK_TO_EXTINGUISH' || t.state === 'EXTINGUISHING') &&
        t.job?.targetBuildingId === burning.id
    ).length;
    if (isFirefighter || (!myWork && activeExtinguishers < 2) || activeExtinguishers === 0) {
      const access = getBuildingAccessTiles(state, burning);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        if (isFirefighter && myWork && (myWork.outputBuffer.water ?? 0) > 0) {
          myWork.outputBuffer.water = (myWork.outputBuffer.water ?? 1) - 1;
          townie.carrying = { resource: 'water', amount: 1 };
        }
        townie.job = { kind: 'build', targetBuildingId: burning.id };
        townie.path = path;
        townie.state = 'WALK_TO_EXTINGUISH';
        return;
      }
    }
  }

  // 1.25. Staggered rest at nearest Labor Camp (bunkhouse) or Home when fatigued
  if ((townie.energy ?? 100) <= 15 && canTakeRoutineBreak(state, townie, 'rest')) {
    const home = getBuildingById(state, townie.homeBuildingId);
    const camp = findNearestBuildingOfTypes(state, townie.x, townie.y, ['labor_camp']);
    let restHub: BuildingInstance | undefined = home ?? undefined;
    if (camp) {
      const campDist = Math.hypot(camp.x + 0.5 - townie.x, camp.y + 0.5 - townie.y);
      const homeDist = home
        ? Math.hypot(home.x + home.width * 0.5 - townie.x, home.y + home.height * 0.5 - townie.y)
        : Infinity;
      if (campDist < homeDist) restHub = camp;
    }
    if (!restHub) {
      restHub = getNearestFoodHub(state, townie.x, townie.y) ?? undefined;
    }
    if (restHub) {
      const access = getBuildingAccessTiles(state, restHub);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'rest', targetBuildingId: restHub.id };
        townie.path = path;
        townie.state = 'WALK_TO_REST';
        return;
      }
    }
    townie.energy = 60;
  }

  // 1.28. Periodic Day-off / Leisure when leisureNeed accumulates (staggered shift guard)
  if ((townie.leisureNeed ?? 0) >= 85 && canTakeRoutineBreak(state, townie, 'leisure')) {
    const leisureSpot =
      findNearestBuildingOfTypes(state, townie.x, townie.y, [
        'arena',
        'grand_plaza',
        'cathedral',
        'festival_pillar',
        'tavern',
        'bathhouse',
        'church',
        'market',
      ]) ??
      getBuildingById(state, townie.homeBuildingId) ??
      null;
    if (leisureSpot) {
      const access = getBuildingAccessTiles(state, leisureSpot);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'leisure', targetBuildingId: leisureSpot.id };
        townie.path = path;
        townie.state = 'WALK_TO_LEISURE';
        return;
      }
    }
    townie.leisureNeed = 0;
  }

  // 1.3. Repair & preventive maintenance dispatch (consumes planks/stone/gold for artisans!)
  const isRepairArtisan =
    myWork?.type === 'repair_workshop' &&
    myWork.isConstructed &&
    !myWork.isDamaged &&
    !myWork.isOnFire &&
    (myWork.targetWorkers ?? 1) > 0;

  if (isRepairArtisan) {
    const repairTargets = state.buildings
      .filter(
        (b) =>
          b.isConstructed &&
          !b.isOnFire &&
          !isRoadBuildingType(b.type) &&
          (b.isDamaged || (b.condition ?? 100) < 75)
      )
      .sort((a, b) => {
        if (Boolean(a.isDamaged) !== Boolean(b.isDamaged)) return a.isDamaged ? -1 : 1;
        return (a.condition ?? 100) - (b.condition ?? 100);
      });

    let blockedByCost = false;
    for (const target of repairTargets) {
      const busy = state.townies.some(
        (t) =>
          (t.state === 'WALK_TO_REPAIR' || t.state === 'REPAIRING') &&
          t.job?.targetBuildingId === target.id
      );
      if (busy) continue;
      const repCost = getArtisanRepairCost(target);
      if (!canAfford(state, repCost)) {
        blockedByCost = true;
        continue;
      }
      const access = getBuildingAccessTiles(state, target);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'repair', targetBuildingId: target.id };
        townie.path = path;
        townie.state = 'WALK_TO_REPAIR';
        myWork!.statusText = `🧰 前往修繕「${BUILDINGS[target.type].name}」`;
        return;
      }
    }
    myWork!.statusText = blockedByCost
      ? '⚠️ 缺木板/石材/金幣暫停修繕'
      : '🧰 巡檢中（建物狀態良好）';
  } else {
    const damaged = state.buildings.find((b) => b.isDamaged && !b.isOnFire);
    if (damaged) {
      const activeRepairers = state.townies.filter(
        (t) =>
          (t.state === 'WALK_TO_REPAIR' || t.state === 'REPAIRING') &&
          t.job?.targetBuildingId === damaged.id
      ).length;
      const repCost = getArtisanRepairCost(damaged);
      if (
        activeRepairers < 1 &&
        (!myWork || myWork.id === damaged.id || myWork.isDamaged) &&
        canAfford(state, repCost)
      ) {
        const access = getBuildingAccessTiles(state, damaged);
        const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
        if (path !== null) {
          townie.job = { kind: 'repair', targetBuildingId: damaged.id };
          townie.path = path;
          townie.state = 'WALK_TO_REPAIR';
          return;
        }
      }
    }
  }

  // 1.5. Building construction & upgrade priority
  const site = findBuildingToConstruct(state, townie.x, townie.y);
  if (site) {
    const alreadyHasBuilder = state.townies.some(
      (t) =>
        t.id !== townie.id &&
        t.job?.kind === 'build' &&
        t.job.targetBuildingId === site.id
    );
    if (!townie.workBuildingId || !alreadyHasBuilder) {
      const access = getBuildingAccessTiles(state, site);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = { kind: 'build', targetBuildingId: site.id };
        townie.path = path;
        townie.state = 'WALK_TO_BUILD';
        site.statusText = site.isUpgrading
          ? `⬆️ 升級施工中 (${Math.floor((site.upgradeProgress ?? 0) * 100)}%)`
          : `居民前往施工 (${Math.floor(site.constructionProgress * 100)}%)`;
        return;
      } else if (isBuildingIsolated(state, site, access)) {
        site.unreachableCooldown = 4;
        site.statusText = '無法抵達工地！';
      }
    }
  }

  // 2. Assigned workplace task (or temporary relief cover when assigned workers are on rest/leave)
  const effectiveWorkId =
    townie.workBuildingId ??
    townie.coverBuildingId ??
    pickReliefCoverBuilding(state, townie)?.id ??
    null;

  if (effectiveWorkId) {
    const wb = getBuildingById(state, effectiveWorkId);
    if (wb && wb.isConstructed && !wb.isOnFire && !wb.isDamaged) {
      const def = BUILDINGS[wb.type];
      const slotIdx = Math.max(0, wb.assignedWorkerIds.indexOf(townie.id));
      const activeRecipe = getRecipeForSlot(wb, slotIdx);
      const levelOutMax = def.outputMax + Math.max(0, (wb.level ?? 1) - 1) * 3;
      if ((wb.targetWorkers ?? def.workersNeeded) === 0) {
        if (!wb.statusText.includes('枯竭')) {
          wb.statusText = '已停工（未指派人力）';
        }
      } else if (wb.isUpgrading) {
        absorbSelfUpgradeMaterials(wb);
        if (hasAllSiteMaterials(wb)) {
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.job = { kind: 'build', targetBuildingId: wb.id };
            townie.path = path;
            townie.state = 'WALK_TO_BUILD';
            wb.statusText = `⬆️ 升級施工中 (${Math.floor((wb.upgradeProgress ?? 0) * 100)}%)`;
            return;
          }
        } else {
          // Help haul missing materials for own building upgrade directly (with warehouse fallback!)
          if (
            tryDispatchHaulWithFallback(state, townie, (excl) =>
              findOwnBuildingSupplyJob(state, townie, wb, excl)
            )
          ) {
            return;
          }
          // Avoid drifting into unrelated town hauling while own upgrade lacks materials in global stock
          const freeWorkers = state.townies.filter(
            (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null
          ).length;
          if (freeWorkers > 0) {
            townie.idleCooldown = 0.8;
            return;
          }
        }
      } else if (def.isPassiveProducer) {
        if (wb.type === 'fire_tower') {
          const waterBuckets = wb.outputBuffer.water ?? 0;
          wb.statusText = burning
            ? '🚒 消防員出勤滅火中'
            : `🚒 警戒守望中（蓄水 ${waterBuckets} 桶）`;
        }
      } else if (wb.type === 'trading_post') {
        const tpJob = findTradingPostStagingJob(state, townie, wb);
        if (tpJob && tpJob.sourceBuildingId) {
          const src = getBuildingById(state, tpJob.sourceBuildingId);
          if (src) {
            const access = getBuildingAccessTiles(state, src);
            const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
            if (path !== null) {
              townie.job = tpJob;
              townie.path = path;
              townie.state = 'WALK_TO_PICKUP';
              wb.statusText = `📦 調度商站物資中 (${RESOURCES[tpJob.resource!].name})`;
              return;
            }
          }
          releaseJobReservations(state, { ...townie, job: tpJob });
        }
        const merchants = state.trade?.activeMerchants ?? (state.trade?.activeMerchant ? [state.trade.activeMerchant] : []);
        if (merchants.length > 0) {
          const m = merchants[0];
          const leftDays = Math.max(1, m.departureDay - state.day);
          wb.statusText =
            merchants.length > 1
              ? `🐎 接待 ${merchants.length} 支商隊（剩 ${leftDays} 天）`
              : `🐎 接待「${m.name}」商隊（剩 ${leftDays} 天）`;
        } else {
          const wait = Math.max(1, (state.trade?.nextArrivalDay ?? state.day + 1) - state.day);
          wb.statusText = `🏕️ 驛站待命中（${wait} 天後商隊來訪）`;
        }
      } else if (wb.type === 'infirmary') {
        const sickWait = state.townies.some((t) => t.isSick);
        const herbsAvail = (wb.inputBuffer.herbs ?? 0) > 0 || (state.resources.herbs ?? 0) > 0;
        wb.statusText = sickWait
          ? herbsAvail
            ? '🩺 診療病患中'
            : '⚠️ 缺少藥草治療病患'
          : '🩺 醫館待診中（住民健康）';
      } else if (wb.type === 'herbary') {
        const herbsStock = (wb.inputBuffer.herbs ?? 0) + (state.resources.herbs ?? 0);
        wb.statusText =
          herbsStock > 0
            ? `🌿 藥師駐店應診中（庫存 ${wb.inputBuffer.herbs ?? 0} 草藥）`
            : '⚠️ 藥草鋪待補貨藥草';
      } else if (wb.type === 'church' || wb.type === 'cathedral') {
        wb.statusText =
          wb.type === 'cathedral'
            ? '🕍 大主教主持祈禱（信仰庇佑運作中）'
            : '⛪ 神職人員駐堂祈禱（信仰庇佑運作中）';
      } else if (wb.type === 'market') {
        wb.statusText = '🎪 市集商販駐攤營業中';
      } else if (wb.type === 'town_hall') {
        wb.statusText = '🏰 政務官駐廳理政與徵稅中';
      } else if (wb.type === 'exchequer') {
        wb.statusText = '🏛️ 官員核計稅務、管理金庫與平抑通膨中';
      } else if (wb.type === 'barracks') {
        if (
          tryDispatchHaulWithFallback(state, townie, (excl) =>
            findMilitarySupplyJob(state, townie, wb, excl)
          )
        ) {
          return;
        }
        // Keep barracks personnel in district rather than wandering away to haul civilian wheat/logs
        townie.idleCooldown = 1.0;
        return;
      } else if (wb.type === 'repair_workshop') {
        // Status already updated in 1.3 above
      } else if (wb.type === 'woodcutter' && def.isGatherer && activeRecipe?.output) {
        const outRes = activeRecipe.output.resource;
        const outCount = getBufferAmount(wb.outputBuffer, outRes);
        if (!canStoreResource(state, outRes)) {
          wb.statusText = '倉庫已滿，暫停生產';
        } else if (outCount < levelOutMax) {
          const forestTile = findNearestForestTile(state, wb.x, wb.y, 12);
          if (forestTile) {
            const path = findPathToAny(state, { x: townie.x, y: townie.y }, [forestTile]);
            if (path !== null) {
              townie.job = {
                kind: 'chop',
                targetBuildingId: wb.id,
                targetTile: forestTile,
                resource: 'log',
                amount: activeRecipe.output.amount,
              };
              townie.path = path;
              townie.state = 'WALK_TO_CHOP';
              wb.statusText = '前往伐木';
              return;
            }
          } else {
            wb.statusText = '附近無成熟森林（等待再生）';
          }
        } else {
          wb.statusText = '原木輸出槽已滿';
        }
      } else if (def.isHunter && activeRecipe?.output) {
        const hasArrows = (state.resources.arrows ?? 0) > 0;
        const mainOut = activeRecipe.output;
        const extraOut = activeRecipe.extraOutput;
        const mainAmt = hasArrows ? mainOut.amount : Math.min(2, mainOut.amount);
        const mainCount = getBufferAmount(wb.outputBuffer, mainOut.resource);
        const extraCount = extraOut ? getBufferAmount(wb.outputBuffer, extraOut.resource) : 0;
        const canStoreAll =
          canStoreResource(state, mainOut.resource) &&
          (!extraOut || canStoreResource(state, extraOut.resource));

        if (!canStoreAll) {
          wb.statusText = '倉庫已滿，暫停生產';
        } else if (mainCount >= levelOutMax || (extraOut && extraCount >= levelOutMax)) {
          wb.statusText = '獵獲輸出槽已滿';
        } else {
          const animal = findNearestWildlife(state, wb.x, wb.y, 20);
          const huntPt = animal
            ? { x: Math.round(animal.x), y: Math.round(animal.y) }
            : findNearestForestTile(state, wb.x, wb.y, 14);
          if (huntPt) {
            const path = findPathToAny(state, { x: townie.x, y: townie.y }, [huntPt]);
            if (path !== null) {
              townie.job = {
                kind: 'hunt',
                targetBuildingId: wb.id,
                targetTile: huntPt,
                targetAnimalId: animal?.id,
                resource: mainOut.resource,
                amount: mainAmt,
                extraResource: extraOut?.resource,
                extraAmount: extraOut?.amount,
                usedArrow: hasArrows,
              };
              townie.path = path;
              townie.state = 'WALK_TO_HUNT';
              wb.statusText = hasArrows
                ? animal
                  ? '🏹 追蹤林間獵物中'
                  : '🏹 巡邏林地狩獵中'
                : '⚠️ 缺箭矢（陷阱慢速狩獵）';
              return;
            }
          } else {
            wb.statusText = '附近無森林可狩獵';
          }
        }
      } else if (activeRecipe) {
        const out = activeRecipe.output;
        const canStoreOut = out ? canStoreResource(state, out.resource) : true;
        const hasSpace = out
          ? getBufferAmount(wb.outputBuffer, out.resource) + out.amount <= levelOutMax
          : true;

        let hasInputs = true;
        let missingHint = '';
        if (activeRecipe.inputs && activeRecipe.inputs.length > 0) {
          const primaryIng = activeRecipe.inputs[0];
          const primaryAvail = getBufferAmount(wb.inputBuffer, primaryIng.resource);
          const altOk =
            activeRecipe.altInput &&
            getBufferAmount(wb.inputBuffer, activeRecipe.altInput.resource) >=
              activeRecipe.altInput.amount;

          const missing: string[] = [];
          if (primaryAvail < primaryIng.amount && !altOk) {
            const altText = activeRecipe.altInput
              ? `/${RESOURCES[activeRecipe.altInput.resource].name}`
              : '';
            missing.push(`${RESOURCES[primaryIng.resource].name}${altText}`);
          }
          for (let k = 1; k < activeRecipe.inputs.length; k++) {
            const ing = activeRecipe.inputs[k];
            if (getBufferAmount(wb.inputBuffer, ing.resource) < ing.amount) {
              missing.push(RESOURCES[ing.resource].name);
            }
          }
          if (missing.length > 0) {
            hasInputs = false;
            missingHint = missing.join(' + ');
          }
        } else if (activeRecipe.input) {
          const hasPrimary =
            getBufferAmount(wb.inputBuffer, activeRecipe.input.resource) >=
            activeRecipe.input.amount;
          const hasAlt = activeRecipe.altInput
            ? getBufferAmount(wb.inputBuffer, activeRecipe.altInput.resource) >=
              activeRecipe.altInput.amount
            : false;
          if (!hasPrimary && !hasAlt) {
            hasInputs = false;
            const altHint = activeRecipe.altInput
              ? ` / ${RESOURCES[activeRecipe.altInput.resource].name}`
              : '';
            missingHint = `${RESOURCES[activeRecipe.input.resource].name}${altHint}`;
          }
        }

        const cropMod = getCropSiteModifiers(state, wb);
        const compostMissingHouse =
          wb.type === 'compost_yard' &&
          !state.buildings.some((b) => isHousingBuildingType(b.type) && b.isConstructed);

        let depositExhausted = false;
        if (def.requiresDeposit) {
          const recId = 'id' in activeRecipe ? activeRecipe.id : undefined;
          const mineDeps =
            (wb.type === 'iron_mine' || wb.type === 'gold_mine') && recId === 'mine_stone'
              ? (['stone'] as const)
              : def.requiresDeposit;
          const summary = getNearbyDepositSummary(
            state,
            wb.x,
            wb.y,
            wb.width,
            wb.height,
            mineDeps as any,
            3
          );
          if (summary.total <= 0) {
            depositExhausted = true;
          }
        }

        if (depositExhausted) {
          releaseDepletedMineWorkers(state, wb, bus);
        } else if (!canStoreOut && out) {
          wb.statusText = '倉庫已滿，暫停生產';
        } else if (compostMissingHouse) {
          wb.statusText = '需先有已完工民宅才可收肥';
        } else if (cropMod.isCrop && cropMod.seasonRate <= 0) {
          wb.isWorking = false;
          wb.statusText = '❄️ 冬季休耕（春天恢復）';
        } else if (!hasSpace && out) {
          wb.statusText = `輸出槽已滿 (${RESOURCES[out.resource].name})`;
        } else if (!hasInputs) {
          wb.statusText = `等待原料: ${missingHint}`;
          if (
            tryDispatchHaulWithFallback(state, townie, (excl) =>
              findOwnBuildingSupplyJob(state, townie, wb, excl)
            )
          ) {
            return;
          }
        } else {
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.job = {
              kind: 'work',
              targetBuildingId: wb.id,
              recipeId: 'id' in activeRecipe ? activeRecipe.id : undefined,
            };
            townie.path = path;
            townie.state = 'WALK_TO_WORK';
            wb.statusText = '工人前往上工';
            return;
          } else if (isBuildingIsolated(state, wb, access)) {
            wb.unreachableCooldown = 4;
            wb.statusText = '無法抵達建築！';
          }
        }
      }
    }
  }

  // 2.5 Emergency site/upgrade supply backup if zero free carriers exist (so unstaffed upgrades never stall)
  if (townie.workBuildingId) {
    const wb = getBuildingById(state, townie.workBuildingId);
    const keepStation =
      wb?.type === 'barracks' ||
      wb?.type === 'fire_tower' ||
      wb?.type === 'infirmary' ||
      wb?.type === 'church' ||
      wb?.type === 'cathedral';
    if (!keepStation) {
      const freeCarrierCount = state.townies.filter(
        (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null && !t.coverBuildingId
      ).length;
      if (
        freeCarrierCount === 0 &&
        tryDispatchHaulWithFallback(state, townie, (excl) =>
          findSiteSupplyJob(state, townie, excl)
        )
      ) {
        return;
      }
    }
  }

  // 3. Logistics hauling (with source fallback)
  if (
    tryDispatchHaulWithFallback(state, townie, (excl) =>
      findBestHaulJob(state, townie, { excludeSrcIds: excl })
    )
  ) {
    return;
  }

  townie.idleCooldown = 0.8;
}

export function tickTownies(state: GameState, bus: EventBus, dt: number): void {
  rebalanceWorkers(state);
  if (state.tick % 25 === 0) {
    reconcileLogisticsReservations(state);
  }
  if (state.tick % 30 === 0) {
    syncSeasonalFestivalRotation(state, false);
  }
  const moodMult = getProductivityMultiplier(state);
  const hasHerbary = state.buildings.some((b) => b.type === 'herbary' && b.isConstructed);
  const toolsMult = getToolsEfficiencyInfo(state).mult;

  for (const townie of state.townies) {
    townie.prevX = townie.x;
    townie.prevY = townie.y;
    const shielded = (townie.herbShieldDays ?? 0) > 0;
    const hungerRate = shielded ? 1.35 : hasHerbary ? 1.6 : 1.9;
    townie.hunger = Math.min(100, townie.hunger + dt * hungerRate);

    const isWorkingState =
      townie.state !== 'IDLE' &&
      townie.state !== 'RESTING' &&
      townie.state !== 'WALK_TO_REST' &&
      townie.state !== 'LEISURING' &&
      townie.state !== 'WALK_TO_LEISURE' &&
      townie.state !== 'HEALING' &&
      townie.state !== 'WALK_TO_HEAL' &&
      townie.state !== 'EATING';

    if (isWorkingState && (townie.roleType ?? 'worker') === 'worker') {
      const drain = getTownieFatigueDrain(state, townie);
      townie.energy = Math.max(0, (townie.energy ?? 100) - dt * drain);
      townie.leisureNeed = Math.min(100, (townie.leisureNeed ?? 0) + dt * 0.55);
      // Heavy work without leisure increases slight sickness risk
      if ((townie.leisureNeed ?? 0) > 95 && !townie.isSick && !shielded && Math.random() < dt * 0.002) {
        townie.isSick = true;
        townie.sickDays = 0;
      }
    }

    switch (townie.state) {
      case 'IDLE': {
        if (townie.idleCooldown > 0) {
          townie.idleCooldown -= dt;
        } else {
          assignNextTask(state, townie, bus);
        }
        break;
      }

      case 'WALK_TO_REST': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'RESTING';
        }
        break;
      }

      case 'RESTING': {
        const restTarget = getBuildingById(state, townie.job?.targetBuildingId);
        const isCamp = restTarget?.type === 'labor_camp';
        const homeHasHomemaker =
          !isCamp &&
          !!restTarget &&
          isHousingBuildingType(restTarget.type) &&
          state.townies.some(
            (t) => t.homeBuildingId === restTarget.id && (t.roleType ?? 'worker') === 'homemaker'
          );
        const furnMult = (state.resources.furniture ?? 0) > 0 ? 1.25 : 1.0;
        const rate = (isCamp ? 24 : 18) * (homeHasHomemaker ? 1.2 : 1.0) * furnMult;
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * rate);
        townie.leisureNeed = Math.max(0, (townie.leisureNeed ?? 0) - dt * 3);
        if (townie.energy >= 95) {
          if (townie.isSick) {
            const restCureChance = homeHasHomemaker ? 0.25 : 0.15;
            if (Math.random() < restCureChance) {
              townie.isSick = false;
              townie.sickDays = 0;
              bus.emit('floating:spawn', {
                gx: townie.x + 0.5,
                gy: townie.y + 0.5,
                text: '🌿 休養康復!',
                color: '#86efac',
              });
            }
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }

      case 'WALK_TO_LEISURE': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'LEISURING';
          townie.actionTimer = 4.0;
        }
        break;
      }

      case 'LEISURING': {
        townie.actionTimer -= dt;
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * 12);
        if (townie.actionTimer <= 0) {
          townie.leisureNeed = 0;
          const spot = getBuildingById(state, townie.job?.targetBuildingId);
          if (spot) {
            const leisureMsg =
              spot.type === 'arena'
                ? '⚔️ 觀賞比武!'
                : spot.type === 'grand_plaza'
                  ? '🏟️ 廣場狂歡!'
                  : spot.type === 'festival_pillar'
                    ? '🎋 花柱共舞!'
                    : spot.type === 'cathedral'
                      ? '🕍 大教堂祈福'
                      : spot.type === 'church'
                        ? '⛪ 祈禱休憩'
                        : '🍻 休假舒壓';
            bus.emit('floating:spawn', {
              gx: spot.x + spot.width * 0.5,
              gy: spot.y + spot.height * 0.5,
              text: leisureMsg,
              color: '#bae6fd',
            });
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }

      case 'WALK_TO_HEAL': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'HEALING';
          townie.actionTimer = 4.0;
        }
        break;
      }

      case 'HEALING': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          const inf = getBuildingById(state, townie.job?.targetBuildingId);
          let consumedHerb = false;
          if (inf && (inf.inputBuffer.herbs ?? 0) > 0) {
            addBufferAmount(inf.inputBuffer, 'herbs', -1);
            consumedHerb = true;
          } else if ((state.resources.herbs ?? 0) > 0) {
            state.resources.herbs -= 1;
            consumedHerb = true;
          }
          if (consumedHerb) {
            townie.isSick = false;
            townie.sickDays = 0;
            townie.herbShieldDays = 2;
            townie.energy = Math.max(65, townie.energy ?? 65);
            if (state.almanac) state.almanac.healingsCompleted += 1;
            bus.emit('floating:spawn', {
              gx: townie.x + 0.5,
              gy: townie.y + 0.5,
              text: '🩺 痊癒!',
              color: '#86efac',
            });
            bus.emit('hud:update');
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.3;
        }
        break;
      }

      case 'WALK_TO_HERBARY': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'BUYING_HERBS';
          townie.actionTimer = 1.5;
        }
        break;
      }

      case 'BUYING_HERBS': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          const herbary = getBuildingById(state, townie.job?.targetBuildingId);
          if (herbary && (herbary.inputBuffer.herbs ?? 0) > 0) {
            addBufferAmount(herbary.inputBuffer, 'herbs', -1);
            state.resources.gold += 3;
            if (townie.isSick) {
              townie.herbShieldDays = 2;
              if (Math.random() < 0.45) {
                townie.isSick = false;
                townie.sickDays = 0;
                townie.energy = Math.max(60, townie.energy ?? 60);
                if (state.almanac) state.almanac.healingsCompleted += 1;
                bus.emit('floating:spawn', {
                  gx: herbary.x + 0.5,
                  gy: herbary.y + 0.5,
                  text: '🌿🩺 藥草治癒! +3g',
                  color: '#86efac',
                });
              } else {
                bus.emit('floating:spawn', {
                  gx: herbary.x + 0.5,
                  gy: herbary.y + 0.5,
                  text: '🌿 +3g 緩解症狀',
                  color: '#a7f3d0',
                });
              }
            } else {
              townie.herbShieldDays = 3;
              bus.emit('floating:spawn', {
                gx: herbary.x + 0.5,
                gy: herbary.y + 0.5,
                text: '🌿 +3g 購草',
                color: '#86efac',
              });
            }
            bus.emit('hud:update');
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.4;
        }
        break;
      }

      case 'WALK_TO_EAT': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'EATING';
          townie.actionTimer = 1.2;
        }
        break;
      }

      case 'EATING': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          if (townie.job?.preDeducted) {
            townie.hunger = 0;
            if (townie.job.resource === 'sausage') {
              townie.energy = Math.min(100, (townie.energy ?? 100) + 12);
            }
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.raw_meat ?? 0) > 0) {
            state.resources.raw_meat -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.fish ?? 0) > 0) {
            state.resources.fish -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.bread ?? 0) > 0) {
            state.resources.bread -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.sausage ?? 0) > 0) {
            state.resources.sausage -= 1;
            townie.hunger = 0;
            townie.energy = Math.min(100, (townie.energy ?? 100) + 12);
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.cured_meat ?? 0) > 0) {
            state.resources.cured_meat -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.smoked_fish ?? 0) > 0) {
            state.resources.smoked_fish -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else {
            townie.hunger = 55;
            state.economy.hungryCountThisDay += 1;
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.3;
        }
        break;
      }

      case 'WALK_TO_BUILD': {
        if (advanceAlongPath(state, townie, dt)) {
          const site = getBuildingById(state, townie.job?.targetBuildingId);
          if (!site || (site.isConstructed && !site.isUpgrading)) {
            townie.job = null;
            townie.state = 'IDLE';
            break;
          }
          townie.state = 'BUILDING';
          site.isWorking = true;
        }
        break;
      }

      case 'BUILDING': {
        const site = getBuildingById(state, townie.job?.targetBuildingId);
        if (!site || (site.isConstructed && !site.isUpgrading)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const sickRate = townie.isSick ? 0.6 : 1.0;
        if (site.isUpgrading) {
          const upgDur = Math.max(4, site.upgradeDurationSec ?? 10);
          site.isWorking = true;
          site.upgradeProgress = Math.min(
            1,
            (site.upgradeProgress ?? 0) + (dt / upgDur) * moodMult * toolsMult * sickRate
          );
          site.statusText = `⬆️ 升級施工中 (${Math.min(99, Math.floor((site.upgradeProgress ?? 0) * 100))}%)`;
          if (site.upgradeProgress >= 1) {
            completeBuildingUpgrade(state, bus, site);
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.25;
          }
          break;
        }

        const def = BUILDINGS[site.type];
        const buildDur = Math.max(2, def.buildTimeSec ?? 6);
        site.isWorking = true;
        site.constructionProgress = Math.min(
          1,
          site.constructionProgress + (dt / buildDur) * moodMult * toolsMult * sickRate
        );
        site.statusText = `施工建造中 (${Math.min(99, Math.floor(site.constructionProgress * 100))}%)`;

        if (site.constructionProgress >= 1) {
          completeBuildingConstruction(state, bus, site);
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.25;
        }
        break;
      }

      case 'WALK_TO_CHOP': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId);
          if (!wb) {
            cancelTownieJob(state, townie.id);
            break;
          }
          const def = BUILDINGS[wb.type];
          townie.state = 'CHOPPING';
          townie.actionTimer = (def.recipe?.durationSec ?? 8) / (moodMult * (townie.isSick ? 0.6 : 1));
          wb.isWorking = true;
          wb.statusText = '伐木作業中';
        }
        break;
      }

      case 'CHOPPING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId);
        if (!wb) {
          cancelTownieJob(state, townie.id);
          break;
        }
        const totalDur = (BUILDINGS[wb.type].recipe?.durationSec ?? 8) / (moodMult * (townie.isSick ? 0.6 : 1));
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (townie.job?.targetTile) {
            const ft = getTile(state, townie.job.targetTile.x, townie.job.targetTile.y);
            if (ft && ft.terrain === 'forest') {
              ft.treeHealth = Math.max(0, ft.treeHealth - 50);
            }
          }
          const amt = townie.job?.amount ?? 1;
          townie.carrying = { resource: 'log', amount: amt };
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.path = path;
            townie.state = 'WALK_TO_DELIVER';
          } else {
            addBufferAmount(wb.outputBuffer, 'log', amt);
            townie.carrying = null;
            townie.job = null;
            townie.state = 'IDLE';
          }
        }
        break;
      }

      case 'WALK_TO_HUNT': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId);
          if (!wb) {
            cancelTownieJob(state, townie.id);
            break;
          }
          const def = BUILDINGS[wb.type];
          const baseDur = def.recipe?.durationSec ?? 9;
          let usedArrow = Boolean(townie.job?.usedArrow) && (state.resources.arrows ?? 0) > 0;
          if (usedArrow) {
            state.resources.arrows -= 1;
          } else if (townie.job) {
            townie.job.usedArrow = false;
            townie.job.amount = 2;
            townie.job.extraResource = def.recipe?.extraOutput?.resource ?? 'hide';
            townie.job.extraAmount = def.recipe?.extraOutput?.amount ?? 1;
          }
          const durMult = usedArrow ? 1.0 : 1.6;
          townie.state = 'HUNTING';
          townie.actionTimer = (baseDur * durMult) / (moodMult * toolsMult * (townie.isSick ? 0.6 : 1));
          wb.isWorking = true;
          wb.statusText = usedArrow ? '🏹 林間射獵中' : '⚠️ 缺箭矢（陷阱狩獵 2 肉）';
        }
        break;
      }

      case 'HUNTING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId);
        if (!wb) {
          cancelTownieJob(state, townie.id);
          break;
        }
        const durMult = townie.job?.usedArrow ? 1.0 : 1.6;
        const totalDur =
          ((BUILDINGS[wb.type].recipe?.durationSec ?? 9) * durMult) /
          (moodMult * toolsMult * (townie.isSick ? 0.6 : 1));
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (townie.job?.targetAnimalId && state.wildlife) {
            const idx = state.wildlife.findIndex((w) => w.id === townie.job!.targetAnimalId);
            if (idx !== -1) state.wildlife.splice(idx, 1);
          }
          const amt = townie.job?.amount ?? 1;
          const mainRes = townie.job?.resource ?? 'raw_meat';
          townie.carrying = { resource: mainRes, amount: amt };
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.path = path;
            townie.state = 'WALK_TO_DELIVER';
          } else {
            addBufferAmount(wb.outputBuffer, mainRes, amt);
            if (townie.job?.extraResource && townie.job?.extraAmount) {
              addBufferAmount(wb.outputBuffer, townie.job.extraResource, townie.job.extraAmount);
            }
            townie.carrying = null;
            townie.job = null;
            townie.state = 'IDLE';
          }
        }
        break;
      }

      case 'WALK_TO_WORK': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId);
          if (!wb || wb.isOnFire || wb.isDamaged) {
            if (wb) wb.isWorking = false;
            cancelTownieJob(state, townie.id);
            break;
          }
          const def = BUILDINGS[wb.type];
          const slotIdx = Math.max(0, wb.assignedWorkerIds.indexOf(townie.id));
          const jobRecId = townie.job?.recipeId;
          const recipe =
            (jobRecId ? def.recipes?.find((r) => r.id === jobRecId) : undefined) ??
            getRecipeForSlot(wb, slotIdx);
          if (!recipe) {
            cancelTownieJob(state, townie.id);
            break;
          }
          const cropMod = getCropSiteModifiers(state, wb);
          if (cropMod.isCrop && cropMod.seasonRate <= 0) {
            wb.isWorking = false;
            wb.statusText = '❄️ 冬季休耕（春天恢復）';
            townie.job = null;
            townie.state = 'IDLE';
            break;
          }

          let duration = recipe.durationSec;
          if (recipe.inputs && recipe.inputs.length > 0) {
            const primaryIng = recipe.inputs[0];
            const primaryOk = getBufferAmount(wb.inputBuffer, primaryIng.resource) >= primaryIng.amount;
            const altOk =
              !primaryOk &&
              recipe.altInput &&
              getBufferAmount(wb.inputBuffer, recipe.altInput.resource) >= recipe.altInput.amount;
            let secondaryOk = true;
            for (let k = 1; k < recipe.inputs.length; k++) {
              if (getBufferAmount(wb.inputBuffer, recipe.inputs[k].resource) < recipe.inputs[k].amount) {
                secondaryOk = false;
                break;
              }
            }
            if ((!primaryOk && !altOk) || !secondaryOk) {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = '等待原料';
              break;
            }
            if (primaryOk) {
              addBufferAmount(wb.inputBuffer, primaryIng.resource, -primaryIng.amount);
            } else if (recipe.altInput) {
              addBufferAmount(wb.inputBuffer, recipe.altInput.resource, -recipe.altInput.amount);
              duration = recipe.altInput.durationSec ?? duration;
            }
            for (let k = 1; k < recipe.inputs.length; k++) {
              addBufferAmount(wb.inputBuffer, recipe.inputs[k].resource, -recipe.inputs[k].amount);
            }
          } else if (recipe.input) {
            const primaryAvail = getBufferAmount(wb.inputBuffer, recipe.input.resource);
            if (primaryAvail >= recipe.input.amount) {
              addBufferAmount(wb.inputBuffer, recipe.input.resource, -recipe.input.amount);
            } else if (
              recipe.altInput &&
              getBufferAmount(wb.inputBuffer, recipe.altInput.resource) >=
                recipe.altInput.amount
            ) {
              addBufferAmount(
                wb.inputBuffer,
                recipe.altInput.resource,
                -recipe.altInput.amount
              );
              duration = recipe.altInput.durationSec ?? duration;
            } else {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = `等待原料: ${RESOURCES[recipe.input.resource].name}`;
              break;
            }
          }

          const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
          const sickRate = townie.isSick ? 0.6 : 1.0;
          townie.state = 'WORKING';
          townie.actionTimer = duration / (moodMult * toolsMult * levelMult * cropMod.speedMult * sickRate);
          wb.isWorking = true;
          wb.productionProgress = 0;
          wb.statusText = recipe.output
            ? wb.type === 'compost_yard'
              ? '♻️ 收集夜肥熟化中'
              : (wb.pestDaysLeft ?? 0) > 0
                ? `🐛 蟲害減產 (${RESOURCES[recipe.output.resource].name})`
                : `生產中 (${RESOURCES[recipe.output.resource].name})`
            : wb.type === 'arena'
              ? '⚔️ 比武賽事進行中'
              : wb.type === 'grand_plaza'
                ? '🏟️ 籌辦廣場慶典中'
                : wb.type === 'cathedral'
                  ? '🕍 大教堂聖典祈福中'
                  : wb.type === 'tavern'
                    ? '🍺 酒館營業供餐中'
                    : wb.type === 'bathhouse'
                      ? '🛁 澡堂熱水潔浴營業中'
                      : recipe.goldOutput
                        ? '鑄幣鍛造中 💰'
                        : '營業服務中';
        }
        break;
      }

      case 'WORKING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId);
        if (!wb || wb.isOnFire || wb.isDamaged) {
          if (wb) wb.isWorking = false;
          cancelTownieJob(state, townie.id);
          break;
        }
        const def = BUILDINGS[wb.type];
        const slotIdx = Math.max(0, wb.assignedWorkerIds.indexOf(townie.id));
        const jobRecId = townie.job?.recipeId;
        const recipe =
          (jobRecId ? def.recipes?.find((r) => r.id === jobRecId) : undefined) ??
          getRecipeForSlot(wb, slotIdx);
        const cropMod = getCropSiteModifiers(state, wb);
        if (cropMod.isCrop && cropMod.seasonRate <= 0) {
          wb.isWorking = false;
          wb.statusText = '❄️ 冬季休耕（春天恢復）';
          townie.job = null;
          townie.state = 'IDLE';
          break;
        }
        const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
        const sickRate = townie.isSick ? 0.6 : 1.0;
        const totalDur =
          (recipe?.durationSec ?? 6) / (moodMult * toolsMult * levelMult * cropMod.speedMult * sickRate);
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (recipe?.output) {
            const out = recipe.output;
            let producedAmt = out.amount;
            if (cropMod.isSoilCrop) {
              producedAmt = Math.max(1, Math.round(out.amount * cropMod.yieldMult));
              const curFert = wb.soilFertility ?? 80;
              if (getBufferAmount(wb.inputBuffer, 'fertilizer') >= 1) {
                addBufferAmount(wb.inputBuffer, 'fertilizer', -1);
                wb.soilFertility = Math.min(100, curFert + 28);
                bus.emit('floating:spawn', {
                  gx: wb.x + wb.width * 0.5,
                  gy: wb.y + wb.height * 0.5 - 0.3,
                  text: '💩 施肥 +28地力',
                  color: '#86efac',
                });
              } else {
                const wear = (wb.pestDaysLeft ?? 0) > 0 ? 9 : state.weather === 'rain' ? 3 : 5;
                wb.soilFertility = Math.max(0, curFert - wear);
              }
            }
            if (def.requiresDeposit) {
              const recId = 'id' in recipe ? recipe.id : undefined;
              const mineDeps =
                (wb.type === 'iron_mine' || wb.type === 'gold_mine') && recId === 'mine_stone'
                  ? (['stone'] as const)
                  : def.requiresDeposit;
              const mined = consumeNearbyDeposit(
                state,
                wb.x,
                wb.y,
                wb.width,
                wb.height,
                mineDeps as any,
                out.amount,
                3
              );
              if (!mined.ok) {
                releaseDepletedMineWorkers(state, wb, bus);
                townie.job = null;
                townie.state = 'IDLE';
                townie.idleCooldown = 0.5;
                break;
              }
              if (mined.depleted) {
                bus.emit('terrain:dirty');
                bus.emit('log:message', {
                  message: `⛏️ 「${def.name}」旁一處礦脈已開採完畢！`,
                  category: 'info',
                  gx: wb.x + wb.width * 0.5,
                  gy: wb.y + wb.height * 0.5,
                });
              }
            }
            addBufferAmount(wb.outputBuffer, out.resource, producedAmt);
            if (recipe.extraOutput) {
              addBufferAmount(wb.outputBuffer, recipe.extraOutput.resource, recipe.extraOutput.amount);
            }
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: `+${producedAmt} ${RESOURCES[out.resource].icon}`,
              color: '#fef08a',
            });
          } else if (recipe?.goldOutput) {
            let goldGain = recipe.goldOutput;
            let floatLabel = `+${goldGain} 💰`;
            if (wb.type === 'arena') {
              if (state.season === 'summer') goldGain = Math.round(goldGain * 1.35);
              if (state.almanac) {
                state.almanac.tournamentsHeld = (state.almanac.tournamentsHeld ?? 0) + 1;
              }
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 40);
              }
              floatLabel = `⚔️ 比武 +${goldGain}💰`;
            } else if (wb.type === 'grand_plaza') {
              if (state.season === 'autumn' || state.season === 'winter') {
                goldGain = Math.round(goldGain * 1.25);
              }
              state.festivalBuffDays = Math.max(state.festivalBuffDays ?? 0, 2);
              state.festivalTheme = state.season === 'autumn' ? '秋收慶典' : '城鎮盛典';
              if (state.almanac) {
                state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
              }
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 35);
              }
              floatLabel = `🏟️ 慶典 +${goldGain}💰`;
            } else if (wb.type === 'cathedral') {
              const shieldBoost = state.season === 'winter' ? 2 : 1;
              for (const t of state.townies) {
                t.herbShieldDays = Math.max(t.herbShieldDays ?? 0, shieldBoost);
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 20);
              }
              if (state.almanac) {
                state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
              }
              floatLabel = `🕍 聖典祝福 +${goldGain}💰`;
            } else if (wb.type === 'tavern') {
              const recId = 'id' in recipe ? recipe.id : undefined;
              const hasMeat = recId === 'tavern_sausage' || recId === 'tavern_cured_meat';
              floatLabel = hasMeat ? `🍺🥩 酒肉飄香 +${goldGain}💰` : `🍺 歡樂乾杯 +${goldGain}💰`;
            } else if (wb.type === 'bathhouse') {
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 10);
              }
              floatLabel = `🛁 潔淨暖浴 +${goldGain}💰`;
            }
            addGoldCapped(state, bus, goldGain);
            bus.emit('sound:play', 'coin');
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: floatLabel,
              color: '#fde047',
            });
            bus.emit('hud:update');
          } else if (wb.type === 'tavern') {
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: '🍺 歡樂乾杯!',
              color: '#fde68a',
            });
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.25;
        }
        break;
      }

      case 'WALK_TO_PICKUP': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'PICKUP_ACTION';
          townie.actionTimer = 0.35;
        }
        break;
      }

      case 'PICKUP_ACTION': {
        townie.actionTimer -= dt;
        if (townie.actionTimer > 0) break;

        const job = townie.job;
        if (!job || !job.sourceBuildingId || !job.targetBuildingId || !job.resource || !job.amount) {
          cancelTownieJob(state, townie.id);
          break;
        }

        const src = getBuildingById(state, job.sourceBuildingId);
        const dst = getBuildingById(state, job.targetBuildingId);
        if (!src || !dst) {
          cancelTownieJob(state, townie.id);
          break;
        }

        const res = job.resource;
        const amt = job.amount;

        addBufferAmount(src.reservedOut, res, -amt);
        let taken = 0;
        if ((BUILDINGS[src.type].storageCapacity ?? 0) > 0) {
          taken = Math.min(amt, state.resources[res] ?? 0);
          state.resources[res] -= taken;
        } else if (src.type === 'trading_post' && getBufferAmount(src.inputBuffer, res) > 0) {
          taken = Math.min(amt, getBufferAmount(src.inputBuffer, res));
          addBufferAmount(src.inputBuffer, res, -taken);
        } else {
          taken = Math.min(amt, getBufferAmount(src.outputBuffer, res));
          addBufferAmount(src.outputBuffer, res, -taken);
        }

        if (taken <= 0) {
          addBufferAmount(dst.reservedIn, res, -amt);
          townie.job = null;
          townie.state = 'IDLE';
          break;
        }

        if (taken < amt) {
          addBufferAmount(dst.reservedIn, res, -(amt - taken));
          job.amount = taken;
        }

        townie.carrying = { resource: res, amount: taken };

        const access = getBuildingAccessTiles(state, dst);
        const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
        if (path !== null) {
          townie.path = path;
          townie.state = 'WALK_TO_DELIVER';
          bus.emit('hud:update');
        } else {
          if (isBuildingIsolated(state, dst, access)) {
            dst.unreachableCooldown = 4;
          }
          cancelTownieJob(state, townie.id);
        }
        break;
      }

      case 'WALK_TO_DELIVER': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'DELIVER_ACTION';
          townie.actionTimer = 0.35;
        }
        break;
      }

      case 'DELIVER_ACTION': {
        townie.actionTimer -= dt;
        if (townie.actionTimer > 0) break;

        const job = townie.job;
        const carrying = townie.carrying;
        if (!carrying) {
          cancelTownieJob(state, townie.id);
          break;
        }

        const dst = getBuildingById(state, job?.targetBuildingId);
        if (!dst) {
          if (!RESOURCES[carrying.resource].nonWarehouse) {
            state.resources[carrying.resource] += carrying.amount;
          }
        } else if (job?.kind === 'chop') {
          addBufferAmount(dst.outputBuffer, carrying.resource, carrying.amount);
          bus.emit('floating:spawn', {
            gx: dst.x + 0.5,
            gy: dst.y + 0.5,
            text: `+${carrying.amount} 🪵`,
            color: '#fde68a',
          });
        } else if (job?.kind === 'hunt') {
          addBufferAmount(dst.outputBuffer, carrying.resource, carrying.amount);
          if (job.extraResource && job.extraAmount) {
            addBufferAmount(dst.outputBuffer, job.extraResource, job.extraAmount);
          }
          bus.emit('floating:spawn', {
            gx: dst.x + 0.5,
            gy: dst.y + 0.5,
            text: job.extraAmount
              ? `+${carrying.amount} 🥩 +${job.extraAmount} 獸皮`
              : `+${carrying.amount} 🥩`,
            color: '#fca5a5',
          });
        } else if (!dst.isConstructed || dst.isUpgrading) {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          dst.constructionDelivered ??= {};
          dst.constructionDelivered[carrying.resource] =
            (dst.constructionDelivered[carrying.resource] ?? 0) + carrying.amount;
          const missing = getMissingSiteMaterialHint(dst);
          dst.statusText = missing
            ? `${dst.isUpgrading ? '⬆️ 升級備料' : '待運建材'}：${missing}`
            : dst.isUpgrading
              ? '⬆️ 升級建材齊全，等待施工'
              : '🏗️ 建材齊全，等待施工';
          bus.emit('floating:spawn', {
            gx: dst.x + dst.width * 0.5,
            gy: dst.y + dst.height * 0.5,
            text: `+${carrying.amount} ${RESOURCES[carrying.resource].icon} 建材`,
            color: '#bae6fd',
          });
          bus.emit('hud:update');
        } else if ((BUILDINGS[dst.type].storageCapacity ?? 0) > 0) {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          if (!RESOURCES[carrying.resource].nonWarehouse) {
            state.resources[carrying.resource] += carrying.amount;
          }
          bus.emit('hud:update');
        } else if (dst.type === 'trading_post') {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          onTradingPostDeliveryArrived(state, bus, carrying.resource, carrying.amount);
        } else {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          addBufferAmount(dst.inputBuffer, carrying.resource, carrying.amount);
        }

        townie.carrying = null;
        townie.job = null;
        townie.state = 'IDLE';
        townie.idleCooldown = 0.2;
        break;
      }

      case 'WALK_TO_EXTINGUISH': {
        const b = getBuildingById(state, townie.job?.targetBuildingId);
        if (!b || !b.isOnFire) {
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'EXTINGUISHING';
          townie.actionTimer = 0;
        }
        break;
      }

      case 'EXTINGUISHING': {
        const b = getBuildingById(state, townie.job?.targetBuildingId);
        if (!b || !b.isOnFire) {
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const workB = getBuildingById(state, townie.workBuildingId ?? undefined);
        const isFirefighter = workB?.type === 'fire_tower';
        const hasWater = townie.carrying?.resource === 'water';
        const rate = hasWater ? 34 : isFirefighter ? 24 : 12;
        b.fireProgress = Math.max(0, (b.fireProgress ?? 0) - dt * rate);
        b.statusText = `🚒 滅火救援中 (${Math.ceil(b.fireProgress)}%)`;
        if (b.fireProgress <= 0) {
          b.isOnFire = false;
          b.fireProgress = 0;
          b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
          if (state.almanac) state.almanac.firesExtinguished += 1;
          bus.emit('floating:spawn', {
            gx: b.x + b.width * 0.5,
            gy: b.y + b.height * 0.5,
            text: '💦 火勢撲滅',
            color: '#60a5fa',
          });
          bus.emit('log:message', {
            message: `✅ 「${BUILDINGS[b.type].name}」火勢已成功撲滅！`,
            category: 'production',
            gx: b.x + b.width * 0.5,
            gy: b.y + b.height * 0.5,
          });
          bus.emit('hud:update');
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }

      case 'WALK_TO_REPAIR': {
        const b = getBuildingById(state, townie.job?.targetBuildingId);
        if (!b || b.isOnFire || (!b.isDamaged && (b.condition ?? 100) >= 99)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'REPAIRING';
          townie.actionTimer = 0;
        }
        break;
      }

      case 'REPAIRING': {
        const b = getBuildingById(state, townie.job?.targetBuildingId);
        if (!b || b.isOnFire || (!b.isDamaged && (b.condition ?? 100) >= 100)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const cost = getArtisanRepairCost(b);
        if (b.isDamaged) {
          b.repairProgress = Math.min(100, (b.repairProgress ?? 0) + dt * 20);
          b.statusText = `🛠️ 搶修重建中 (${Math.floor(b.repairProgress)}%)`;
          if (b.repairProgress >= 100) {
            if (!canAfford(state, cost)) {
              b.repairProgress = 95;
              b.statusText = '⚠️ 缺木板/石材/金幣暫停修繕';
            } else {
              spendCost(state, cost);
              completeBuildingRepair(bus, b);
              if (state.almanac) state.almanac.repairsCompleted += 1;
            }
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        } else {
          b.condition = Math.min(100, (b.condition ?? 100) + dt * 22);
          b.statusText = `🧰 工匠保養修繕中 (${Math.floor(b.condition)}%)`;
          if (b.condition >= 100) {
            if (!canAfford(state, cost)) {
              b.condition = 95;
              b.statusText = '⚠️ 缺木板/金幣暫停保養';
            } else {
              spendCost(state, cost);
              b.condition = 100;
              b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
              if (state.almanac) state.almanac.repairsCompleted += 1;
              bus.emit('floating:spawn', {
                gx: b.x + b.width * 0.5,
                gy: b.y + b.height * 0.5,
                text: `🧰 修繕 (-${cost.plank ?? 0}🪵 -${cost.gold ?? 0}💰)`,
                color: '#86efac',
              });
              bus.emit('hud:update');
            }
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        }
        break;
      }

      case 'WALK_TO_SHELTER': {
        if (!state.defense?.alarmActive) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.path = [];
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'SHELTERING';
        }
        break;
      }

      case 'SHELTERING': {
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * 5);
        if (!state.defense?.alarmActive) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }
    }
  }
}

export function getTownieStateLabel(townie: TownieInstance): string {
  switch (townie.state) {
    case 'IDLE':
      return (townie.roleType ?? 'worker') === 'homemaker' ? '居家照料家務 🏡' : '待機中';
    case 'WALK_TO_REST':
      return '前往工寮／返家休息';
    case 'RESTING':
      return '休息回復體力 💤';
    case 'WALK_TO_LEISURE':
      return '前往休假放鬆';
    case 'LEISURING':
      return '休假舒壓中 🍻';
    case 'WALK_TO_HEAL':
      return '前往醫館就診 🤒';
    case 'HEALING':
      return '醫館診治中 🩺';
    case 'WALK_TO_HERBARY':
      return '前往草藥鋪買藥草';
    case 'BUYING_HERBS':
      return '購買藥草養生 🌿';
    case 'WALK_TO_PICKUP':
      return '前往領取物資';
    case 'PICKUP_ACTION':
      return '搬運裝載中';
    case 'WALK_TO_DELIVER':
      return townie.carrying
        ? `運送 ${RESOURCES[townie.carrying.resource].name} x${townie.carrying.amount}`
        : '運送物資中';
    case 'DELIVER_ACTION':
      return '卸貨中';
    case 'WALK_TO_WORK':
      return '前往工坊';
    case 'WORKING':
      return '作業中';
    case 'WALK_TO_CHOP':
      return '前往森林伐木';
    case 'CHOPPING':
      return '砍伐原木中';
    case 'WALK_TO_HUNT':
      return '前往森林狩獵';
    case 'HUNTING':
      return townie.job?.usedArrow ? '射獵野味中 🏹' : '陷阱狩獵中';
    case 'WALK_TO_EAT':
      return '前往取糧';
    case 'EATING':
      return '用餐中';
    case 'WALK_TO_BUILD':
      return '前往工地施工';
    case 'BUILDING':
      return '施工建造中';
    case 'WALK_TO_EXTINGUISH':
      return townie.carrying?.resource === 'water' ? '提水急馳滅火' : '前往火場滅火';
    case 'EXTINGUISHING':
      return '撲滅火災中';
    case 'WALK_TO_REPAIR':
      return '前往修繕建築';
    case 'REPAIRING':
      return '修繕維護中';
    case 'WALK_TO_SHELTER':
      return '警報避難中 🔔';
    case 'SHELTERING':
      return '建築內避難 🛡️';
  }
}

export type { GridPoint };
