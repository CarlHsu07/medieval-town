import { GameState, GridPoint, TownieInstance } from '../core/types';
import { EventBus } from '../core/EventBus';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import {
  canStoreResource,
  completeBuildingConstruction,
  completeBuildingRepair,
  completeBuildingUpgrade,
  getBuildingById,
  getMissingSiteMaterialHint,
  isRoadBuildingType,
} from './BuildingSystem';
import { getSeasonModifiers } from './SeasonSystem';
import {
  addBufferAmount,
  findBestHaulJob,
  findBuildingToConstruct,
  getBufferAmount,
  getNearestFoodHub,
  rebalanceWorkers,
  releaseJobReservations,
} from './LogisticsManager';
import { getProductivityMultiplier } from './EconomySystem';
import {
  findNearestForestTile,
  findNearestWildlife,
  getBuildingAccessTiles,
  getTile,
  getTileRoadTier,
} from '../world/WorldMap';
import { findPathToAny } from '../world/Pathfinder';

const BASE_WALK_SPEED = 2.5; // tiles per second on grass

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
  const bootsBonus = state.resources.boots > 0 ? 1.15 : 1.0;
  const moodMult = getProductivityMultiplier(state);
  let remainingMove = BASE_WALK_SPEED * roadBonus * bootsBonus * moodMult * dt;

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
    townie.walkPhase += dt * 10 * roadBonus * bootsBonus;
  }

  return townie.path.length === 0;
}

