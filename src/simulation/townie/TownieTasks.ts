import {
  BuildingInstance,
  GameState,
  isHousingBuildingType,
  ResourceType,
  TownieInstance,
} from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import { SimIndex } from '../SimIndex';
import {
  canAfford,
  canStoreResource,
  getArtisanRepairCost,
  getBuildingById,
  getRecipeForSlot,
  hasAllSiteMaterials,
  isRoadBuildingType,
} from '../BuildingSystem';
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
  releaseJobReservations,
} from '../LogisticsManager';
import { canTakeRoutineBreak, pickReliefCoverBuilding, tryAssignShelter } from './TownieShiftsAndDefense';
import {
  findNearestForestTile,
  findNearestWalkableTile,
  findNearestWildlife,
  getBuildingAccessTiles,
  getNearbyDepositSummary,
  isTileWalkable,
} from '../../world/WorldMap';
import { findPathToAny } from '../../world/Pathfinder';
import { findNearestBuildingOfTypes, getCropSiteModifiers, isBuildingIsolated, releaseDepletedMineWorkers } from './TownieCommon';

export function tryDispatchHaulWithFallback(
  state: GameState,
  townie: TownieInstance,
  buildJob: (excludeSrcIds: Set<string>) => ReturnType<typeof findBestHaulJob>,
  index?: SimIndex
): boolean {
  const excludeSrcIds = new Set<string>();
  for (let attempt = 0; attempt < 3; attempt++) {
    const job = buildJob(excludeSrcIds);
    if (!job || !job.sourceBuildingId) return false;
    const src = getBuildingById(state, job.sourceBuildingId, index);
    if (!src) {
      townie.job = job;
      releaseJobReservations(state, townie, index);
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
    releaseJobReservations(state, townie, index);
    townie.job = null;
    excludeSrcIds.add(src.id);
    if (isBuildingIsolated(state, src, access)) {
      src.unreachableCooldown = 4;
    }
  }
  return false;
}

export function assignNextTask(state: GameState, townie: TownieInstance, bus?: EventBus, index?: SimIndex): void {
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
  if (state.defense?.alarmActive && tryAssignShelter(state, townie, index)) {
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
    const home = getBuildingById(state, townie.homeBuildingId, index);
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
  const myWork = townie.workBuildingId ? getBuildingById(state, townie.workBuildingId, index) : undefined;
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
  if ((townie.energy ?? 100) <= 15 && canTakeRoutineBreak(state, townie, 'rest', index)) {
    const home = getBuildingById(state, townie.homeBuildingId, index);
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
  if ((townie.leisureNeed ?? 0) >= 85 && canTakeRoutineBreak(state, townie, 'leisure', index)) {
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
      getBuildingById(state, townie.homeBuildingId, index) ??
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
    pickReliefCoverBuilding(state, townie, index)?.id ??
    null;

  if (effectiveWorkId) {
    const wb = getBuildingById(state, effectiveWorkId, index);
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
            tryDispatchHaulWithFallback(
              state,
              townie,
              (excl) => findOwnBuildingSupplyJob(state, townie, wb, excl),
              index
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
          const src = getBuildingById(state, tpJob.sourceBuildingId, index);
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
          tryDispatchHaulWithFallback(
            state,
            townie,
            (excl) => findMilitarySupplyJob(state, townie, wb, excl),
            index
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
            mineDeps,
            3
          );
          if (summary.total <= 0) {
            depositExhausted = true;
          }
        }

        if (depositExhausted) {
          releaseDepletedMineWorkers(state, wb, bus, index);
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
            tryDispatchHaulWithFallback(
              state,
              townie,
              (excl) => findOwnBuildingSupplyJob(state, townie, wb, excl),
              index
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
    const wb = getBuildingById(state, townie.workBuildingId, index);
    const keepStation =
      wb?.type === 'barracks' ||
      wb?.type === 'fire_tower' ||
      wb?.type === 'infirmary' ||
      wb?.type === 'church' ||
      wb?.type === 'cathedral';
    if (!keepStation) {
      const freeCarrierCount = index
        ? index.freeCarriers.length
        : state.townies.filter(
            (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null && !t.coverBuildingId
          ).length;
      if (
        freeCarrierCount === 0 &&
        tryDispatchHaulWithFallback(
          state,
          townie,
          (excl) => findSiteSupplyJob(state, townie, excl),
          index
        )
      ) {
        return;
      }
    }
  }

  // 3. Logistics hauling (with source fallback)
  if (
    tryDispatchHaulWithFallback(
      state,
      townie,
      (excl) => findBestHaulJob(state, townie, { excludeSrcIds: excl }),
      index
    )
  ) {
    return;
  }

  townie.idleCooldown = 0.8;
}

