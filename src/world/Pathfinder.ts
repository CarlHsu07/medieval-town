import { GameState, GridPoint } from '../core/types';
import { getTile, getTileRoadTier, isInBounds, isTileWalkable, tileIndex } from './WorldMap';

const DIRS: GridPoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

interface PathNode {
  x: number;
  y: number;
  g: number;
  f: number;
}

function getMoveCost(state: GameState, x: number, y: number): number {
  const tile = getTile(state, x, y);
  if (!tile) return 999;
  const tier = getTileRoadTier(tile);
  if (tier === 2) return 0.5; // Cobble road (+90% speed)
  if (tier === 1) return 0.65; // Dirt road (+50% speed)
  if (tile.terrain === 'forest') return 1.25;
  return 1.0;
}

/**
 * A* pathfinding from start to the closest tile in `goals`.
 * Returns a list of grid points excluding `start` and including the reached goal.
 * Returns `null` if unreachable.
 */
export function findPathToAny(
  state: GameState,
  start: GridPoint,
  goals: GridPoint[],
  maxIterations = 900
): GridPoint[] | null {
  if (goals.length === 0) return null;

  const size = state.mapSize;
  const sx = Math.max(0, Math.min(size - 1, Math.round(start.x)));
  const sy = Math.max(0, Math.min(size - 1, Math.round(start.y)));

  const goalSet = new Set<number>();
  for (const g of goals) {
    if (isInBounds(g.x, g.y, size)) {
      goalSet.add(tileIndex(g.x, g.y, size));
    }
  }
  if (goalSet.size === 0) return null;

  const startIdx = tileIndex(sx, sy, size);
  if (goalSet.has(startIdx)) {
    return [];
  }

  const heuristic = (x: number, y: number): number => {
    let minH = Infinity;
    for (const g of goals) {
      const h = (Math.abs(x - g.x) + Math.abs(y - g.y)) * 0.65;
      if (h < minH) minH = h;
    }
    return minH;
  };

  const open: PathNode[] = [{ x: sx, y: sy, g: 0, f: heuristic(sx, sy) }];
  const gScore = new Float32Array(size * size);
  gScore.fill(Infinity);
  gScore[startIdx] = 0;

  const cameFrom = new Int32Array(size * size);
  cameFrom.fill(-1);

  const closed = new Uint8Array(size * size);
  let iterations = 0;

  while (open.length > 0 && iterations < maxIterations) {
    iterations++;
    // Pop lowest f-score node
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    const cIdx = tileIndex(current.x, current.y, size);
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (goalSet.has(cIdx)) {
      const path: GridPoint[] = [];
      let trace = cIdx;
      while (trace !== startIdx && trace !== -1) {
        path.push({ x: trace % size, y: Math.floor(trace / size) });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    for (const d of DIRS) {
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (!isInBounds(nx, ny, size)) continue;

      const nIdx = tileIndex(nx, ny, size);
      if (closed[nIdx]) continue;

      // Allow stepping onto a goal tile even if it's forest, otherwise must be walkable
      if (!goalSet.has(nIdx) && !isTileWalkable(state, nx, ny)) continue;

      const tentativeG = current.g + getMoveCost(state, nx, ny);
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        cameFrom[nIdx] = cIdx;
        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + heuristic(nx, ny),
        });
      }
    }
  }

  return null;
}

export interface RoadPlanResult {
  tiles: GridPoint[];
  newTiles: GridPoint[];
  totalCost: number;
  stoneCost: number;
  reachable: boolean;
}

/**
 * Computes a clean, obstacle-avoiding road path from `start` to `end` with a slight turn penalty.
 * Supports both Dirt Road (tier 1) and Cobble Road (tier 2, can upgrade existing dirt roads).
 */
