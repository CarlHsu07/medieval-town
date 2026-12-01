export const TILE_W = 64;
export const TILE_H = 32;
export const MAP_SIZE = 32;
export const LOGIC_HZ = 10;
export const LOGIC_DT = 1 / LOGIC_HZ;
export const DAY_DURATION_SEC = 30; // 1 game day = 30 seconds at 1x speed

export type TerrainType = 'grass' | 'water' | 'forest';

export type ResourceType = 'log' | 'plank' | 'wheat' | 'bread';

export type BuildingType =
  | 'warehouse'
  | 'townhouse'
  | 'woodcutter'
  | 'sawmill'
  | 'farm'
  | 'bakery'
  | 'road';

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
  variant: number; // 0..3 visual grass/tree variation
  treeHealth: number; // for forest tiles (regrows over time)
  buildingId: string | null; // occupying building (non-road)
  hasRoad: boolean;
}

export interface ResourceCost {
  gold?: number;
  log?: number;
  plank?: number;
  wheat?: number;
  bread?: number;
}

export interface BuildingRecipe {
  input?: { resource: ResourceType; amount: number };
  output: { resource: ResourceType; amount: number };
  durationSec: number;
}

export interface BuildingDef {
  type: BuildingType;
  name: string;
  shortDesc: string;
  width: number;
  height: number;
  cost: ResourceCost;
  workersNeeded: number;
  housingCapacity: number;
  inputMax: number;
  outputMax: number;
  recipe?: BuildingRecipe;
  isGatherer?: boolean; // Woodcutter gathers from nearby forest
  icon: string;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  x: number; // anchor grid X (minX)
  y: number; // anchor grid Y (minY)
  width: number;
  height: number;
  inputBuffer: Partial<Record<ResourceType, number>>;
  outputBuffer: Partial<Record<ResourceType, number>>;
  reservedIn: Partial<Record<ResourceType, number>>;
  reservedOut: Partial<Record<ResourceType, number>>;
  productionProgress: number; // 0..1
  isWorking: boolean;
  assignedWorkerIds: string[];
  statusText: string;
  unreachableCooldown: number;
}

export type TownieState =
  | 'IDLE'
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

export type TownieJobKind = 'haul' | 'work' | 'chop' | 'eat';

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
  x: number; // current continuous grid X
  y: number; // current continuous grid Y
  prevX: number; // previous tick grid X (for render interpolation)
  prevY: number; // previous tick grid Y
  path: GridPoint[];
  state: TownieState;
  actionTimer: number;
  carrying: { resource: ResourceType; amount: number } | null;
  job: TownieJob | null;
  hunger: number; // 0..100 (>= 80 seeks bread)
  idleCooldown: number;
  facing: number; // 1 right, -1 left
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
  log: number;
  plank: number;
  wheat: number;
  bread: number;
}

export interface EconomyState {
  taxLevel: TaxLevelId;
  happiness: number; // 0..100
  targetHappiness: number;
  foodSatisfaction: number; // -30..+30
  lastDayTaxIncome: number;
  fedCountThisDay: number;
  hungryCountThisDay: number;
}

export interface GameState {
  schemaVersion: number;
  townName: string;
  tick: number;
  day: number;
  dayProgress: number; // 0..1
  nextEntityId: number;
  mapSize: number;
  tiles: TileData[]; // length = mapSize * mapSize
  resources: GlobalResources;
  buildings: BuildingInstance[];
  townies: TownieInstance[];
  economy: EconomyState;
}
