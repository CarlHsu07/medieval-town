import { BuildingInstance, GameState, ResourceType, TownieInstance, TownieJob } from '../core/types';
import {
  BASKET_CARRYABLE_RESOURCES,
  BUILDINGS,
  HEAVY_CART_RESOURCES,
  RESOURCES,
} from './ResourceDef';
import {
  canStoreResource,
  getActiveSlotRecipes,
  getBuildingById,
  getBuildingRequiredInputs,
  getMissingSiteMaterialHint,
  getRequiredSiteMaterials,
  hasAllSiteMaterials,
} from './BuildingSystem';
import {
  getOperationalTradingPosts,
  getSingleTradingPostStagingCap,
  getTradingPostPendingIn,
} from './TradeSystem';
import { MILITARY_RATION_PRIORITY } from '../data/buildings/military';

export function getBufferAmount(
  buf: Partial<Record<ResourceType, number>>,
  res: ResourceType
): number {
  return buf[res] ?? 0;
}

export function addBufferAmount(
  buf: Partial<Record<ResourceType, number>>,
  res: ResourceType,
  delta: number
): void {
  buf[res] = Math.max(0, (buf[res] ?? 0) + delta);
}

export function getBasketLogisticsInfo(state: GameState): {
  active: boolean;
  stock: number;
  carryMult: number;
} {
  const stock = state.resources.baskets ?? 0;
  return {
    active: stock > 0,
    stock,
    carryMult: stock > 0 ? 2 : 1,
  };
}

export function getCartLogisticsInfo(state: GameState): {
  active: boolean;
  stock: number;
  heavyMult: number;
  speedBonusPct: number;
} {
  const stock = state.resources.carts ?? 0;
  return {
    active: stock > 0,
    stock,
    heavyMult: stock > 0 ? 3 : 1,
    speedBonusPct: stock > 0 ? 12 : 0,
  };
}

export function getHaulBatchLimit(state: GameState, res: ResourceType, baseAmt = 2): number {
  const hasBasket = (state.resources.baskets ?? 0) > 0 && BASKET_CARRYABLE_RESOURCES.has(res);
  const hasCart = (state.resources.carts ?? 0) > 0;
  if (hasCart && HEAVY_CART_RESOURCES.has(res)) {
    return baseAmt * 3;
  }
  if (hasCart && hasBasket) {
    return baseAmt * 3;
  }
  if (hasCart || hasBasket) {
    return baseAmt * 2;
  }
  return baseAmt;
}

export function rebalanceWorkers(state: GameState): void {
  const validWorkerIds = new Set(
    state.townies
      .filter((t) => (t.roleType ?? 'worker') === 'worker')
      .map((t) => t.id)
  );
  const townieMap = new Map(state.townies.map((t) => [t.id, t]));

  for (const t of state.townies) {
    if ((t.roleType ?? 'worker') === 'homemaker' && t.workBuildingId !== null) {
      t.workBuildingId = null;
    }
  }

  for (const b of state.buildings) {
    b.assignedWorkerIds = b.assignedWorkerIds.filter((id) => validWorkerIds.has(id));
    if (!b.isConstructed) {
      while (b.assignedWorkerIds.length > 0) {
        const removedId = b.assignedWorkerIds.pop()!;
        const t = townieMap.get(removedId);
        if (t) t.workBuildingId = null;
      }
      continue;
    }
    const target = b.targetWorkers ?? BUILDINGS[b.type].workersNeeded;
    while (b.assignedWorkerIds.length > target) {
      const removedId = b.assignedWorkerIds.pop()!;
      const t = townieMap.get(removedId);
      if (t) t.workBuildingId = null;
    }
    if (BUILDINGS[b.type].workersNeeded > 0 && target === 0 && !b.statusText.includes('枯竭')) {
      b.statusText = '已停工（未指派人力）';
    }
  }

  const freeWorkers = state.townies.filter(
    (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null
  );
  if (freeWorkers.length === 0) return;

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    const def = BUILDINGS[b.type];
    const target = b.targetWorkers ?? def.workersNeeded;
    if (target <= 0) continue;
    while (b.assignedWorkerIds.length < target && freeWorkers.length > 0) {
      const candidate = freeWorkers.shift()!;
      candidate.workBuildingId = b.id;
      candidate.coverBuildingId = null;
      b.assignedWorkerIds.push(candidate.id);
    }
  }

  // Assign alternating shiftSlot (0 | 1) across workers at each building for shift rotation
  const buildingMap = new Map(state.buildings.map((b) => [b.id, b]));
  for (const b of state.buildings) {
    if (b.assignedWorkerIds.length === 0) continue;
    b.assignedWorkerIds.forEach((wid, idx) => {
      const w = townieMap.get(wid);
      if (w) w.shiftSlot = idx % 2 === 0 ? 0 : 1;
    });
  }

  // Release relief cover when target building is gone/stopped or has an active original worker back on duty
  for (const t of state.townies) {
    if (!t.coverBuildingId) continue;
    const cb = buildingMap.get(t.coverBuildingId);
    if (!cb || !cb.isConstructed || cb.isOnFire || cb.isDamaged || (cb.targetWorkers ?? 0) <= 0) {
      t.coverBuildingId = null;
      continue;
    }
    const hasHealthyOriginal = cb.assignedWorkerIds.some((id) => {
      const ow = townieMap.get(id);
      return ow && !ow.isSick && ow.state !== 'RESTING' && ow.state !== 'LEISURING' && ow.state !== 'HEALING';
    });
    if (hasHealthyOriginal) {
      t.coverBuildingId = null;
    }
  }
}

