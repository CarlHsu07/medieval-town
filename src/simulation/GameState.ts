import {
  AlmanacState,
  BuildingInstance,
  BuildingType,
  DefenseState,
  DifficultyPreset,
  GameState,
  isHousingBuildingType,
  isWallBuildingType,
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
import { createDefaultCharterState, getCharterWallHpMult } from './CharterSystem';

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

export function createDefaultAlmanacState(pop = 12, townName = '橡木谷鎮'): AlmanacState {
  return {
    peakPop: pop,
    firesExtinguished: 0,
    repairsCompleted: 0,
    healingsCompleted: 0,
    festivalsHosted: 0,
    tournamentsHeld: 0,
    raidsDefended: 0,
    unlockedMilestones: ['hamlet'],
    unlockedAchievements: [],
    eventsLog: [{ day: 1, year: 1, season: 'spring', text: `🏰 「${townName}」奠定基石，首批拓荒者抵達！` }],
    activeEvent: null,
  };
}

export function createDefaultDefenseState(peaceMode = false, graceDays = 6): DefenseState {
  return {
    peaceMode,
    alarmActive: false,
    threatLevel: 0,
    graceDaysLeft: graceDays,
    raidWarningDays: 0,
    raidWarningDir: undefined,
    raidActive: false,
    raidDayStarted: undefined,
    raidWaveCount: 0,
    raidPlunderCount: 0,
    raidEscapedWithLootCount: 0,
    raidsDefended: 0,
    raidsLost: 0,
    soldiers: [],
    raiders: [],
    recentReports: [],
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
    wallHp: def.wallHp ? Math.round(def.wallHp * getCharterWallHpMult(state)) : undefined,
    wallMaxHp: def.wallHp ? Math.round(def.wallHp * getCharterWallHpMult(state)) : undefined,
    soldierTargets:
      type === 'barracks'
        ? { archer: 2, swordsman: 2, heavy_guard: 1 }
        : undefined,
    trainingProgress: type === 'barracks' ? 0 : undefined,
    assignedSoldierIds:
      type === 'barracks' || type === 'watchtower' || type === 'border_outpost' ? [] : undefined,
    garrisonMode: type === 'border_outpost' ? 'balanced' : undefined,
    statusText: !isConstructed
      ? '等待搬運建材'
      : type === 'warehouse' || type === 'town_hall'
        ? '儲存物資中'
        : isHousingBuildingType(type)
          ? '居民安居'
          : isWallBuildingType(type)
            ? def.isGate
              ? '⛩️ 城門開啟（友軍通行／阻敵）'
              : '🛡️ 防線穩固'
            : type === 'watchtower'
              ? '🗼 待兵營調派完訓士兵'
              : type === 'border_outpost'
                ? '🚩 待兵營調派邊境駐軍'
                : type === 'mountain_beacon'
                  ? '🔥 烽火警戒中（敵襲預警提前至 2 天）'
                  : type === 'wind_pump'
                    ? '🎡 水車灌溉中（半徑 10 格）'
                    : type === 'river_dock'
                      ? '⚓ 河運碼頭啟用（商隊與遠征加成）'
                      : type === 'barracks'
                        ? '⚔️ 準備訓練士兵'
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
    coverBuildingId: null,
    shiftSlot: (houseResidents % 2) as 0 | 1,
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
  easy: { gold: 680, log: 65, plank: 75, stone: 42, charcoal: 16, tools: 12, bread: 52, fish: 24, wheat: 28, arrows: 24, herbs: 10 },
  normal: { gold: 450, log: 45, plank: 55, stone: 28, charcoal: 10, tools: 8, bread: 38, fish: 18, wheat: 22, arrows: 16, herbs: 6 },
  hard: { gold: 240, log: 30, plank: 34, stone: 16, charcoal: 6, tools: 5, bread: 24, fish: 12, wheat: 15, arrows: 12, herbs: 4 },
};

export function createInitialGameState(options?: {
  mapSize?: MapSizePreset;
  terrain?: TerrainPreset;
  difficulty?: DifficultyPreset;
  peaceMode?: boolean;
  seed?: number;
  townName?: string;
}): GameState {
  const mapSize = options?.mapSize ?? MAP_SIZE;
  const terrain = options?.terrain ?? 'valley';
  const difficulty: DifficultyPreset = options?.difficulty ?? 'normal';
  const peaceMode = Boolean(options?.peaceMode ?? false);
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
      lastWinterUnheated: false,
      totalTaxCollected: 0,
      totalTradeGold: 0,
    },
    trade: createDefaultTradeState(1),
    almanac: createDefaultAlmanacState(12, townName),
    defense: createDefaultDefenseState(peaceMode, 6),
    charters: createDefaultCharterState(),
  };

  placeInitialBuilding(state, 'warehouse', cx, cy);
  const house1 = placeInitialBuilding(state, 'townhouse', cx + 3, cy);
  const house2 = placeInitialBuilding(state, 'townhouse', cx, cy + 3);
  const house3 = placeInitialBuilding(state, 'townhouse', cx, Math.max(2, cy - 6));
  const house4 = placeInitialBuilding(state, 'townhouse', cx + 3, Math.max(2, cy - 6));

  const starterRoads: [number, number][] = [
    [cx - 1, cy], [cx - 1, cy + 1], [cx - 1, cy + 2], [cx, cy + 2], [cx + 1, cy + 2],
    [cx + 2, cy + 2], [cx + 2, cy + 1], [cx + 2, cy], [cx + 2, cy - 1], [cx + 2, cy - 2],
    [cx + 2, cy - 3], [cx + 2, cy - 4], [cx + 2, cy - 5],
    [cx + 3, cy + 2], [cx + 4, cy + 2], [cx + 2, cy + 3], [cx + 2, cy + 4],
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

  for (const house of [house1, house2, house3, house4]) {
    for (let i = 0; i < BUILDINGS.townhouse.housingCapacity; i++) {
      state.townies.push(spawnTownie(state, house));
    }
  }

  state.wildlife = spawnInitialWildlife(state);
  return state;
}
