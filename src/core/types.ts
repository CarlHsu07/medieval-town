export const TILE_W = 64;
export const TILE_H = 32;
export const MAP_SIZE = 96;
export const LOGIC_HZ = 10;
export const LOGIC_DT = 1 / LOGIC_HZ;
export const DAY_DURATION_SEC = 30; // 1 game day = 30 seconds at 1x speed
export const DAYS_PER_SEASON = 4;

export type TerrainType = 'grass' | 'water' | 'forest' | 'stone' | 'clay';
export type DepositType = 'stone' | 'clay' | 'iron' | 'gold';
export type TerrainPreset = 'valley' | 'plains' | 'archipelago' | 'highlands' | 'borderlands';
export type MapSizePreset = 32 | 48 | 64 | 80 | 96 | 128 | 160;
export type DifficultyPreset = 'easy' | 'normal' | 'hard';
export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';
export type ResourceCategory = 'build' | 'food' | 'craft' | 'military';
export type FatigueTier = 'light' | 'medium' | 'heavy';

export interface NewGameOptions {
  mapSize: MapSizePreset;
  terrain: TerrainPreset;
  difficulty?: DifficultyPreset;
  peaceMode?: boolean;
  seed?: number;
  townName?: string;
}

export type WeatherType = 'clear' | 'rain' | 'drought';
export type StoragePoolType = 'general' | 'grain' | 'cellar' | 'metal';

export type ResourceType =
  | 'water'
  | 'log'
  | 'plank'
  | 'stone'
  | 'clay'
  | 'charcoal'
  | 'iron_ore'
  | 'iron_ingot'
  | 'gold_ore'
  | 'gold_bar'
  | 'tools'
  | 'iron_goods'
  | 'wheat'
  | 'flour'
  | 'bread'
  | 'fish'
  | 'raw_meat'
  | 'cured_meat'
  | 'smoked_fish'
  | 'sausage'
  | 'pig'
  | 'herbs'
  | 'ale'
  | 'grapes'
  | 'grape_juice'
  | 'wine'
  | 'honey'
  | 'beeswax'
  | 'candles'
  | 'milk'
  | 'cheese'
  | 'fertilizer'
  | 'soap'
  | 'baskets'
  | 'carts'
  | 'wool'
  | 'fabric'
  | 'clothes'
  | 'hide'
  | 'leather'
  | 'boots'
  | 'pottery'
  | 'furniture'
  | 'jewelry'
  | 'arrows'
  | 'sword'
  | 'armor';

export type BuildingCategory = 'road' | 'civic' | 'gather' | 'industry' | 'craft' | 'hub' | 'military' | 'decor';

export type BuildingType =
  | 'road'
  | 'cobble_road'
  | 'cottage'
  | 'townhouse'
  | 'manor_house'
  | 'labor_camp'
  | 'well'
  | 'fire_tower'
  | 'repair_workshop'
  | 'compost_yard'
  | 'bathhouse'
  | 'herbary'
  | 'infirmary'
  | 'tavern'
  | 'church'
  | 'festival_pillar'
  | 'grand_plaza'
  | 'arena'
  | 'cathedral'
  | 'woodcutter'
  | 'hunter_lodge'
  | 'farm'
  | 'herb_garden'
  | 'vineyard'
  | 'apiary'
  | 'dairy_farm'
  | 'sheep_farm'
  | 'pig_farm'
  | 'quarry'
  | 'clay_pit'
  | 'iron_mine'
  | 'gold_mine'
  | 'fisherman'
  | 'sawmill'
  | 'charcoal_kiln'
  | 'smelter'
  | 'pottery_kiln'
  | 'windmill'
  | 'bakery'
  | 'butcher'
  | 'smokehouse'
  | 'brewery'
  | 'winery'
  | 'chandler'
  | 'soap_works'
  | 'basket_shop'
  | 'wheelwright'
  | 'cheese_dairy'
  | 'weaver'
  | 'tailor'
  | 'tannery'
  | 'cobbler'
  | 'blacksmith'
  | 'furniture_shop'
  | 'goldsmith'
  | 'fletcher'
  | 'armory'
  | 'warehouse'
  | 'granary'
  | 'cellar'
  | 'treasury_vault'
  | 'market'
  | 'trading_post'
  | 'river_dock'
  | 'exchequer'
  | 'town_hall'
  | 'wind_pump'
  | 'palisade'
  | 'stone_wall'
  | 'gatehouse'
  | 'barracks'
  | 'watchtower'
  | 'mountain_beacon'
  | 'border_outpost'
  | 'flower_bed'
  | 'hedge'
  | 'street_lamp'
  | 'banner_arch'
  | 'stone_fountain'
  | 'statue';

