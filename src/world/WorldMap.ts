import { BuildingInstance, GameState, GridPoint, MAP_SIZE, TileData } from '../core/types';

export function tileIndex(x: number, y: number, size = MAP_SIZE): number {
  return y * size + x;
}

export function isInBounds(x: number, y: number, size = MAP_SIZE): boolean {
  return x >= 0 && y >= 0 && x < size && y < size;
}

export function getTile(state: GameState, x: number, y: number): TileData | null {
  if (!isInBounds(x, y, state.mapSize)) return null;
  return state.tiles[tileIndex(x, y, state.mapSize)];
}

/**
 * Deterministic pseudo-random generator for scenic map generation.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a scenic 32x32 medieval valley with a gentle river on the northwest edge,
 * a small pond on the southeast, rich forest clusters around the perimeter, and a flat clearing in the center.
 */
export function generateValleyTiles(size = MAP_SIZE, seed = 202605): TileData[] {
  const rand = mulberry32(seed);
  const tiles: TileData[] = [];
  const center = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - center;
      const dy = y - center;
      const distCenter = Math.hypot(dx, dy);

      // Gentle river curving near top-left edge
      const riverCenter = 2.8 + Math.sin(y * 0.25) * 1.4;
      const isRiver = x < riverCenter || (x === Math.floor(riverCenter) && rand() < 0.35);

      // Small scenic pond near bottom-right corner
      const pondDist = Math.hypot(x - (size - 4.5), y - (size - 5));
      const isPond = pondDist < 2.8 + Math.sin(x * 0.7 + y * 0.5) * 0.45;

      let terrain: TileData['terrain'] = 'grass';
      if (isRiver || isPond) {
        terrain = 'water';
      } else if (distCenter > 5.8) {
        // Organic forest clusters around the central valley
        const clusterWave =
          Math.sin(x * 0.45 + 0.5) * Math.cos(y * 0.45 - 0.3) +
          Math.sin((x + y) * 0.3) * 0.4;
        if (clusterWave > 0.22 && rand() < 0.72) {
          terrain = 'forest';
        } else if (distCenter > 9.5 && rand() < 0.28) {
          terrain = 'forest';
        }
      }

      tiles.push({
        x,
        y,
        terrain,
        variant: Math.floor(rand() * 4),
        treeHealth: terrain === 'forest' ? 100 : 0,
        buildingId: null,
        hasRoad: false,
      });
    }
  }

  return tiles;
}

/**
 * Checks whether a tile is walkable for townies.
 */
export function isTileWalkable(state: GameState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.terrain === 'water') return false;
  if (tile.buildingId !== null) return false;
  return true;
}

/**
 * Finds all walkable tiles immediately adjacent to a building's footprint (its entrance perimeter).
 */
export function getBuildingAccessTiles(state: GameState, building: BuildingInstance): GridPoint[] {
  const results: GridPoint[] = [];
  const minX = building.x;
  const minY = building.y;
  const maxX = building.x + building.width - 1;
  const maxY = building.y + building.height - 1;

  for (let x = minX; x <= maxX; x++) {
    if (isTileWalkable(state, x, minY - 1)) results.push({ x, y: minY - 1 });
    if (isTileWalkable(state, x, maxY + 1)) results.push({ x, y: maxY + 1 });
  }
  for (let y = minY; y <= maxY; y++) {
    if (isTileWalkable(state, minX - 1, y)) results.push({ x: minX - 1, y });
    if (isTileWalkable(state, maxX + 1, y)) results.push({ x: maxX + 1, y });
  }

  // Prefer road tiles first so townies naturally use roads as building entrances
  results.sort((a, b) => {
    const ta = getTile(state, a.x, a.y);
    const tb = getTile(state, b.x, b.y);
    const ra = ta?.hasRoad ? 0 : 1;
    const rb = tb?.hasRoad ? 0 : 1;
    return ra - rb;
  });

  return results;
}

/**
 * Finds the nearest forest tile with healthy trees around a given origin.
 */
export function findNearestForestTile(
  state: GameState,
  originX: number,
  originY: number,
  maxRadius = 12
): GridPoint | null {
  let best: GridPoint | null = null;
  let bestDist = Infinity;

  const minX = Math.max(0, Math.floor(originX - maxRadius));
  const maxX = Math.min(state.mapSize - 1, Math.ceil(originX + maxRadius));
  const minY = Math.max(0, Math.floor(originY - maxRadius));
  const maxY = Math.min(state.mapSize - 1, Math.ceil(originY + maxRadius));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const tile = getTile(state, x, y);
      if (!tile || tile.terrain !== 'forest' || tile.buildingId !== null || tile.treeHealth < 25) {
        continue;
      }
      const d = Math.hypot(x - originX, y - originY);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}
