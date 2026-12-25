import {
  BuildingInstance,
  GameState,
  ResourceType,
  TownieInstance,
  TownieJob,
} from '../../core/types';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import {
  absorbSelfUpgradeMaterials,
  canStoreResource,
  getActiveSlotRecipes,
  getBuildingRequiredInputs,
  getRequiredSiteMaterials,
} from '../BuildingSystem';
import {
  getOperationalTradingPosts,
  getSingleTradingPostStagingCap,
  getTradingPostPendingIn,
} from '../TradeSystem';
import { MILITARY_RATION_PRIORITY } from '../../data/buildings/military';
import {
  addBufferAmount,
  getBufferAmount,
  getHaulBatchLimit,
  getNearestWarehouse,
} from './LogisticsCarry';

export function tryCreateSupplyJob(
  state: GameState,
  warehouse: BuildingInstance,
  dst: BuildingInstance,
  reqRes: ResourceType,
  spaceLeft: number,
  excludeSrcIds?: Set<string>
): TownieJob | null {
  if (spaceLeft <= 0) return null;
  const wantAmt = Math.min(Math.max(4, getHaulBatchLimit(state, reqRes, 2)), spaceLeft);
  const whAvail =
    excludeSrcIds?.has(warehouse.id)
      ? 0
      : (state.resources[reqRes] ?? 0) - getBufferAmount(warehouse.reservedOut, reqRes);
  const whDist = Math.hypot(warehouse.x - dst.x, warehouse.y - dst.y);

  // 1a. Direct from producer building output buffer (unless tiny distant fragment when warehouse has bulk stock)
  let bestSrc: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const src of state.buildings) {
    if (
      !src.isConstructed ||
      src.isOnFire ||
      src.isDamaged ||
      src.id === dst.id ||
      excludeSrcIds?.has(src.id) ||
      src.unreachableCooldown > 0 ||
      (BUILDINGS[src.type].storageCapacity ?? 0) > 0
    ) {
      continue;
    }
    const avail =
      getBufferAmount(src.outputBuffer, reqRes) - getBufferAmount(src.reservedOut, reqRes);
    if (avail > 0) {
      const d = Math.hypot(src.x - dst.x, src.y - dst.y);
      if (d < bestDist) {
        bestDist = d;
        bestSrc = src;
      }
    }
  }

  if (bestSrc) {
    const avail =
      getBufferAmount(bestSrc.outputBuffer, reqRes) - getBufferAmount(bestSrc.reservedOut, reqRes);
    const preferBulkWarehouse =
      whAvail >= Math.min(wantAmt, 3) && avail <= 1 && bestDist > Math.max(12, whDist * 1.15);
    if (!preferBulkWarehouse) {
      const amount = Math.min(wantAmt, avail);
      addBufferAmount(bestSrc.reservedOut, reqRes, amount);
      addBufferAmount(dst.reservedIn, reqRes, amount);
      return {
        kind: 'haul',
        sourceBuildingId: bestSrc.id,
        targetBuildingId: dst.id,
        resource: reqRes,
        amount,
      };
    }
  }

  // 1b. Pull from Warehouse / Town Hall global inventory
  if (whAvail > 0 && !excludeSrcIds?.has(warehouse.id)) {
    const amount = Math.min(wantAmt, whAvail);
    addBufferAmount(warehouse.reservedOut, reqRes, amount);
    addBufferAmount(dst.reservedIn, reqRes, amount);
    return {
      kind: 'haul',
      sourceBuildingId: warehouse.id,
      targetBuildingId: dst.id,
      resource: reqRes,
      amount,
    };
  }

  // Fallback to tiny producer buffer if warehouse was empty
  if (bestSrc) {
    const avail =
      getBufferAmount(bestSrc.outputBuffer, reqRes) - getBufferAmount(bestSrc.reservedOut, reqRes);
    if (avail > 0) {
      const amount = Math.min(wantAmt, avail);
      addBufferAmount(bestSrc.reservedOut, reqRes, amount);
      addBufferAmount(dst.reservedIn, reqRes, amount);
      return {
        kind: 'haul',
        sourceBuildingId: bestSrc.id,
        targetBuildingId: dst.id,
        resource: reqRes,
        amount,
      };
    }
  }

  return null;
}

