import {
  BuildingInstance,
  DepositType,
  GameState,
  GridPoint,
  MAP_SIZE,
  TerrainPreset,
  TileData,
  WildlifeAnimal,
} from '../core/types';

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

export function isTileBridge(tile: TileData | null): boolean {
  return Boolean(tile && tile.terrain === 'water' && getTileRoadTier(tile) > 0);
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

function hashNoise2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const n00 = hashNoise2D(x0, y0, seed);
  const n10 = hashNoise2D(x0 + 1, y0, seed);
  const n01 = hashNoise2D(x0, y0 + 1, seed);
  const n11 = hashNoise2D(x0 + 1, y0 + 1, seed);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

function fbm2D(x: number, y: number, seed: number): number {
  return (
    valueNoise2D(x, y, seed) * 0.55 +
    valueNoise2D(x * 2.03 + 17.1, y * 2.03 - 9.4, seed + 101) * 0.3 +
    valueNoise2D(x * 4.11 - 5.7, y * 4.11 + 21.3, seed + 211) * 0.15
  );
}

export function defaultDepositReserve(
  deposit: DepositType,
  variant = 0,
  richnessMult = 1
): number {
  const step = variant & 3;
  let base = 95 + step * 10;
  switch (deposit) {
    case 'stone':
      base = 100 + step * 12;
      break;
    case 'clay':
      base = 85 + step * 10;
      break;
    case 'iron':
      base = 75 + step * 10;
      break;
    case 'gold':
      base = 52 + step * 8;
      break;
  }
  return Math.max(25, Math.round(base * richnessMult));
}

function rollClusterRichness(rand: () => number): number {
  const r = rand();
  if (r < 0.2) return 0.65; // 貧礦
  if (r < 0.65) return 1.0; // 標準礦脈
  if (r < 0.87) return 2.2; // 富礦
  return 4.0; // 極富礦脈
}

function stampDepositCluster(
  tiles: TileData[],
  size: number,
  cx: number,
  cy: number,
  radius: number,
  deposit: DepositType,
  rand: () => number,
  richnessMult?: number
): void {
  const center = size / 2;
  const centerClear = Math.max(7.0, Math.min(14, size * 0.13));
  const mult = richnessMult ?? rollClusterRichness(rand);
  let stamped = 0;
  const assignDep = (t: TileData) => {
    if (t.terrain === 'stone' || t.terrain === 'clay') {
      t.terrain = 'grass';
    }
    t.depositType = deposit;
    const amt = defaultDepositReserve(deposit, t.variant, mult);
    t.depositAmount = amt;
    t.depositMax = amt;
  };
  for (let y = Math.max(1, Math.floor(cy - radius)); y <= Math.min(size - 2, Math.ceil(cy + radius)); y++) {
    for (let x = Math.max(1, Math.floor(cx - radius)); x <= Math.min(size - 2, Math.ceil(cx + radius)); x++) {
      if (Math.hypot(x - center, y - center) <= centerClear) continue;
      if (Math.hypot(x - cx, y - cy) <= radius + (rand() - 0.5) * 0.55) {
        const t = tiles[y * size + x];
        if (!t || t.terrain === 'water') continue;
        assignDep(t);
        stamped++;
      }
    }
  }
  if (stamped === 0) {
    const ix = Math.max(1, Math.min(size - 2, Math.round(cx)));
    const iy = Math.max(1, Math.min(size - 2, Math.round(cy)));
    const t = tiles[iy * size + ix];
    if (t && t.terrain !== 'water') {
      assignDep(t);
    }
  }
}

/**
 * Generates rich isometric medieval landscapes scaled for 64..160+ maps (and backward-compatible 32..80)
 * using multi-octave fBm noise, meandering rivers/tributaries, lakes, groves, and underground veins.
 */
export function generateValleyTiles(
  size = MAP_SIZE,
  seed = 202605,
  preset: TerrainPreset = 'valley'
): TileData[] {
  const rand = mulberry32(seed);
  const tiles: TileData[] = [];
  const center = size / 2;
  const centerClear = Math.max(7.0, Math.min(14, size * 0.13));

  // Precompute organic lake centers for richer hydrology on larger maps
  const lakeCount = preset === 'plains' ? 1 : preset === 'archipelago' ? 2 : 3;
  const lakes: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < lakeCount; i++) {
    const angle = (i * 2.17 + rand() * 0.8) % (Math.PI * 2);
    const dist = size * (0.25 + rand() * 0.18);
    lakes.push({
      x: center + Math.cos(angle) * dist,
      y: center + Math.sin(angle) * dist,
      r: Math.max(2.6, size * (0.045 + rand() * 0.03)),
    });
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - center;
      const dy = y - center;
      const distCenter = Math.hypot(dx, dy);

      const nWood = fbm2D(x * 0.095, y * 0.095, seed + 13);
      const nDetail = fbm2D(x * 0.21, y * 0.21, seed + 79);
      const nRiver = (fbm2D(x * 0.055, y * 0.055, seed + 307) - 0.5) * size * 0.14;

      let terrain: TileData['terrain'] = 'grass';
      const depositType: DepositType | undefined = undefined;

      const inLake =
        distCenter > centerClear + 1.5 &&
        lakes.some((lk) => {
          const wobble = (nDetail - 0.5) * lk.r * 0.55;
          return Math.hypot(x - lk.x, y - lk.y) < lk.r + wobble;
        });

      if (preset === 'plains') {
        const creek = Math.abs(x - size * 0.06 + nRiver * 0.35) < Math.max(1.3, size * 0.02);
        if ((creek || inLake) && distCenter > centerClear) {
          terrain = 'water';
        } else if (distCenter > centerClear && nWood > 0.62 && nDetail > 0.42) {
          terrain = 'forest';
        }
      } else if (preset === 'archipelago') {
        const chW = Math.max(1.8, size * 0.036);
        const ch1 = Math.abs(x - size * 0.27 + nRiver * 0.7) < chW;
        const ch2 = Math.abs(y - size * 0.74 - nRiver * 0.65) < chW;
        const ch3 = Math.abs(x - y - size * 0.34 + nRiver * 0.5) < chW * 0.85;
        const edgeMargin = Math.max(1.8, size * 0.045);
        const edgeWater =
          x < edgeMargin || y < edgeMargin || x > size - edgeMargin - 1 || y > size - edgeMargin - 1;
        if ((ch1 || ch2 || ch3 || edgeWater || inLake) && distCenter > centerClear) {
          terrain = 'water';
        } else if (distCenter > centerClear && nWood > 0.56) {
          terrain = 'forest';
        }
      } else if (preset === 'highlands') {
        const gorge = Math.abs(x - size * 0.14 + nRiver * 0.55) < Math.max(1.5, size * 0.026);
        if ((gorge || inLake) && distCenter > centerClear) {
          terrain = 'water';
        } else if (distCenter > centerClear && (nWood > 0.48 || (distCenter > size * 0.28 && nDetail > 0.58))) {
          terrain = 'forest';
        }
      } else if (preset === 'borderlands') {
        const rW = Math.max(1.8, size * 0.028);
        const northWestRiver = Math.abs(x + y - size * 0.38 + nRiver * 0.7) < rW;
        const southEastRiver = Math.abs(x + y - size * 1.62 - nRiver * 0.7) < rW;
        if ((northWestRiver || southEastRiver || inLake) && distCenter > centerClear + 1) {
          terrain = 'water';
        } else if (distCenter > centerClear && (nWood > 0.54 || (distCenter > size * 0.36 && nDetail > 0.55))) {
          terrain = 'forest';
        }
      } else {
        // Rich 'valley': main meandering river + tributary creek + lakes + clustered forests
        const mainRiverX = size * 0.12 + nRiver * 0.8 + Math.sin(y * 0.15) * 1.6;
        const isMainRiver = Math.abs(x - mainRiverX) < Math.max(1.7, size * 0.028);
        const isTributary =
          y > size * 0.35 &&
          x < size * 0.45 &&
          Math.abs(y - size * 0.62 - (x - size * 0.12) * 0.35 + nRiver * 0.35) < Math.max(1.1, size * 0.016);
        if ((isMainRiver || isTributary || inLake) && distCenter > centerClear) {
          terrain = 'water';
        } else if (distCenter > centerClear && (nWood > 0.53 || (distCenter > size * 0.3 && nDetail > 0.64))) {
          terrain = 'forest';
        }
      }

      const variant = Math.floor(rand() * 4);
      tiles.push({
        x,
        y,
        terrain,
        depositType,
        depositAmount: undefined,
        depositMax: undefined,
        variant,
        treeHealth: terrain === 'forest' ? 100 : 0,
        buildingId: null,
        hasRoad: false,
        roadTier: 0,
      });
    }
  }

  // Scatter underground mineral clusters proportional to map area
  const areaScale = Math.max(1, (size * size) / (48 * 48));
  const clusterCountBase = Math.max(3, Math.round(3.2 * Math.sqrt(areaScale) + areaScale * 0.9));
  const depositCounts: Record<DepositType, number> = {
    stone: clusterCountBase + (preset === 'highlands' ? 4 : 2),
    clay: clusterCountBase + 1,
    iron: clusterCountBase + (preset === 'highlands' ? 4 : 1),
    gold: Math.max(3, Math.floor(clusterCountBase * 0.8) + (preset === 'highlands' ? 3 : 0)),
  };

  for (const dep of ['stone', 'clay', 'iron', 'gold'] as DepositType[]) {
    const count = depositCounts[dep];
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const rx = 2 + Math.floor(rand() * (size - 4));
        const ry = 2 + Math.floor(rand() * (size - 4));
        if (Math.hypot(rx - center, ry - center) <= centerClear) continue;
        const t = tiles[ry * size + rx];
        if (!t || t.terrain === 'water') continue;
        if (dep === 'clay' && attempt < 16) {
          let nearWater = false;
          for (let oy = -2; oy <= 2 && !nearWater; oy++) {
            for (let ox = -2; ox <= 2; ox++) {
              const nt = tiles[(ry + oy) * size + (rx + ox)];
              if (nt && nt.terrain === 'water') {
                nearWater = true;
                break;
              }
            }
          }
          if (!nearWater) continue;
        }
        const radius = dep === 'gold' ? 1.35 + rand() * 0.8 : 1.65 + rand() * 1.15;
        stampDepositCluster(tiles, size, rx, ry, radius, dep, rand);
        break;
      }
    }
  }

  // Guarantee every preset & map size has at least 1 reachable cluster of each deposit type
  const hasDep = (d: DepositType) => tiles.some((t) => t.depositType === d);
  const ensureDeposit = (
    d: DepositType,
    prefX: number,
    prefY: number,
    radius: number,
    preferWaterBank = false
  ) => {
    if (hasDep(d)) return;
    if (preferWaterBank) {
      const bank = tiles.find((t) => {
        if (t.x < 2 || t.y < 2 || t.x > size - 3 || t.y > size - 3) return false;
        if (t.terrain === 'water') return false;
        if (Math.hypot(t.x - center, t.y - center) <= centerClear) return false;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nt = tiles[(t.y + oy) * size + (t.x + ox)];
            if (nt && nt.terrain === 'water') return true;
          }
        }
        return false;
      });
      if (bank) {
        stampDepositCluster(tiles, size, bank.x, bank.y, radius, d, rand);
      }
    }
    if (!hasDep(d)) {
      let bestTile: TileData | null = null;
      let bestDist = Infinity;
      for (const t of tiles) {
        if (t.x < 2 || t.y < 2 || t.x > size - 3 || t.y > size - 3) continue;
        if (t.terrain === 'water') continue;
        if (Math.hypot(t.x - center, t.y - center) <= centerClear) continue;
        const dist = Math.hypot(t.x - prefX, t.y - prefY);
        if (dist < bestDist) {
          bestDist = dist;
          bestTile = t;
        }
      }
      if (bestTile) {
        stampDepositCluster(tiles, size, bestTile.x, bestTile.y, radius, d, rand);
      }
    }
  };

  const rSmall = Math.max(1.5, Math.min(2.6, size * 0.032));
  ensureDeposit('stone', size * 0.72, size * 0.24, rSmall);
  ensureDeposit('iron', size * 0.26, size * 0.72, rSmall);
  ensureDeposit('gold', size * 0.76, size * 0.56, Math.max(1.4, Math.min(2.2, size * 0.028)));
  ensureDeposit('clay', Math.floor(size * 0.22), Math.floor(size * 0.34), Math.max(1.5, Math.min(2.4, size * 0.03)), true);

  return tiles;
}

