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

export function getTileRoadTier(tile: TileData | null): 0 | 1 | 2 {
  if (!tile) return 0;
  if (tile.roadTier !== undefined) return tile.roadTier;
  return tile.hasRoad ? 1 : 0;
}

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
 * Generates a scenic 32x32 medieval valley with:
 * - A gentle river along the northwest edge & pond on the southeast (for Fisherman huts)
 * - Two natural rocky stone veins on the northeast & southwest slopes (for Quarries)
 * - Organic forest clusters around the perimeter (for Woodcutters)
 * - A flat meadow clearing in the center for the starter village
 */
export function generateValleyTiles(
  size = MAP_SIZE,
  seed = 202605,
  preset: 'valley' | 'plains' | 'archipelago' | 'highlands' = 'valley'
): TileData[] {
  const rand = mulberry32(seed);
  const tiles: TileData[] = [];
  const center = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - center;
      const dy = y - center;
      const distCenter = Math.hypot(dx, dy);

      let terrain: TileData['terrain'] = 'grass';

      if (preset === 'plains') {
        // Lush open meadow with a gentle corner creek, light forest rim, and 2 modest rock veins
        const creek = x + y < 4.2 + Math.sin(y * 0.4) * 1.1;
        const s1 = Math.hypot(x - size * 0.78, y - size * 0.22) < 1.8;
        const s2 = Math.hypot(x - size * 0.22, y - size * 0.78) < 1.8;
        if (creek) terrain = 'water';
        else if (s1 || s2) terrain = 'stone';
        else if (distCenter > size * 0.34 && rand() < 0.32) terrain = 'forest';
      } else if (preset === 'archipelago') {
        // Island channels & coastal coves (great for Fisherman huts & bridges of land)
        const channel1 = Math.abs(x - size * 0.25 + Math.sin(y * 0.28) * 1.8) < 1.6;
        const channel2 = Math.abs(y - size * 0.78 + Math.cos(x * 0.28) * 1.8) < 1.6;
        const edgeWater = x < 1.6 || y < 1.6 || x > size - 2.6 || y > size - 2.6;
        const s1 = Math.hypot(x - size * 0.72, y - size * 0.25) < 1.8;
        if ((channel1 || channel2 || edgeWater) && distCenter > 4.6) terrain = 'water';
        else if (s1) terrain = 'stone';
        else if (distCenter > 5.0 && rand() < 0.28) terrain = 'forest';
      } else if (preset === 'highlands') {
        // Rich stone outcrops & dense timber forests, mountain stream on edge
        const stream = x < 2.2 + Math.sin(y * 0.3) * 1.0;
        const s1 = Math.hypot(x - size * 0.75, y - size * 0.22) < 2.6;
        const s2 = Math.hypot(x - size * 0.24, y - size * 0.74) < 2.6;
        const s3 = Math.hypot(x - size * 0.76, y - size * 0.76) < 2.1;
        if (stream) terrain = 'water';
        else if (s1 || s2 || s3) terrain = 'stone';
        else if (distCenter > 5.0 && rand() < 0.45) terrain = 'forest';
      } else {
        // Classic 'valley'
        const riverCenter = 2.6 + Math.sin(y * 0.25) * 1.3;
        const isRiver = x < riverCenter || (x === Math.floor(riverCenter) && rand() < 0.35);
        const pondDist = Math.hypot(x - (size - 4.5), y - (size - 5));
        const isPond = pondDist < 2.6 + Math.sin(x * 0.7 + y * 0.5) * 0.45;
        const stoneNE = Math.hypot(x - size * 0.76, y - size * 0.2) < 2.2 + (rand() - 0.5) * 0.7;
        const stoneSW = Math.hypot(x - size * 0.26, y - size * 0.76) < 2.2 + (rand() - 0.5) * 0.7;

        if (isRiver || isPond) {
          terrain = 'water';
        } else if (stoneNE || stoneSW) {
          terrain = 'stone';
        } else if (distCenter > 5.4) {
          const clusterWave =
            Math.sin(x * 0.45 + 0.5) * Math.cos(y * 0.45 - 0.3) +
            Math.sin((x + y) * 0.3) * 0.4;
          if (clusterWave > 0.22 && rand() < 0.72) {
            terrain = 'forest';
          } else if (distCenter > 8.5 && rand() < 0.28) {
            terrain = 'forest';
          }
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
        roadTier: 0,
      });
    }
  }

  return tiles;
}

export function isTileWalkable(state: GameState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.terrain === 'water' || tile.terrain === 'stone') return false;
  if (tile.buildingId !== null) return false;
  return true;
}

export function isAdjacentToWater(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number
): boolean {
  for (let y = gy - 1; y <= gy + h; y++) {
    for (let x = gx - 1; x <= gx + w; x++) {
      if (x >= gx && x < gx + w && y >= gy && y < gy + h) continue;
      const t = getTile(state, x, y);
      if (t && t.terrain === 'water') return true;
    }
  }
  return false;
}

export function isNearStoneVein(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number,
  radius = 3
): boolean {
  for (let y = gy - radius; y <= gy + h - 1 + radius; y++) {
    for (let x = gx - radius; x <= gx + w - 1 + radius; x++) {
      const t = getTile(state, x, y);
      if (t && t.terrain === 'stone') return true;
    }
  }
  return false;
}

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

  results.sort((a, b) => {
    const ra = getTileRoadTier(getTile(state, a.x, a.y));
    const rb = getTileRoadTier(getTile(state, b.x, b.y));
    return rb - ra; // prefer cobble (2) > dirt (1) > grass (0)
  });

  return results;
}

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
