import { BuildingDef, BuildingType, ResourceType, SoldierClass } from '../../core/types';

export interface SoldierClassSpec {
  id: SoldierClass;
  name: string;
  icon: string;
  desc: string;
  trainTimeSec: number;
  trainGold: number;
  trainFood: number;
  gearCost: Partial<Record<ResourceType, number>>;
  dailySalary: number;
  dailyFood: number;
  maxHp: number;
  attackDamage: number;
  attackRange: number;
  attackCooldownSec: number;
  moveSpeed: number;
  threatDeterrence: number;
}

export const SOLDIER_SPECS: Record<SoldierClass, SoldierClassSpec> = {
  archer: {
    id: 'archer',
    name: '長弓射手',
    icon: '🏹',
    desc: '消耗箭矢遠程狙擊，優先調派至「箭塔哨所」守禦或於城牆後方支援',
    trainTimeSec: 14,
    trainGold: 10,
    trainFood: 2,
    gearCost: { arrows: 4 },
    dailySalary: 2,
    dailyFood: 1,
    maxHp: 75,
    attackDamage: 16,
    attackRange: 6.5,
    attackCooldownSec: 1.35,
    moveSpeed: 2.75,
    threatDeterrence: 5,
  },
  swordsman: {
    id: 'swordsman',
    name: '劍盾步兵',
    icon: '⚔️',
    desc: '城鎮巡邏與城門近戰攔截主力，兼顧機動性與攻防',
    trainTimeSec: 18,
    trainGold: 14,
    trainFood: 2,
    gearCost: { sword: 1 },
    dailySalary: 3,
    dailyFood: 1,
    maxHp: 120,
    attackDamage: 22,
    attackRange: 1.5,
    attackCooldownSec: 1.1,
    moveSpeed: 2.65,
    threatDeterrence: 7,
  },
  heavy_guard: {
    id: 'heavy_guard',
    name: '重甲衛士',
    icon: '🛡️',
    desc: '身披甲冑的精銳守城重步兵，極高血量防禦與山賊威懾力',
    trainTimeSec: 24,
    trainGold: 22,
    trainFood: 3,
    gearCost: { sword: 1, armor: 1 },
    dailySalary: 4,
    dailyFood: 1,
    maxHp: 210,
    attackDamage: 28,
    attackRange: 1.5,
    attackCooldownSec: 1.25,
    moveSpeed: 2.25,
    threatDeterrence: 11,
  },
};

export const MILITARY_RATION_PRIORITY: ResourceType[] = [
  'cured_meat',
  'smoked_fish',
  'sausage',
  'bread',
  'cheese',
  'fish',
  'raw_meat',
];

export const MILITARY_BUILDINGS: Partial<Record<BuildingType, BuildingDef>> = {
  palisade: {
    type: 'palisade',
    category: 'military',
    name: '木柵牆',
    shortDesc: '1×1 基礎防禦木牆（支援兩點連線拖曳佈設）：阻擋山賊路徑（耐久 120 HP）',
    width: 1,
    height: 1,
    cost: { log: 2, gold: 1 },
    buildTimeSec: 0,
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 0,
    isWall: true,
    wallHp: 120,
    fireRisk: 0.35,
    icon: '🪵',
  },
  stone_wall: {
    type: 'stone_wall',
    category: 'military',
    name: '石城牆',
    shortDesc: '1×1 堅固石砌城牆（支援連線鋪設與就地升級木柵）：極高耐久防縱火（320 HP）',
    width: 1,
    height: 1,
    cost: { stone: 3, gold: 2 },
    buildTimeSec: 0,
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 0,
    isWall: true,
    wallHp: 320,
    icon: '🧱',
  },
  gatehouse: {
    type: 'gatehouse',
    category: 'military',
    name: '城門',
    shortDesc: '1×1 城防閘門（可建於牆線或道路）：友軍居民與商隊自由通行，山賊視同封閉城牆（260 HP）',
    width: 1,
    height: 1,
    cost: { plank: 4, stone: 4, gold: 8 },
    buildTimeSec: 2,
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 0,
    isWall: true,
    isGate: true,
    wallHp: 260,
    icon: '⛩️',
  },
  barracks: {
    type: 'barracks',
    category: 'military',
    name: '兵營',
    shortDesc: '3×3 軍事訓練核心（大儲倉 40 格 · 2 教官輪班）：消耗糧食、金幣與武器防具訓練弓手／步兵／重甲衛士（上限 6/10/14）',
    width: 3,
    height: 3,
    cost: { plank: 14, stone: 16, tools: 4, gold: 80 },
    buildTimeSec: 9,
    workersNeeded: 2,
    dailySalaryPerWorker: 3,
    housingCapacity: 0,
    fatigueTier: 'medium',
    inputMax: 40,
    outputMax: 0,
    garrisonCapacity: 6,
    defenseRadius: 10,
    happinessBonus: 3,
    happinessCap: 5,
    icon: '⚔️',
  },
  watchtower: {
    type: 'watchtower',
    category: 'military',
    name: '箭塔哨所',
    shortDesc: '2×2 城防據點（大儲倉 24 格）：進駐兵營完訓士兵（2/3/4 名），消耗軍糧、軍餉與箭矢／裝備進行半徑 11–15 格遠程守禦',
    width: 2,
    height: 2,
    cost: { plank: 8, stone: 12, iron_goods: 2, gold: 55 },
    buildTimeSec: 6,
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 24,
    outputMax: 0,
    garrisonCapacity: 2,
    defenseRadius: 11,
    happinessBonus: 3,
    happinessCap: 6,
    icon: '🗼',
  },
};