export function planRoadPath(
  state: GameState,
  start: GridPoint,
  end: GridPoint,
  targetTier: 1 | 2 = 1
): RoadPlanResult {
  const size = state.mapSize;
  const goldPerTile = targetTier === 2 ? 2 : 1;
  const stonePerTile = targetTier === 2 ? 1 : 0;

  if (!isInBounds(start.x, start.y, size) || !isInBounds(end.x, end.y, size)) {
    return { tiles: [], newTiles: [], totalCost: 0, stoneCost: 0, reachable: false };
  }

  const canPlaceOrTraverseRoad = (x: number, y: number): boolean => {
    const t = getTile(state, x, y);
    if (!t) return false;
    if (t.terrain === 'water' || t.terrain === 'stone') return false;
    if (t.buildingId !== null) return false;
    return true;
  };

  if (!canPlaceOrTraverseRoad(start.x, start.y) || !canPlaceOrTraverseRoad(end.x, end.y)) {
    return { tiles: [start, end], newTiles: [], totalCost: 0, stoneCost: 0, reachable: false };
  }

  if (start.x === end.x && start.y === end.y) {
    const curTier = getTileRoadTier(getTile(state, start.x, start.y));
    const newTiles = curTier < targetTier ? [start] : [];
    return {
      tiles: [start],
      newTiles,
      totalCost: newTiles.length * goldPerTile,
      stoneCost: newTiles.length * stonePerTile,
      reachable: true,
    };
  }

  interface RoadNode {
    x: number;
    y: number;
    dir: number;
    g: number;
    f: number;
  }

  const startIdx = tileIndex(start.x, start.y, size);
  const endIdx = tileIndex(end.x, end.y, size);
  const gScore = new Float32Array(size * size);
  gScore.fill(Infinity);
  gScore[startIdx] = 0;

  const cameFrom = new Int32Array(size * size);
  cameFrom.fill(-1);
  const closed = new Uint8Array(size * size);

  const h = (x: number, y: number) => Math.abs(x - end.x) + Math.abs(y - end.y);
  const open: RoadNode[] = [{ x: start.x, y: start.y, dir: -1, g: 0, f: h(start.x, start.y) }];
  let iter = 0;

  while (open.length > 0 && iter < 1200) {
    iter++;
    let best = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[best].f) best = i;
    }
    const cur = open[best];
    open[best] = open[open.length - 1];
    open.pop();

    const cIdx = tileIndex(cur.x, cur.y, size);
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (cIdx === endIdx) {
      const tiles: GridPoint[] = [];
      let trace = cIdx;
      while (trace !== -1) {
        tiles.push({ x: trace % size, y: Math.floor(trace / size) });
        if (trace === startIdx) break;
        trace = cameFrom[trace];
      }
      tiles.reverse();
      const newTiles = tiles.filter((pt) => getTileRoadTier(getTile(state, pt.x, pt.y)) < targetTier);
      return {
        tiles,
        newTiles,
        totalCost: newTiles.length * goldPerTile,
        stoneCost: newTiles.length * stonePerTile,
        reachable: true,
      };
    }

    for (let di = 0; di < DIRS.length; di++) {
      const d = DIRS[di];
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (!isInBounds(nx, ny, size) || !canPlaceOrTraverseRoad(nx, ny)) continue;

      const nIdx = tileIndex(nx, ny, size);
      if (closed[nIdx]) continue;

      const nt = getTile(state, nx, ny)!;
      const baseStep = getTileRoadTier(nt) > 0 ? 0.6 : 1.0;
      const turnPenalty = cur.dir !== -1 && cur.dir !== di ? 0.15 : 0;
      const nextG = cur.g + baseStep + turnPenalty;

      if (nextG < gScore[nIdx]) {
        gScore[nIdx] = nextG;
        cameFrom[nIdx] = cIdx;
        open.push({ x: nx, y: ny, dir: di, g: nextG, f: nextG + h(nx, ny) });
      }
    }
  }

  return { tiles: [], newTiles: [], totalCost: 0, stoneCost: 0, reachable: false };
}
