import { GameState, GridPoint } from '../core/types';
import { findNearestWalkableTile, getTile, getTileRoadTier, isInBounds, isTileWalkable, tileIndex } from './WorldMap';

const DIRS: GridPoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

class MinHeap<T extends { f: number }> {
  private items: T[] = [];

  get length(): number {
    return this.items.length;
  }

  push(item: T): void {
    this.items.push(item);
    let idx = this.items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[parent].f <= this.items[idx].f) break;
      const tmp = this.items[parent];
      this.items[parent] = this.items[idx];
      this.items[idx] = tmp;
      idx = parent;
    }
  }

  pop(): T {
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let idx = 0;
      const n = this.items.length;
      while (true) {
        let smallest = idx;
        const left = (idx << 1) + 1;
        const right = left + 1;
        if (left < n && this.items[left].f < this.items[smallest].f) smallest = left;
        if (right < n && this.items[right].f < this.items[smallest].f) smallest = right;
        if (smallest === idx) break;
        const tmp = this.items[idx];
        this.items[idx] = this.items[smallest];
        this.items[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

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
 * O(E log V) Binary-Heap A* pathfinding scaled to support 32x32 through 80x80 maps reliably.
 */
export function findPathToAny(
  state: GameState,
  start: GridPoint,
  goals: GridPoint[],
  maxIterations?: number
): GridPoint[] | null {
  if (goals.length === 0) return null;

  const size = state.mapSize;
  const budget = maxIterations ?? Math.max(2500, size * size * 2);
  let sx = Math.max(0, Math.min(size - 1, Math.round(start.x)));
  let sy = Math.max(0, Math.min(size - 1, Math.round(start.y)));
  if (!isTileWalkable(state, sx, sy)) {
    const safe = findNearestWalkableTile(state, sx, sy, 4);
    if (!safe) return null;
    sx = safe.x;
    sy = safe.y;
  }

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
      // ROAD_COSTS[2] (cobble road) is 0.5; heuristic must be <= 0.5 to remain admissible
      const h = (Math.abs(x - g.x) + Math.abs(y - g.y)) * 0.5;
      if (h < minH) minH = h;
    }
    return minH;
  };

  const open = new MinHeap<PathNode>();
  open.push({ x: sx, y: sy, g: 0, f: heuristic(sx, sy) });
  const gScore = new Float32Array(size * size);
  gScore.fill(Infinity);
  gScore[startIdx] = 0;

  const cameFrom = new Int32Array(size * size);
  cameFrom.fill(-1);

  const closed = new Uint8Array(size * size);
  let iterations = 0;

  while (open.length > 0 && iterations < budget) {
    const current = open.pop();

    const cIdx = tileIndex(current.x, current.y, size);
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;
    iterations++;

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

export const ROAD_COSTS = {
  land1: { gold: 1, log: 0, stone: 0 },
  land2: { gold: 2, log: 0, stone: 1 },
  bridge1: { gold: 3, log: 2, stone: 0 },
  bridge2: { gold: 5, log: 0, stone: 3 },
} as const;

export function getRoadTileCost(isWater: boolean, targetTier: 1 | 2): { gold: number; log: number; stone: number } {
  if (isWater) {
    return targetTier === 2 ? ROAD_COSTS.bridge2 : ROAD_COSTS.bridge1;
  }
  return targetTier === 2 ? ROAD_COSTS.land2 : ROAD_COSTS.land1;
}

export interface RoadPlanResult {
  tiles: GridPoint[];
  newTiles: GridPoint[];
  totalCost: number;
  logCost: number;
  stoneCost: number;
  bridgeCount: number;
  landCount: number;
  reachable: boolean;
}

function summarizeRoadPlan(
  state: GameState,
  tiles: GridPoint[],
  targetTier: 1 | 2
): Omit<RoadPlanResult, 'tiles' | 'reachable'> {
  const newTiles = tiles.filter((pt) => getTileRoadTier(getTile(state, pt.x, pt.y)) < targetTier);
  let totalCost = 0;
  let logCost = 0;
  let stoneCost = 0;
  let bridgeCount = 0;
  let landCount = 0;
  for (const pt of newTiles) {
    const t = getTile(state, pt.x, pt.y);
    const isWater = t?.terrain === 'water';
    const c = getRoadTileCost(Boolean(isWater), targetTier);
    totalCost += c.gold;
    logCost += c.log;
    stoneCost += c.stone;
    if (isWater) bridgeCount++;
    else landCount++;
  }
  return { newTiles, totalCost, logCost, stoneCost, bridgeCount, landCount };
}

/**
 * Computes a clean, obstacle-avoiding road/bridge path from `start` to `end` with a slight turn penalty.
 */
export function planRoadPath(
  state: GameState,
  start: GridPoint,
  end: GridPoint,
  targetTier: 1 | 2 = 1
): RoadPlanResult {
  const size = state.mapSize;

  if (!isInBounds(start.x, start.y, size) || !isInBounds(end.x, end.y, size)) {
    return {
      tiles: [],
      newTiles: [],
      totalCost: 0,
      logCost: 0,
      stoneCost: 0,
      bridgeCount: 0,
      landCount: 0,
      reachable: false,
    };
  }

  const canPlaceOrTraverseRoad = (x: number, y: number): boolean => {
    const t = getTile(state, x, y);
    if (!t) return false;
    if (t.buildingId !== null) return false;
    return true;
  };

  if (!canPlaceOrTraverseRoad(start.x, start.y) || !canPlaceOrTraverseRoad(end.x, end.y)) {
    return {
      tiles: [start, end],
      newTiles: [],
      totalCost: 0,
      logCost: 0,
      stoneCost: 0,
      bridgeCount: 0,
      landCount: 0,
      reachable: false,
    };
  }

  if (start.x === end.x && start.y === end.y) {
    const tiles = [start];
    return {
      tiles,
      ...summarizeRoadPlan(state, tiles, targetTier),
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
  const open = new MinHeap<RoadNode>();
  open.push({ x: start.x, y: start.y, dir: -1, g: 0, f: h(start.x, start.y) });
  let iter = 0;
  const maxIter = Math.max(1200, Math.round(size * size * 0.6));

  while (open.length > 0 && iter < maxIter) {
    iter++;
    const cur = open.pop();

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
      return {
        tiles,
        ...summarizeRoadPlan(state, tiles, targetTier),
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
      const existingTier = getTileRoadTier(nt);
      const baseStep = existingTier > 0 ? 0.6 : nt.terrain === 'water' ? 3.5 : 1.0;
      const turnPenalty = cur.dir !== -1 && cur.dir !== di ? 0.15 : 0;
      const nextG = cur.g + baseStep + turnPenalty;

      if (nextG < gScore[nIdx]) {
        gScore[nIdx] = nextG;
        cameFrom[nIdx] = cIdx;
        open.push({ x: nx, y: ny, dir: di, g: nextG, f: nextG + h(nx, ny) });
      }
    }
  }

  return {
    tiles: [],
    newTiles: [],
    totalCost: 0,
    logCost: 0,
    stoneCost: 0,
    bridgeCount: 0,
    landCount: 0,
    reachable: false,
  };
}
