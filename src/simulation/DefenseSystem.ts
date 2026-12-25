import { EventBus } from '../core/EventBus';
import {
  BuildingInstance,
  DefenseState,
  GameState,
  GridPoint,
  RaidDirection,
  RaiderClass,
  RaiderUnit,
  ResourceType,
  SoldierClass,
  SoldierUnit,
  isWallBuildingType,
} from '../core/types';
import { MILITARY_RATION_PRIORITY, SOLDIER_SPECS } from '../data/buildings/military';
import { BUILDINGS, RESOURCES } from './ResourceDef';
import { findPathToAny } from '../world/Pathfinder';
import {
  getBuildingAccessTiles,
  getTile,
  isTileWalkable,
  isTileWalkableForRaider,
} from '../world/WorldMap';
import { allocateId, createDefaultDefenseState } from './GameState';
import { getDecreeDefenseMult, shouldSkipSoldierRationToday } from './CharterSystem';
import {
  addGoldCapped,
  canAfford,
  completeBuildingRepair,
  getManualRepairCost,
  isWallNeedingRepair,
  spendCost,
} from './BuildingSystem';
import { SimIndex, buildSimIndex, lookupBuilding, lookupTownie } from './SimIndex';
import { isWorkerActiveOnDuty } from './townie/TownieShiftsAndDefense';

function hashStringId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SOLDIER_CLASSES: SoldierClass[] = ['archer', 'swordsman', 'heavy_guard'];