export function isHousingBuildingType(type: BuildingType): boolean {
  return type === 'cottage' || type === 'townhouse' || type === 'manor_house';
}

export function isWallBuildingType(type: BuildingType): boolean {
  return type === 'palisade' || type === 'stone_wall' || type === 'gatehouse';
}

export function isWallLineBuildingType(type: BuildingType): boolean {
  return type === 'palisade' || type === 'stone_wall';
}

export function isGarrisonStationType(type: BuildingType): boolean {
  return type === 'watchtower' || type === 'border_outpost';
}

export function isMilitaryBuildingType(type: BuildingType): boolean {
  return (
    type === 'palisade' ||
    type === 'stone_wall' ||
    type === 'gatehouse' ||
    type === 'barracks' ||
    type === 'watchtower' ||
    type === 'mountain_beacon' ||
    type === 'border_outpost'
  );
}

export function isDecorBuildingType(type: BuildingType): boolean {
  return (
    type === 'flower_bed' ||
    type === 'hedge' ||
    type === 'street_lamp' ||
    type === 'banner_arch' ||
    type === 'stone_fountain' ||
    type === 'statue'
  );
}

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
  depositType?: DepositType;
  depositAmount?: number; // Remaining finite mineral reserve on this tile
  depositMax?: number; // Initial maximum reserve for inspector gauge
  variant: number;
  treeHealth: number; // 0 = felled stump, 1..35 = sapling, 36..74 = young, 75..100 = mature
  buildingId: string | null;
  hasRoad: boolean;
  roadTier?: 0 | 1 | 2;
}

export type BuildUiCategory =
  | 'road_infra'
  | 'living'
  | 'gather'
  | 'mining'
  | 'food_drink'
  | 'craft_war'
  | 'defense'
  | 'decor'
  | 'commerce_fest';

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
  extraOutput?: RecipeIngredient; // Secondary byproduct (e.g., Hunter -> Raw Meat + Hide)
  goldOutput?: number; // Direct coin minting (e.g., Goldsmith -> Gold Coins)
  durationSec: number;
}

export interface NamedBuildingRecipe extends BuildingRecipe {
  id: string;
  label: string;
}

export interface BuildingDef {
  type: BuildingType;
  category: BuildingCategory;
  uiCategory?: BuildUiCategory;
  name: string;
  shortDesc: string;
  width: number;
  height: number;
  cost: ResourceCost;
  buildTimeSec: number;
  workersNeeded: number;
  housingCapacity: number;
  storageCapacity?: number;
  storagePool?: StoragePoolType;
  goldCapacity?: number;
  dailySalaryPerWorker?: number;
  fireProtectionRadius?: number;
  fireRisk?: number;
  fatigueTier?: FatigueTier;
  inputMax: number;
  outputMax: number;
  recipe?: BuildingRecipe;
  recipes?: NamedBuildingRecipe[];
  isGatherer?: boolean;
  isHunter?: boolean;
  isPassiveProducer?: boolean;
  requiresWaterAdjacent?: boolean;
  requiresDeposit?: DepositType | DepositType[];
  requiresBorderZone?: boolean;
  irrigationRadius?: number;
  happinessBonus?: number;
  happinessCap?: number;
  sanitationPower?: number;
  serviceCapacity?: number;
  dailyCommerceGold?: number;
  wallHp?: number;
  isWall?: boolean;
  isGate?: boolean;
  defenseRadius?: number;
  garrisonCapacity?: number;
  isDecor?: boolean;
  appealValue?: number;
  appealRadius?: number;
  emitsWarmGlow?: boolean;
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
  selectedRecipeId?: string;
  slotRecipes?: string[]; // Per-slot recipe ID overrides for multi-worker workshops
  isConstructed: boolean;
  constructionProgress: number; // 0..1
  constructionCost?: ResourceCost;
  constructionDelivered?: Partial<Record<ResourceType, number>>;
  isUpgrading?: boolean;
  upgradeProgress?: number; // 0..1
  upgradeDurationSec?: number;
  condition?: number; // 0..100 aging/structural durability
  soilFertility?: number; // 0..100 for farm/vineyard/herb_garden
  pestDaysLeft?: number; // >0 when suffering crop pests/blight
  isOnFire?: boolean;
  fireProgress?: number; // 0..100 (reaches 100 -> damaged & paused)
  isDamaged?: boolean;
  repairProgress?: number; // 0..100
  inputBuffer: Partial<Record<ResourceType, number>>;
  outputBuffer: Partial<Record<ResourceType, number>>;
  reservedIn: Partial<Record<ResourceType, number>>;
  reservedOut: Partial<Record<ResourceType, number>>;
  productionProgress: number;
  isWorking: boolean;
  assignedWorkerIds: string[];
  statusText: string;
  unreachableCooldown: number;
  wallHp?: number;
  wallMaxHp?: number;
  soldierTargets?: Partial<Record<SoldierClass, number>>;
  trainingQueueClass?: SoldierClass;
  trainingProgress?: number;
  assignedSoldierIds?: string[];
  garrisonMode?: 'archer_first' | 'balanced' | 'paused';
}