export function isTileWalkable(state: GameState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.terrain === 'water' && getTileRoadTier(tile) === 0) return false;
  if (tile.buildingId !== null) {
    // Gatehouses allow friendly townies, haulers, and garrison soldiers through
    if (tile.buildingId.startsWith('gatehouse_')) return true;
    return false;
  }
  return true;
}

export function isTileWalkableForRaider(state: GameState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.terrain === 'water' && getTileRoadTier(tile) === 0) return false;
  if (tile.buildingId !== null) return false;
  return true;
}

export function findNearestWalkableTile(
  state: GameState,
  originX: number,
  originY: number,
  maxRadius = 4
): GridPoint | null {
  const cx = Math.max(0, Math.min(state.mapSize - 1, Math.round(originX)));
  const cy = Math.max(0, Math.min(state.mapSize - 1, Math.round(originY)));
  if (isTileWalkable(state, cx, cy)) return { x: cx, y: cy };

  let best: GridPoint | null = null;
  let bestDist = Infinity;
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!isTileWalkable(state, nx, ny)) continue;
        const d = Math.hypot(nx - originX, ny - originY);
        if (d < bestDist) {
          bestDist = d;
          best = { x: nx, y: ny };
        }
      }
    }
    if (best) return best;
  }
  return null;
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

