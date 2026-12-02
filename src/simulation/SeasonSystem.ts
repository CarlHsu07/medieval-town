import { DAYS_PER_SEASON, GameState, SeasonType } from '../core/types';

export interface SeasonModifiers {
  id: SeasonType;
  icon: string;
  name: string;
  desc: string;
  cropRateMult: number; // 0 = winter fallow
  treeRegrowMult: number; // 0 = dormant winter
  fireRiskMult: number;
  winterHeating: boolean;
}

const SEASON_ORDER: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASONS: Record<SeasonType, SeasonModifiers> = {
  spring: {
    id: 'spring',
    icon: '🌸',
    name: '春季',
    desc: '萬物復甦：樹林再生 +40%、農田產速 +10%',
    cropRateMult: 1.1,
    treeRegrowMult: 1.4,
    fireRiskMult: 0.9,
    winterHeating: false,
  },
  summer: {
    id: 'summer',
    icon: '☀️',
    name: '夏季',
    desc: '晴朗乾燥：農牧產速 +15%，高溫乾燥使火災風險提升 (+45%)',
    cropRateMult: 1.15,
    treeRegrowMult: 1.1,
    fireRiskMult: 1.45,
    winterHeating: false,
  },
  autumn: {
    id: 'autumn',
    icon: '🍂',
    name: '秋季',
    desc: '金秋豐收：小麥與牧羊產速 +25%，請把握入冬前囤糧備柴',
    cropRateMult: 1.25,
    treeRegrowMult: 0.85,
    fireRiskMult: 1.0,
    winterHeating: false,
  },
  winter: {
    id: 'winter',
    icon: '❄️',
    name: '冬季',
    desc: '凜冬休耕：麥田停產、樹木休眠，需消耗原木/木炭取暖（衣物/皮靴可抗寒）',
    cropRateMult: 0.0,
    treeRegrowMult: 0.0,
    fireRiskMult: 0.45,
    winterHeating: true,
  },
};

export function computeSeasonForDay(day: number): { season: SeasonType; year: number } {
  const zeroBased = Math.max(0, day - 1);
  const seasonIdx = Math.floor(zeroBased / DAYS_PER_SEASON) % 4;
  const year = Math.floor(zeroBased / (DAYS_PER_SEASON * 4)) + 1;
  return { season: SEASON_ORDER[seasonIdx], year };
}

export function syncSeasonState(state: GameState): boolean {
  const { season, year } = computeSeasonForDay(state.day);
  const changed = state.season !== season || state.year !== year;
  state.season = season;
  state.year = year;
  return changed;
}

export function getSeasonModifiers(season?: SeasonType): SeasonModifiers {
  return SEASONS[season ?? 'spring'];
}