const SOLDIER_NAMES = [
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

export function setWatchtowerGarrisonMode(
  state: GameState,
  bus: EventBus,
  towerId: string,
  mode: 'archer_first' | 'balanced' | 'paused'
): boolean {
  const tower = state.buildings.find((b) => b.id === towerId && b.type === 'watchtower');
  if (!tower) return false;
  tower.garrisonMode = mode;
  rebalanceSoldierGarrisons(state);
  const label =
    mode === 'archer_first' ? '弓手優先' : mode === 'balanced' ? '均衡駐防' : '暫停駐防';
  bus.emit('log:message', {
    message: `🗼 箭塔駐防模式已切換為「${label}」。`,
    category: 'info',
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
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
    }
  }

  const securityMoraleBonus = Math.min(
    6,
    Math.floor(def.soldiers.length * 0.65 + mannedTowerCount * 0.8 + Math.min(2, wallCount * 0.1))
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
    totalDeterrence,
    securityMoraleBonus,
  };
}

function getAvailableItem(
  state: GameState,
  b: BuildingInstance,
  res: ResourceType
): number {
  return (b.inputBuffer[res] ?? 0) + (state.resources[res] ?? 0);
}

function consumeSupplyItem(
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

function pickAvailableRation(
  state: GameState,
  b: BuildingInstance,
  needed: number
): ResourceType | null {
  for (const r of MILITARY_RATION_PRIORITY) {
    if (getAvailableItem(state, b, r) >= needed) return r;
  }
  return null;
}

function addReport(def: DefenseState, text: string): void {
  def.recentReports.unshift(text);
  if (def.recentReports.length > 8) def.recentReports.length = 8;
}

function tickBarracksTraining(
  state: GameState,
  bus: EventBus,
  dt: number,
  index: SimIndex
): void {
  const def = ensureDefenseState(state, false);
  const barracksList = state.buildings.filter(
    (b) => b.type === 'barracks' && b.isConstructed && !b.isDamaged && !b.isOnFire && !b.isUpgrading
  );

  for (const b of barracksList) {
    const ownedSoldiers = def.soldiers.filter((s) => s.barracksId === b.id);
    b.assignedSoldierIds = ownedSoldiers.map((s) => s.id);
    if ((b.targetWorkers ?? 2) <= 0) {
      b.isWorking = false;
      b.statusText = '已停工（未指派教官）';
      continue;
    }
    if (b.assignedWorkerIds.length === 0) {
      b.isWorking = false;
      b.statusText = '⚔️ 等待教官駐守兵營';
      continue;
    }

    const targets = b.soldierTargets ?? { archer: 2, swordsman: 2, heavy_guard: 1 };
    const cap = getBarracksSoldierCapacity(b);
    if (ownedSoldiers.length >= cap) {
      b.isWorking = false;
      b.trainingProgress = 0;
      b.statusText = `🛡️ 編制已滿（${ownedSoldiers.length}/${cap} 兵）`;
      continue;
    }

    const counts: Record<SoldierClass, number> = { archer: 0, swordsman: 0, heavy_guard: 0 };
    for (const s of ownedSoldiers) counts[s.soldierClass] += 1;

    let cls = b.trainingQueueClass;
    if (!cls || counts[cls] >= (targets[cls] ?? 0)) {
      cls = SOLDIER_CLASSES.find((c) => counts[c] < (targets[c] ?? 0));
      b.trainingQueueClass = cls;
    }

    if (!cls) {
      b.isWorking = false;
      b.trainingProgress = 0;
      b.statusText = `🛡️ 巡邏戒備中（${ownedSoldiers.length}/${cap} 兵）`;
      continue;
    }

    const spec = SOLDIER_SPECS[cls];
    let prog = b.trainingProgress ?? 0;

    if (prog <= 0) {
      // Pay upfront training cost: gold + ration + gear
      if ((state.resources.gold ?? 0) < spec.trainGold) {
        b.isWorking = false;
        b.statusText = `缺募兵金幣（需 ${spec.trainGold}）`;
        continue;
      }
      const ration = pickAvailableRation(state, b, spec.trainFood);
      if (!ration) {
        b.isWorking = false;
        b.statusText = `等待糧食補給（需 ${spec.trainFood} 軍糧）`;
        continue;
      }
      let missingGear: string | null = null;
      for (const [resKey, amt] of Object.entries(spec.gearCost)) {
        const res = resKey as ResourceType;
        if (amt && getAvailableItem(state, b, res) < amt) {
          missingGear = `${RESOURCES[res]?.name ?? res}×${amt}`;
          break;
        }
      }
      if (missingGear) {
        b.isWorking = false;
        b.statusText = `缺武備：${missingGear}`;
        continue;
      }

      // Deduct all training inputs
      state.resources.gold -= spec.trainGold;
      consumeSupplyItem(state, b, ration, spec.trainFood);
      for (const [resKey, amt] of Object.entries(spec.gearCost)) {
        if (amt) consumeSupplyItem(state, b, resKey as ResourceType, amt);
      }
      prog = 0.001;
      b.trainingProgress = prog;
    }

    const activeInstructors = b.assignedWorkerIds.filter((wid) => {
      const t = lookupTownie(state, wid, index);
      return t ? isWorkerActiveOnDuty(t) : false;
    }).length;
    const speedMult = activeInstructors >= 2 ? 1.15 : activeInstructors === 1 ? 0.9 : 0.4;

    b.isWorking = true;
    prog += (dt / spec.trainTimeSec) * speedMult;
    b.trainingProgress = Math.min(1, prog);
    b.statusText = `⚔️ 訓練 ${spec.icon}${spec.name}（${Math.round(b.trainingProgress * 100)}%）`;

    if (b.trainingProgress >= 1) {
      b.trainingProgress = 0;
      const access = getBuildingAccessTiles(state, b);
      const spawnPt = access[0] ?? { x: b.x + Math.floor(b.width / 2), y: b.y + b.height };
      const unitId = allocateId(state, 'soldier');
      const idx = state.nextEntityId;
      const soldier: SoldierUnit = {
        id: unitId,
        name: SOLDIER_NAMES[idx % SOLDIER_NAMES.length],
        soldierClass: cls,
        barracksId: b.id,
        stationBuildingId: null,
        x: spawnPt.x,
        y: spawnPt.y,
        prevX: spawnPt.x,
        prevY: spawnPt.y,
        path: [],
        facing: 1,
        walkPhase: 0,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        state: 'PATROL',
        attackCooldown: 0,
        gearDurability: 100,
        patrolAngle: (idx % 8) * (Math.PI / 4),
      };
      def.soldiers.push(soldier);
      b.assignedSoldierIds.push(soldier.id);
      b.statusText = `✅ 完成訓練 ${spec.icon}${spec.name}`;
      bus.emit('floating:spawn', {
        gx: b.x + b.width * 0.5,
        gy: b.y + b.height * 0.5,
        text: `${spec.icon} ${spec.name} 成軍`,
        color: '#93c5fd',
      });
      bus.emit('sound:play', 'build');
      bus.emit('hud:update');
    }
  }
}

export function reassignOrphanedSoldiers(state: GameState): void {
  const def = ensureDefenseState(state, false);
  const validBarracks = state.buildings.filter((b) => b.type === 'barracks' && b.isConstructed);
  const validBarracksIds = new Set(validBarracks.map((b) => b.id));

  for (const s of def.soldiers) {
    if (s.barracksId && validBarracksIds.has(s.barracksId)) continue;
    if (validBarracks.length === 0) {
      s.barracksId = '';
      continue;
    }
    // Prefer a barracks with spare capacity
    let chosen = validBarracks[0];
    let bestRoom = -Infinity;
    for (const bk of validBarracks) {
      const assigned = def.soldiers.filter((x) => x.barracksId === bk.id).length;
      const room = getBarracksSoldierCapacity(bk) - assigned;
      if (room > bestRoom) {
        bestRoom = room;
        chosen = bk;
      }
    }
    s.barracksId = chosen.id;
  }
}

export function rebalanceSoldierGarrisons(state: GameState): void {
  const def = ensureDefenseState(state, false);
  reassignOrphanedSoldiers(state);

  const buildingMap = new Map(state.buildings.map((b) => [b.id, b]));

  // Release invalid, damaged, burning, or paused watchtower assignments (including wounded soldiers)
  for (const s of def.soldiers) {
    if (!s.stationBuildingId) continue;
    const tower = buildingMap.get(s.stationBuildingId);
    if (
      !tower ||
      tower.type !== 'watchtower' ||
      !tower.isConstructed ||
      tower.isDamaged ||
      tower.isOnFire ||
      tower.garrisonMode === 'paused'
    ) {
      s.stationBuildingId = null;
      if (s.state === 'GARRISON') s.state = 'PATROL';
    }
  }

  const allTowers = state.buildings.filter((b) => b.type === 'watchtower' && b.isConstructed);
  for (const tower of allTowers) {
    if (tower.isDamaged || tower.isOnFire) {
      tower.assignedSoldierIds = [];
      continue;
    }
    if (tower.garrisonMode === 'paused') {
      tower.assignedSoldierIds = [];
      tower.statusText = '⏸ 已暫停駐防進駐';
      continue;
    }

    const cap = getWatchtowerGarrisonCapacity(tower);
    const cur = def.soldiers.filter(
      (s) => s.stationBuildingId === tower.id && s.state !== 'WOUNDED' && s.state !== 'HEALING'
    );
    tower.assignedSoldierIds = cur.map((s) => s.id);
    if (cur.length >= cap) {
      tower.statusText = `🗼 滿編守備（${cur.length}/${cap} 兵）`;
      continue;
    }

    const mode = tower.garrisonMode ?? 'archer_first';
    const freePool = def.soldiers
      .filter((s) => !s.stationBuildingId && s.state === 'PATROL')
      .sort((a, b) => {
        if (mode === 'balanced') {
          return a.id.localeCompare(b.id);
        }
        const pa = a.soldierClass === 'archer' ? 0 : a.soldierClass === 'swordsman' ? 1 : 2;
        const pb = b.soldierClass === 'archer' ? 0 : b.soldierClass === 'swordsman' ? 1 : 2;
        return pa - pb;
      });

    while (tower.assignedSoldierIds.length < cap && freePool.length > 0) {
      const chosen = freePool.shift()!;
      chosen.stationBuildingId = tower.id;
      chosen.state = 'GARRISON';
      chosen.path = [];
      tower.assignedSoldierIds.push(chosen.id);
    }

    tower.statusText =
      tower.assignedSoldierIds.length > 0
        ? `🗼 哨塔駐軍（${tower.assignedSoldierIds.length}/${cap} 兵）`
        : '🗼 待兵營調派完訓士兵';
  }
}

function stepEntityAlongPath(
  ent: { x: number; y: number; prevX: number; prevY: number; path: GridPoint[]; facing: number; walkPhase: number },
  speed: number,
  dt: number
): boolean {
  if (ent.path.length === 0) return true;
  const next = ent.path[0];
  const dx = next.x - ent.x;
  const dy = next.y - ent.y;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (Math.abs(dx) > 0.01) ent.facing = dx - dy >= 0 ? 1 : -1;
  ent.walkPhase += dt * speed * 4;
  if (dist <= step + 0.03) {
    ent.x = next.x;
    ent.y = next.y;
    ent.path.shift();
  } else {
    ent.x += (dx / dist) * step;
    ent.y += (dy / dist) * step;
  }
  return ent.path.length === 0;
}

function getPreferredArmorSupplyBuilding(
  state: GameState,
  s: SoldierUnit,
  index?: SimIndex
): BuildingInstance | undefined {
  if (s.stationBuildingId) {
    const tower = lookupBuilding(state, s.stationBuildingId, index);
    if (tower) return tower;
  }
  return lookupBuilding(state, s.barracksId, index) ?? state.buildings[0];
}

function fireShot(
  state: GameState,
  bus: EventBus,
  s: SoldierUnit,
  target: RaiderUnit,
  damage: number,
  color: string,
  index?: SimIndex
): void {
  const fromGx = s.x + 0.5;
  const fromGy = s.y + 0.5;
  const toGx = target.x + 0.5;
  const toGy = target.y + 0.5;

  // Archer arrow consumption check
  let finalDmg = damage;
  if (s.soldierClass === 'archer') {
    const supplyB = getPreferredArmorSupplyBuilding(state, s, index);
    let hasArrow = false;
    if (supplyB) {
      hasArrow = consumeSupplyItem(state, supplyB, 'arrows', 1);
    } else if ((state.resources.arrows ?? 0) > 0) {
      state.resources.arrows -= 1;
      hasArrow = true;
    }
    if (!hasArrow) {
      finalDmg = Math.max(6, Math.round(damage * 0.55));
    }
  } else {
    // Melee gear wear: heavy_guard consumes armor first, falling back to sword; swordsman consumes sword
    s.gearDurability = Math.max(0, (s.gearDurability ?? 100) - 4);
    if (s.gearDurability <= 20) {
      const supplyB = getPreferredArmorSupplyBuilding(state, s, index);
      if (supplyB) {
        const replaced =
          s.soldierClass === 'heavy_guard'
            ? consumeSupplyItem(state, supplyB, 'armor', 1) ||
              consumeSupplyItem(state, supplyB, 'sword', 1)
            : consumeSupplyItem(state, supplyB, 'sword', 1);
        if (replaced) s.gearDurability = 100;
      }
    }
  }

  target.hp -= Math.round(finalDmg * getDecreeDefenseMult(state));
  bus.emit('projectile:spawn', { fromGx, fromGy, toGx, toGy, color });
}

function findNearestInfirmary(state: GameState, sx: number, sy: number): BuildingInstance | undefined {
  let best: BuildingInstance | undefined;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (b.type !== 'infirmary' || !b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const d = Math.hypot(b.x + b.width * 0.5 - sx, b.y + b.height * 0.5 - sy);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

function getRallyAnchor(state: GameState, dir: RaidDirection): GridPoint {
  const mid = Math.floor(state.mapSize * 0.5);
  const margin = Math.max(6, Math.floor(state.mapSize * 0.22));
  const max = state.mapSize - 1 - margin;
  if (dir === 'north') return { x: mid, y: margin };
  if (dir === 'south') return { x: mid, y: max };
  if (dir === 'west') return { x: margin, y: mid };
  return { x: max, y: mid };
}

function tickSoldiers(state: GameState, bus: EventBus, dt: number, index: SimIndex): void {
  const def = ensureDefenseState(state, false);

  for (const s of def.soldiers) {
    s.prevX = s.x;
    s.prevY = s.y;
    s.attackCooldown = Math.max(0, s.attackCooldown - dt);
    const spec = SOLDIER_SPECS[s.soldierClass];

    if (s.state === 'WOUNDED' || s.state === 'HEALING') {
      const infirmary = findNearestInfirmary(state, s.x, s.y);
      const destBuilding =
        infirmary ?? (s.barracksId ? lookupBuilding(state, s.barracksId, index) : undefined);
      if (!destBuilding) {
        s.hp = Math.min(s.maxHp, s.hp + 5 * dt);
        if (s.hp >= s.maxHp * 0.9) s.state = s.stationBuildingId ? 'GARRISON' : 'PATROL';
        continue;
      }
      const center = {
        x: destBuilding.x + destBuilding.width * 0.5 - 0.5,
        y: destBuilding.y + destBuilding.height * 0.5 - 0.5,
      };
      const healReach = Math.max(destBuilding.width, destBuilding.height) * 0.75 + 1.5;
      if (Math.hypot(s.x - center.x, s.y - center.y) > healReach) {
        if (s.path.length === 0) {
          const acc = getBuildingAccessTiles(state, destBuilding);
          if (acc.length > 0) {
            s.path = findPathToAny(state, { x: Math.round(s.x), y: Math.round(s.y) }, acc.slice(0, 3)) ?? [];
          }
        }
        stepEntityAlongPath(s, spec.moveSpeed * 0.85, dt);
      } else {
        s.state = 'HEALING';
        const healRate = infirmary ? (infirmary.assignedWorkerIds.length > 0 ? 15 : 9) : 3.2;
        s.hp = Math.min(s.maxHp, s.hp + healRate * dt);
        if (s.hp >= s.maxHp * 0.92) {
          s.hp = s.maxHp;
          s.state = s.stationBuildingId ? 'GARRISON' : 'PATROL';
        }
      }
      continue;
    }

    // Stationed on watchtower
    if (s.state === 'GARRISON' && s.stationBuildingId) {
      const tower = lookupBuilding(state, s.stationBuildingId, index);
      if (!tower || !tower.isConstructed || tower.isDamaged || tower.isOnFire || tower.garrisonMode === 'paused') {
        s.stationBuildingId = null;
        s.state = 'PATROL';
        continue;
      }
      const postX = tower.x + tower.width * 0.5 - 0.5;
      const postY = tower.y + tower.height * 0.5 - 0.5;
      const distTower = Math.hypot(s.x - postX, s.y - postY);
      if (distTower > 1.2) {
        if (s.path.length === 0) {
          const acc = getBuildingAccessTiles(state, tower);
          s.path = findPathToAny(state, { x: Math.round(s.x), y: Math.round(s.y) }, acc.length ? acc.slice(0, 3) : [{ x: Math.round(postX), y: Math.round(postY) }]) ?? [];
        }
        stepEntityAlongPath(s, spec.moveSpeed, dt);
      } else {
        s.x = postX;
        s.y = postY;
      }

      if (def.raiders.length > 0 && s.attackCooldown <= 0) {
        const towerRange = getWatchtowerRange(tower);
        let best: RaiderUnit | null = null;
        let bestDist = Infinity;
        for (const r of def.raiders) {
          if (r.hp <= 0) continue;
          const d = Math.hypot(r.x - s.x, r.y - s.y);
          if (d <= towerRange && d < bestDist) {
            bestDist = d;
            best = r;
          }
        }
        if (best) {
          fireShot(state, bus, s, best, Math.round(spec.attackDamage * 1.2), '#fde047', index);
          s.attackCooldown = spec.attackCooldownSec * 0.9;
        }
      }
      continue;
    }

    // Patrol / Intercept Raiders
    let targetRaider: RaiderUnit | null = null;
    let nearestDist = Infinity;
    for (const r of def.raiders) {
      if (r.hp <= 0) continue;
      const d = Math.hypot(r.x - s.x, r.y - s.y);
      if (d < nearestDist) {
        nearestDist = d;
        targetRaider = r;
      }
    }

    if (targetRaider) {
      s.state = 'INTERCEPT';
      if (nearestDist <= spec.attackRange) {
        s.path = [];
        if (s.attackCooldown <= 0) {
          fireShot(
            state,
            bus,
            s,
            targetRaider,
            spec.attackDamage,
            s.soldierClass === 'archer' ? '#fbbf24' : '#f8fafc',
            index
          );
          s.attackCooldown = spec.attackCooldownSec;
        }
      } else {
        if (s.path.length === 0 || state.tick % 10 === 0) {
          s.path = findPathToAny(
            state,
            { x: Math.round(s.x), y: Math.round(s.y) },
            [{ x: Math.round(targetRaider.x), y: Math.round(targetRaider.y) }],
            undefined,
            isTileWalkable
          ) ?? [];
        }
        stepEntityAlongPath(s, spec.moveSpeed * 1.1, dt);
      }
      continue;
    }

    // Ambient patrol around rally border anchor or barracks
    s.state = 'PATROL';
    if (s.path.length === 0 && state.tick % 45 === 0) {
      const barracks = s.barracksId ? lookupBuilding(state, s.barracksId, index) : undefined;
      const anchor = def.rallyDir
        ? getRallyAnchor(state, def.rallyDir)
        : barracks
          ? { x: barracks.x + barracks.width * 0.5, y: barracks.y + barracks.height * 0.5 }
          : state.buildings[0]
            ? { x: state.buildings[0].x + state.buildings[0].width * 0.5, y: state.buildings[0].y + state.buildings[0].height * 0.5 }
            : null;
      if (anchor) {
        s.patrolAngle = ((s.patrolAngle ?? 0) + 1.1) % (Math.PI * 2);
        const radius = def.rallyDir ? 2.5 + (hashStringId(s.id) % 3) : 3.5 + (hashStringId(s.id) % 3);
        const tx = Math.max(1, Math.min(state.mapSize - 2, Math.round(anchor.x + Math.cos(s.patrolAngle) * radius)));
        const ty = Math.max(1, Math.min(state.mapSize - 2, Math.round(anchor.y + Math.sin(s.patrolAngle) * radius)));
        if (isTileWalkable(state, tx, ty)) {
          s.path = findPathToAny(state, { x: Math.round(s.x), y: Math.round(s.y) }, [{ x: tx, y: ty }]) ?? [];
        }
      }
    }
    stepEntityAlongPath(s, spec.moveSpeed * 0.72, dt);
  }
}

export function getEdgeExitPoint(state: GameState, x: number, y: number): GridPoint {
  const max = state.mapSize - 1;
  const cx0 = Math.max(0, Math.min(max, Math.round(x)));
  const cy0 = Math.max(0, Math.min(max, Math.round(y)));
  const candidates: Array<[number, GridPoint, 'north' | 'south' | 'west' | 'east']> = [
    [y, { x: cx0, y: 0 }, 'north'],
    [max - y, { x: cx0, y: max }, 'south'],
    [x, { x: 0, y: cy0 }, 'west'],
    [max - x, { x: max, y: cy0 }, 'east'],
  ];
  candidates.sort((a, b) => a[0] - b[0]);

  for (const [, pt, edge] of candidates) {
    if (isTileWalkableForRaider(state, pt.x, pt.y)) return pt;
    const horiz = edge === 'north' || edge === 'south';
    for (let rad = 1; rad <= Math.min(20, max); rad++) {
      for (const sign of [1, -1]) {
        const tx = horiz ? Math.max(0, Math.min(max, pt.x + sign * rad)) : pt.x;
        const ty = horiz ? pt.y : Math.max(0, Math.min(max, pt.y + sign * rad));
        if (isTileWalkableForRaider(state, tx, ty)) return { x: tx, y: ty };
      }
    }
  }
  return candidates[0][1];
}

function findNearestPlunderTarget(state: GameState, rx: number, ry: number): BuildingInstance | null {
  let best: BuildingInstance | null = null;
  let bestScore = Infinity;
  for (const b of state.buildings) {
    if (
      !b.isConstructed ||
      isWallBuildingType(b.type) ||
      b.type === 'road' ||
      b.type === 'cobble_road' ||
      BUILDINGS[b.type].isDecor
    ) {
      continue;
    }
    const prioMult =
      b.type === 'warehouse' || b.type === 'granary' || b.type === 'treasury_vault' || b.type === 'market'
        ? 0.7
        : b.type === 'town_hall'
          ? 0.85
          : 1.0;
    const d = Math.hypot(b.x + b.width * 0.5 - rx, b.y + b.height * 0.5 - ry) * prioMult;
    if (d < bestScore) {
      bestScore = d;
      best = b;
    }
  }
  return best;
}

function findBlockingWallNear(
  state: GameState,
  rx: number,
  ry: number
): { wall: BuildingInstance; path: GridPoint[] } | null {
  const walls = state.buildings
    .filter((b) => isWallBuildingType(b.type))
    .map((b) => ({ b, d: Math.hypot(b.x + 0.5 - rx, b.y + 0.5 - ry) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 6);

  const start = { x: Math.round(rx), y: Math.round(ry) };
  for (const { b } of walls) {
    const adj = [
      { x: b.x + 1, y: b.y },
      { x: b.x - 1, y: b.y },
      { x: b.x, y: b.y + 1 },
      { x: b.x, y: b.y - 1 },
    ].filter((pt) => isTileWalkableForRaider(state, pt.x, pt.y));
    if (adj.length === 0) continue;
    if (adj.some((pt) => Math.hypot(pt.x - rx, pt.y - ry) <= 1.2)) {
      return { wall: b, path: [] };
    }
    const p = findPathToAny(state, start, adj, undefined, isTileWalkableForRaider);
    if (p && p.length > 0) {
      return { wall: b, path: p };
    }
  }
  return null;
}

function plunderBuilding(state: GameState, bus: EventBus, b: BuildingInstance, r: RaiderUnit): void {
  const def = BUILDINGS[b.type];
  const goldSteal = Math.min(Math.max(4, Math.floor((state.resources.gold ?? 0) * 0.04)), 25);
  if (goldSteal > 0 && (state.resources.gold ?? 0) >= goldSteal) {
    state.resources.gold -= goldSteal;
    r.lootCarriedGold += goldSteal;
  }
  // Steal up to 4 units of food or goods and track exact resources stolen for recovery on defeat
  const targets: ResourceType[] = ['bread', 'ale', 'cheese', 'sausage', 'iron_goods', 'pottery', 'tools'];
  let goodsStolen = 0;
  r.lootGoodsMap ??= {};
  for (const res of targets) {
    const avail = state.resources[res] ?? 0;
    if (avail > 0) {
      const take = Math.min(avail, 4 - goodsStolen);
      state.resources[res] = avail - take;
      r.lootGoodsMap[res] = (r.lootGoodsMap[res] ?? 0) + take;
      goodsStolen += take;
      if (goodsStolen >= 4) break;
    }
  }
  r.lootCarriedGoods += goodsStolen;
  const defState = ensureDefenseState(state, false);
  defState.raidPlunderCount = (defState.raidPlunderCount ?? 0) + 1;
  b.condition = Math.max(15, (b.condition ?? 100) - 24);
  if (b.condition <= 40) b.isDamaged = true;

  r.retreating = true;
  r.path = [];
  bus.emit('floating:spawn', {
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
    text: `🏴 掠奪 -${goldSteal}💰`,
    color: '#fca5a5',
  });
  bus.emit('log:message', {
    message: `🏴 山賊襲擾「${def.name}」掠奪 ${goldSteal} 金幣與 ${goodsStolen} 物資，建築耐久受損！`,
    category: 'alert',
    gx: b.x + b.width * 0.5,
    gy: b.y + b.height * 0.5,
  });
}

function tickRaiders(state: GameState, bus: EventBus, dt: number, index: SimIndex): void {
  const def = ensureDefenseState(state, false);
  if (def.raiders.length === 0) {
    if (def.raidActive) {
      finishRaid(state, bus);
    }
    return;
  }

  for (let i = def.raiders.length - 1; i >= 0; i--) {
    const r = def.raiders[i];
    if (r.hp <= 0) {
      // Recover 60% of any stolen gold and goods back into town treasury/storage on defeat
      if (r.lootCarriedGold > 0) {
        addGoldCapped(state, bus, Math.ceil(r.lootCarriedGold * 0.6));
      }
      if (r.lootGoodsMap) {
        for (const [resKey, amt] of Object.entries(r.lootGoodsMap)) {
          if (amt && amt > 0) {
            const res = resKey as ResourceType;
            state.resources[res] = (state.resources[res] ?? 0) + Math.ceil(amt * 0.6);
          }
        }
      }
      bus.emit('floating:spawn', {
        gx: r.x + 0.5,
        gy: r.y + 0.5,
        text: '⚔️ 擊退山賊',
        color: '#86efac',
      });
      def.raiders.splice(i, 1);
      continue;
    }

    r.prevX = r.x;
    r.prevY = r.y;
    r.attackCooldown = Math.max(0, r.attackCooldown - dt);

    if (r.retreating) {
      const exitPt = getEdgeExitPoint(state, r.x, r.y);
      if (Math.hypot(r.x - exitPt.x, r.y - exitPt.y) <= 1.2) {
        if (r.lootCarriedGold > 0 || r.lootCarriedGoods > 0) {
          def.raidEscapedWithLootCount = (def.raidEscapedWithLootCount ?? 0) + 1;
        }
        def.raiders.splice(i, 1);
        continue;
      }
      if (r.path.length === 0) {
        const p = findPathToAny(
          state,
          { x: Math.round(r.x), y: Math.round(r.y) },
          [exitPt],
          undefined,
          isTileWalkableForRaider
        );
        if (p && p.length > 0) {
          r.path = p;
        } else {
          // Sealed in by walls: siege a reachable blocking wall instead of teleporting across water/walls
          const siege = findBlockingWallNear(state, r.x, r.y);
          if (siege) {
            r.retreating = false;
            r.targetBuildingId = siege.wall.id;
            r.path = siege.path;
            continue;
          }
          // Last-resort valid adjacent step toward the border (never jumps over water/walls)
          const dirs = [
            { x: Math.round(r.x) + Math.sign(exitPt.x - r.x), y: Math.round(r.y) },
            { x: Math.round(r.x), y: Math.round(r.y) + Math.sign(exitPt.y - r.y) },
          ];
          const step = dirs.find(
            (pt) =>
              (pt.x !== Math.round(r.x) || pt.y !== Math.round(r.y)) &&
              isTileWalkableForRaider(state, pt.x, pt.y)
          );
          if (step) r.path = [step];
          else continue;
        }
      }
      stepEntityAlongPath(r, r.speed * 1.15, dt);
      continue;
    }

    // Engage nearby soldiers first (non-lethal: soldier drops to WOUNDED at >= 1 HP)
    let nearestSoldier: SoldierUnit | null = null;
    let sDist = Infinity;
    for (const s of def.soldiers) {
      if (s.state === 'WOUNDED' || s.state === 'HEALING' || s.state === 'GARRISON') continue;
      const d = Math.hypot(s.x - r.x, s.y - r.y);
      if (d <= 2.4 && d < sDist) {
        sDist = d;
        nearestSoldier = s;
      }
    }
    if (nearestSoldier && sDist <= 1.55) {
      if (r.attackCooldown <= 0) {
        nearestSoldier.hp = Math.max(1, nearestSoldier.hp - r.damage);
        r.attackCooldown = 1.2;
        if (nearestSoldier.hp <= Math.max(12, nearestSoldier.maxHp * 0.18)) {
          nearestSoldier.state = 'WOUNDED';
          nearestSoldier.path = [];
          bus.emit('floating:spawn', {
            gx: nearestSoldier.x + 0.5,
            gy: nearestSoldier.y + 0.5,
            text: '🩹 負傷撤退',
            color: '#fbbf24',
          });
        }
      }
      continue;
    }

    // Move toward target building or siege blocking wall
    let targetB = r.targetBuildingId
      ? lookupBuilding(state, r.targetBuildingId, index) ?? null
      : null;
    if (!targetB) {
      targetB = findNearestPlunderTarget(state, r.x, r.y);
      r.targetBuildingId = targetB?.id ?? null;
    }
    if (!targetB) {
      r.retreating = true;
      continue;
    }

    const bx = targetB.x + targetB.width * 0.5 - 0.5;
    const by = targetB.y + targetB.height * 0.5 - 0.5;
    if (Math.hypot(r.x - bx, r.y - by) <= Math.max(targetB.width, targetB.height) * 0.6 + 0.9) {
      if (isWallBuildingType(targetB.type)) {
        if (r.attackCooldown <= 0) {
          const wallDmg = (r.damage * 1.4) / getDecreeDefenseMult(state);
          targetB.wallHp = Math.max(0, (targetB.wallHp ?? 100) - wallDmg);
          r.attackCooldown = 1.1;
          if (targetB.wallHp <= 0) {
            destroyBreachedWall(state, bus, targetB);
            r.targetBuildingId = null;
          }
        }
      } else {
        plunderBuilding(state, bus, targetB, r);
      }
      continue;
    }

    if (r.path.length === 0 || state.tick % 20 === 0) {
      const acc = getBuildingAccessTiles(state, targetB);
      const goals = acc.length > 0 ? acc : [{ x: Math.round(bx), y: Math.round(by) }];
      const p = findPathToAny(
        state,
        { x: Math.round(r.x), y: Math.round(r.y) },
        goals,
        undefined,
        isTileWalkableForRaider
      );
      if (p && p.length > 0) {
        r.path = p;
      } else {
        // Town is walled off: siege a reachable blocking wall or gate (never teleport through obstacles)
        const siege = findBlockingWallNear(state, r.x, r.y);
        if (siege) {
          r.targetBuildingId = siege.wall.id;
          r.path = siege.path;
        } else {
          r.retreating = true;
        }
      }
    }
    stepEntityAlongPath(r, r.speed, dt);
  }

  if (def.raiders.length === 0 && def.raidActive) {
    finishRaid(state, bus);
  }
}

function destroyBreachedWall(state: GameState, bus: EventBus, wall: BuildingInstance): void {
  const idx = state.buildings.findIndex((b) => b.id === wall.id);
  if (idx >= 0) state.buildings.splice(idx, 1);
  const t = getTile(state, wall.x, wall.y);
  if (t && t.buildingId === wall.id) t.buildingId = null;
  bus.emit('floating:spawn', {
    gx: wall.x + 0.5,
    gy: wall.y + 0.5,
    text: '💥 防線被破',
    color: '#ef4444',
  });
  bus.emit('log:message', {
    message: `💥 邊境防線「${BUILDINGS[wall.type].name}」被山賊擊毀破口！`,
    category: 'alert',
    gx: wall.x + 0.5,
    gy: wall.y + 0.5,
  });
  bus.emit('sound:play', 'demolish');
}

function finishRaid(state: GameState, bus: EventBus): void {
  const def = ensureDefenseState(state, false);
  const escapedWithLoot = def.raidEscapedWithLootCount ?? 0;
  const plunderCount = def.raidPlunderCount ?? 0;
  def.raidActive = false;
  def.alarmActive = false;
  def.threatLevel = 12;
  def.raidEscapedWithLootCount = 0;
  def.raidPlunderCount = 0;

  if (escapedWithLoot > 0) {
    def.raidsLost += 1;
    const msg = `🏴 襲擾失守：${escapedWithLoot} 名山賊攜贓逃離邊境（共遭掠 ${plunderCount} 處，累計失守 ${def.raidsLost} 次）。`;
    addReport(def, `第 ${state.day} 天：${msg}`);
    bus.emit('log:message', { message: msg, category: 'alert' });
  } else {
    def.raidsDefended += 1;
    if (state.almanac) {
      state.almanac.raidsDefended = (state.almanac.raidsDefended ?? 0) + 1;
    }
    const msg = `🛡️ 山賊襲擾已被成功擊退！共守禦成功 ${def.raidsDefended} 次。`;
    addReport(def, `第 ${state.day} 天：${msg}`);
    bus.emit('log:message', { message: msg, category: 'production' });
  }
  bus.emit('hud:update');
}

export function spawnRaidWave(
  state: GameState,
  bus: EventBus,
  dir: RaidDirection = 'north'
): number {
  const def = ensureDefenseState(state, false);
  if (def.peaceMode) return 0;

  def.raidWaveCount += 1;
  def.raidActive = true;
  def.raidDayStarted = state.day;
  def.raidPlunderCount = 0;
  def.raidEscapedWithLootCount = 0;

  const pop = state.townies.length;
  const diffMult = state.difficulty === 'easy' ? 0.75 : state.difficulty === 'hard' ? 1.35 : 1.0;
  const count = Math.max(
    2,
    Math.min(14, Math.round((2 + Math.floor(pop / 12) + Math.floor(def.raidWaveCount * 0.6)) * diffMult))
  );

  const max = state.mapSize - 2;
  const mid = Math.floor(state.mapSize * 0.5);

  for (let i = 0; i < count; i++) {
    const offset = (i - Math.floor(count / 2)) * 2;
    let sx = mid;
    let sy = 1;
    if (dir === 'north') {
      sx = Math.max(1, Math.min(max, mid + offset));
      sy = 1;
    } else if (dir === 'south') {
      sx = Math.max(1, Math.min(max, mid + offset));
      sy = max;
    } else if (dir === 'west') {
      sx = 1;
      sy = Math.max(1, Math.min(max, mid + offset));
    } else {
      sx = max;
      sy = Math.max(1, Math.min(max, mid + offset));
    }

    // Bidirectional + inward nudge off water tiles so spawns don't clamp repeatedly at the map border
    if (!isTileWalkableForRaider(state, sx, sy)) {
      const horizEdge = dir === 'north' || dir === 'south';
      const inwardStep = dir === 'north' || dir === 'west' ? 1 : -1;
      let found = false;
      for (let depth = 0; depth <= 6 && !found; depth++) {
        for (let rad = 1; rad <= 12 && !found; rad++) {
          for (const sign of [1, -1]) {
            const cx = Math.max(
              1,
              Math.min(max, sx + (horizEdge ? sign * rad : inwardStep * depth))
            );
            const cy = Math.max(
              1,
              Math.min(max, sy + (horizEdge ? inwardStep * depth : sign * rad))
            );
            if (isTileWalkableForRaider(state, cx, cy)) {
              sx = cx;
              sy = cy;
              found = true;
              break;
            }
          }
        }
      }
    }

    const rClass: RaiderClass =
      def.raidWaveCount >= 3 && i === 0
        ? 'raider_chief'
        : i % 3 === 1
          ? 'raider_axe'
          : 'bandit_scout';
    const maxHp = rClass === 'raider_chief' ? 230 : rClass === 'raider_axe' ? 130 : 85;
    const damage = rClass === 'raider_chief' ? 24 : rClass === 'raider_axe' ? 16 : 11;
    const speed = rClass === 'bandit_scout' ? 2.5 : rClass === 'raider_axe' ? 2.15 : 1.9;

    def.raiders.push({
      id: allocateId(state, 'raider'),
      raiderClass: rClass,
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      path: [],
      facing: 1,
      walkPhase: 0,
      hp: maxHp,
      maxHp,
      damage,
      speed,
      targetBuildingId: null,
      attackCooldown: 0,
      lootCarriedGold: 0,
      lootCarriedGoods: 0,
      lootGoodsMap: {},
      retreating: false,
    });
  }

  const dirLabel =
    dir === 'north' ? '北方' : dir === 'south' ? '南方' : dir === 'west' ? '西方' : '東方';
  const alertMsg = `⚔️ 警報！${count} 名山賊自小鎮【${dirLabel}】邊境壓境！`;
  addReport(def, `第 ${state.day} 天：${alertMsg}`);
  bus.emit('alert:critical', { message: alertMsg });
  bus.emit('log:message', { message: alertMsg, category: 'alert' });
  bus.emit('sound:play', 'alert');
  bus.emit('hud:update');
  return count;
}

export function tickDefenseDaily(state: GameState, bus: EventBus): void {
  const def = ensureDefenseState(state, false);

  // Daily soldier rations consumption (salary is handled in EconomySystem.tickEconomy)
  const skipRations = shouldSkipSoldierRationToday(state);
  if (skipRations && def.soldiers.length > 0) {
    bus.emit('log:message', {
      message: `🛡️ 常備軍制屯田補給生效：今日（第 ${state.day} 天）全軍 ${def.soldiers.length} 人免耗軍糧！`,
      category: 'economy',
    });
  } else {
    let hungrySoldiers = 0;
    for (const s of def.soldiers) {
      const spec = SOLDIER_SPECS[s.soldierClass];
      const supplyB = getPreferredArmorSupplyBuilding(state, s);
      let fed = false;
      for (const r of MILITARY_RATION_PRIORITY) {
        if (supplyB) {
          if (consumeSupplyItem(state, supplyB, r, spec.dailyFood)) {
            fed = true;
            break;
          }
        } else if ((state.resources[r] ?? 0) >= spec.dailyFood) {
          state.resources[r] -= spec.dailyFood;
          fed = true;
          break;
        }
      }
      if (!fed) hungrySoldiers += 1;
    }
    if (hungrySoldiers > 0) {
      bus.emit('log:message', {
        message: `🍞 有 ${hungrySoldiers} 名守軍今日軍糧短缺，請補充肉品／麵包至兵營與哨塔！`,
        category: 'alert',
      });
    }
  }

  if (def.peaceMode) {
    def.threatLevel = 0;
    def.raidWarningDays = 0;
    return;
  }

  if (def.raidActive) return;

  if (def.graceDaysLeft > 0) {
    def.graceDaysLeft -= 1;
    return;
  }

  // Handle imminent warning -> trigger raid!
  if (def.raidWarningDays > 0) {
    def.raidWarningDays -= 1;
    if (def.raidWarningDays <= 0) {
      const dir = def.raidWarningDir ?? 'north';
      def.raidWarningDir = undefined;
      spawnRaidWave(state, bus, dir);
      return;
    }
  }

  // Threat accumulation
  const summary = getDefenseSummary(state);
  const wealthFactor = Math.min(18, (state.resources.gold ?? 0) * 0.008 + state.townies.length * 0.45);
  const diffBonus = state.difficulty === 'easy' ? -3 : state.difficulty === 'hard' ? 6 : 1;
  const deterrence = summary.totalDeterrence * 0.35 + summary.watchtowerCount * 2;
  const gain = Math.max(6, Math.round(7 + wealthFactor + diffBonus - deterrence * 0.35));

  def.threatLevel = Math.min(100, def.threatLevel + gain);
  if (def.threatLevel >= 85 && def.raidWarningDays === 0) {
    const dirs: RaidDirection[] = ['north', 'south', 'east', 'west'];
    const dir = dirs[(state.day + state.nextEntityId) % dirs.length];
    def.raidWarningDays = 1;
    def.raidWarningDir = dir;
    const dirLabel =
      dir === 'north' ? '北方' : dir === 'south' ? '南方' : dir === 'west' ? '西方' : '東方';
    const warnMsg = `⚠️ 哨探急報：山賊偵騎出沒於小鎮【${dirLabel}】邊境，預計明日來襲！`;
    addReport(def, `第 ${state.day} 天：${warnMsg}`);
    bus.emit('alert:critical', { message: warnMsg });
    bus.emit('log:message', { message: warnMsg, category: 'alert' });
    bus.emit('sound:play', 'alert');
  }
}

export function tickDefense(
  state: GameState,
  bus: EventBus,
  dt: number,
  prebuiltIndex?: SimIndex
): void {
  const def = ensureDefenseState(state, false);
  const index = prebuiltIndex ?? buildSimIndex(state);
  tickBarracksTraining(state, bus, dt, index);
  if (state.tick % 10 === 0) {
    rebalanceSoldierGarrisons(state);
  }
  tickSoldiers(state, bus, dt, index);
  if (def.raiders.length > 0 || def.raidActive) {
    tickRaiders(state, bus, dt, index);
  }
}
