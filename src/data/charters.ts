import { CharterId, DecreeId } from '../core/types';

export interface CharterRequirements {
  minPop?: number;
  minWalls?: number;
  minFarms?: number;
  minLv2Buildings?: number;
  minTradeGold?: number;
  requiresTradingPost?: boolean;
  minTradingPostLevel?: number;
  requiresBathhouse?: boolean;
  requiresBarracks?: boolean;
  minSoldiers?: number;
}

export interface CharterDef {
  id: CharterId;
  icon: string;
  name: string;
  shortEffect: string;
  desc: string;
  goldCost: number;
  goldBarCost: number;
  requires: CharterRequirements;
}

export interface DecreeDef {
  id: DecreeId;
  icon: string;
  name: string;
  buffText: string;
  tradeoffText: string;
  desc: string;
  dailyGoldCost?: number;
  moraleDelta?: number;
  workSpeedMult?: number;
  buildSpeedMult?: number;
  defenseMult?: number;
  taxMult?: number;
}

export const DECREE_COOLDOWN_DAYS = 2;

export const CHARTERS: Record<CharterId, CharterDef> = {
  stone_masonry: {
    id: 'stone_masonry',
    icon: '🧱',
    name: '石砌工法',
    shortEffect: '城牆耐久 +25% · 修繕 -20%',
    desc: '制定王國砌石標準：新建、既有與升級後之城牆／城門耐久上限 +25%，修繕成本降低 20%。',
    goldCost: 220,
    goldBarCost: 2,
    requires: {
      minPop: 18,
      minWalls: 4,
    },
  },
  crop_rotation: {
    id: 'crop_rotation',
    icon: '🌾',
    name: '輪耕農政',
    shortEffect: '地力耗損 -30%',
    desc: '推行三圃輪耕法：農田、葡萄園與藥草園收成時之地力耗損減少 30%。',
    goldCost: 200,
    goldBarCost: 2,
    requires: {
      minPop: 18,
      minFarms: 2,
    },
  },
  guild_charter: {
    id: 'guild_charter',
    icon: '⚒️',
    name: '行會特許',
    shortEffect: '工藝產速 +12%',
    desc: '頒布工匠行會特許狀：所有非農作之加工與手工工坊作業速度提升 12%。',
    goldCost: 280,
    goldBarCost: 3,
    requires: {
      minPop: 24,
      minLv2Buildings: 2,
    },
  },
  royal_passport: {
    id: 'royal_passport',
    icon: '🧭',
    name: '遠洋護照',
    shortEffect: '商隊載量 +25 · 1 天返程',
    desc: '核發皇家通商護照：自家遠征商隊載貨上限 +25，往返天數由 2 天縮短為 1 天。',
    goldCost: 320,
    goldBarCost: 3,
    requires: {
      requiresTradingPost: true,
      minTradeGold: 400,
    },
  },
  sanitation_act: {
    id: 'sanitation_act',
    icon: '🧼',
    name: '清潔法令',
    shortEffect: '染病率 -25% · 澡堂潔淨 +20%',
    desc: '明定排水與公浴規範：全鎮疾病發生率降低 25%，公共澡堂衛生潔淨力提升 20%。',
    goldCost: 260,
    goldBarCost: 2,
    requires: {
      minPop: 20,
      requiresBathhouse: true,
    },
  },
  standing_militia: {
    id: 'standing_militia',
    icon: '🛡️',
    name: '常備軍制',
    shortEffect: '軍餉 -15% · 每 7 日免糧',
    desc: '建立常備軍屯補給制度：全體駐防士兵每日軍餉減少 15%，且每逢第 7 天免耗當日軍糧。',
    goldCost: 300,
    goldBarCost: 3,
    requires: {
      requiresBarracks: true,
      minSoldiers: 2,
    },
  },
  double_courier: {
    id: 'double_courier',
    icon: '🐎',
    name: '雙馬驛政',
    shortEffect: '許願 +2 (上限14) · 收購價 +5%',
    desc: '設置雙馬換乘驛站：商隊許願清單上限額外 +2（最高可達 14 項），外來商隊收購價提高 5%。',
    goldCost: 340,
    goldBarCost: 4,
    requires: {
      requiresTradingPost: true,
      minTradingPostLevel: 2,
    },
  },
  master_builders: {
    id: 'master_builders',
    icon: '🏗️',
    name: '御用營造',
    shortEffect: '升級工期 -20%',
    desc: '延攬王室營造師督工：所有建築預約升級之施工工期縮短 20%。',
    goldCost: 380,
    goldBarCost: 4,
    requires: {
      minPop: 30,
      minLv2Buildings: 4,
    },
  },
};

export const CHARTER_LIST: readonly CharterId[] = [
  'stone_masonry',
  'crop_rotation',
  'guild_charter',
  'royal_passport',
  'sanitation_act',
  'standing_militia',
  'double_courier',
  'master_builders',
];

export const DECREES: Record<DecreeId, DecreeDef> = {
  relief_edict: {
    id: 'relief_edict',
    icon: '🕊️',
    name: '賑濟安民',
    buffText: '民心 +6',
    tradeoffText: '每日支應 12💰',
    desc: '由國庫撥發賑濟津貼穩定民情；若國庫不足 12 金幣則當日自動暫停加成（不會扣成負數）。',
    dailyGoldCost: 12,
    moraleDelta: 6,
  },
  corvee_drive: {
    id: 'corvee_drive',
    icon: '🔨',
    name: '趕工徵調',
    buffText: '建造／升級／產速 +15%',
    tradeoffText: '民心 -6',
    desc: '強制加速全鎮工地施工與工坊生產節奏，代價是居民疲勞導致民心下滑 6 點。',
    moraleDelta: -6,
    workSpeedMult: 1.15,
    buildSpeedMult: 1.15,
  },
  martial_austerity: {
    id: 'martial_austerity',
    icon: '⚔️',
    name: '節儉整軍',
    buffText: '守軍傷害 & 城牆減傷 +15%',
    tradeoffText: '每日稅收 -10%',
    desc: '減免部分商稅換取軍紀整肅：駐軍攻擊提升 15%，城牆受到攻城傷害降低 15%。',
    defenseMult: 1.15,
    taxMult: 0.9,
  },
};

export const DECREE_LIST: readonly DecreeId[] = [
  'relief_edict',
  'corvee_drive',
  'martial_austerity',
];
