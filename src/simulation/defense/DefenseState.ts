import { EventBus } from '../../core/EventBus';
import {
  BuildingInstance,
  DefenseState,
  GameState,
  RaidDirection,
  ResourceType,
  SoldierClass,
  isWallBuildingType,
} from '../../core/types';
import { MILITARY_RATION_PRIORITY, SOLDIER_SPECS } from '../../data/buildings/military';
import { BUILDINGS } from '../ResourceDef';
import { createDefaultDefenseState } from '../GameState';
import {
  canAfford,
  completeBuildingRepair,
  getManualRepairCost,
  isWallNeedingRepair,
  spendCost,
} from '../BuildingSystem';
import { isNearDeposit } from '../../world/WorldMap';

export function isBeaconOnHighland(state: GameState, b: BuildingInstance): boolean {
  return isNearDeposit(state, b.x, b.y, b.width, b.height, 'stone', 3);
}

export function hasActiveBeacon(state: GameState): boolean {
  return state.buildings.some(
    (b) => b.type === 'mountain_beacon' && b.isConstructed && !b.isDamaged && !b.isOnFire
  );
}

export function getBeaconDeterrenceBonus(state: GameState): number {
  let total = 0;
  for (const b of state.buildings) {
    if (b.type !== 'mountain_beacon' || !b.isConstructed || b.isDamaged || b.isOnFire) continue;
    total += isBeaconOnHighland(state, b) ? 8 : 4;
  }
  return Math.min(16, total);
}

export function hashStringId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const SOLDIER_CLASSES: SoldierClass[] = ['archer', 'swordsman', 'heavy_guard'];

export const SOLDIER_NAMES = [
  '奧爾德里奇',
  '羅蘭',
  '加文',
  '貝里克',
  '雷納德',
  '塞德里克',
  '阿爾文',
  '戈德里克',
  '希爾達',
  '布萊恩',
  '特里斯坦',
  '瓦勒里',
];

export function ensureDefenseState(state: GameState, defaultPeace = false): DefenseState {
  if (!state.defense) {
    state.defense = createDefaultDefenseState(defaultPeace, defaultPeace ? 0 : 6);
  }
  if (!Array.isArray(state.defense.soldiers)) state.defense.soldiers = [];
  if (!Array.isArray(state.defense.raiders)) state.defense.raiders = [];
  if (!Array.isArray(state.defense.recentReports)) state.defense.recentReports = [];
  return state.defense;
}

export function getBarracksSoldierCapacity(b: BuildingInstance): number {
  const def = BUILDINGS[b.type];
  const base = def.garrisonCapacity ?? 6;
  return base + Math.max(0, (b.level ?? 1) - 1) * 4;
}

export function getWatchtowerGarrisonCapacity(b: BuildingInstance): number {
  const def = BUILDINGS[b.type];
  const base = def.garrisonCapacity ?? 2;
  return base + Math.max(0, (b.level ?? 1) - 1);
}

export function getWatchtowerRange(b: BuildingInstance): number {
  const def = BUILDINGS[b.type];
  const base = def.defenseRadius ?? 11;
  return base + Math.max(0, (b.level ?? 1) - 1) * 2;
}

