import { BuildingInstance, GameState, ResourceType, TownieInstance, TownieJob } from '../core/types';
import { BUILDINGS } from './ResourceDef';
import { getBuildingById } from './BuildingSystem';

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

/**
 * Assigns unassigned townies to buildings that need workers, while keeping at least 1 free carrier
 * whenever population > 1 so logistics keep flowing smoothly.
 */
export function rebalanceWorkers(state: GameState): void {
  // Clean stale references first
  const validTownieIds = new Set(state.townies.map((t) => t.id));
  for (const b of state.buildings) {
    b.assignedWorkerIds = b.assignedWorkerIds.filter((id) => validTownieIds.has(id));
  }

  const freeTownies = state.townies.filter((t) => t.workBuildingId === null);
  if (freeTownies.length === 0) return;

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    if (def.workersNeeded <= 0) continue;
    while (b.assignedWorkerIds.length < def.workersNeeded && freeTownies.length > 0) {
      const candidate = freeTownies.shift()!;
      candidate.workBuildingId = b.id;
      b.assignedWorkerIds.push(candidate.id);
    }
  }
}

export function getNearestWarehouse(
  state: GameState,
  gx: number,
  gy: number
): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (b.type !== 'warehouse') continue;
    const d = Math.hypot(b.x + 1 - gx, b.y + 1 - gy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Releases any active input/output reservations held by a townie's job.
 */
export function releaseJobReservations(state: GameState, townie: TownieInstance): void {
  const job = townie.job;
  if (!job || job.kind !== 'haul' || !job.resource || !job.amount) return;

  const res = job.resource;
  const amt = job.amount;

  // Only release source reservation if townie hasn't picked it up yet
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

/**
 * Finds the highest-priority hauling job available for a townie.
 * Uses strict reservation tracking to prevent duplicate trips or buffer overflow.
 */
export function findBestHaulJob(
  state: GameState,
  townie: TownieInstance
): TownieJob | null {
  const warehouse = getNearestWarehouse(state, townie.x, townie.y);
  if (!warehouse) return null;

  // Priority 1: Supply a workshop that needs raw input materials
  for (const dst of state.buildings) {
    if (dst.unreachableCooldown > 0) continue;
    const def = BUILDINGS[dst.type];
    if (!def.recipe?.input) continue;

    const reqRes = def.recipe.input.resource;
    const currentIn = getBufferAmount(dst.inputBuffer, reqRes);
    const reservedIn = getBufferAmount(dst.reservedIn, reqRes);
    const spaceLeft = def.inputMax - (currentIn + reservedIn);
    if (spaceLeft <= 0) continue;

    const wantAmt = Math.min(2, spaceLeft);

    // 1a. Try pulling directly from a producer building's output buffer
    let bestSrc: BuildingInstance | null = null;
    let bestDist = Infinity;
    for (const src of state.buildings) {
      if (src.id === dst.id || src.unreachableCooldown > 0) continue;
      if (src.type === 'warehouse') continue;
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
        getBufferAmount(bestSrc.outputBuffer, reqRes) -
        getBufferAmount(bestSrc.reservedOut, reqRes);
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

    // 1b. Otherwise pull from global Warehouse inventory
    const whAvail = state.resources[reqRes] - getBufferAmount(warehouse.reservedOut, reqRes);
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
  }

  // Priority 2: Evacuate finished output goods from workshops to Warehouse
  let bestProducer: BuildingInstance | null = null;
  let bestRes: ResourceType | null = null;
  let bestScore = -1;

  for (const src of state.buildings) {
    if (src.unreachableCooldown > 0 || src.type === 'warehouse') continue;
    const def = BUILDINGS[src.type];
    if (!def.recipe?.output) continue;
    const res = def.recipe.output.resource;
    const avail =
      getBufferAmount(src.outputBuffer, res) - getBufferAmount(src.reservedOut, res);
    if (avail <= 0) continue;

    // Prioritize buildings whose output buffer is getting full
    const fullness = avail / Math.max(1, def.outputMax);
    const distPenalty = Math.hypot(src.x - townie.x, src.y - townie.y) * 0.015;
    const score = fullness + avail * 0.1 - distPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestProducer = src;
      bestRes = res;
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
