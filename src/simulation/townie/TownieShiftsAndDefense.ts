import { BuildingInstance, GameState, TownieInstance } from '../../core/types';
import { getBuildingById, hasAllSiteMaterials } from '../BuildingSystem';
import { BUILDINGS } from '../ResourceDef';
import { SimIndex, lookupTownie } from '../SimIndex';
import { findPathToAny } from '../../world/Pathfinder';
import { getBuildingAccessTiles } from '../../world/WorldMap';

const CRITICAL_RELIEF_TYPES = new Set([
  'barracks',
  'fire_tower',
  'infirmary',
  'town_hall',
  'exchequer',
  'trading_post',
  'bakery',
  'church',
  'herbary',
  'market',
]);

export function isWorkerActiveOnDuty(t: TownieInstance): boolean {
  if (t.isSick) return false;
  return (
    t.state !== 'WALK_TO_REST' &&
    t.state !== 'RESTING' &&
    t.state !== 'WALK_TO_LEISURE' &&
    t.state !== 'LEISURING' &&
    t.state !== 'WALK_TO_HEAL' &&
    t.state !== 'HEALING' &&
    t.state !== 'WALK_TO_SHELTER' &&
    t.state !== 'SHELTERING'
  );
}

/**
 * Staggered shift guard:
 * When a building has >=2 workers, at most half may take a routine break concurrently
 * unless the worker hits the emergency safety threshold (energy <= 6 or leisureNeed >= 98).
 */
export function canTakeRoutineBreak(
  state: GameState,
  townie: TownieInstance,
  kind: 'rest' | 'leisure',
  index?: SimIndex
): boolean {
  const workId = townie.workBuildingId ?? townie.coverBuildingId;
  if (!workId) return true;
  const wb = getBuildingById(state, workId, index);
  if (!wb || wb.assignedWorkerIds.length <= 1) return true;

  if (kind === 'rest' && (townie.energy ?? 100) <= 6) return true;
  if (kind === 'leisure' && (townie.leisureNeed ?? 0) >= 98) return true;

  const hasPartnerOnDuty = wb.assignedWorkerIds.some((wid) => {
    if (wid === townie.id) return false;
    const other = lookupTownie(state, wid, index);
    return other ? isWorkerActiveOnDuty(other) : false;
  });

  if (!hasPartnerOnDuty) return false;

  // Prefer shiftSlot 0 taking first turn if both need break simultaneously
  const otherSameTurn = wb.assignedWorkerIds.some((wid) => {
    if (wid === townie.id) return false;
    const other = lookupTownie(state, wid, index);
    if (!other || !isWorkerActiveOnDuty(other)) return false;
    return (
      (other.shiftSlot ?? 0) < (townie.shiftSlot ?? 0) &&
      ((kind === 'rest' && (other.energy ?? 100) <= 15) ||
        (kind === 'leisure' && (other.leisureNeed ?? 0) >= 85))
    );
  });
  return !otherSameTurn;
}

/**
 * Temporarily assigns an idle unassigned carrier to cover a critical building whose
 * assigned staff are all away resting, leisuring, or recovering.
 * Preserves at least one free carrier whenever construction/upgrade sites still await materials.
 */
export function pickReliefCoverBuilding(
  state: GameState,
  townie: TownieInstance,
  index?: SimIndex
): BuildingInstance | null {
  if ((townie.roleType ?? 'worker') !== 'worker' || townie.workBuildingId !== null) {
    return null;
  }

  const hasPendingSiteWork = state.buildings.some(
    (b) => (!b.isConstructed || b.isUpgrading) && !b.isOnFire && b.unreachableCooldown <= 0 && !hasAllSiteMaterials(b)
  );
  if (hasPendingSiteWork) {
    const carrierPool = index ? index.freeCarriers : state.townies;
    let activeFreeCount = 0;
    for (const t of carrierPool) {
      if (
        (t.roleType ?? 'worker') === 'worker' &&
        t.workBuildingId === null &&
        !t.coverBuildingId &&
        isWorkerActiveOnDuty(t)
      ) {
        activeFreeCount += 1;
        if (activeFreeCount > 1) break;
      }
    }
    if (activeFreeCount <= 1) {
      return null;
    }
  }

  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire || b.isUpgrading || b.unreachableCooldown > 0) {
      continue;
    }
    if (!CRITICAL_RELIEF_TYPES.has(b.type)) continue;
    if ((b.targetWorkers ?? BUILDINGS[b.type].workersNeeded) <= 0) continue;
    if (b.assignedWorkerIds.length === 0) continue;

    const anyOriginalOnDuty = b.assignedWorkerIds.some((wid) => {
      const w = lookupTownie(state, wid, index);
      return w ? isWorkerActiveOnDuty(w) : false;
    });
    if (anyOriginalOnDuty) continue;

    const alreadyCovered = state.townies.some(
      (t) => t.id !== townie.id && t.coverBuildingId === b.id
    );
    if (alreadyCovered) continue;

    townie.coverBuildingId = b.id;
    return b;
  }
  return null;
}

export function tryAssignShelter(
  state: GameState,
  townie: TownieInstance,
  index?: SimIndex
): boolean {
  if (!state.defense?.alarmActive) return false;

  const preferredOrder: BuildingInstance[] = [];
  const home = getBuildingById(state, townie.homeBuildingId, index);
  if (home && home.isConstructed && !home.isOnFire) preferredOrder.push(home);
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || b.isDamaged) continue;
    if (b.type === 'town_hall' || b.type === 'barracks' || b.type === 'warehouse') {
      preferredOrder.push(b);
    }
  }

  preferredOrder.sort((a, b) => {
    const da = Math.hypot(a.x + a.width * 0.5 - townie.x, a.y + a.height * 0.5 - townie.y);
    const db = Math.hypot(b.x + b.width * 0.5 - townie.x, b.y + b.height * 0.5 - townie.y);
    return da - db;
  });

  for (const target of preferredOrder) {
    const access = getBuildingAccessTiles(state, target);
    const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
    if (path !== null) {
      townie.job = { kind: 'shelter', targetBuildingId: target.id };
      townie.path = path;
      townie.state = 'WALK_TO_SHELTER';
      return true;
    }
  }

  // Already safe at position
  townie.job = { kind: 'shelter' };
  townie.path = [];
  townie.state = 'SHELTERING';
  return true;
}