export function setBarracksSoldierTarget(
  state: GameState,
  bus: EventBus,
  barracksId: string,
  cls: SoldierClass,
  target: number
): boolean {
  const b = state.buildings.find((x) => x.id === barracksId && x.type === 'barracks');
  if (!b) return false;
  if (!b.soldierTargets) {
    b.soldierTargets = { archer: 2, swordsman: 2, heavy_guard: 1 };
  }
  const cap = getBarracksSoldierCapacity(b);
  let otherSum = 0;
  for (const c of SOLDIER_CLASSES) {
    if (c !== cls) otherSum += b.soldierTargets[c] ?? 0;
  }
  const maxForThis = Math.max(0, cap - otherSum);
  b.soldierTargets[cls] = Math.max(0, Math.min(maxForThis, Math.round(target)));
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function setPeaceMode(state: GameState, bus: EventBus, peace: boolean): void {
  const def = ensureDefenseState(state, peace);
  def.peaceMode = peace;
  if (peace) {
    def.threatLevel = 0;
    def.raidWarningDays = 0;
    def.raidWarningDir = undefined;
    def.alarmActive = false;
    if (def.raidActive || def.raiders.length > 0) {
      def.raidCancelledByPeace = true;
    }
    for (const r of def.raiders) {
      r.retreating = true;
    }
    bus.emit('log:message', {
      message: '🕊️ 已開啟和平模式：山賊與外敵將不會襲擾本鎮。',
      category: 'info',
    });
  } else {
    def.graceDaysLeft = Math.max(def.graceDaysLeft ?? 0, 2);
    bus.emit('log:message', {
      message: '⚔️ 已開啟邊境敵襲模式：山賊會隨小鎮繁榮度伺機窺伺，請備妥城防與兵力！',
      category: 'alert',
    });
  }
  bus.emit('hud:update');
}

export function toggleDefenseAlarm(
  state: GameState,
  bus: EventBus,
  active?: boolean
): boolean {
  const def = ensureDefenseState(state);
  const next = active !== undefined ? active : !def.alarmActive;
  def.alarmActive = next;
  if (next) {
    bus.emit('log:message', {
      message: '🔔 城鎮警報已拉響！非戰鬥居民正就近前往建築避難，守軍進入戒備狀態。',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
  } else {
    bus.emit('log:message', {
      message: '🟢 城鎮警報解除，居民恢復正常生產與日常運作。',
      category: 'info',
    });
    bus.emit('sound:play', 'click');
  }
  bus.emit('hud:update');
  return next;
}

export function getRaidTributeCost(state: GameState): number {
  const def = ensureDefenseState(state, false);
  const base = Math.max(60, Math.round((state.resources.gold ?? 0) * 0.12 + (def.raidWaveCount ?? 0) * 25));
  const escalation = 1 + (def.tributeCount ?? 0) * 0.25;
  return Math.min(450, Math.round(base * escalation));
}

export function payRaidTribute(
  state: GameState,
  bus: EventBus
): { ok: boolean; cost: number; reason?: string } {
  const def = ensureDefenseState(state, false);
  const cost = getRaidTributeCost(state);
  if (def.peaceMode) return { ok: false, cost, reason: '和平模式無需納貢' };
  if (def.raidActive) return { ok: false, cost, reason: '敵軍已兵臨城下，無法買路退敵' };
  if (def.raidWarningDays <= 0) return { ok: false, cost, reason: '目前無敵襲預警' };
  if ((state.resources.gold ?? 0) < cost) {
    return { ok: false, cost, reason: `金幣不足（需 ${cost}💰）` };
  }

  state.resources.gold -= cost;
  def.raidWarningDays = 0;
  def.raidWarningDir = undefined;
  def.threatLevel = Math.min(def.threatLevel, 25);
  def.graceDaysLeft = Math.max(def.graceDaysLeft ?? 0, 3);
  def.tributeCount = (def.tributeCount ?? 0) + 1;

  const msg = `🤝 外交買路成功：支付 ${cost}💰 納貢休戰，山賊退兵並獲得 3 天停戰期（連續買路次數：${def.tributeCount}）。`;
  addReport(def, `第 ${state.day} 天：${msg}`);
  bus.emit('log:message', { message: msg, category: 'economy' });
  bus.emit('sound:play', 'coin');
  bus.emit('hud:update');
  return { ok: true, cost };
}

export function setDefenseRallyDir(
  state: GameState,
  bus: EventBus,
  dir: RaidDirection | null
): void {
  const def = ensureDefenseState(state);
  def.rallyDir = dir;
  // Clear patrol paths so roaming soldiers head toward the new rally point promptly
  for (const s of def.soldiers) {
    if (s.state === 'PATROL') s.path = [];
  }
  const dirLabel =
    dir === 'north'
      ? '北方邊境'
      : dir === 'south'
        ? '南方邊境'
        : dir === 'east'
          ? '東方邊境'
          : dir === 'west'
            ? '西方邊境'
            : '兵營周邊';
  bus.emit('log:message', {
    message: `🚩 已下達巡邏集結令：非哨塔守軍將移防至「${dirLabel}」。`,
    category: 'info',
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
}

export interface WallRepairEstimate {
  count: number;
  log: number;
  plank: number;
  stone: number;
  gold: number;
}

export function getWallRepairEstimate(state: GameState): WallRepairEstimate {
  const est: WallRepairEstimate = { count: 0, log: 0, plank: 0, stone: 0, gold: 0 };
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isOnFire || !isWallBuildingType(b.type)) continue;
    if (!b.isDamaged && !isWallNeedingRepair(b) && (b.condition ?? 100) >= 98) continue;
    const cost = getManualRepairCost(b, state);
    est.count += 1;
    est.log += cost.log ?? 0;
    est.plank += cost.plank ?? 0;
    est.stone += cost.stone ?? 0;
    est.gold += cost.gold ?? 0;
  }
  return est;
}

export function repairDamagedWallsBatch(
  state: GameState,
  bus: EventBus
): { repairedCount: number; remainingDamaged: number } {
  const targets = state.buildings
    .filter(
      (b) =>
        b.isConstructed &&
        !b.isOnFire &&
        isWallBuildingType(b.type) &&
        (b.isDamaged || isWallNeedingRepair(b) || (b.condition ?? 100) < 98)
    )
    .sort((a, b) => (a.wallHp ?? 0) - (b.wallHp ?? 0));

  let repairedCount = 0;
  for (const b of targets) {
    const cost = getManualRepairCost(b, state);
    if (!canAfford(state, cost)) break;
    spendCost(state, cost);
    completeBuildingRepair(bus, b);
    if (state.almanac) state.almanac.repairsCompleted += 1;
    repairedCount += 1;
  }

  const remainingDamaged = getWallRepairEstimate(state).count;
  if (repairedCount > 0) {
    bus.emit('log:message', {
      message: `🛠️ 已一鍵修繕 ${repairedCount} 段受損城牆／城門${remainingDamaged > 0 ? `（仍有 ${remainingDamaged} 段待備料）` : '！'}`,
      category: 'production',
    });
    bus.emit('sound:play', 'build');
  } else if (remainingDamaged > 0) {
    bus.emit('log:message', {
      message: '⚠️ 資源不足以修繕任何受損城牆段，請補充原木／石材／金幣。',
      category: 'alert',
    });
    bus.emit('sound:play', 'alert');
  }
  bus.emit('hud:update');
  return { repairedCount, remainingDamaged };
}

export function getDefenseSummary(state: GameState) {
  const def = ensureDefenseState(state, false);
  const soldierCounts: Record<SoldierClass, number> = {
    archer: 0,
    swordsman: 0,
    heavy_guard: 0,
  };
  let woundedCount = 0;
  let garrisonCount = 0;
  let totalDeterrence = 0;

  for (const s of def.soldiers) {
    soldierCounts[s.soldierClass] = (soldierCounts[s.soldierClass] ?? 0) + 1;
    if (s.state === 'WOUNDED' || s.state === 'HEALING') woundedCount += 1;
    if (s.state === 'GARRISON') garrisonCount += 1;
    totalDeterrence += SOLDIER_SPECS[s.soldierClass].threatDeterrence;
  }

  let wallCount = 0;
  let gateCount = 0;
  let barracksCount = 0;
  let watchtowerCount = 0;
  let mannedTowerCount = 0;
  let outpostCount = 0;
  let mannedOutpostCount = 0;
  let beaconCount = 0;
  let damagedWalls = 0;

  for (const b of state.buildings) {
    if (!b.isConstructed) continue;
    if (isWallBuildingType(b.type)) {
      wallCount += 1;
      if (BUILDINGS[b.type].isGate) gateCount += 1;
      if (b.isDamaged || isWallNeedingRepair(b) || (b.condition ?? 100) < 98) damagedWalls += 1;
    } else if (b.type === 'barracks') {
      barracksCount += 1;
    } else if (b.type === 'watchtower') {
      watchtowerCount += 1;
      if ((b.assignedSoldierIds?.length ?? 0) > 0) mannedTowerCount += 1;
    } else if (b.type === 'border_outpost') {
      outpostCount += 1;
      if ((b.assignedSoldierIds?.length ?? 0) > 0) mannedOutpostCount += 1;
    } else if (b.type === 'mountain_beacon' && !b.isDamaged && !b.isOnFire) {
      beaconCount += 1;
    }
  }

  const securityMoraleBonus = Math.min(
    6,
    Math.floor(
      def.soldiers.length * 0.65 +
        (mannedTowerCount + mannedOutpostCount) * 0.8 +
        Math.min(2, wallCount * 0.1)
    )
  );

  return {
    peaceMode: def.peaceMode,
    alarmActive: def.alarmActive,
    threatLevel: Math.round(def.threatLevel),
    graceDaysLeft: def.graceDaysLeft,
    raidWarningDays: def.raidWarningDays,
    raidWarningDir: def.raidWarningDir,
    rallyDir: def.rallyDir ?? null,
    raidActive: def.raidActive,
    raiderCount: def.raiders.length,
    raidsDefended: def.raidsDefended,
    raidsLost: def.raidsLost,
    totalSoldiers: def.soldiers.length,
    soldierCounts,
    garrisonCount,
    patrolCount: def.soldiers.length - garrisonCount - woundedCount,
    woundedCount,
    wallCount,
    gateCount,
    damagedWalls,
    barracksCount,
    watchtowerCount,
    mannedTowerCount,
    outpostCount,
    mannedOutpostCount,
    beaconCount,
    totalDeterrence,
    securityMoraleBonus,
  };
}

export function getAvailableItem(
  state: GameState,
  b: BuildingInstance,
  res: ResourceType
): number {
  return (b.inputBuffer[res] ?? 0) + (state.resources[res] ?? 0);
}

export function consumeSupplyItem(
  state: GameState,
  b: BuildingInstance,
  res: ResourceType,
  amount: number
): boolean {
  if (amount <= 0) return true;
  const buf = b.inputBuffer[res] ?? 0;
  const glob = state.resources[res] ?? 0;
  if (buf + glob < amount) return false;
  const fromBuf = Math.min(buf, amount);
  if (fromBuf > 0) {
    b.inputBuffer[res] = buf - fromBuf;
    if ((b.inputBuffer[res] ?? 0) <= 0) delete b.inputBuffer[res];
  }
  const fromGlob = amount - fromBuf;
  if (fromGlob > 0) {
    state.resources[res] = glob - fromGlob;
  }
  return true;
}

export function pickAvailableRation(
  state: GameState,
  b: BuildingInstance,
  needed: number
): ResourceType | null {
  for (const r of MILITARY_RATION_PRIORITY) {
    if (getAvailableItem(state, b, r) >= needed) return r;
  }
  return null;
}

export function addReport(def: DefenseState, text: string): void {
  def.recentReports.unshift(text);
  if (def.recentReports.length > 8) def.recentReports.length = 8;
}
