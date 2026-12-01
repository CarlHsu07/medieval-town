import { BuildingDef, BuildingType, ResourceType } from '../core/types';

export interface ResourceMeta {
  type: ResourceType;
  name: string;
  color: string;
  icon: string;
}

export const RESOURCES: Record<ResourceType, ResourceMeta> = {
  log: { type: 'log', name: '原木', color: '#8b5a2b', icon: '🪵' },
  plank: { type: 'plank', name: '木板', color: '#d4a76a', icon: '🪚' },
  wheat: { type: 'wheat', name: '小麥', color: '#e6c24a', icon: '🌾' },
  bread: { type: 'bread', name: '麵包', color: '#c87d32', icon: '🥖' },
};

export const RESOURCE_LIST: ResourceType[] = ['log', 'plank', 'wheat', 'bread'];

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  warehouse: {
    type: 'warehouse',
    name: '倉庫',
    shortDesc: '物資集散樞紐，儲存城鎮所有建材與糧食',
    width: 2,
    height: 2,
    cost: { plank: 20, gold: 50 },
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 100,
    outputMax: 100,
    icon: '🏛️',
  },
  townhouse: {
    type: 'townhouse',
    name: '民宅',
    shortDesc: '容納 3 名居民，提供勞動力並每日自動繳稅',
    width: 2,
    height: 2,
    cost: { plank: 4, gold: 15 },
    workersNeeded: 0,
    housingCapacity: 3,
    inputMax: 4,
    outputMax: 0,
    icon: '🏠',
  },
  woodcutter: {
    type: 'woodcutter',
    name: '伐木小屋',
    shortDesc: '派遣工人砍伐鄰近森林，8秒產出 1 原木',
    width: 1,
    height: 1,
    cost: { log: 2, gold: 10 },
    workersNeeded: 1,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 4,
    isGatherer: true,
    recipe: {
      output: { resource: 'log', amount: 1 },
      durationSec: 8,
    },
    icon: '🪓',
  },
  sawmill: {
    type: 'sawmill',
    name: '鋸木廠',
    shortDesc: '1 原木 → 6秒加工為 2 木板',
    width: 2,
    height: 2,
    cost: { log: 4, gold: 20 },
    workersNeeded: 1,
    housingCapacity: 0,
    inputMax: 4,
    outputMax: 6,
    recipe: {
      input: { resource: 'log', amount: 1 },
      output: { resource: 'plank', amount: 2 },
      durationSec: 6,
    },
    icon: '🪚',
  },
  farm: {
    type: 'farm',
    name: '小麥農場',
    shortDesc: '耕作麥田，10秒收穫 2 小麥',
    width: 2,
    height: 2,
    cost: { plank: 3, gold: 15 },
    workersNeeded: 1,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 6,
    recipe: {
      output: { resource: 'wheat', amount: 2 },
      durationSec: 10,
    },
    icon: '🌾',
  },
  bakery: {
    type: 'bakery',
    name: '麵包坊',
    shortDesc: '2 小麥 → 8秒烘焙為 2 麵包',
    width: 2,
    height: 2,
    cost: { plank: 5, gold: 25 },
    workersNeeded: 1,
    housingCapacity: 0,
    inputMax: 6,
    outputMax: 6,
    recipe: {
      input: { resource: 'wheat', amount: 2 },
      output: { resource: 'bread', amount: 2 },
      durationSec: 8,
    },
    icon: '🥖',
  },
  road: {
    type: 'road',
    name: '土路',
    shortDesc: '居民通行速度 +50%，加速物流循環',
    width: 1,
    height: 1,
    cost: { gold: 1 },
    workersNeeded: 0,
    housingCapacity: 0,
    inputMax: 0,
    outputMax: 0,
    icon: '🛤️',
  },
};

export const BUILD_MENU_ORDER: BuildingType[] = [
  'road',
  'townhouse',
  'woodcutter',
  'sawmill',
  'farm',
  'bakery',
  'warehouse',
];

export const TOWNIE_NAMES = [
  '漢斯', '奧托', '葛麗特', '亨利', '艾瑪', '威廉',
  '瑪莎', '魯道夫', '克拉拉', '弗里茨', '海倫', '卡爾',
  '安娜', '康拉德', '露易絲', '阿爾伯特', '索菲亞', '馬丁',
];

export const TUNIC_COLORS = [
  '#b84a39', // brick red
  '#3e6b89', // medieval blue
  '#5b7d42', // forest green
  '#a67c37', // ochre gold
  '#7b4b7a', // plum
  '#4e7a72', // teal
];
