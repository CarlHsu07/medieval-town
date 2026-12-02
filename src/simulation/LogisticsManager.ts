import { BuildingInstance, GameState, ResourceType, TownieInstance, TownieJob } from '../core/types';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import {
  canStoreResource,
  getActiveRecipe,
  getBuildingById,
  getMissingSiteMaterialHint,
  getRequiredSiteMaterials,
  hasAllSiteMaterials,
} from './BuildingSystem';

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
    if (BUILDINGS[b.type].workersNeeded > 0 && target === 0) {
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
      b.assignedWorkerIds.push(candidate.id);
    }
  }
}

export function findBuildingToConstruct(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    const needsWork = !b.isConstructed || Boolean(b.isUpgrading);
    if (!needsWork || b.isOnFire || b.unreachableCooldown > 0) continue;
    if (!hasAllSiteMaterials(b)) {
      const missing = getMissingSiteMaterialHint(b);
      if (missing) {
        b.statusText = b.isUpgrading ? `⬆️ 升級備料：${missing}` : `待運建材：${missing}`;
      }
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
 * Returns nearest Warehouse, Market, or Town Hall for hungry townies to fetch food quickly.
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
    if (b.type !== 'warehouse' && b.type !== 'market' && b.type !== 'town_hall') continue;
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

function tryCreateSupplyJob(
  state: GameState,
  warehouse: BuildingInstance,
  dst: BuildingInstance,
  reqRes: ResourceType,
  spaceLeft: number
): TownieJob | null {
  const wantAmt = Math.min(4, spaceLeft);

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

  // Priority 1: Supply workshops & service buildings based on active recipe
  for (const dst of state.buildings) {
    if (!dst.isConstructed || dst.isOnFire || dst.isDamaged || dst.isUpgrading || dst.unreachableCooldown > 0) {
      continue;
    }
    const def = BUILDINGS[dst.type];
    const recipe = getActiveRecipe(dst);
    if (!recipe) continue;
    if (def.workersNeeded > 0 && (dst.targetWorkers ?? def.workersNeeded) === 0) continue;
    const levelInputMax = def.inputMax + Math.max(0, (dst.level ?? 1) - 1) * 2;

    if (recipe.inputs && recipe.inputs.length > 0) {
      let totalIn = 0;
      const allTracked = [...recipe.inputs.map((i) => i.resource)];
      if (recipe.altInput && !allTracked.includes(recipe.altInput.resource)) {
        allTracked.push(recipe.altInput.resource);
      }
      for (const res of allTracked) {
        totalIn += getBufferAmount(dst.inputBuffer, res) + getBufferAmount(dst.reservedIn, res);
      }
      const spaceLeft = levelInputMax - totalIn;
      if (spaceLeft <= 0) continue;

      const sortedIngs = [...recipe.inputs].sort((a, b) => {
        const ca =
          getBufferAmount(dst.inputBuffer, a.resource) +
          getBufferAmount(dst.reservedIn, a.resource);
        const cb =
          getBufferAmount(dst.inputBuffer, b.resource) +
          getBufferAmount(dst.reservedIn, b.resource);
        return ca - cb;
      });

      const ingCap = Math.ceil(levelInputMax / recipe.inputs.length);
      for (const ing of sortedIngs) {
        const cur =
          getBufferAmount(dst.inputBuffer, ing.resource) +
          getBufferAmount(dst.reservedIn, ing.resource);
        if (cur >= ingCap) continue;
        const job = tryCreateSupplyJob(
          state,
          warehouse,
          dst,
          ing.resource,
          Math.min(2, spaceLeft, ingCap - cur)
        );
        if (job) return job;

        // If primary ingredient (index 0, e.g., flour in bakery) unavailable, try altInput (e.g., wheat)
        if (recipe.altInput && ing.resource === recipe.inputs[0].resource) {
          const altCur =
            getBufferAmount(dst.inputBuffer, recipe.altInput.resource) +
            getBufferAmount(dst.reservedIn, recipe.altInput.resource);
          if (altCur < ingCap) {
            const altJob = tryCreateSupplyJob(
              state,
              warehouse,
              dst,
              recipe.altInput.resource,
              Math.min(2, spaceLeft, ingCap - altCur)
            );
            if (altJob) return altJob;
          }
        }
      }
      continue;
    }

    if (!recipe.input) continue;

    const primaryRes = recipe.input.resource;
    const altRes = recipe.altInput?.resource;
    const totalIn =
      getBufferAmount(dst.inputBuffer, primaryRes) +
      getBufferAmount(dst.reservedIn, primaryRes) +
      (altRes
        ? getBufferAmount(dst.inputBuffer, altRes) + getBufferAmount(dst.reservedIn, altRes)
        : 0);
    const spaceLeft = levelInputMax - totalIn;
    if (spaceLeft <= 0) continue;

    const primaryJob = tryCreateSupplyJob(
      state,
      warehouse,
      dst,
      primaryRes,
      Math.min(2, spaceLeft)
    );
    if (primaryJob) return primaryJob;

    if (altRes) {
      const altJob = tryCreateSupplyJob(state, warehouse, dst, altRes, Math.min(2, spaceLeft));
      if (altJob) return altJob;
    }
  }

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
    const recipe = getActiveRecipe(src);
    const candidates: ResourceType[] = [];
    if (recipe?.output) candidates.push(recipe.output.resource);
    if (recipe?.extraOutput) candidates.push(recipe.extraOutput.resource);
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
    const amount = Math.min(2, avail);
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