function assignNextTask(state: GameState, townie: TownieInstance): void {
  // 1. Hunger check: eat most perishable food first (raw_meat -> fish -> bread -> cured_meat)
  if (townie.hunger >= 80) {
    const hub = getNearestFoodHub(state, townie.x, townie.y);
    const hasFood =
      state.resources.raw_meat > 0 ||
      state.resources.fish > 0 ||
      state.resources.bread > 0 ||
      state.resources.cured_meat > 0;
    if (hub && hasFood) {
      const access = getBuildingAccessTiles(state, hub);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        const foodRes =
          state.resources.raw_meat > 0
            ? 'raw_meat'
            : state.resources.fish > 0
              ? 'fish'
              : state.resources.bread > 0
                ? 'bread'
                : 'cured_meat';
        townie.job = { kind: 'eat', targetBuildingId: hub.id, resource: foodRes, amount: 1 };
        townie.path = path;
        townie.state = 'WALK_TO_EAT';
        return;
      }
    } else {
      state.economy.hungryCountThisDay += 1;
      townie.hunger = 55;
    }
  }

  // 1.2. Fire emergency dispatch (watchtower staff always prioritize with built-in cistern water)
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

  // 1.25. Staggered rest at home when fatigued
  if ((townie.energy ?? 100) <= 15) {
    const restHub =
      getBuildingById(state, townie.homeBuildingId) ??
      getNearestFoodHub(state, townie.x, townie.y);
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

  // 1.3. Repair & preventive maintenance dispatch (repair_workshop artisans prioritize aging & damaged buildings)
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

    for (const target of repairTargets) {
      const busy = state.townies.some(
        (t) =>
          (t.state === 'WALK_TO_REPAIR' || t.state === 'REPAIRING') &&
          t.job?.targetBuildingId === target.id
      );
      if (busy) continue;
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
    myWork!.statusText = '🧰 巡檢中（建物狀態良好）';
  } else {
    const damaged = state.buildings.find((b) => b.isDamaged && !b.isOnFire);
    if (damaged) {
      const activeRepairers = state.townies.filter(
        (t) =>
          (t.state === 'WALK_TO_REPAIR' || t.state === 'REPAIRING') &&
          t.job?.targetBuildingId === damaged.id
      ).length;
      if (activeRepairers < 1 && (!myWork || myWork.id === damaged.id || myWork.isDamaged)) {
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
      } else {
        site.unreachableCooldown = 5;
        site.statusText = '無法抵達工地！';
      }
    }
  }

  // 2. Assigned workplace task
  if (townie.workBuildingId) {
    const wb = getBuildingById(state, townie.workBuildingId);
    if (wb && wb.isConstructed && !wb.isOnFire && !wb.isDamaged) {
      const def = BUILDINGS[wb.type];
      const levelOutMax = def.outputMax + Math.max(0, (wb.level ?? 1) - 1) * 3;
      if ((wb.targetWorkers ?? def.workersNeeded) === 0) {
        wb.statusText = '已停工（未指派人力）';
      } else if (def.isPassiveProducer) {
        if (wb.type === 'fire_tower') {
          const waterBuckets = wb.outputBuffer.water ?? 0;
          wb.statusText = burning
            ? '🚒 消防員出勤滅火中'
            : `🚒 警戒守望中（蓄水 ${waterBuckets} 桶）`;
        }
      } else if (wb.type === 'repair_workshop') {
        wb.statusText = '🧰 巡檢中（建物狀態良好）';
      } else if (def.isGatherer && def.recipe?.output) {
        const outRes = def.recipe.output.resource;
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
                amount: def.recipe.output.amount,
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
      } else if (def.isHunter && def.recipe?.output) {
        const mainOut = def.recipe.output;
        const extraOut = def.recipe.extraOutput;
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
                amount: mainOut.amount,
                extraResource: extraOut?.resource,
                extraAmount: extraOut?.amount,
              };
              townie.path = path;
              townie.state = 'WALK_TO_HUNT';
              wb.statusText = animal ? '追蹤林間獵物中' : '巡邏林地狩獵中';
              return;
            }
          } else {
            wb.statusText = '附近無森林可狩獵';
          }
        }
      } else if (def.recipe) {
        const out = def.recipe.output;
        const canStoreOut = out ? canStoreResource(state, out.resource) : true;
        const hasSpace = out
          ? getBufferAmount(wb.outputBuffer, out.resource) + out.amount <= levelOutMax
          : true;

        let hasInputs = true;
        let missingHint = '';
        if (def.recipe.inputs && def.recipe.inputs.length > 0) {
          const missing = def.recipe.inputs.filter(
            (ing) => getBufferAmount(wb.inputBuffer, ing.resource) < ing.amount
          );
          if (missing.length > 0) {
            hasInputs = false;
            missingHint = missing.map((m) => RESOURCES[m.resource].name).join(' + ');
          }
        } else if (def.recipe.input) {
          const hasPrimary =
            getBufferAmount(wb.inputBuffer, def.recipe.input.resource) >= def.recipe.input.amount;
          const hasAlt = def.recipe.altInput
            ? getBufferAmount(wb.inputBuffer, def.recipe.altInput.resource) >=
              def.recipe.altInput.amount
            : false;
          if (!hasPrimary && !hasAlt) {
            hasInputs = false;
            const altHint = def.recipe.altInput
              ? ` / ${RESOURCES[def.recipe.altInput.resource].name}`
              : '';
            missingHint = `${RESOURCES[def.recipe.input.resource].name}${altHint}`;
          }
        }

        const farmSeasonRate =
          wb.type === 'farm' ? getSeasonModifiers(state.season).cropRateMult : 1;
        if (!canStoreOut && out) {
          wb.statusText = '倉庫已滿，暫停生產';
        } else if (wb.type === 'farm' && farmSeasonRate <= 0) {
          wb.isWorking = false;
          wb.statusText = '❄️ 冬季休耕（春天恢復）';
        } else if (!hasSpace && out) {
          wb.statusText = `輸出槽已滿 (${RESOURCES[out.resource].name})`;
        } else if (!hasInputs) {
          wb.statusText = `等待原料: ${missingHint}`;
        } else {
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.job = { kind: 'work', targetBuildingId: wb.id };
            townie.path = path;
            townie.state = 'WALK_TO_WORK';
            wb.statusText = '工人前往上工';
            return;
          } else {
            wb.unreachableCooldown = 5;
            wb.statusText = '無法抵達建築！';
          }
        }
      }
    }
  }

  // 3. Logistics hauling
  const haulJob = findBestHaulJob(state, townie);
  if (haulJob && haulJob.sourceBuildingId) {
    const src = getBuildingById(state, haulJob.sourceBuildingId);
    if (src) {
      const access = getBuildingAccessTiles(state, src);
      const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
      if (path !== null) {
        townie.job = haulJob;
        townie.path = path;
        townie.state = 'WALK_TO_PICKUP';
        return;
      } else {
        townie.job = haulJob;
        releaseJobReservations(state, townie);
        townie.job = null;
        src.unreachableCooldown = 5;
      }
    }
  }

  townie.idleCooldown = 0.8;
}

