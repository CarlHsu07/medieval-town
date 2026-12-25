import { FestivalChoiceId, GameState, isHousingBuildingType, SeasonType } from '../core/types';
import { EventBus } from '../core/EventBus';
import { FESTIVAL_CHOICE_SPECS } from '../data/festivals';
import { BUILDINGS, RESOURCE_LIST } from './ResourceDef';
import { addGoldCapped } from './BuildingSystem';
import { createDefaultAlmanacState, spawnTownie } from './GameState';

export interface MilestoneDef {
  id: string;
  title: string;
  desc: string;
  rewardGold: number;
  rewardTools?: number;
  check: (state: GameState) => boolean;
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  check: (state: GameState) => boolean;
}

export const TOWN_MILESTONES: MilestoneDef[] = [
  {
    id: 'hamlet',
    title: '🏕️ 拓荒聚落',
    desc: '奠定小鎮最初的家園',
    rewardGold: 0,
    check: () => true,
  },
  {
    id: 'village',
    title: '🏡 邊境村莊',
    desc: '人口達 12 人且已竣工建築達 8 棟',
    rewardGold: 60,
    check: (s) =>
      s.townies.length >= 12 &&
      s.buildings.filter((b) => b.isConstructed).length >= 8,
  },
  {
    id: 'market_town',
    title: '⚒️ 工藝集鎮',
    desc: '人口達 24 人、Lv.2 以上建築 3 棟、累計稅收/貿易達 400 金',
    rewardGold: 150,
    rewardTools: 4,
    check: (s) =>
      s.townies.length >= 24 &&
      s.buildings.filter((b) => b.isConstructed && (b.level ?? 1) >= 2).length >= 3 &&
      (s.economy.totalTaxCollected ?? 0) + (s.economy.totalTradeGold ?? 0) >= 400,
  },
  {
    id: 'prosperous_burgh',
    title: '🐎 繁榮商鎮',
    desc: '人口達 40 人、建成馬車驛站與教堂且民心 ≥ 75%',
    rewardGold: 300,
    check: (s) =>
      s.townies.length >= 40 &&
      s.economy.happiness >= 75 &&
      s.buildings.some((b) => b.type === 'trading_post' && b.isConstructed) &&
      s.buildings.some((b) => b.type === 'church' && b.isConstructed),
  },
  {
    id: 'royal_free_city',
    title: '👑 皇家自由城',
    desc: '人口達 60 人、Lv.3 建築達 3 棟且民心 ≥ 80%',
    rewardGold: 600,
    check: (s) =>
      s.townies.length >= 60 &&
      s.economy.happiness >= 80 &&
      s.buildings.filter((b) => b.isConstructed && (b.level ?? 1) >= 3).length >= 3,
  },
];

