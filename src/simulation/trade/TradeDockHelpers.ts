import { BuildingInstance, GameState } from '../../core/types';

export interface RiverDockStats {
  builtCount: number;
  mannedCount: number;
  maxLevel: number;
  extraMerchantCap: number;
  extraCargoCap: number;
  escortDiscountRate: number;
  tripDaysReduction: number;
  extraStagingCap: number;
}

export function getOperationalRiverDocks(state: GameState): BuildingInstance[] {
  return state.buildings.filter(
    (b) => b.type === 'river_dock' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
}

export function getRiverDockStats(state: GameState): RiverDockStats {
  const docks = getOperationalRiverDocks(state);
  const builtCount = docks.length;
  let mannedCount = 0;
  let maxLevel = 0;
  let extraStagingCap = 0;

  for (const d of docks) {
    const lvl = d.level ?? 1;
    if (lvl > maxLevel) maxLevel = lvl;
    extraStagingCap += lvl >= 3 ? 100 : lvl === 2 ? 70 : 40;
    if (d.assignedWorkerIds.length > 0) {
      mannedCount += 1;
    }
  }

  const active = mannedCount > 0;
  const extraCargoCap = active
    ? Math.min(80, 40 + Math.max(0, maxLevel - 1) * 20 + Math.max(0, mannedCount - 1) * 20)
    : 0;

  return {
    builtCount,
    mannedCount,
    maxLevel,
    extraMerchantCap: active ? 1 : 0,
    extraCargoCap,
    escortDiscountRate: active ? 0.2 : 0,
    tripDaysReduction: active ? 1 : 0,
    extraStagingCap: active ? extraStagingCap : 0,
  };
}