export function getTileDepositType(tile: TileData | null): DepositType | null {
  if (!tile) return null;
  if (tile.depositAmount !== undefined && tile.depositAmount <= 0) return null;
  if (tile.depositType) return tile.depositType;
  if (tile.terrain === 'clay') return 'clay';
  if (tile.terrain === 'stone') return 'stone';
  return null;
}

export function isNearDeposit(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number,
  deposits: DepositType | DepositType[],
  radius = 3
): boolean {
  const allowed = Array.isArray(deposits) ? deposits : [deposits];
  for (let y = gy - radius; y <= gy + h - 1 + radius; y++) {
    for (let x = gx - radius; x <= gx + w - 1 + radius; x++) {
      const t = getTile(state, x, y);
      const dep = getTileDepositType(t);
      if (dep && allowed.includes(dep)) return true;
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
  return isNearDeposit(state, gx, gy, w, h, ['stone', 'iron', 'gold'], radius);
}

/**
 * Returns total remaining and maximum mineral reserve near a building footprint for given deposit types.
 */
export function getNearbyDepositSummary(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number,
  deposits: DepositType | readonly DepositType[],
  radius = 3
): { total: number; max: number; tiles: number } {
  const allowed = Array.isArray(deposits) ? deposits : [deposits];
  let total = 0;
  let max = 0;
  let tiles = 0;
  for (let y = gy - radius; y <= gy + h - 1 + radius; y++) {
    for (let x = gx - radius; x <= gx + w - 1 + radius; x++) {
      const t = getTile(state, x, y);
      const dep = getTileDepositType(t);
      if (t && dep && allowed.includes(dep)) {
        const rem = t.depositAmount ?? defaultDepositReserve(dep, t.variant);
        const cap = t.depositMax ?? rem;
        total += rem;
        max += cap;
        tiles += 1;
      }
    }
  }
  return { total, max, tiles };
}

/**
 * Consumes `amount` units from the closest matching deposit tile within radius around a building.
 * Returns `{ consumed, depletedTile }` — returns false if no remaining deposit tiles exist.
 */
export function consumeNearbyDeposit(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number,
  deposits: DepositType | readonly DepositType[],
  amount: number,
  radius = 3
): { ok: boolean; depleted: boolean } {
  const allowed = Array.isArray(deposits) ? deposits : [deposits];
  const cx = gx + (w - 1) * 0.5;
  const cy = gy + (h - 1) * 0.5;
  let bestTile: TileData | null = null;
  let bestDist = Infinity;
  for (let y = gy - radius; y <= gy + h - 1 + radius; y++) {
    for (let x = gx - radius; x <= gx + w - 1 + radius; x++) {
      const t = getTile(state, x, y);
      const dep = getTileDepositType(t);
      if (t && dep && allowed.includes(dep)) {
        const d = Math.hypot(t.x - cx, t.y - cy);
        if (d < bestDist) {
          bestDist = d;
          bestTile = t;
        }
      }
    }
  }
  if (!bestTile) return { ok: false, depleted: false };
  const dep = getTileDepositType(bestTile)!;
  const cur = bestTile.depositAmount ?? defaultDepositReserve(dep, bestTile.variant);
  bestTile.depositMax ??= cur;
  const next = Math.max(0, cur - amount);
  bestTile.depositAmount = next;
  let depleted = false;
  if (next <= 0) {
    bestTile.depositAmount = 0;
    bestTile.depositType = undefined;
    if (bestTile.terrain === 'stone' || bestTile.terrain === 'clay') {
      bestTile.terrain = 'grass';
    }
    depleted = true;
  }
  return { ok: true, depleted };
}

/**
 * Computes connected mineral deposit cluster totals starting from tile (tx, ty).
 */
export function getConnectedDepositCluster(
  state: GameState,
  tx: number,
  ty: number
): { depositType: DepositType | null; total: number; max: number; tiles: number } {
  const start = getTile(state, tx, ty);
  const startDep = getTileDepositType(start);
  if (!start || !startDep) return { depositType: null, total: 0, max: 0, tiles: 0 };

  const visited = new Set<number>();
  const queue: TileData[] = [start];
  visited.add(start.y * state.mapSize + start.x);
  let total = 0;
  let max = 0;
  let tiles = 0;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const rem = cur.depositAmount ?? defaultDepositReserve(startDep, cur.variant);
    total += rem;
    max += cur.depositMax ?? rem;
    tiles += 1;

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0) continue;
        const nt = getTile(state, cur.x + ox, cur.y + oy);
        if (!nt) continue;
        const idx = nt.y * state.mapSize + nt.x;
        if (visited.has(idx)) continue;
        if (getTileDepositType(nt) === startDep) {
          visited.add(idx);
          queue.push(nt);
        }
      }
    }
  }
  return { depositType: startDep, total, max, tiles };
}

