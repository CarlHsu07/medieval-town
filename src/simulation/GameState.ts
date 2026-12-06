import {
  AlmanacState,
  BuildingInstance,
  BuildingType,
  DifficultyPreset,
  GameState,
  isHousingBuildingType,
  MAP_SIZE,
  MapSizePreset,
  TerrainPreset,
  TownieInstance,
  TownieRoleType,
  TradeState,
} from '../core/types';
import { BUILDINGS, RESOURCE_LIST, TOWNIE_NAMES, TUNIC_COLORS } from './ResourceDef';
import {
  generateValleyTiles,
  getBuildingAccessTiles,
  getTile,
  spawnInitialWildlife,
} from '../world/WorldMap';

export const CURRENT_SCHEMA_VERSION = 3;

export const MEDIEVAL_TOWN_NAMES = [
  '橡木谷鎮',
  '白石堡',
  '晨霧港',
  '鐵砧鎮',
  '金麥原',
  '翠湖村',
  '鷹崖堡',
  '聖泉鎮',
  '紅松林',
  '銀溪鎮',
  '黑岩城',
  '風車嶺',
  '星火鎮',
  '暮鐘堡',
  '龍脊村',
  '琥珀灣',
];

export function generateRandomTownName(seed?: number): string {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const idx = Math.abs(Math.floor(seed)) % MEDIEVAL_TOWN_NAMES.length;
    return MEDIEVAL_TOWN_NAMES[idx];
  }
  return MEDIEVAL_TOWN_NAMES[Math.floor(Math.random() * MEDIEVAL_TOWN_NAMES.length)];
}

export function pickFallbackTownName(key: string | number): string {
  const str = String(key);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return MEDIEVAL_TOWN_NAMES[Math.abs(hash) % MEDIEVAL_TOWN_NAMES.length];
}