export function findTradingPostStagingJob(
  state: GameState,
  townie: TownieInstance,
  preferredPost?: BuildingInstance
): TownieJob | null {
  const posts = getOperationalTradingPosts(state).filter(
    (p) => !p.isUpgrading && p.unreachableCooldown <= 0
  );
  if (posts.length === 0) return null;
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  const orderedPosts = preferredPost
    ? [preferredPost, ...posts.filter((p) => p.id !== preferredPost.id)]
    : posts;

  // A. Dispatch pending sell deliveries from Warehouse/Producers to Trading Post
  const deliveries = state.trade?.pendingDeliveries ?? [];
  const remainingByRes = new Map<ResourceType, number>();
  for (const d of deliveries) {
    if (d.qtyRemaining <= 0 || RESOURCES[d.resource].nonWarehouse) continue;
    remainingByRes.set(d.resource, (remainingByRes.get(d.resource) ?? 0) + d.qtyRemaining);
  }

  for (const [res, totalNeeded] of remainingByRes.entries()) {
    const inFlight = getTradingPostPendingIn(state, res);
    const missing = totalNeeded - inFlight;
    if (missing <= 0) continue;

    for (const dst of orderedPosts) {
      const cap = getSingleTradingPostStagingCap(dst);
      let used = 0;
      for (const v of Object.values(dst.inputBuffer)) used += v ?? 0;
      for (const v of Object.values(dst.reservedIn)) used += v ?? 0;
      const spaceLeft = cap - used;
      if (spaceLeft <= 0) continue;

      const job = tryCreateSupplyJob(
        state,
        warehouse,
        dst,
        res,
        Math.min(6, missing, spaceLeft)
      );
      if (job) return job;
    }
  }

  // B. Return any leftover legacy staged goods back to Warehouse if no pending deliveries need them
  for (const post of orderedPosts) {
    for (const [k, rawAmt] of Object.entries(post.inputBuffer)) {
      const res = k as ResourceType;
      if (RESOURCES[res].nonWarehouse) continue;
      const amt = rawAmt ?? 0;
      const avail = amt - getBufferAmount(post.reservedOut, res);
      if (avail <= 0) continue;
      if ((remainingByRes.get(res) ?? 0) <= 0 && canStoreResource(state, res)) {
        const dropAmt = Math.min(4, avail);
        if (dropAmt > 0) {
          addBufferAmount(post.reservedOut, res, dropAmt);
          addBufferAmount(warehouse.reservedIn, res, dropAmt);
          return {
            kind: 'haul',
            sourceBuildingId: post.id,
            targetBuildingId: warehouse.id,
            resource: res,
            amount: dropAmt,
          };
        }
      }
    }
  }

  return null;
}

