import { FestivalChoiceId, GameState } from '../core/types';

export interface FestivalChoiceSpec {
  id: FestivalChoiceId;
  icon: string;
  title: string;
  shortTag: string;
  desc: string;
  durationDays: number;
}

export const FESTIVAL_CHOICE_SPECS: FestivalChoiceSpec[] = [
  {
    id: 'harvest_blessing',
    icon: '🌾',
    title: '豐年祈福',
    shortTag: '農速 +20% · 糧損 -25%',
    desc: '農田、葡萄園與藥草園產速 +20%，並減少生鮮糧食每日損耗 25%（持續 3 天）',
    durationDays: 3,
  },
  {
    id: 'guild_expo',
    icon: '💰',
    title: '商會特展',
    shortTag: '售出價 +15% · 商收 +25%',
    desc: '商隊與自家遠征售出價格 +15%，市集與酒館每日商業收益 +25%（持續 3 天）',
    durationDays: 3,
  },
  {
    id: 'people_revelry',
    icon: '🎉',
    title: '民眾同歡',
    shortTag: '民心 +8 · 工速 +10%',
    desc: '全鎮民心額外 +8，所有工坊生產與營建升級速度 +10%（持續 3 天）',
    durationDays: 3,
  },
];

export function isValidFestivalChoiceId(id: unknown): id is FestivalChoiceId {
  return id === 'harvest_blessing' || id === 'guild_expo' || id === 'people_revelry';
}

export function getActiveFestivalChoiceId(state: GameState): FestivalChoiceId | null {
  const active = state.almanac?.activeFestivalChoice;
  if (!active || active.daysLeft <= 0) return null;
  return active.id;
}

export function getFestivalCropMult(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'harvest_blessing' ? 1.2 : 1.0;
}

export function getFestivalFoodSpoilMult(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'harvest_blessing' ? 0.75 : 1.0;
}

export function getFestivalTradeSellMult(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'guild_expo' ? 1.15 : 1.0;
}

export function getFestivalCommerceMult(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'guild_expo' ? 1.25 : 1.0;
}

export function getFestivalMoraleBonus(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'people_revelry' ? 8 : 0;
}

export function getFestivalWorkSpeedMult(state: GameState): number {
  return getActiveFestivalChoiceId(state) === 'people_revelry' ? 1.1 : 1.0;
}
