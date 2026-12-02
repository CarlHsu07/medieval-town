import {
  BuildingInstance,
  BuildingType,
  DifficultyPreset,
  GameState,
  MAP_SIZE,
  MapSizePreset,
  TerrainPreset,
  TownieInstance,
} from '../core/types';
import { BUILDINGS, TOWNIE_NAMES, TUNIC_COLORS } from './ResourceDef';
import {
  generateValleyTiles,
  getBuildingAccessTiles,
  getTile,
  spawnInitialWildlife,
} from '../world/WorldMap';

export const CURRENT_SCHEMA_VERSION = 2;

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
    constructionCost: !isConstructed ? { ...def.cost } : undefined,
    constructionDelivered: !isConstructed ? {} : undefined,
    isUpgrading: false,
    upgradeProgress: 0,
    upgradeDurationSec: 0,
    condition: 100,
    isOnFire: false,
    fireProgress: 0,
    isDamaged: false,
    repairProgress: 0,
    inputBuffer: {},
    outputBuffer: {},
    reservedIn: {},
    reservedOut: {},
    productionProgress: 0,
    isWorking: false,
    assignedWorkerIds: [],
    statusText: !isConstructed
      ? '等待搬運建材'
      : type === 'warehouse' || type === 'town_hall'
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
    energy: 55 + ((idNum * 19) % 45),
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

const DIFFICULTY_STARTER: Record<
  DifficultyPreset,
  { gold: number; log: number; plank: number; stone: number; tools: number; bread: number; fish: number; wheat: number }
> = {
  easy: { gold: 360, log: 24, plank: 36, stone: 16, tools: 6, bread: 20, fish: 8, wheat: 12 },
  normal: { gold: 200, log: 16, plank: 24, stone: 10, tools: 4, bread: 14, fish: 6, wheat: 10 },
  hard: { gold: 95, log: 10, plank: 14, stone: 6, tools: 2, bread: 8, fish: 4, wheat: 6 },
};

export function createInitialGameState(options?: {
  mapSize?: MapSizePreset;
  terrain?: TerrainPreset;
  difficulty?: DifficultyPreset;
  seed?: number;
}): GameState {
  const mapSize = options?.mapSize ?? MAP_SIZE;
  const terrain = options?.terrain ?? 'valley';
  const difficulty: DifficultyPreset = options?.difficulty ?? 'normal';
  const seed = options?.seed ?? 202605;
  const starter = DIFFICULTY_STARTER[difficulty];
  const cx = Math.floor(mapSize / 2) - 2;
  const cy = Math.floor(mapSize / 2) - 2;

  const state: GameState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    townName: '中世紀小鎮',
    difficulty,
    tick: 0,
    day: 1,
    dayProgress: 0,
    season: 'spring',
    year: 1,
    nextEntityId: 1,
    mapSize,
    tiles: generateValleyTiles(mapSize, seed, terrain),
    resources: {
      gold: starter.gold,
      water: 0,
      log: starter.log,
      plank: starter.plank,
      stone: starter.stone,
      charcoal: 0,
      iron_ore: 0,
      tools: starter.tools,
      wheat: starter.wheat,
      flour: 0,
      bread: starter.bread,
      fish: starter.fish,
      raw_meat: 0,
      cured_meat: 0,
      ale: 0,
      wool: 0,
      fabric: 0,
      clothes: 0,
      hide: 0,
      leather: 0,
      boots: 0,
    },
    resourceCaps: {},
    dailyNetDelta: {},
    prevDaySnapshot: {
      log: starter.log,
      plank: starter.plank,
      stone: starter.stone,
      tools: starter.tools,
      wheat: starter.wheat,
      bread: starter.bread,
      fish: starter.fish,
    },
    buildings: [],
    townies: [],
    wildlife: [],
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

  placeInitialBuilding(state, 'warehouse', cx, cy);
  const house1 = placeInitialBuilding(state, 'townhouse', cx + 3, cy);
  const house2 = placeInitialBuilding(state, 'townhouse', cx, cy + 3);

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

  state.wildlife = spawnInitialWildlife(state);
  return state;
}