function tryCreateMilitarySupplyForBuilding(
  state: GameState,
  warehouse: BuildingInstance,
  dst: BuildingInstance,
  excludeSrcIds?: Set<string>
): TownieJob | null {
  if (dst.type !== 'barracks' && dst.type !== 'watchtower' && dst.type !== 'border_outpost') return null;
  if (!dst.isConstructed || dst.isOnFire || dst.isDamaged || dst.isUpgrading || dst.unreachableCooldown > 0) {
    return null;
  }
  const lvl = Math.max(1, dst.level ?? 1);
  const cap = BUILDINGS[dst.type].inputMax + (lvl - 1) * 8;
  let totalUsed = 0;
  for (const v of Object.values(dst.inputBuffer)) totalUsed += v ?? 0;
  for (const v of Object.values(dst.reservedIn)) totalUsed += v ?? 0;
  const space = cap - totalUsed;
  if (space <= 0) return null;

  const targets = dst.soldierTargets ?? { archer: 2, swordsman: 2, heavy_guard: 1 };
  const totalTargetSoldiers =
    dst.type === 'barracks'
      ? Math.max(2, (targets.archer ?? 0) + (targets.swordsman ?? 0) + (targets.heavy_guard ?? 0))
      : Math.max(2, (BUILDINGS[dst.type].garrisonCapacity ?? 2) + (lvl - 1));
  const rationTarget = Math.min(
    Math.floor(cap * 0.4),
    dst.type === 'barracks'
      ? Math.max(12, totalTargetSoldiers * 2)
      : Math.max(6, totalTargetSoldiers * 2)
  );
  let currentRations = 0;
  for (const r of MILITARY_RATION_PRIORITY) {
    currentRations += getBufferAmount(dst.inputBuffer, r) + getBufferAmount(dst.reservedIn, r);
  }
  if (currentRations < rationTarget) {
    for (const r of MILITARY_RATION_PRIORITY) {
      const job = tryCreateSupplyJob(
        state,
        warehouse,
        dst,
        r,
        Math.min(6, rationTarget - currentRations, space),
        excludeSrcIds
      );
      if (job) return job;
    }
  }
  const arrowCap = Math.min(
    Math.floor(cap * 0.7),
    dst.type === 'barracks'
      ? Math.max(12, (targets.archer ?? 0) * 4 + 4)
      : Math.max(12, totalTargetSoldiers * 4 + 4)
  );
  const swordCap =
    dst.type === 'barracks'
      ? Math.max(4, (targets.swordsman ?? 0) + 2)
      : Math.max(2, lvl);
  const armorCap =
    dst.type === 'barracks'
      ? Math.max(3, (targets.heavy_guard ?? 0) + 1)
      : Math.max(1, lvl);
  const gearPlan: Array<[ResourceType, number]> =
    dst.type === 'barracks'
      ? [
          ['arrows', arrowCap],
          ['sword', swordCap],
          ['armor', armorCap],
        ]
      : [
          ['arrows', arrowCap],
          ['sword', swordCap],
          ['armor', armorCap],
        ];
  for (const [res, targetAmt] of gearPlan) {
    const cur = getBufferAmount(dst.inputBuffer, res) + getBufferAmount(dst.reservedIn, res);
    if (cur < targetAmt) {
      const job = tryCreateSupplyJob(
        state,
        warehouse,
        dst,
        res,
        Math.min(4, targetAmt - cur, space),
        excludeSrcIds
      );
      if (job) return job;
    }
  }
  return null;
}

export function hasAvailableMilitaryQuartermaster(state: GameState): boolean {
  const townieMap = new Map(state.townies.map((t) => [t.id, t]));
  for (const b of state.buildings) {
    if (b.type !== 'barracks' || !b.isConstructed || b.isDamaged || b.isOnFire || b.unreachableCooldown > 0) {
      continue;
    }
    if ((b.targetWorkers ?? BUILDINGS.barracks.workersNeeded) <= 0) continue;
    for (const wid of b.assignedWorkerIds) {
      const w = townieMap.get(wid);
      if (!w || w.isSick) continue;
      if (
        w.state === 'IDLE' ||
        w.state === 'WORKING' ||
        w.state === 'WALK_TO_WORK'
      ) {
        return true;
      }
    }
  }
  return false;
}

