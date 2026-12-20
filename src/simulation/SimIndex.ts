import { BuildingInstance, GameState, TownieInstance } from '../core/types';

/**
 * Lightweight per-tick O(1) lookup index eliminating repeated .find() scans across
 * buildings and townies during simulation ticks.
 */
export interface SimIndex {
  buildingsById: Map<string, BuildingInstance>;
  towniesById: Map<string, TownieInstance>;
  freeCarriers: TownieInstance[];
}

export function buildSimIndex(state: GameState): SimIndex {
  const buildingsById = new Map<string, BuildingInstance>();
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    buildingsById.set(b.id, b);
  }

  const towniesById = new Map<string, TownieInstance>();
  const freeCarriers: TownieInstance[] = [];
  for (let i = 0; i < state.townies.length; i++) {
    const t = state.townies[i];
    towniesById.set(t.id, t);
    if ((t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null && !t.coverBuildingId) {
      freeCarriers.push(t);
    }
  }

  return { buildingsById, towniesById, freeCarriers };
}

export function lookupBuilding(
  state: GameState,
  id: string | undefined | null,
  index?: SimIndex
): BuildingInstance | undefined {
  if (!id) return undefined;
  if (index) return index.buildingsById.get(id);
  return state.buildings.find((b) => b.id === id);
}

export function lookupTownie(
  state: GameState,
  id: string | undefined | null,
  index?: SimIndex
): TownieInstance | undefined {
  if (!id) return undefined;
  if (index) return index.towniesById.get(id);
  return state.townies.find((t) => t.id === id);
}