export const TOWN_ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'fire_hero',
    icon: '🚒',
    title: '烈火先鋒',
    desc: '成功撲滅 3 次城鎮火災',
    check: (s) => (s.almanac?.firesExtinguished ?? 0) >= 3,
  },
  {
    id: 'winter_survivor',
    icon: '❄️',
    title: '寒冬守護者',
    desc: '安全度過第 1 個完整冬季（進入第 2 年）',
    check: (s) => (s.year ?? 1) >= 2,
  },
  {
    id: 'trade_baron',
    icon: '🐎',
    title: '行商巨賈',
    desc: '累計馬車驛站貿易額達 500 金幣',
    check: (s) => (s.economy.totalTradeGold ?? 0) >= 500,
  },
  {
    id: 'diverse_stock',
    icon: '📦',
    title: '百業興旺',
    desc: '倉庫同時持有至少 16 種不同物資',
    check: (s) =>
      RESOURCE_LIST.filter((r) => r !== 'water' && (s.resources[r] ?? 0) > 0).length >= 16,
  },
  {
    id: 'master_healer',
    icon: '🩺',
    title: '杏林春暖',
    desc: '藥劑醫館累計治癒 5 位生病居民',
    check: (s) => (s.almanac?.healingsCompleted ?? 0) >= 5,
  },
  {
    id: 'grand_arsenal',
    icon: '⚔️',
    title: '軍備初成',
    desc: '同時儲備刀劍、防禦用具與箭矢（各 ≥ 3）',
    check: (s) =>
      (s.resources.sword ?? 0) >= 3 &&
      (s.resources.armor ?? 0) >= 3 &&
      (s.resources.arrows ?? 0) >= 3,
  },
  {
    id: 'festival_patron',
    icon: '🎪',
    title: '萬民同慶',
    desc: '累計舉辦 3 場城鎮慶典或競技場比武大賽',
    check: (s) =>
      (s.almanac?.festivalsHosted ?? 0) + (s.almanac?.tournamentsHeld ?? 0) >= 3,
  },
  {
    id: 'shield_wall',
    icon: '🛡️',
    title: '銅牆鐵壁',
    desc: '累計建造至少 12 段城牆／城門並駐守 1 座以上箭塔哨所',
    check: (s) =>
      s.buildings.filter(
        (b) =>
          b.isConstructed &&
          (b.type === 'palisade' || b.type === 'stone_wall' || b.type === 'gatehouse')
      ).length >= 12 &&
      s.buildings.some(
        (b) => b.type === 'watchtower' && b.isConstructed && (b.assignedSoldierIds?.length ?? 0) > 0
      ),
  },
  {
    id: 'border_defender',
    icon: '⚔️',
    title: '邊境破敵',
    desc: '成功擊退 1 次山賊邊境襲擾',
    check: (s) => Math.max(s.almanac?.raidsDefended ?? 0, s.defense?.raidsDefended ?? 0) >= 1,
  },
  {
    id: 'garden_lord',
    icon: '⛲',
    title: '園林領主',
    desc: '同時擁有至少 8 座已竣工的裝飾造景建築',
    check: (s) =>
      s.buildings.filter((b) => b.isConstructed && BUILDINGS[b.type].isDecor).length >= 8,
  },
  {
    id: 'charter_patron',
    icon: '👑',
    title: '典章名城',
    desc: '累計頒布 4 項領主典章',
    check: (s) => (s.charters?.unlockedIds?.length ?? 0) >= 4,
  },
  {
    id: 'veteran_commander',
    icon: '🎖️',
    title: '百戰不殆',
    desc: '累計成功擊退 5 波山賊敵襲',
    check: (s) => Math.max(s.almanac?.raidsDefended ?? 0, s.defense?.raidsDefended ?? 0) >= 5,
  },
  {
    id: 'frontier_warden',
    icon: '🚩',
    title: '邊境守望',
    desc: '同時擁有已竣工的烽火台與邊境哨站',
    check: (s) =>
      s.buildings.some((b) => b.type === 'mountain_beacon' && b.isConstructed) &&
      s.buildings.some((b) => b.type === 'border_outpost' && b.isConstructed),
  },
  {
    id: 'river_baron',
    icon: '⚓',
    title: '河谷商王',
    desc: '同時擁有已竣工的河岸碼頭與水車灌溉站',
    check: (s) =>
      s.buildings.some((b) => b.type === 'river_dock' && b.isConstructed) &&
      s.buildings.some((b) => b.type === 'wind_pump' && b.isConstructed),
  },
];

export function getCurrentTownTitle(state: GameState): MilestoneDef {
  const unlocked = state.almanac?.unlockedMilestones ?? ['hamlet'];
  for (let i = TOWN_MILESTONES.length - 1; i >= 0; i--) {
    if (unlocked.includes(TOWN_MILESTONES[i].id)) return TOWN_MILESTONES[i];
  }
  return TOWN_MILESTONES[0];
}

export function appendChronicle(state: GameState, text: string): void {
  state.almanac ??= createDefaultAlmanacState(state.townies.length);
  state.almanac.eventsLog.unshift({
    day: state.day,
    year: state.year ?? 1,
    season: state.season ?? 'spring',
    text,
  });
  if (state.almanac.eventsLog.length > 45) {
    state.almanac.eventsLog.length = 45;
  }
}