export function allocateId(state: GameState, prefix: string): string {
  const id = `${prefix}_${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

export function createDefaultTradeState(day = 1): TradeState {
  return {
    lastRefreshDay: day,
    nextArrivalDay: day + 1,
    activeMerchant: null,
    activeMerchants: [],
    pendingDeliveries: [],
    stagedTargets: {},
    autoStageExcess: true,
    offers: [],
    rules: {},
    requestedResources: [],
    dailyUnitsUsed: 0,
    activeExpeditions: [],
    autoExpedition: {
      enabled: false,
      sellAbove: {},
      buyBelow: {},
      minReserveGold: 150,
    },
  };
}

export function createDefaultAlmanacState(pop = 6, townName = '橡木谷鎮'): AlmanacState {
  return {
    peakPop: pop,
    firesExtinguished: 0,
    repairsCompleted: 0,
    healingsCompleted: 0,
    festivalsHosted: 0,
    tournamentsHeld: 0,
    unlockedMilestones: ['hamlet'],
    unlockedAchievements: [],
    eventsLog: [{ day: 1, year: 1, season: 'spring', text: `🏰 「${townName}」奠定基石，首批拓荒者抵達！` }],
    activeEvent: null,
  };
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
    selectedRecipeId: def.recipes?.[0]?.id,
    slotRecipes:
      def.recipes && def.recipes.length > 1
        ? Array.from({ length: Math.max(1, def.workersNeeded) }, () => def.recipes![0].id)
        : undefined,
    isConstructed,
    constructionProgress: isConstructed ? 1 : 0,
    constructionCost: !isConstructed ? { ...def.cost } : undefined,
    constructionDelivered: !isConstructed ? {} : undefined,
    isUpgrading: false,
    upgradeProgress: 0,
    upgradeDurationSec: 0,
    condition: 100,
    soilFertility:
      type === 'farm' || type === 'vineyard' || type === 'herb_garden' ? 80 : undefined,
    pestDaysLeft:
      type === 'farm' || type === 'vineyard' || type === 'herb_garden' ? 0 : undefined,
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
        : isHousingBuildingType(type)
          ? '居民安居'
          : type === 'labor_camp'
            ? '工寮待命（就近歇息）'
            : '待機中',
    unreachableCooldown: 0,
  };
}

export function spawnTownie(
  state: GameState,
  home: BuildingInstance,
  forcedRole?: TownieRoleType
): TownieInstance {
  const idNum = state.nextEntityId;
  const id = allocateId(state, 'townie');
  const access = getBuildingAccessTiles(state, home);
  const spawnTile = access[0] ?? { x: home.x, y: home.y + home.height };
  const houseResidents = state.townies.filter((t) => t.homeBuildingId === home.id).length;
  // Every 3rd resident in a household (index 2, 5, ...) stays home as homemaker
  const roleType: TownieRoleType =
    forcedRole ?? (houseResidents % 3 === 2 ? 'homemaker' : 'worker');

  return {
    id,
    name: TOWNIE_NAMES[idNum % TOWNIE_NAMES.length],
    roleType,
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
    leisureNeed: (idNum * 11) % 35,
    isSick: false,
    herbShieldDays: 0,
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
        tile.depositType = undefined;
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
  {
    gold: number;
    log: number;
    plank: number;
    stone: number;
    charcoal: number;
    tools: number;
    bread: number;
    fish: number;
    wheat: number;
    arrows: number;
    herbs: number;
  }
> = {
  easy: { gold: 480, log: 40, plank: 50, stone: 26, charcoal: 10, tools: 8, bread: 32, fish: 14, wheat: 18, arrows: 18, herbs: 6 },
  normal: { gold: 300, log: 28, plank: 36, stone: 18, charcoal: 6, tools: 6, bread: 24, fish: 10, wheat: 14, arrows: 12, herbs: 4 },
  hard: { gold: 150, log: 18, plank: 22, stone: 10, charcoal: 3, tools: 3, bread: 14, fish: 6, wheat: 10, arrows: 8, herbs: 2 },
};

export function createInitialGameState(options?: {
  mapSize?: MapSizePreset;
  terrain?: TerrainPreset;
  difficulty?: DifficultyPreset;
  seed?: number;
  townName?: string;
}): GameState {
  const mapSize = options?.mapSize ?? MAP_SIZE;
  const terrain = options?.terrain ?? 'valley';
  const difficulty: DifficultyPreset = options?.difficulty ?? 'normal';
  const seed = options?.seed ?? 202605;
  const townName = options?.townName?.trim() || generateRandomTownName(seed);
  const starter = DIFFICULTY_STARTER[difficulty];
  const cx = Math.floor(mapSize / 2) - 2;
  const cy = Math.floor(mapSize / 2) - 2;

  const emptyResources = Object.fromEntries(RESOURCE_LIST.map((r) => [r, 0])) as Record<
    string,
    number
  >;

  const state: GameState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    townName,
    difficulty,
    tick: 0,
    day: 1,
    dayProgress: 0,
    season: 'spring',
    weather: 'clear',
    weatherRainStreak: 0,
    year: 1,
    festivalBuffDays: 0,
    nextEntityId: 1,
    mapSize,
    tiles: generateValleyTiles(mapSize, seed, terrain),
    resources: {
      ...emptyResources,
      gold: starter.gold,
      log: starter.log,
      plank: starter.plank,
      stone: starter.stone,
      charcoal: starter.charcoal,
      tools: starter.tools,
      wheat: starter.wheat,
      bread: starter.bread,
      fish: starter.fish,
      arrows: starter.arrows,
      herbs: starter.herbs,
    } as GameState['resources'],
    resourceCaps: {},
    resourceManualCaps: {},
    dailyNetDelta: {},
    prevDaySnapshot: {
      log: starter.log,
      plank: starter.plank,
      stone: starter.stone,
      charcoal: starter.charcoal,
      tools: starter.tools,
      wheat: starter.wheat,
      bread: starter.bread,
      fish: starter.fish,
      arrows: starter.arrows,
      herbs: starter.herbs,
    },
    buildings: [],
    townies: [],
    wildlife: [],
    economy: {
      taxLevel: 'normal',
      taxRatePct: 100,
      happiness: 75,
      targetHappiness: 75,
      foodSatisfaction: 14,
      civicBonus: 8,
      lastDayTaxIncome: 0,
      fedCountThisDay: 0,
      hungryCountThisDay: 0,
      toolWearAccum: 0,
      basketWearAccum: 0,
      inflationPct: 0,
      sanitationPct: 100,
      autoRecastThresholdPct: 0,
      recastBatchCount: 1,
      lastDaySalaries: 0,
      unpaidSalaryDays: 0,
      totalTaxCollected: 0,
      totalTradeGold: 0,
    },
    trade: createDefaultTradeState(1),
    almanac: createDefaultAlmanacState(6, townName),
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
      t.depositType = undefined;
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
