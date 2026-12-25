import { EventBus } from '../../core/EventBus';
import {
  GameState,
  ResourceType,
  SoldierClass,
  SoldierUnit,
  isGarrisonStationType,
} from '../../core/types';
import { SOLDIER_SPECS } from '../../data/buildings/military';
import { RESOURCES } from '../ResourceDef';
import { getBuildingAccessTiles } from '../../world/WorldMap';
import { allocateId } from '../GameState';
import { SimIndex, lookupTownie } from '../SimIndex';
import { isWorkerActiveOnDuty } from '../townie/TownieShiftsAndDefense';
import {
  SOLDIER_CLASSES,
  SOLDIER_NAMES,
  consumeSupplyItem,
  ensureDefenseState,
  getAvailableItem,
  getBarracksSoldierCapacity,
  getWatchtowerGarrisonCapacity,
  pickAvailableRation,
} from './DefenseState';

export function setWatchtowerGarrisonMode(
  state: GameState,
  bus: EventBus,
  towerId: string,
  mode: 'archer_first' | 'balanced' | 'paused'
): boolean {
  const tower = state.buildings.find((b) => b.id === towerId && isGarrisonStationType(b.type));
  if (!tower) return false;
  tower.garrisonMode = mode;
  rebalanceSoldierGarrisons(state);
  const label =
    mode === 'archer_first' ? '弓手優先' : mode === 'balanced' ? '均衡駐防' : '暫停駐防';
  const nameLabel = tower.type === 'border_outpost' ? '🚩 邊境哨站' : '🗼 箭塔';
  bus.emit('log:message', {
    message: `${nameLabel}駐防模式已切換為「${label}」。`,
    category: 'info',
  });
  bus.emit('sound:play', 'click');
  bus.emit('hud:update');
  return true;
}

export function tickBarracksTraining(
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

  // Release invalid, damaged, burning, or paused garrison station assignments (including wounded soldiers)
  for (const s of def.soldiers) {
    if (!s.stationBuildingId) continue;
    const tower = buildingMap.get(s.stationBuildingId);
    if (
      !tower ||
      !isGarrisonStationType(tower.type) ||
      !tower.isConstructed ||
      tower.isDamaged ||
      tower.isOnFire ||
      tower.garrisonMode === 'paused'
    ) {
      s.stationBuildingId = null;
      if (s.state === 'GARRISON') s.state = 'PATROL';
    }
  }

  const allStations = state.buildings.filter((b) => isGarrisonStationType(b.type) && b.isConstructed);
  for (const tower of allStations) {
    const isOutpost = tower.type === 'border_outpost';
    const icon = isOutpost ? '🚩' : '🗼';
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
      tower.statusText = `${icon} 滿編守備（${cur.length}/${cap} 兵）`;
      continue;
    }

    const mode = tower.garrisonMode ?? (isOutpost ? 'balanced' : 'archer_first');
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
        ? `${icon} ${isOutpost ? '哨站駐軍' : '哨塔駐軍'}（${tower.assignedSoldierIds.length}/${cap} 兵）`
        : isOutpost
          ? '🚩 待兵營調派邊境駐軍'
          : '🗼 待兵營調派完訓士兵';
  }
}