export function triggerSeasonalEvent(
  state: GameState,
  bus: EventBus,
  season: SeasonType
): void {
  state.almanac ??= createDefaultAlmanacState(state.townies.length);
  if (season === 'spring') {
    // If there is spare housing capacity & good happiness, a settler arrives
    const getHouseCap = (b: { type: keyof typeof BUILDINGS; level?: number }) => {
      const baseCap = BUILDINGS[b.type].housingCapacity;
      return baseCap + Math.max(0, (b.level ?? 1) - 1) * Math.max(1, Math.ceil(baseCap * 0.5));
    };
    const totalCap = state.buildings
      .filter((b) => isHousingBuildingType(b.type) && b.isConstructed)
      .reduce((acc, b) => acc + getHouseCap(b), 0);
    const spareHouse = state.buildings.find((b) => {
      if (!isHousingBuildingType(b.type) || !b.isConstructed) return false;
      const cap = getHouseCap(b);
      const cur = state.townies.filter((t) => t.homeBuildingId === b.id).length;
      return cur < cap;
    });
    if (spareHouse && totalCap > state.townies.length && state.economy.happiness >= 65) {
      state.townies.push(spawnTownie(state, spareHouse, 'worker'));
      appendChronicle(state, '🌸 春日募工：一位慕名而來的工匠定居小鎮！');
      bus.emit('log:message', {
        message: '🌸 春日奇遇：一位外來工匠慕名定居，小鎮人口 +1！',
        category: 'info',
      });
    }
    state.almanac.activeEvent = {
      id: 'spring_bloom',
      title: '🌸 春耕豐饒',
      desc: '農田與藥草園受春雨滋潤，本季前半產速額外提升',
      daysLeft: 3,
    };
  } else if (season === 'summer') {
    state.almanac.activeEvent = {
      id: 'summer_fair',
      title: '☀️ 夏日市集節',
      desc: '未來 3 天市集與酒館商業收益提升 +35%',
      daysLeft: 3,
    };
    appendChronicle(state, '☀️ 夏日市集節開幕，市集與酒館客潮絡繹不絕！');
  } else if (season === 'autumn') {
    state.almanac.activeEvent = {
      id: 'harvest_caravan',
      title: '🍂 豐收大商隊',
      desc: '未來 3 天馬車驛站所有物資收購價額外 +20%',
      daysLeft: 3,
    };
    appendChronicle(state, '🍂 豐收商隊抵達邊境，收購價額外提高 20%！');
  } else {
    state.almanac.activeEvent = {
      id: 'winter_coldsnap',
      title: '❄️ 嚴冬寒潮',
      desc: '寒潮降臨：衣物保暖民心加成翻倍，請注意木炭儲備',
      daysLeft: 3,
    };
    appendChronicle(state, '❄️ 凜冬寒潮南下，居民更加仰賴木炭與成衣禦寒。');
  }
  state.almanac.pendingFestivalChoice = true;
  bus.emit('log:message', {
    message: '🎪 換季慶典籌備就緒！可前往「🏆 王國年鑑」從三項季節慶典敕令擇一頒行（持續 3 天）。',
    category: 'info',
  });
}

export function chooseSeasonalFestival(
  state: GameState,
  bus: EventBus,
  choiceId: FestivalChoiceId
): boolean {
  state.almanac ??= createDefaultAlmanacState(state.townies.length);
  if (!state.almanac.pendingFestivalChoice) return false;
  const spec = FESTIVAL_CHOICE_SPECS.find((s) => s.id === choiceId);
  if (!spec) return false;

  state.almanac.pendingFestivalChoice = false;
  state.almanac.activeFestivalChoice = {
    id: spec.id,
    title: `${spec.icon} ${spec.title}`,
    desc: spec.desc,
    daysLeft: spec.durationDays,
  };
  state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
  appendChronicle(state, `🎪 頒行本季慶典「${spec.icon} ${spec.title}」：${spec.shortTag}`);
  bus.emit('log:message', {
    message: `🎪 本季慶典「${spec.icon} ${spec.title}」已揭幕（${spec.shortTag}，持續 ${spec.durationDays} 天）！`,
    category: 'production',
  });
  bus.emit('sound:play', 'coin');
  bus.emit('hud:update');
  return true;
}

export function tickAlmanacDaily(state: GameState, bus: EventBus): void {
  state.almanac ??= createDefaultAlmanacState(state.townies.length);
  if (state.townies.length > state.almanac.peakPop) {
    state.almanac.peakPop = state.townies.length;
  }

  if (state.almanac.activeEvent) {
    state.almanac.activeEvent.daysLeft -= 1;
    if (state.almanac.activeEvent.daysLeft <= 0) {
      state.almanac.activeEvent = null;
    }
  }
  if (state.almanac.activeFestivalChoice) {
    state.almanac.activeFestivalChoice.daysLeft -= 1;
    if (state.almanac.activeFestivalChoice.daysLeft <= 0) {
      state.almanac.activeFestivalChoice = null;
    }
  }

  for (const m of TOWN_MILESTONES) {
    if (state.almanac.unlockedMilestones.includes(m.id)) continue;
    if (m.check(state)) {
      state.almanac.unlockedMilestones.push(m.id);
      if (m.rewardGold > 0) addGoldCapped(state, bus, m.rewardGold);
      if (m.rewardTools) state.resources.tools += m.rewardTools;
      appendChronicle(state, `🏆 城鎮晉升為「${m.title}」！獲得獎勵 💰${m.rewardGold}`);
      bus.emit('sound:play', 'coin');
      bus.emit('log:message', {
        message: `🏆 里程碑達成：王國晉升「${m.title}」！獎勵 💰${m.rewardGold}`,
        category: 'economy',
      });
    }
  }

  for (const ach of TOWN_ACHIEVEMENTS) {
    if (state.almanac.unlockedAchievements.includes(ach.id)) continue;
    if (ach.check(state)) {
      state.almanac.unlockedAchievements.push(ach.id);
      appendChronicle(state, `${ach.icon} 解鎖成就「${ach.title}」：${ach.desc}`);
      bus.emit('log:message', {
        message: `${ach.icon} 解鎖王國成就「${ach.title}」！`,
        category: 'info',
      });
    }
  }
}