export function findMilitarySupplyJob(
  state: GameState,
  townie: TownieInstance,
  preferredBarracks?: BuildingInstance,
  excludeSrcIds?: Set<string>
): TownieJob | null {
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  if (preferredBarracks && preferredBarracks.isUpgrading) {
    absorbSelfUpgradeMaterials(preferredBarracks);
    for (const req of getRequiredSiteMaterials(preferredBarracks)) {
      const reserved = getBufferAmount(preferredBarracks.reservedIn, req.resource);
      const rem = req.required - req.delivered - reserved;
      if (rem <= 0) continue;
      const job = tryCreateSupplyJob(state, warehouse, preferredBarracks, req.resource, rem, excludeSrcIds);
      if (job) return job;
    }
  }

  const targets: BuildingInstance[] = [];
  if (preferredBarracks) targets.push(preferredBarracks);
  for (const b of state.buildings) {
    if (b.id === preferredBarracks?.id) continue;
    if (b.type === 'barracks' || b.type === 'watchtower' || b.type === 'border_outpost') {
      targets.push(b);
    }
  }

  for (const dst of targets) {
    if (
      dst.isUpgrading &&
      (dst.type === 'barracks' || dst.type === 'watchtower' || dst.type === 'border_outpost')
    ) {
      for (const req of getRequiredSiteMaterials(dst)) {
        const reserved = getBufferAmount(dst.reservedIn, req.resource);
        const rem = req.required - req.delivered - reserved;
        if (rem <= 0) continue;
        const job = tryCreateSupplyJob(state, warehouse, dst, req.resource, rem, excludeSrcIds);
        if (job) return job;
      }
    }
    const milJob = tryCreateMilitarySupplyForBuilding(state, warehouse, dst, excludeSrcIds);
    if (milJob) return milJob;
  }
  return null;
}

export function findOwnBuildingSupplyJob(
  state: GameState,
  townie: TownieInstance,
  wb: BuildingInstance,
  excludeSrcIds?: Set<string>
): TownieJob | null {
  if (!wb.isConstructed || wb.isOnFire || wb.isDamaged || wb.unreachableCooldown > 0) return null;
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  if (wb.isUpgrading) {
    absorbSelfUpgradeMaterials(wb);
    for (const req of getRequiredSiteMaterials(wb)) {
      const reserved = getBufferAmount(wb.reservedIn, req.resource);
      const rem = req.required - req.delivered - reserved;
      if (rem <= 0) continue;
      const job = tryCreateSupplyJob(state, warehouse, wb, req.resource, rem, excludeSrcIds);
      if (job) return job;
    }
    return null;
  }

  const def = BUILDINGS[wb.type];
  const reqs = getBuildingRequiredInputs(wb);
  if (reqs.primary.length === 0) return null;
  const levelInputMax = def.inputMax + Math.max(0, (wb.level ?? 1) - 1) * 2;

  let totalIn = 0;
  for (const res of reqs.allTracked) {
    totalIn += getBufferAmount(wb.inputBuffer, res) + getBufferAmount(wb.reservedIn, res);
  }
  const spaceLeft = levelInputMax - totalIn;
  if (spaceLeft <= 0) return null;

  const sortedIngs = [...reqs.primary].sort((a, b) => {
    const ca = getBufferAmount(wb.inputBuffer, a.resource) + getBufferAmount(wb.reservedIn, a.resource);
    const cb = getBufferAmount(wb.inputBuffer, b.resource) + getBufferAmount(wb.reservedIn, b.resource);
    return ca - cb;
  });

  const ingCap =
    reqs.primary.length === 1
      ? levelInputMax
      : Math.max(2, Math.ceil(levelInputMax / reqs.primary.length));

  for (const ing of sortedIngs) {
    const cur = getBufferAmount(wb.inputBuffer, ing.resource) + getBufferAmount(wb.reservedIn, ing.resource);
    if (cur < ingCap) {
      const batch = getHaulBatchLimit(state, ing.resource, 2);
      const job = tryCreateSupplyJob(
        state,
        warehouse,
        wb,
        ing.resource,
        Math.min(batch, spaceLeft, ingCap - cur),
        excludeSrcIds
      );
      if (job) return job;
    }
    for (const altPair of reqs.altPairs) {
      if (altPair.primary !== ing.resource) continue;
      const altCur = getBufferAmount(wb.inputBuffer, altPair.alt) + getBufferAmount(wb.reservedIn, altPair.alt);
      if (altCur < ingCap) {
        const altBatch = getHaulBatchLimit(state, altPair.alt, 2);
        const altJob = tryCreateSupplyJob(
          state,
          warehouse,
          wb,
          altPair.alt,
          Math.min(altBatch, spaceLeft, ingCap - altCur),
          excludeSrcIds
        );
        if (altJob) return altJob;
      }
    }
  }
  return null;
}