export function absorbSelfUpgradeMaterials(dst: BuildingInstance): void {
  if (!dst.isUpgrading) return;
  if (!dst.constructionDelivered) dst.constructionDelivered = {};
  const reqs = getRequiredSiteMaterials(dst);
  for (const r of reqs) {
    const curRem = r.required - r.delivered;
    if (curRem <= 0) continue;
    const availSelf =
      getBufferAmount(dst.outputBuffer, r.resource) -
      getBufferAmount(dst.reservedOut, r.resource);
    if (availSelf > 0) {
      const take = Math.min(curRem, availSelf);
      addBufferAmount(dst.outputBuffer, r.resource, -take);
      dst.constructionDelivered[r.resource] =
        (dst.constructionDelivered[r.resource] ?? 0) + take;
      r.delivered += take;
    }
  }
}

export function findBuildingToConstruct(
  state: GameState,
  gx: number,
  gy: number,
  excludeStaffedSite = false
): BuildingInstance | null {
  const activeBuilders = new Map<string, number>();
  for (const t of state.townies) {
    if ((t.state === 'BUILDING' || t.state === 'WALK_TO_BUILD') && t.job?.targetBuildingId) {
      activeBuilders.set(
        t.job.targetBuildingId,
        (activeBuilders.get(t.job.targetBuildingId) ?? 0) + 1
      );
    }
  }

  let best: BuildingInstance | null = null;
  let bestHasBuilder = true;
  let bestDist = Infinity;

  for (const b of state.buildings) {
    const needsWork = !b.isConstructed || Boolean(b.isUpgrading);
    if (!needsWork || b.isOnFire || b.unreachableCooldown > 0) continue;
    absorbSelfUpgradeMaterials(b);
    if (!hasAllSiteMaterials(b)) {
      const missing = getMissingSiteMaterialHint(b);
      if (missing) {
        b.statusText = b.isUpgrading ? `⬆️ 升級備料：${missing}` : `待運建材：${missing}`;
      }
      continue;
    }
    const count = activeBuilders.get(b.id) ?? 0;
    if (excludeStaffedSite && count > 0) continue;
    const hasBuilder = count > 0;
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (
      best === null ||
      (bestHasBuilder && !hasBuilder) ||
      (hasBuilder === bestHasBuilder && d < bestDist)
    ) {
      best = b;
      bestHasBuilder = hasBuilder;
      bestDist = d;
    }
  }
  return best;
}