export function tickTownies(state: GameState, bus: EventBus, dt: number): void {
  rebalanceWorkers(state);
  const moodMult = getProductivityMultiplier(state);
  const hasHerbary = state.buildings.some((b) => b.type === 'herbary' && b.isConstructed);
  const hungerRate = hasHerbary ? 2.55 : 3.1;
  const toolsMult = state.resources.tools > 0 ? 1.15 : 1.0;

  for (const townie of state.townies) {
    townie.prevX = townie.x;
    townie.prevY = townie.y;
    townie.hunger = Math.min(100, townie.hunger + dt * hungerRate);
    if (
      townie.state !== 'IDLE' &&
      townie.state !== 'RESTING' &&
      townie.state !== 'WALK_TO_REST' &&
      townie.state !== 'EATING'
    ) {
      townie.energy = Math.max(0, (townie.energy ?? 100) - dt * 2.2);
    }

    switch (townie.state) {
      case 'IDLE': {
        if (townie.idleCooldown > 0) {
          townie.idleCooldown -= dt;
        } else {
          assignNextTask(state, townie);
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
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * 18);
        if (townie.energy >= 95) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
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
          if (state.resources.raw_meat > 0) {
            state.resources.raw_meat -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if (state.resources.fish > 0) {
            state.resources.fish -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if (state.resources.bread > 0) {
            state.resources.bread -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if (state.resources.cured_meat > 0) {
            state.resources.cured_meat -= 1;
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
        if (site.isUpgrading) {
          const upgDur = Math.max(4, site.upgradeDurationSec ?? 10);
          site.isWorking = true;
          site.upgradeProgress = Math.min(
            1,
            (site.upgradeProgress ?? 0) + (dt / upgDur) * moodMult * toolsMult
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
          site.constructionProgress + (dt / buildDur) * moodMult * toolsMult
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
          townie.actionTimer = (def.recipe?.durationSec ?? 8) / moodMult;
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
        const totalDur = (BUILDINGS[wb.type].recipe?.durationSec ?? 8) / moodMult;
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
          townie.state = 'HUNTING';
          townie.actionTimer = (def.recipe?.durationSec ?? 9) / (moodMult * toolsMult);
          wb.isWorking = true;
          wb.statusText = '林間狩獵中 🏹';
        }
        break;
      }

      case 'HUNTING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId);
        if (!wb) {
          cancelTownieJob(state, townie.id);
          break;
        }
        const totalDur = (BUILDINGS[wb.type].recipe?.durationSec ?? 9) / (moodMult * toolsMult);
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (townie.job?.targetAnimalId && state.wildlife) {
            const idx = state.wildlife.findIndex((w) => w.id === townie.job!.targetAnimalId);
            if (idx !== -1) state.wildlife.splice(idx, 1);
          }
          const amt = townie.job?.amount ?? 2;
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
          if (!def.recipe) {
            cancelTownieJob(state, townie.id);
            break;
          }
          const seasonMult =
            wb.type === 'farm' ? getSeasonModifiers(state.season).cropRateMult : 1;
          if (wb.type === 'farm' && seasonMult <= 0) {
            wb.isWorking = false;
            wb.statusText = '❄️ 冬季休耕（春天恢復）';
            townie.job = null;
            townie.state = 'IDLE';
            break;
          }

          let duration = def.recipe.durationSec;
          if (def.recipe.inputs && def.recipe.inputs.length > 0) {
            const ready = def.recipe.inputs.every(
              (ing) => getBufferAmount(wb.inputBuffer, ing.resource) >= ing.amount
            );
            if (!ready) {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = '等待鍛造原料';
              break;
            }
            for (const ing of def.recipe.inputs) {
              addBufferAmount(wb.inputBuffer, ing.resource, -ing.amount);
            }
          } else if (def.recipe.input) {
            const primaryAvail = getBufferAmount(wb.inputBuffer, def.recipe.input.resource);
            if (primaryAvail >= def.recipe.input.amount) {
              addBufferAmount(wb.inputBuffer, def.recipe.input.resource, -def.recipe.input.amount);
            } else if (
              def.recipe.altInput &&
              getBufferAmount(wb.inputBuffer, def.recipe.altInput.resource) >=
                def.recipe.altInput.amount
            ) {
              addBufferAmount(
                wb.inputBuffer,
                def.recipe.altInput.resource,
                -def.recipe.altInput.amount
              );
              duration = def.recipe.altInput.durationSec ?? duration;
            } else {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = `等待原料: ${RESOURCES[def.recipe.input.resource].name}`;
              break;
            }
          }

          const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
          townie.state = 'WORKING';
          townie.actionTimer = duration / (moodMult * toolsMult * levelMult * seasonMult);
          wb.isWorking = true;
          wb.productionProgress = 0;
          wb.statusText = def.recipe.output
            ? `生產中 (${RESOURCES[def.recipe.output.resource].name})`
            : '營業服務中 🍺';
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
        const seasonMult =
          wb.type === 'farm' ? getSeasonModifiers(state.season).cropRateMult : 1;
        if (wb.type === 'farm' && seasonMult <= 0) {
          wb.isWorking = false;
          wb.statusText = '❄️ 冬季休耕（春天恢復）';
          townie.job = null;
          townie.state = 'IDLE';
          break;
        }
        const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
        const totalDur = (def.recipe?.durationSec ?? 6) / (moodMult * toolsMult * levelMult * seasonMult);
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (def.recipe?.output) {
            const out = def.recipe.output;
            addBufferAmount(wb.outputBuffer, out.resource, out.amount);
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: `+${out.amount} ${RESOURCES[out.resource].icon}`,
              color: '#fef08a',
            });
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
          taken = Math.min(amt, state.resources[res]);
          state.resources[res] -= taken;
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
          dst.unreachableCooldown = 5;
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
            text: `+${carrying.amount} 🥩 +${job.extraAmount ?? 1} 獸皮`,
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
        if (b.isDamaged) {
          b.repairProgress = Math.min(100, (b.repairProgress ?? 0) + dt * 20);
          b.statusText = `🛠️ 搶修重建中 (${Math.floor(b.repairProgress)}%)`;
          if (b.repairProgress >= 100) {
            completeBuildingRepair(bus, b);
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        } else {
          b.condition = Math.min(100, (b.condition ?? 100) + dt * 22);
          b.statusText = `🧰 工匠保養修繕中 (${Math.floor(b.condition)}%)`;
          if (b.condition >= 100) {
            b.condition = 100;
            b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
            bus.emit('floating:spawn', {
              gx: b.x + b.width * 0.5,
              gy: b.y + b.height * 0.5,
              text: '🧰 保養翻新',
              color: '#86efac',
            });
            bus.emit('hud:update');
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        }
        break;
      }
    }
  }
}

export function getTownieStateLabel(townie: TownieInstance): string {
  switch (townie.state) {
    case 'IDLE':
      return '待機中';
    case 'WALK_TO_REST':
      return '返家休息中';
    case 'RESTING':
      return '居家休息中 💤';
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
      return '獵捕野味中';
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
  }
}

export type { GridPoint };
