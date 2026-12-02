export const TILE_W = 64;
export const TILE_H = 32;
export const MAP_SIZE = 32;
export const LOGIC_HZ = 10;
export const LOGIC_DT = 1 / LOGIC_HZ;
export const DAY_DURATION_SEC = 30; // 1 game day = 30 seconds at 1x speed

export type TerrainType = 'grass' | 'water' | 'forest' | 'stone';
export type TerrainPreset = 'valley' | 'plains' | 'archipelago' | 'highlands';
export type MapSizePreset = 24 | 32 | 48;

export interface NewGameOptions {
  mapSize: MapSizePreset;
  terrain: TerrainPreset;
  seed?: number;
}

export type ResourceType =
  | 'water'
  | 'log'
  | 'plank'
  | 'stone'
  | 'charcoal'
  | 'iron_ore'
  | 'tools'
  | 'wheat'
  | 'flour'
  | 'bread'
  | 'fish'
  | 'ale'
  | 'wool'
  | 'fabric'
  | 'clothes';

export type BuildingCategory = 'road' | 'civic' | 'gather' | 'craft' | 'hub';

export type BuildingType =
  | 'road'
  | 'cobble_road'
  | 'townhouse'
  | 'well'
  | 'herbary'
  | 'tavern'
  | 'church'
  | 'woodcutter'
  | 'farm'
  | 'sheep_farm'
  | 'quarry'
  | 'iron_mine'
  | 'fisherman'
  | 'sawmill'
  | 'charcoal_kiln'
  | 'windmill'
  | 'bakery'
  | 'brewery'
  | 'weaver'
  | 'tailor'
  | 'blacksmith'
  | 'warehouse'
  | 'market'
  | 'town_hall';

export type ToolMode =
  | { kind: 'inspect' }
  | { kind: 'build'; buildingType: BuildingType }
  | { kind: 'demolish' };

export type TaxLevelId = 'very_low' | 'low' | 'normal' | 'high' | 'very_high';

export interface TaxLevelConfig {
  id: TaxLevelId;
  label: string;
  multiplier: number;
  happinessDelta: number;
}

export const TAX_LEVELS: TaxLevelConfig[] = [
  { id: 'very_low', label: '極低 (50%)', multiplier: 0.5, happinessDelta: 15 },
  { id: 'low', label: '偏低 (75%)', multiplier: 0.75, happinessDelta: 8 },
  { id: 'normal', label: '標準 (100%)', multiplier: 1.0, happinessDelta: 0 },
  { id: 'high', label: '偏高 (130%)', multiplier: 1.3, happinessDelta: -12 },
  { id: 'very_high', label: '極高 (160%)', multiplier: 1.6, happinessDelta: -25 },
];

export interface GridPoint {
  x: number;
  y: number;
}

export interface WorldPoint {
  x: number;
  y: number;
}

export interface TileData {
  x: number;
  y: number;
  terrain: TerrainType;
  variant: number;
  treeHealth: number; // 0 = felled stump, 1..35 = sapling, 36..74 = young, 75..100 = mature
  buildingId: string | null;
  hasRoad: boolean;
  roadTier?: 0 | 1 | 2;
}

export type ResourceCost = Partial<Record<ResourceType | 'gold', number>>;

export interface RecipeIngredient {
  resource: ResourceType;
  amount: number;
}

export interface BuildingRecipe {
  input?: RecipeIngredient;
  inputs?: RecipeIngredient[];
  altInput?: { resource: ResourceType; amount: number; durationSec?: number };
  output?: RecipeIngredient;
  durationSec: number;
}

export interface BuildingDef {
  type: BuildingType;
  category: BuildingCategory;
  name: string;
  shortDesc: string;
  width: number;
  height: number;
  cost: ResourceCost;
  buildTimeSec: number;
  workersNeeded: number;
  housingCapacity: number;
  storageCapacity?: number; // Warehouse capacity contribution
  inputMax: number;
  outputMax: number;
  recipe?: BuildingRecipe;
  isGatherer?: boolean;
  isPassiveProducer?: boolean; // e.g., Well passively fills water buffer without needing a dedicated worker
  requiresWaterAdjacent?: boolean;
  requiresStoneNearby?: boolean;
  happinessBonus?: number;
  dailyCommerceGold?: number;
  icon: string;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  x: number;
  y: number;
  width: number;
  height: number;
  level: number;
  targetWorkers: number;
  isConstructed: boolean;
  constructionProgress: number; // 0..1
  inputBuffer: Partial<Record<ResourceType, number>>;
  outputBuffer: Partial<Record<ResourceType, number>>;
  reservedIn: Partial<Record<ResourceType, number>>;
  reservedOut: Partial<Record<ResourceType, number>>;
  productionProgress: number;
  isWorking: boolean;
  assignedWorkerIds: string[];
  statusText: string;
  unreachableCooldown: number;
}

export type TownieState =
  | 'IDLE'
  | 'WALK_TO_BUILD'
  | 'BUILDING'
  | 'WALK_TO_PICKUP'
  | 'PICKUP_ACTION'
  | 'WALK_TO_DELIVER'
  | 'DELIVER_ACTION'
  | 'WALK_TO_WORK'
  | 'WORKING'
  | 'WALK_TO_CHOP'
  | 'CHOPPING'
  | 'WALK_TO_EAT'
  | 'EATING';

export type TownieJobKind = 'build' | 'haul' | 'work' | 'chop' | 'eat';

export interface TownieJob {
  kind: TownieJobKind;
  sourceBuildingId?: string;
  targetBuildingId?: string;
  targetTile?: GridPoint;
  resource?: ResourceType;
  amount?: number;
}

export interface TownieInstance {
  id: string;
  name: string;
  homeBuildingId: string;
  workBuildingId: string | null;
  tunicColor: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  path: GridPoint[];
  state: TownieState;
  actionTimer: number;
  carrying: { resource: ResourceType; amount: number } | null;
  job: TownieJob | null;
  hunger: number;
  idleCooldown: number;
  facing: number;
  walkPhase: number;
}

export interface FloatingText {
  id: number;
  gx: number;
  gy: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface SmokeParticle {
  gx: number;
  gy: number;
  offsetX: number;
  offsetY: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
}

export interface GlobalResources {
  gold: number;
  water: number;
  log: number;
  plank: number;
  stone: number;
  charcoal: number;
  iron_ore: number;
  tools: number;
  wheat: number;
  flour: number;
  bread: number;
  fish: number;
  ale: number;
  wool: number;
  fabric: number;
  clothes: number;
}

export interface EconomyState {
  taxLevel: TaxLevelId;
  happiness: number;
  targetHappiness: number;
  foodSatisfaction: number;
  civicBonus: number;
  lastDayTaxIncome: number;
  fedCountThisDay: number;
  hungryCountThisDay: number;
}

export interface GameState {
  schemaVersion: number;
  townName: string;
  tick: number;
  day: number;
  dayProgress: number;
  nextEntityId: number;
  mapSize: number;
  tiles: TileData[];
  resources: GlobalResources;
  buildings: BuildingInstance[];
  townies: TownieInstance[];
  economy: EconomyState;
}
