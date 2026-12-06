import { GameState, GridPoint } from '../core/types';
import {
  findNearestWalkableTile,
  getTile,
  getTileRoadTier,
  isInBounds,
  isTileWalkable,
  tileIndex,
} from './WorldMap';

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

// Reusable zero-GC scratch workspace using epoch stamping (avoids allocating TypedArrays on every pathfind)
class PathScratch {
  private cap = 0;
  private epoch = 0;
  gScore = new Float32Array(0);
  gEpoch = new Uint32Array(0);
  cameFrom = new Int32Array(0);
  closedEpoch = new Uint32Array(0);

  begin(len: number): number {
    if (len > this.cap) {
      this.cap = len;
      this.gScore = new Float32Array(len);
      this.gEpoch = new Uint32Array(len);
      this.cameFrom = new Int32Array(len);
      this.closedEpoch = new Uint32Array(len);
      this.epoch = 0;
    }
    this.epoch += 1;
    if (this.epoch >= 0xfffffff0) {
      this.gEpoch.fill(0);
      this.closedEpoch.fill(0);
      this.epoch = 1;
    }
    return this.epoch;
  }
}

const sharedScratch = new PathScratch();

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
 * O(E log V) Binary-Heap A* pathfinding with zero-allocation epoch-stamped scratch buffers
 * supporting 32x32 through 160x160 maps smoothly.
 */