export type TownieRoleType = 'worker' | 'homemaker';

export type TownieState =
  | 'IDLE'
  | 'WALK_TO_BUILD'
  | 'BUILDING'
  | 'WALK_TO_EXTINGUISH'
  | 'EXTINGUISHING'
  | 'WALK_TO_REPAIR'
  | 'REPAIRING'
  | 'WALK_TO_REST'
  | 'RESTING'
  | 'WALK_TO_LEISURE'
  | 'LEISURING'
  | 'WALK_TO_HEAL'
  | 'HEALING'
  | 'WALK_TO_HERBARY'
  | 'BUYING_HERBS'
  | 'WALK_TO_PICKUP'
  | 'PICKUP_ACTION'
  | 'WALK_TO_DELIVER'
  | 'DELIVER_ACTION'
  | 'WALK_TO_WORK'
  | 'WORKING'
  | 'WALK_TO_CHOP'
  | 'CHOPPING'
  | 'WALK_TO_HUNT'
  | 'HUNTING'
  | 'WALK_TO_EAT'
  | 'EATING'
  | 'WALK_TO_SHELTER'
  | 'SHELTERING';

export type TownieJobKind =
  | 'build'
  | 'extinguish'
  | 'repair'
  | 'rest'
  | 'leisure'
  | 'heal'
  | 'herbary'
  | 'haul'
  | 'work'
  | 'chop'
  | 'hunt'
  | 'eat'
  | 'shelter';

export interface TownieJob {
  kind: TownieJobKind;
  sourceBuildingId?: string;
  targetBuildingId?: string;
  targetTile?: GridPoint;
  targetAnimalId?: string;
  resource?: ResourceType;
  amount?: number;
  extraResource?: ResourceType;
  extraAmount?: number;
  recipeId?: string;
  usedArrow?: boolean;
  preDeducted?: boolean;
}

export interface TownieInstance {
  id: string;
  name: string;
  roleType?: TownieRoleType;
  homeBuildingId: string;
  workBuildingId: string | null;
  tenureDays?: number; // Consecutive days employed at current workBuildingId
  coverBuildingId?: string | null;
  shiftSlot?: 0 | 1;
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
  energy?: number; // 0..100 stamina
  leisureNeed?: number; // 0..100 stress/day-off pressure
  isSick?: boolean;
  sickDays?: number;
  herbShieldDays?: number; // preventative herbal wellness days remaining
  idleCooldown: number;
  facing: number;
  walkPhase: number;
}