export function findSiteSupplyJob(
  state: GameState,
  townie: TownieInstance,
  excludeSrcIds?: Set<string>
): TownieJob | null {
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  // Prioritize upgrading sites first, then closest sites
  const candidates = state.buildings
    .filter((b) => (!b.isConstructed || b.isUpgrading) && !b.isOnFire && b.unreachableCooldown <= 0)
    .sort((a, b) => {
      const au = a.isUpgrading ? 0 : 1;
      const bu = b.isUpgrading ? 0 : 1;
      if (au !== bu) return au - bu;
      return (
        Math.hypot(a.x - townie.x, a.y - townie.y) -
        Math.hypot(b.x - townie.x, b.y - townie.y)
      );
    });

  for (const dst of candidates) {
    if (dst.isUpgrading) {
      absorbSelfUpgradeMaterials(dst);
    }
    const reqs = getRequiredSiteMaterials(dst);
    for (const r of reqs) {
      const reserved = getBufferAmount(dst.reservedIn, r.resource);
      const remaining = r.required - r.delivered - reserved;
      if (remaining <= 0) continue;
      const job = tryCreateSupplyJob(state, warehouse, dst, r.resource, remaining, excludeSrcIds);
      if (job) return job;
    }
  }
  return null;
}

export function findBestHaulJob(
  state: GameState,
  townie: TownieInstance,
  opts?: { excludeMilitary?: boolean; excludeSrcIds?: Set<string> }
): TownieJob | null {
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  // Priority 0.5: Deliver required materials to unconstructed blueprints & upgrading buildings
  const siteJob = findSiteSupplyJob(state, townie, opts?.excludeSrcIds);
  if (siteJob) return siteJob;

  // Priority 1: Supply workshops & service buildings based on active slot recipes (infirmary herbs first)
  const operationalInfirmaries = state.buildings.filter(
    (b) =>
      b.type === 'infirmary' &&
      b.isConstructed &&
      !b.isOnFire &&
      !b.isDamaged &&
      b.unreachableCooldown <= 0
  );
  const hasSickResident = state.townies.some((t) => t.isSick);
  const reserveHerbsForInfirmary =
    operationalInfirmaries.length > 0 &&
    (operationalInfirmaries.some(
      (inf) =>
        getBufferAmount(inf.inputBuffer, 'herbs') + getBufferAmount(inf.reservedIn, 'herbs') < 4
    ) ||
      (hasSickResident && (state.resources.herbs ?? 0) < 8));

  const FOOD_FUEL_BUILDINGS = new Set(['bakery', 'smokehouse']);
  const operationalFoodFuelNeed = state.buildings.some(
    (b) =>
      FOOD_FUEL_BUILDINGS.has(b.type) &&
      b.isConstructed &&
      !b.isOnFire &&
      !b.isDamaged &&
      b.unreachableCooldown <= 0 &&
      (b.targetWorkers ?? BUILDINGS[b.type].workersNeeded) > 0 &&
      getBufferAmount(b.inputBuffer, 'log') + getBufferAmount(b.reservedIn, 'log') < 2
  );
  const reserveLogsForFood = operationalFoodFuelNeed && (state.resources.log ?? 0) <= 6;

  const supplyTargets = [...state.buildings].sort((a, b) => {
    const tier = (bld: BuildingInstance) => {
      if (bld.type === 'infirmary') return 0;
      if (
        FOOD_FUEL_BUILDINGS.has(bld.type) &&
        getBufferAmount(bld.inputBuffer, 'log') + getBufferAmount(bld.reservedIn, 'log') < 2
      ) {
        return 1;
      }
      return 2;
    };
    return tier(a) - tier(b);
  });

  const allowMilitaryFallback = !opts?.excludeMilitary && !hasAvailableMilitaryQuartermaster(state);

  for (const dst of supplyTargets) {
    if (!dst.isConstructed || dst.isOnFire || dst.isDamaged || dst.isUpgrading || dst.unreachableCooldown > 0) {
      continue;
    }
    if (dst.type === 'barracks' || dst.type === 'watchtower' || dst.type === 'border_outpost') {
      if (allowMilitaryFallback) {
        const milJob = tryCreateMilitarySupplyForBuilding(state, warehouse, dst, opts?.excludeSrcIds);
        if (milJob) return milJob;
      }
      continue;
    }
    const def = BUILDINGS[dst.type];
    const reqs = getBuildingRequiredInputs(dst);
    if (reqs.primary.length === 0) continue;
    if (def.workersNeeded > 0 && (dst.targetWorkers ?? def.workersNeeded) === 0) continue;
    const levelInputMax = def.inputMax + Math.max(0, (dst.level ?? 1) - 1) * 2;

    let totalIn = 0;
    for (const res of reqs.allTracked) {
      totalIn += getBufferAmount(dst.inputBuffer, res) + getBufferAmount(dst.reservedIn, res);
    }
    const spaceLeft = levelInputMax - totalIn;
    if (spaceLeft <= 0) continue;

    const sortedIngs = [...reqs.primary].sort((a, b) => {
      const ca =
        getBufferAmount(dst.inputBuffer, a.resource) +
        getBufferAmount(dst.reservedIn, a.resource);
      const cb =
        getBufferAmount(dst.inputBuffer, b.resource) +
        getBufferAmount(dst.reservedIn, b.resource);
      return ca - cb;
    });

    const ingCap =
      reqs.primary.length === 1
        ? levelInputMax
        : Math.max(2, Math.ceil(levelInputMax / reqs.primary.length));

    for (const ing of sortedIngs) {
      const cur =
        getBufferAmount(dst.inputBuffer, ing.resource) +
        getBufferAmount(dst.reservedIn, ing.resource);
      if (cur < ingCap) {
        const blockHerbTransfer =
          ing.resource === 'herbs' && reserveHerbsForInfirmary && dst.type !== 'infirmary';
        const blockLogTransfer =
          ing.resource === 'log' && reserveLogsForFood && !FOOD_FUEL_BUILDINGS.has(dst.type);
        if (!blockHerbTransfer && !blockLogTransfer) {
          const baseBatch =
            ing.resource === 'log' && FOOD_FUEL_BUILDINGS.has(dst.type) ? 4 : 2;
          const batchSize = getHaulBatchLimit(state, ing.resource, baseBatch);
          const job = tryCreateSupplyJob(
            state,
            warehouse,
            dst,
            ing.resource,
            Math.min(batchSize, spaceLeft, ingCap - cur)
          );
          if (job) return job;
        }
      }

      for (const altPair of reqs.altPairs) {
        if (altPair.primary !== ing.resource) continue;
        if (altPair.alt === 'herbs' && reserveHerbsForInfirmary && dst.type !== 'infirmary') {
          continue;
        }
        const altCur =
          getBufferAmount(dst.inputBuffer, altPair.alt) +
          getBufferAmount(dst.reservedIn, altPair.alt);
        if (altCur < ingCap) {
          const altBatch = getHaulBatchLimit(state, altPair.alt, 2);
          const altJob = tryCreateSupplyJob(
            state,
            warehouse,
            dst,
            altPair.alt,
            Math.min(altBatch, spaceLeft, ingCap - altCur)
          );
          if (altJob) return altJob;
        }
      }
    }
  }

  // Priority 1.2: Deliver organic fertilizer from compost yard / warehouse to low-fertility crop sites
  for (const dst of state.buildings) {
    if (!dst.isConstructed || dst.isOnFire || dst.isDamaged || dst.unreachableCooldown > 0) continue;
    if (dst.type !== 'farm' && dst.type !== 'vineyard' && dst.type !== 'herb_garden') continue;
    if ((dst.soilFertility ?? 80) >= 75) continue;
    const curFert =
      getBufferAmount(dst.inputBuffer, 'fertilizer') + getBufferAmount(dst.reservedIn, 'fertilizer');
    if (curFert >= 2) continue;
    const fertJob = tryCreateSupplyJob(
      state,
      warehouse,
      dst,
      'fertilizer',
      getHaulBatchLimit(state, 'fertilizer', 2 - curFert)
    );
    if (fertJob) return fertJob;
  }

  // Priority 1.5: Stage export goods into Trading Post shelves (or return lowered targets)
  const stagingJob = findTradingPostStagingJob(state, townie);
  if (stagingJob) return stagingJob;

  // Priority 2: Evacuate finished output goods from producers to Warehouse/Town Hall
  let bestProducer: BuildingInstance | null = null;
  let bestRes: ResourceType | null = null;
  let bestScore = -1;

  for (const src of state.buildings) {
    if (
      !src.isConstructed ||
      src.isOnFire ||
      src.isDamaged ||
      src.unreachableCooldown > 0 ||
      (BUILDINGS[src.type].storageCapacity ?? 0) > 0
    ) {
      continue;
    }
    const def = BUILDINGS[src.type];
    const slotRecipes = getActiveSlotRecipes(src);
    const candidates: ResourceType[] = [];
    for (const recipe of slotRecipes) {
      if (recipe?.output && !candidates.includes(recipe.output.resource)) {
        candidates.push(recipe.output.resource);
      }
      if (recipe?.extraOutput && !candidates.includes(recipe.extraOutput.resource)) {
        candidates.push(recipe.extraOutput.resource);
      }
    }
    // Also evacuate any leftover outputBuffer items from prior recipes
    for (const k of Object.keys(src.outputBuffer) as ResourceType[]) {
      if ((src.outputBuffer[k] ?? 0) > 0 && !candidates.includes(k)) {
        candidates.push(k);
      }
    }

    for (const res of candidates) {
      if (RESOURCES[res].nonWarehouse) continue;
      if (!canStoreResource(state, res)) continue;
      // Do not haul away self-produced materials if this building itself is upgrading and needs them
      if (src.isUpgrading) {
        const needed = getRequiredSiteMaterials(src).find(
          (r) => r.resource === res && r.required - r.delivered - getBufferAmount(src.reservedIn, res) > 0
        );
        if (needed) continue;
      }
      const avail = getBufferAmount(src.outputBuffer, res) - getBufferAmount(src.reservedOut, res);
      if (avail <= 0) continue;

      const fullness = avail / Math.max(1, def.outputMax);
      const distPenalty = Math.hypot(src.x - townie.x, src.y - townie.y) * 0.015;
      const score = fullness + avail * 0.1 - distPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestProducer = src;
        bestRes = res;
      }
    }
  }

  if (bestProducer && bestRes) {
    const avail =
      getBufferAmount(bestProducer.outputBuffer, bestRes) -
      getBufferAmount(bestProducer.reservedOut, bestRes);
    const amount = Math.min(getHaulBatchLimit(state, bestRes, 2), avail);
    const targetWh = getNearestWarehouse(state, bestProducer.x, bestProducer.y) ?? warehouse;
    addBufferAmount(bestProducer.reservedOut, bestRes, amount);
    addBufferAmount(targetWh.reservedIn, bestRes, amount);
    return {
      kind: 'haul',
      sourceBuildingId: bestProducer.id,
      targetBuildingId: targetWh.id,
      resource: bestRes,
      amount,
    };
  }

  return null;
}