export function findPathToAny(
  state: GameState,
  start: GridPoint,
  goals: GridPoint[],
  maxIterations?: number,
  walkableFn: (s: GameState, x: number, y: number) => boolean = isTileWalkable
): GridPoint[] | null {
  if (goals.length === 0) return null;

  const size = state.mapSize;
  const budget = maxIterations ?? Math.min(28000, Math.max(2500, Math.round(size * size * 1.5)));
  let sx = Math.max(0, Math.min(size - 1, Math.round(start.x)));
  let sy = Math.max(0, Math.min(size - 1, Math.round(start.y)));
  if (!walkableFn(state, sx, sy)) {
    if (walkableFn === isTileWalkable) {
      const safe = findNearestWalkableTile(state, sx, sy, 4);
      if (!safe) return null;
      sx = safe.x;
      sy = safe.y;
    } else {
      // Find nearby tile satisfying custom walkability
      let found: GridPoint | null = null;
      for (let r = 1; r <= 3 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (walkableFn(state, sx + dx, sy + dy)) {
              found = { x: sx + dx, y: sy + dy };
              break;
            }
          }
        }
      }
      if (!found) return null;
      sx = found.x;
      sy = found.y;
    }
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
      const h = (Math.abs(x - g.x) + Math.abs(y - g.y)) * 0.5;
      if (h < minH) minH = h;
    }
    return minH;
  };

  const epoch = sharedScratch.begin(size * size);
  const { gScore, gEpoch, cameFrom, closedEpoch } = sharedScratch;

  const open = new MinHeap<PathNode>();
  open.push({ x: sx, y: sy, g: 0, f: heuristic(sx, sy) });
  gScore[startIdx] = 0;
  gEpoch[startIdx] = epoch;
  cameFrom[startIdx] = -1;

  let iterations = 0;

  while (open.length > 0 && iterations < budget) {
    const current = open.pop();

    const cIdx = tileIndex(current.x, current.y, size);
    if (closedEpoch[cIdx] === epoch) continue;
    closedEpoch[cIdx] = epoch;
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
      if (closedEpoch[nIdx] === epoch) continue;

      if (!goalSet.has(nIdx) && !walkableFn(state, nx, ny)) continue;

      const tentativeG = current.g + getMoveCost(state, nx, ny);
      const prevG = gEpoch[nIdx] === epoch ? gScore[nIdx] : Infinity;
      if (tentativeG < prevG) {
        gScore[nIdx] = tentativeG;
        gEpoch[nIdx] = epoch;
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

export function getRoadTileCost(
  isWater: boolean,
  targetTier: 1 | 2
): { gold: number; log: number; stone: number } {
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
  const epoch = sharedScratch.begin(size * size);
  const { gScore, gEpoch, cameFrom, closedEpoch } = sharedScratch;
  gScore[startIdx] = 0;
  gEpoch[startIdx] = epoch;
  cameFrom[startIdx] = -1;

  const h = (x: number, y: number) => Math.abs(x - end.x) + Math.abs(y - end.y);
  const open = new MinHeap<RoadNode>();
  open.push({ x: start.x, y: start.y, dir: -1, g: 0, f: h(start.x, start.y) });
  let iter = 0;
  const maxIter = Math.min(18000, Math.max(1200, Math.round(size * size * 0.6)));

  while (open.length > 0 && iter < maxIter) {
    iter++;
    const cur = open.pop();

    const cIdx = tileIndex(cur.x, cur.y, size);
    if (closedEpoch[cIdx] === epoch) continue;
    closedEpoch[cIdx] = epoch;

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
      if (closedEpoch[nIdx] === epoch) continue;

      const nt = getTile(state, nx, ny)!;
      const existingTier = getTileRoadTier(nt);
      const baseStep = existingTier > 0 ? 0.6 : nt.terrain === 'water' ? 3.5 : 1.0;
      const turnPenalty = cur.dir !== -1 && cur.dir !== di ? 0.15 : 0;
      const nextG = cur.g + baseStep + turnPenalty;
      const prevG = gEpoch[nIdx] === epoch ? gScore[nIdx] : Infinity;

      if (nextG < prevG) {
        gScore[nIdx] = nextG;
        gEpoch[nIdx] = epoch;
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

/**
 * Plans a continuous orthogonal/minimal-turn wall line from `start` to `end` for palisade or stone_wall.
 */
export function planWallPath(
  state: GameState,
  start: GridPoint,
  end: GridPoint,
  wallType: 'palisade' | 'stone_wall'
): RoadPlanResult {
  const size = state.mapSize;
  const empty: RoadPlanResult = {
    tiles: [],
    newTiles: [],
    totalCost: 0,
    logCost: 0,
    stoneCost: 0,
    bridgeCount: 0,
    landCount: 0,
    reachable: false,
  };
  if (!isInBounds(start.x, start.y, size) || !isInBounds(end.x, end.y, size)) return empty;

  const canWallTile = (x: number, y: number): boolean => {
    const t = getTile(state, x, y);
    if (!t || t.terrain === 'water') return false;
    if (getTileRoadTier(t) > 0) return false;
    if (t.buildingId !== null) {
      // Allow tracing along existing palisade/stone_wall (stone_wall can upgrade palisade)
      if (t.buildingId.startsWith('palisade_') || t.buildingId.startsWith('stone_wall_')) return true;
      return false;
    }
    return true;
  };

  if (!canWallTile(start.x, start.y) || !canWallTile(end.x, end.y)) return empty;

  const summarizeWall = (tiles: GridPoint[]): RoadPlanResult => {
    const newTiles = tiles.filter((pt) => {
      const t = getTile(state, pt.x, pt.y);
      if (!t) return false;
      if (t.buildingId === null) return true;
      return wallType === 'stone_wall' && t.buildingId.startsWith('palisade_');
    });
    const perGold = wallType === 'stone_wall' ? 2 : 1;
    const perLog = wallType === 'palisade' ? 2 : 0;
    const perStone = wallType === 'stone_wall' ? 3 : 0;
    return {
      tiles,
      newTiles,
      totalCost: newTiles.length * perGold,
      logCost: newTiles.length * perLog,
      stoneCost: newTiles.length * perStone,
      bridgeCount: 0,
      landCount: newTiles.length,
      reachable: true,
    };
  };

  if (start.x === end.x && start.y === end.y) {
    return summarizeWall([start]);
  }

  interface WallNode {
    x: number;
    y: number;
    dir: number;
    g: number;
    f: number;
  }

  const startIdx = tileIndex(start.x, start.y, size);
  const endIdx = tileIndex(end.x, end.y, size);
  const epoch = sharedScratch.begin(size * size);
  const { gScore, gEpoch, cameFrom, closedEpoch } = sharedScratch;
  gScore[startIdx] = 0;
  gEpoch[startIdx] = epoch;
  cameFrom[startIdx] = -1;

  const h = (x: number, y: number) => Math.abs(x - end.x) + Math.abs(y - end.y);
  const open = new MinHeap<WallNode>();
  open.push({ x: start.x, y: start.y, dir: -1, g: 0, f: h(start.x, start.y) });
  let iter = 0;
  const maxIter = Math.min(14000, Math.max(1000, Math.round(size * size * 0.45)));

  while (open.length > 0 && iter < maxIter) {
    iter++;
    const cur = open.pop();
    const cIdx = tileIndex(cur.x, cur.y, size);
    if (closedEpoch[cIdx] === epoch) continue;
    closedEpoch[cIdx] = epoch;

    if (cIdx === endIdx) {
      const tiles: GridPoint[] = [];
      let trace = cIdx;
      while (trace !== -1) {
        tiles.push({ x: trace % size, y: Math.floor(trace / size) });
        if (trace === startIdx) break;
        trace = cameFrom[trace];
      }
      tiles.reverse();
      return summarizeWall(tiles);
    }

    for (let di = 0; di < DIRS.length; di++) {
      const d = DIRS[di];
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (!isInBounds(nx, ny, size) || !canWallTile(nx, ny)) continue;
      const nIdx = tileIndex(nx, ny, size);
      if (closedEpoch[nIdx] === epoch) continue;

      const turnPenalty = cur.dir !== -1 && cur.dir !== di ? 0.25 : 0;
      const nextG = cur.g + 1.0 + turnPenalty;
      const prevG = gEpoch[nIdx] === epoch ? gScore[nIdx] : Infinity;
      if (nextG < prevG) {
        gScore[nIdx] = nextG;
        gEpoch[nIdx] = epoch;
        cameFrom[nIdx] = cIdx;
        open.push({ x: nx, y: ny, dir: di, g: nextG, f: nextG + h(nx, ny) });
      }
    }
  }

  return empty;
}