export interface WildlifeAnimal {
  id: string;
  species: 'deer' | 'boar';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  targetX: number;
  targetY: number;
  waitTimer: number;
  facing: number;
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

export type GlobalResources = Record<ResourceType, number> & {
  gold: number;
};

export type MoralePillarId =
  | 'food'
  | 'safety'
  | 'dailyGoods'
  | 'luxury'
  | 'faith'
  | 'entertainment';

export interface MoralePillarDetail {
  id: MoralePillarId;
  icon: string;
  label: string;
  score: number; // realized contribution after scaling & caps
  maxScore: number;
  coveragePct: number; // 0..100 fulfillment percentage
  summary: string;
  hint?: string;
}

export interface MoraleBreakdownSnapshot {
  baseHappiness: number;
  avgHouseLevel: number;
  housingExpectationPenalty: number;
  taxDelta: number;
  inflationPenalty: number;
  crowdingPenalty: number;
  sanitationPenalty: number;
  decreeMoraleDelta?: number;
  unpaidSalaryPenalty?: number;
  winterColdPenalty?: number;
  pillars: MoralePillarDetail[];
  netTarget: number;
}

export interface EconomyState {
  taxLevel: TaxLevelId;
  taxRatePct?: number; // 0..180 continuous slider % (default 100)
  happiness: number;
  targetHappiness: number;
  foodSatisfaction: number;
  civicBonus: number;
  lastDayTaxIncome: number;
  fedCountThisDay: number;
  hungryCountThisDay: number;
  toolWearAccum?: number;
  basketWearAccum?: number;
  cartWearAccum?: number;
  inflationPct?: number; // 0..60 economic inflation %
  sanitationPct?: number; // 0..100 town cleanliness %
  autoRecastThresholdPct?: number; // 0 = off, else e.g. 85% vault threshold
  recastBatchCount?: number; // user-adjustable manual/one-shot batch bars
  lastDaySalaries?: number; // gold paid daily for staffed public & administrative roles
  unpaidSalaryDays?: number; // consecutive days unable to cover full salaries
  lastWinterUnheated?: boolean; // true if previous winter day ran out of heating fuel
  totalTaxCollected?: number;
  totalTradeGold?: number;
  dailyGoldNetDelta?: number;
  prevDayGold?: number;
}

export interface AutoTradeRule {
  enabled?: boolean;
  sellAbove?: number;
  buyBelow?: number;
}

export type MerchantArchetypeId =
  | 'miner'
  | 'agri'
  | 'artisan'
  | 'quartermaster'
  | 'peddler';

export interface MerchantSellOffer {
  resource: ResourceType;
  price: number;
  stock: number;
  maxStock: number;
  discount?: boolean;
}

export interface MerchantBuyDemand {
  resource: ResourceType;
  price: number;
  quotaRemaining: number;
  quotaMax: number;
  hot?: boolean;
}

export interface VisitingMerchant {
  id: string;
  archetype: MerchantArchetypeId;
  name: string;
  title: string;
  desc: string;
  arrivalDay: number;
  departureDay: number; // merchant leaves when state.day >= departureDay (if no pending deliveries)
  graceDepartureDay?: number; // hard cap = departureDay + 1 to prevent deadlocks
  awaitingDeparture?: boolean; // true when sold out or departureDay reached and waiting for deliveries
  selling: MerchantSellOffer[];
  buying: MerchantBuyDemand[];
}

export interface PendingTradeDelivery {
  merchantId: string;
  resource: ResourceType;
  qtyRemaining: number;
  unitPrice: number;
}

export interface OutgoingExpedition {
  id: string;
  leaderName: string;
  departDay: number;
  returnDay: number;
  escortCost: number;
  sellItems: Partial<Record<ResourceType, number>>;
  buyItems: Partial<Record<ResourceType, number>>;
  expectedSellGold: number;
  paidBuyGold: number;
}

export interface TradeCart {
  sell: Partial<Record<ResourceType, number>>;
  buy: Partial<Record<ResourceType, number>>;
}

export interface CaravanOffer {
  resource: ResourceType;
  sellMult: number; // multiplier when player sells to caravan
  buyMult: number; // multiplier when player buys from caravan
  tag: 'hot' | 'discount';
}

export interface AutoExpeditionConfig {
  enabled: boolean;
  sellAbove: Partial<Record<ResourceType, number>>;
  buyBelow: Partial<Record<ResourceType, number>>;
  minReserveGold: number;
}

export interface TradeState {
  lastRefreshDay: number;
  nextArrivalDay: number;
  activeMerchant: VisitingMerchant | null; // primary / backwards-compatible pointer to activeMerchants[0]
  activeMerchants?: VisitingMerchant[];
  pendingDeliveries?: PendingTradeDelivery[];
  activeExpeditions?: OutgoingExpedition[];
  autoExpedition?: AutoExpeditionConfig;
  stagedTargets: Partial<Record<ResourceType, number>>;
  autoStageExcess?: boolean;
  offers: CaravanOffer[];
  rules: Partial<Record<ResourceType, AutoTradeRule>>;
  requestedResources?: ResourceType[];
  dailyUnitsUsed: number;
}

export interface ChronicleEntry {
  day: number;
  year: number;
  season: SeasonType;
  text: string;
}

export interface SeasonalEventInstance {
  id: string;
  title: string;
  desc: string;
  daysLeft: number;
}

export type FestivalChoiceId = 'harvest_blessing' | 'guild_expo' | 'people_revelry';

export interface ActiveFestivalChoice {
  id: FestivalChoiceId;
  title: string;
  desc: string;
  daysLeft: number;
}

export interface AlmanacState {
  peakPop: number;
  firesExtinguished: number;
  repairsCompleted: number;
  healingsCompleted: number;
  festivalsHosted?: number;
  tournamentsHeld?: number;
  raidsDefended?: number;
  unlockedMilestones: string[];
  unlockedAchievements: string[];
  eventsLog: ChronicleEntry[];
  activeEvent: SeasonalEventInstance | null;
  pendingFestivalChoice?: boolean;
  activeFestivalChoice?: ActiveFestivalChoice | null;
}

export type SoldierClass = 'archer' | 'swordsman' | 'heavy_guard';
export type SoldierState = 'PATROL' | 'GARRISON' | 'INTERCEPT' | 'WOUNDED' | 'HEALING';

export interface SoldierUnit {
  id: string;
  name: string;
  soldierClass: SoldierClass;
  barracksId: string;
  stationBuildingId: string | null;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  path: GridPoint[];
  facing: number;
  walkPhase: number;
  hp: number;
  maxHp: number;
  state: SoldierState;
  attackCooldown: number;
  gearDurability: number;
  targetRaiderId?: string | null;
  patrolAngle?: number;
  pathRetryTick?: number;
}

export type RaiderClass = 'bandit_scout' | 'raider_axe' | 'raider_chief' | 'raider_sapper';
export type RaidDirection = 'north' | 'south' | 'east' | 'west';

export interface RaiderUnit {
  id: string;
  raiderClass: RaiderClass;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  path: GridPoint[];
  facing: number;
  walkPhase: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  targetBuildingId: string | null;
  attackCooldown: number;
  lootCarriedGold: number;
  lootCarriedGoods: number;
  lootGoodsMap?: Partial<Record<ResourceType, number>>;
  retreating: boolean;
}

export interface ProjectileFx {
  id: number;
  fromGx: number;
  fromGy: number;
  toGx: number;
  toGy: number;
  progress: number;
  color: string;
}

export interface DefenseState {
  peaceMode: boolean;
  alarmActive: boolean;
  threatLevel: number;
  graceDaysLeft: number;
  raidWarningDays: number;
  raidWarningDir?: RaidDirection;
  rallyDir?: RaidDirection | null;
  raidActive: boolean;
  raidCancelledByPeace?: boolean;
  raidDayStarted?: number;
  raidWaveCount: number;
  tributeCount?: number;
  raidPlunderCount?: number;
  raidEscapedWithLootCount?: number;
  raidsDefended: number;
  raidsLost: number;
  soldiers: SoldierUnit[];
  raiders: RaiderUnit[];
  recentReports: string[];
}

export type CharterId =
  | 'stone_masonry'
  | 'crop_rotation'
  | 'guild_charter'
  | 'royal_passport'
  | 'sanitation_act'
  | 'standing_militia'
  | 'double_courier'
  | 'master_builders';

export type DecreeId = 'relief_edict' | 'corvee_drive' | 'martial_austerity';

export interface CharterState {
  unlockedIds: CharterId[];
  activeDecreeId?: DecreeId | null;
  decreeCooldownDays?: number;
  reliefSuspended?: boolean;
}

export type TerrainGridMode = 'build_only' | 'always' | 'off';

export type BuildingLevel = 1 | 2 | 3;

export function clampBuildingLevel(level?: number): BuildingLevel {
  if (level !== undefined && level >= 3) return 3;
  if (level !== undefined && level >= 2) return 2;
  return 1;
}

export interface GameState {
  schemaVersion: number;
  townName: string;
  difficulty?: DifficultyPreset;
  tick: number;
  day: number;
  dayProgress: number;
  season: SeasonType;
  weather?: WeatherType;
  weatherRainStreak?: number;
  year: number;
  festivalBuffDays?: number;
  festivalTheme?: string;
  nextEntityId: number;
  mapSize: number;
  tiles: TileData[];
  resources: GlobalResources;
  resourceCaps?: Partial<Record<ResourceType, number>>;
  resourceManualCaps?: Partial<Record<ResourceType, number>>;
  dailyNetDelta?: Partial<Record<ResourceType, number>>;
  prevDaySnapshot?: Partial<Record<ResourceType, number>>;
  buildings: BuildingInstance[];
  townies: TownieInstance[];
  wildlife: WildlifeAnimal[];
  economy: EconomyState;
  trade?: TradeState;
  almanac?: AlmanacState;
  defense?: DefenseState;
  charters?: CharterState;
}