/**
 * Estimates immediately harvestable timber logs and regenerating tree count around a footprint.
 */
export function getForestWoodSummary(
  state: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number,
  radius = 6
): { harvestableLogs: number; matureTrees: number; regrowingTrees: number } {
  let harvestableLogs = 0;
  let matureTrees = 0;
  let regrowingTrees = 0;
  for (let y = gy - radius; y <= gy + h - 1 + radius; y++) {
    for (let x = gx - radius; x <= gx + w - 1 + radius; x++) {
      const t = getTile(state, x, y);
      if (!t || t.terrain !== 'forest' || t.buildingId !== null) continue;
      if (t.treeHealth >= 50) {
        matureTrees += 1;
        harvestableLogs += Math.floor(t.treeHealth / 50) * 2;
      } else {
        regrowingTrees += 1;
      }
    }
  }
  return { harvestableLogs, matureTrees, regrowingTrees };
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
      if (!tile || tile.terrain !== 'forest' || tile.buildingId !== null || tile.treeHealth < 75) {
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

function getWildlifeTargetCap(mapSize: number): number {
  return Math.min(48, Math.max(6, Math.floor(mapSize * 0.25)));
}

function spawnOneWildlife(state: GameState, idNum: number): WildlifeAnimal | null {
  const candidates = state.tiles.filter(
    (t) =>
      t.terrain === 'forest' &&
      t.buildingId === null &&
      Math.hypot(t.x - state.mapSize * 0.5, t.y - state.mapSize * 0.5) > 5.5
  );
  if (candidates.length === 0) return null;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  const species: 'deer' | 'boar' = idNum % 2 === 0 ? 'deer' : 'boar';
  return {
    id: `wild_${idNum}`,
    species,
    x: pick.x,
    y: pick.y,
    prevX: pick.x,
    prevY: pick.y,
    targetX: pick.x,
    targetY: pick.y,
    waitTimer: 1 + (idNum % 4),
    facing: idNum % 2 === 0 ? 1 : -1,
  };
}

export function spawnInitialWildlife(state: GameState): WildlifeAnimal[] {
  const list: WildlifeAnimal[] = [];
  const target = getWildlifeTargetCap(state.mapSize);
  const candidates = state.tiles.filter(
    (t) =>
      t.terrain === 'forest' &&
      t.buildingId === null &&
      Math.hypot(t.x - state.mapSize * 0.5, t.y - state.mapSize * 0.5) > 5.5
  );
  if (candidates.length === 0) return list;

  const stride = Math.max(1, Math.floor(candidates.length / target));
  for (let i = 0; i < target; i++) {
    const t = candidates[(i * stride) % candidates.length];
    const id = state.nextEntityId++;
    list.push({
      id: `wild_${id}`,
      species: i % 2 === 0 ? 'deer' : 'boar',
      x: t.x,
      y: t.y,
      prevX: t.x,
      prevY: t.y,
      targetX: t.x,
      targetY: t.y,
      waitTimer: 1 + (i % 5),
      facing: i % 2 === 0 ? 1 : -1,
    });
  }
  return list;
}

export function tickWildlife(state: GameState, dt: number): void {
  if (!state.wildlife) state.wildlife = [];
  const cap = getWildlifeTargetCap(state.mapSize);
  if (state.wildlife.length < cap && state.tick % 90 === 0) {
    const spawned = spawnOneWildlife(state, state.nextEntityId++);
    if (spawned) state.wildlife.push(spawned);
  }

  for (const w of state.wildlife) {
    w.prevX = w.x;
    w.prevY = w.y;
    const dx = w.targetX - w.x;
    const dy = w.targetY - w.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.04) {
      const speed = (w.species === 'deer' ? 1.15 : 0.85) * dt;
      if (Math.abs(dx) > 0.01) w.facing = dx - dy >= 0 ? 1 : -1;
      if (speed >= dist) {
        w.x = w.targetX;
        w.y = w.targetY;
        w.waitTimer = 2 + Math.random() * 4;
      } else {
        w.x += (dx / dist) * speed;
        w.y += (dy / dist) * speed;
      }
    } else {
      w.waitTimer -= dt;
      if (w.waitTimer <= 0) {
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, -1],
        ];
        const [ox, oy] = dirs[Math.floor(Math.random() * dirs.length)];
        const nx = Math.round(w.x) + ox;
        const ny = Math.round(w.y) + oy;
        const nt = getTile(state, nx, ny);
        if (nt && nt.buildingId === null && (nt.terrain === 'forest' || nt.terrain === 'grass')) {
          w.targetX = nx;
          w.targetY = ny;
        } else {
          w.waitTimer = 2;
        }
      }
    }
  }
}

export function findNearestWildlife(
  state: GameState,
  originX: number,
  originY: number,
  maxRadius = 18
): WildlifeAnimal | null {
  if (!state.wildlife) return null;
  let best: WildlifeAnimal | null = null;
  let bestDist = Infinity;
  for (const w of state.wildlife) {
    const d = Math.hypot(w.x - originX, w.y - originY);
    if (d <= maxRadius && d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best;
}
