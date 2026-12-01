import { GameState, GridPoint } from '../core/types';
import { getTile, isInBounds, isTileWalkable, tileIndex } from './WorldMap';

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
  if (tile.hasRoad) return 0.65; // Roads strongly preferred (+50% speed)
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