export function getNearestWarehouse(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    if ((BUILDINGS[b.type].storageCapacity ?? 0) <= 0) continue;
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Returns nearest Warehouse, Granary, Cellar, Market, or Town Hall for hungry townies to fetch food quickly.
 */
export function getNearestFoodHub(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged) continue;
    if (
      b.type !== 'warehouse' &&
      b.type !== 'granary' &&
      b.type !== 'cellar' &&
      b.type !== 'market' &&
      b.type !== 'town_hall'
    ) {
      continue;
    }
    const d = Math.hypot(b.x + b.width * 0.5 - gx, b.y + b.height * 0.5 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

export function releaseJobReservations(state: GameState, townie: TownieInstance): void {
  const job = townie.job;
  if (!job || job.kind !== 'haul' || !job.resource || !job.amount) return;

  const res = job.resource;
  const amt = job.amount;

  if (!townie.carrying && job.sourceBuildingId) {
    const src = getBuildingById(state, job.sourceBuildingId);
    if (src) {
      addBufferAmount(src.reservedOut, res, -amt);
    }
  }

  if (job.targetBuildingId) {
    const dst = getBuildingById(state, job.targetBuildingId);
    if (dst) {
      addBufferAmount(dst.reservedIn, res, -amt);
    }
  }
}

export function tryCreateSupplyJob(
  state: GameState,
  warehouse: BuildingInstance,
  dst: BuildingInstance,
  reqRes: ResourceType,
  spaceLeft: number
): TownieJob | null {
  const wantAmt = Math.min(Math.max(4, getHaulBatchLimit(state, reqRes, 2)), spaceLeft);

  // 1a. Direct from producer building output buffer
  let bestSrc: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const src of state.buildings) {
    if (
      !src.isConstructed ||
      src.isOnFire ||
      src.isDamaged ||
      src.id === dst.id ||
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

  // 1b. Pull from Warehouse / Town Hall global inventory
  const whAvail = (state.resources[reqRes] ?? 0) - getBufferAmount(warehouse.reservedOut, reqRes);
  if (whAvail > 0) {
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

export function findBestHaulJob(
  state: GameState,
  townie: TownieInstance
): TownieJob | null {
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  // Priority 0.5: Deliver required materials to unconstructed blueprints & upgrading buildings
  for (const dst of state.buildings) {
    if (dst.isConstructed && !dst.isUpgrading) continue;
    if (dst.isOnFire || dst.unreachableCooldown > 0) continue;
    const reqs = getRequiredSiteMaterials(dst);
    // Self-supply first: if an upgrading building already produced its own upgrade material, consume it on-site!
    if (dst.isUpgrading) {
      if (!dst.constructionDelivered) dst.constructionDelivered = {};
      for (const r of reqs) {
        const curRem = r.required - r.delivered;
        if (curRem <= 0) continue;
        const availSelf =
          getBufferAmount(dst.outputBuffer, r.resource) -
          getBufferAmount(dst.reservedOut, r.resource);
        if (availSelf > 0) {
          const take = Math.min(curRem, availSelf);
          addBufferAmount(dst.outputBuffer, r.resource, -take);
          dst.constructionDelivered[r.resource] =
            (dst.constructionDelivered[r.resource] ?? 0) + take;
          r.delivered += take;
        }
      }
    }
    for (const r of reqs) {
      const reserved = getBufferAmount(dst.reservedIn, r.resource);
      const remaining = r.required - r.delivered - reserved;
      if (remaining <= 0) continue;
      const job = tryCreateSupplyJob(state, warehouse, dst, r.resource, remaining);
      if (job) return job;
    }
  }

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

  for (const dst of supplyTargets) {
    if (!dst.isConstructed || dst.isOnFire || dst.isDamaged || dst.isUpgrading || dst.unreachableCooldown > 0) {
      continue;
    }
    if (dst.type === 'barracks' || dst.type === 'watchtower') {
      const cap = BUILDINGS[dst.type].inputMax;
      let totalUsed = 0;
      for (const v of Object.values(dst.inputBuffer)) totalUsed += v ?? 0;
      for (const v of Object.values(dst.reservedIn)) totalUsed += v ?? 0;
      const space = cap - totalUsed;
      if (space > 0) {
        const rationTarget = dst.type === 'barracks' ? 12 : 6;
        let currentRations = 0;
        for (const r of MILITARY_RATION_PRIORITY) {
          currentRations += getBufferAmount(dst.inputBuffer, r) + getBufferAmount(dst.reservedIn, r);
        }
        if (currentRations < rationTarget) {
          for (const r of MILITARY_RATION_PRIORITY) {
            const job = tryCreateSupplyJob(state, warehouse, dst, r, Math.min(6, rationTarget - currentRations, space));
            if (job) return job;
          }
        }
        const gearPlan: Array<[ResourceType, number]> =
          dst.type === 'barracks'
            ? [
                ['arrows', 12],
                ['sword', 4],
                ['armor', 3],
              ]
            : [
                ['arrows', 12],
                ['sword', 2],
              ];
        for (const [res, targetAmt] of gearPlan) {
          const cur = getBufferAmount(dst.inputBuffer, res) + getBufferAmount(dst.reservedIn, res);
          if (cur < targetAmt) {
            const job = tryCreateSupplyJob(state, warehouse, dst, res, Math.min(4, targetAmt - cur, space));
            if (job) return job;
          }
        }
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
