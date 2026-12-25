import { BuildingInstance, GameState, ResourceType, TownieInstance } from '../../core/types';
import { BUILDINGS } from '../ResourceDef';
import {
  absorbSelfUpgradeMaterials,
  getBuildingById,
  getMissingSiteMaterialHint,
  hasAllSiteMaterials,
} from '../BuildingSystem';
import { isWorkerActiveOnDuty } from '../townie/TownieShiftsAndDefense';
import { addBufferAmount } from './LogisticsCarry';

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
        if (t) {
          t.workBuildingId = null;
          t.tenureDays = 0;
        }
      }
      continue;
    }
    const target = b.targetWorkers ?? BUILDINGS[b.type].workersNeeded;
    while (b.assignedWorkerIds.length > target) {
      const removedId = b.assignedWorkerIds.pop()!;
      const t = townieMap.get(removedId);
      if (t) {
        t.workBuildingId = null;
        t.tenureDays = 0;
      }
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
      candidate.tenureDays = 0;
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
      return ow ? isWorkerActiveOnDuty(ow) : false;
    });
    if (hasHealthyOriginal) {
      t.coverBuildingId = null;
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

export function reconcileLogisticsReservations(state: GameState): void {
  const expectedOut = new Map<string, Partial<Record<ResourceType, number>>>();
  const expectedIn = new Map<string, Partial<Record<ResourceType, number>>>();

  const addExp = (
    map: Map<string, Partial<Record<ResourceType, number>>>,
    bldId: string,
    res: ResourceType,
    amt: number
  ) => {
    let rec = map.get(bldId);
    if (!rec) {
      rec = {};
      map.set(bldId, rec);
    }
    rec[res] = (rec[res] ?? 0) + amt;
  };

  for (const t of state.townies) {
    const job = t.job;
    if (!job || job.kind !== 'haul' || !job.resource || !job.amount || job.amount <= 0) continue;
    if (!t.carrying && job.sourceBuildingId) {
      addExp(expectedOut, job.sourceBuildingId, job.resource, job.amount);
    }
    if (job.targetBuildingId) {
      addExp(expectedIn, job.targetBuildingId, job.resource, job.amount);
    }
  }

  for (const b of state.buildings) {
    const expO = expectedOut.get(b.id);
    if (expO) {
      b.reservedOut = expO;
    } else if (Object.keys(b.reservedOut).length > 0) {
      b.reservedOut = {};
    }
    const expI = expectedIn.get(b.id);
    if (expI) {
      b.reservedIn = expI;
    } else if (Object.keys(b.reservedIn).length > 0) {
      b.reservedIn = {};
    }
  }
}

export function releaseJobReservations(
  state: GameState,
  townie: TownieInstance,
  index?: { buildingsById: Map<string, BuildingInstance> }
): void {
  const job = townie.job;
  if (!job || job.kind !== 'haul' || !job.resource || !job.amount) return;

  const res = job.resource;
  const amt = job.amount;

  if (!townie.carrying && job.sourceBuildingId) {
    const src = getBuildingById(state, job.sourceBuildingId, index);
    if (src) {
      addBufferAmount(src.reservedOut, res, -amt);
    }
  }

  if (job.targetBuildingId) {
    const dst = getBuildingById(state, job.targetBuildingId, index);
    if (dst) {
      addBufferAmount(dst.reservedIn, res, -amt);
    }
  }
}
