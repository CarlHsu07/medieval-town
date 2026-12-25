import { GameState, GridPoint } from '../core/types';
import { EventBus } from '../core/EventBus';
import { syncSeasonalFestivalRotation } from './BuildingSystem';
import { getProductivityMultiplier, getToolsEfficiencyInfo } from './EconomySystem';
import { rebalanceWorkers, reconcileLogisticsReservations } from './LogisticsManager';
import { buildSimIndex, SimIndex } from './SimIndex';
import {
  cancelTownieJob,
  getCropSiteModifiers,
  getTownieFatigueDrain,
  getTownieTenureInfo,
  hasWindPumpIrrigation,
} from './townie/TownieCommon';
import { handleTownieLifeState } from './townie/TownieLifeHandlers';
import { handleTownieWorkState } from './townie/TownieWorkHandlers';
import { getTownieStateLabel } from './townie/TownieLabels';

export {
  cancelTownieJob,
  getCropSiteModifiers,
  getTownieStateLabel,
  getTownieTenureInfo,
  hasWindPumpIrrigation,
};
export type { GridPoint };

export function tickTownies(
  state: GameState,
  bus: EventBus,
  dt: number,
  prebuiltIndex?: SimIndex
): void {
  rebalanceWorkers(state);
  if (state.tick % 25 === 0) {
    reconcileLogisticsReservations(state);
  }
  if (state.tick % 30 === 0) {
    syncSeasonalFestivalRotation(state, false);
  }
  const index = prebuiltIndex ?? buildSimIndex(state);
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
      const drain = getTownieFatigueDrain(state, townie, index);
      townie.energy = Math.max(0, (townie.energy ?? 100) - dt * drain);
      townie.leisureNeed = Math.min(100, (townie.leisureNeed ?? 0) + dt * 0.55);
      // Heavy work without leisure increases slight sickness risk
      if ((townie.leisureNeed ?? 0) > 95 && !townie.isSick && !shielded && Math.random() < dt * 0.002) {
        townie.isSick = true;
        townie.sickDays = 0;
      }
    }

    if (handleTownieLifeState(state, bus, dt, townie, index)) continue;
    handleTownieWorkState(state, bus, dt, townie, moodMult, toolsMult, index);
  }
}
