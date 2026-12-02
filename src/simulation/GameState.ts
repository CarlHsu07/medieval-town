import {
  BuildingInstance,
  BuildingType,
  GameState,
  MAP_SIZE,
  TownieInstance,
} from '../core/types';
import { BUILDINGS, TOWNIE_NAMES, TUNIC_COLORS } from './ResourceDef';
import { generateValleyTiles, getBuildingAccessTiles, getTile } from '../world/WorldMap';

export const CURRENT_SCHEMA_VERSION = 1;

export function allocateId(state: GameState, prefix: string): string {
  const id = `${prefix}_${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

export function createBuildingInstance(
  state: GameState,
  type: BuildingType,
  x: number,
  y: number,
  constructedImmediately = false
): BuildingInstance {
  const def = BUILDINGS[type];
  const isConstructed = constructedImmediately || def.buildTimeSec <= 0;
  return {
    id: allocateId(state, type),
    type,
    x,
    y,
    width: def.width,
    height: def.height,
    level: 1,
    targetWorkers: def.workersNeeded,
    isConstructed,
    constructionProgress: isConstructed ? 1 : 0,
    inputBuffer: {},
    outputBuffer: {},
    reservedIn: {},
    reservedOut: {},
    productionProgress: 0,
    isWorking: false,
    assignedWorkerIds: [],
    statusText: !isConstructed
      ? '等待工人施工'
      : type === 'warehouse'
        ? '儲存物資中'
        : type === 'townhouse'
          ? '居民安居'
          : '待機中',
    unreachableCooldown: 0,
  };
}

export function spawnTownie(state: GameState, home: BuildingInstance): TownieInstance {
  const idNum = state.nextEntityId;
  const id = allocateId(state, 'townie');
  const access = getBuildingAccessTiles(state, home);
  const spawnTile = access[0] ?? { x: home.x, y: home.y + home.height };

  return {
    id,
    name: TOWNIE_NAMES[idNum % TOWNIE_NAMES.length],
    homeBuildingId: home.id,
    workBuildingId: null,
    tunicColor: TUNIC_COLORS[idNum % TUNIC_COLORS.length],
    x: spawnTile.x,
    y: spawnTile.y,
    prevX: spawnTile.x,
    prevY: spawnTile.y,
    path: [],
    state: 'IDLE',
    actionTimer: 0,
    carrying: null,
    job: null,
    hunger: 15 + (idNum * 13) % 45,
    idleCooldown: (idNum % 5) * 0.2,
    facing: 1,
    walkPhase: 0,
  };
}

function placeInitialBuilding(
  state: GameState,
  type: BuildingType,
  x: number,
  y: number
): BuildingInstance {
  const b = createBuildingInstance(state, type, x, y, true);
  for (let dy = 0; dy < b.height; dy++) {
    for (let dx = 0; dx < b.width; dx++) {
      const tile = getTile(state, x + dx, y + dy);
      if (tile) {
        tile.terrain = 'grass';
        tile.treeHealth = 0;
        tile.buildingId = b.id;
        tile.hasRoad = false;
      }
    }
  }
  state.buildings.push(b);
  return b;
}

export function createInitialGameState(options?: {
  mapSize?: 24 | 32 | 48;
  terrain?: 'valley' | 'plains' | 'archipelago' | 'highlands';
  seed?: number;
}): GameState {
  const mapSize = options?.mapSize ?? MAP_SIZE;
  const terrain = options?.terrain ?? 'valley';
  const seed = options?.seed ?? 202605;
  const cx = Math.floor(mapSize / 2) - 2;
  const cy = Math.floor(mapSize / 2) - 2;

  const state: GameState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    townName: '中世紀小鎮',
    tick: 0,
    day: 1,
    dayProgress: 0,
    nextEntityId: 1,
    mapSize,
    tiles: generateValleyTiles(mapSize, seed, terrain),
    resources: {
      gold: 180,
      water: 4,
      log: 16,
      plank: 24,
      stone: 10,
      charcoal: 0,
      iron_ore: 0,
      tools: 4,
      wheat: 10,
      flour: 0,
      bread: 14,
      fish: 6,
      ale: 0,
      wool: 0,
      fabric: 0,
      clothes: 0,
    },
    buildings: [],
    townies: [],
    economy: {
      taxLevel: 'normal',
      happiness: 75,
      targetHappiness: 75,
      foodSatisfaction: 20,
      civicBonus: 0,
      lastDayTaxIncome: 0,
      fedCountThisDay: 0,
      hungryCountThisDay: 0,
    },
  };

  // Place starter Warehouse in center of the map
  placeInitialBuilding(state, 'warehouse', cx, cy);

  // Place 2 starter Townhouses along a central dirt road
  const house1 = placeInitialBuilding(state, 'townhouse', cx + 3, cy);
  const house2 = placeInitialBuilding(state, 'townhouse', cx, cy + 3);

  // Starter dirt road plaza connecting warehouse & houses
  const starterRoads: [number, number][] = [
    [cx - 1, cy], [cx - 1, cy + 1], [cx - 1, cy + 2], [cx, cy + 2], [cx + 1, cy + 2],
    [cx + 2, cy + 2], [cx + 2, cy + 1], [cx + 2, cy], [cx + 2, cy - 1], [cx + 3, cy + 2], [cx + 4, cy + 2],
  ];
  for (const [rx, ry] of starterRoads) {
    const t = getTile(state, rx, ry);
    if (t && !t.buildingId && t.terrain !== 'water') {
      t.terrain = 'grass';
      t.treeHealth = 0;
      t.hasRoad = true;
      t.roadTier = 1;
    }
  }

  for (const house of [house1, house2]) {
    for (let i = 0; i < BUILDINGS.townhouse.housingCapacity; i++) {
      state.townies.push(spawnTownie(state, house));
    }
  }

  return state;
}
