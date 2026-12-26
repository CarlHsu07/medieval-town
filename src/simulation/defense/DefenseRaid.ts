import { EventBus } from '../../core/EventBus';
import {
  BuildingInstance,
  GameState,
  GridPoint,
  RaidDirection,
  RaiderClass,
  RaiderUnit,
  ResourceType,
  SoldierUnit,
  isWallBuildingType,
} from '../../core/types';
import { MILITARY_RATION_PRIORITY, SOLDIER_SPECS } from '../../data/buildings/military';
import { BUILDINGS } from '../ResourceDef';
import { findPathToAny } from '../../world/Pathfinder';
import {
  getBuildingAccessTiles,
  getTile,
  isTileWalkableForRaider,
} from '../../world/WorldMap';
import { allocateId } from '../GameState';
import { getDecreeDefenseMult, shouldSkipSoldierRationToday } from '../CharterSystem';
import { addGoldCapped } from '../BuildingSystem';
import { SimIndex, buildSimIndex, lookupBuilding } from '../SimIndex';
import {
  addReport,
  consumeSupplyItem,
  ensureDefenseState,
  getBeaconDeterrenceBonus,
  getDefenseSummary,
  hasActiveBeacon,
} from './DefenseState';
import {
  rebalanceSoldierGarrisons,
  tickBarracksTraining,
} from './DefenseGarrison';
import {
  getPreferredArmorSupplyBuilding,
  stepEntityAlongPath,
  tickSoldiers,
} from './DefenseCombat';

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
      if (r.raiderClass === 'raider_sapper') {
        const siegeWall = findBlockingWallNear(state, r.x, r.y);
        if (siegeWall) {
          targetB = siegeWall.wall;
          r.targetBuildingId = siegeWall.wall.id;
          r.path = siegeWall.path;
        }
      }
      if (!targetB) {
        targetB = findNearestPlunderTarget(state, r.x, r.y);
        r.targetBuildingId = targetB?.id ?? null;
      }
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
          const siegeMult = r.raiderClass === 'raider_sapper' ? 2.6 : 1.4;
          const wallDmg = (r.damage * siegeMult) / getDecreeDefenseMult(state);
          targetB.wallHp = Math.max(0, (targetB.wallHp ?? 100) - wallDmg);
          r.attackCooldown = 1.1;
          if (targetB.wallHp <= 0) {
            destroyBreachedWall(state, bus, targetB, index);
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

function destroyBreachedWall(
  state: GameState,
  bus: EventBus,
  wall: BuildingInstance,
  index?: SimIndex
): void {
  const idx = state.buildings.findIndex((b) => b.id === wall.id);
  if (idx >= 0) state.buildings.splice(idx, 1);
  index?.buildingsById.delete(wall.id);
  const t = getTile(state, wall.x, wall.y);
  if (t && t.buildingId === wall.id) t.buildingId = null;
  bus.emit('terrain:dirty', { gx: wall.x, gy: wall.y });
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
  const cancelledByPeace = Boolean(def.raidCancelledByPeace || def.peaceMode);
  def.raidActive = false;
  def.raidCancelledByPeace = false;
  def.alarmActive = false;
  def.threatLevel = cancelledByPeace ? 0 : 12;
  def.raidEscapedWithLootCount = 0;
  def.raidPlunderCount = 0;

  if (cancelledByPeace) {
    const msg = '🕊️ 和平模式已解除此次山賊襲擾（不計入守禦戰績）。';
    addReport(def, `第 ${state.day} 天：${msg}`);
    bus.emit('log:message', { message: msg, category: 'info' });
  } else if (escapedWithLoot > 0) {
    def.raidsLost += 1;
    const msg = `🏴 襲擾失守：${escapedWithLoot} 名山賊攜贓逃離邊境（共遭掠 ${plunderCount} 處，累計失守 ${def.raidsLost} 次）。`;
    addReport(def, `第 ${state.day} 天：${msg}`);
    bus.emit('log:message', { message: msg, category: 'alert' });
  } else {
    def.raidsDefended += 1;
    def.tributeCount = 0;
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
  def.raidCancelledByPeace = false;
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
    let sy = mid;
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
        : def.raidWaveCount >= 2 && (i === count - 1 || (def.raidWaveCount >= 5 && i === count - 2))
          ? 'raider_sapper'
          : i % 3 === 1
            ? 'raider_axe'
            : 'bandit_scout';
    const maxHp =
      rClass === 'raider_chief'
        ? 230
        : rClass === 'raider_sapper'
          ? 115
          : rClass === 'raider_axe'
            ? 130
            : 85;
    const damage =
      rClass === 'raider_chief'
        ? 24
        : rClass === 'raider_sapper'
          ? 18
          : rClass === 'raider_axe'
            ? 16
            : 11;
    const speed =
      rClass === 'bandit_scout'
        ? 2.5
        : rClass === 'raider_sapper'
          ? 1.8
          : rClass === 'raider_axe'
            ? 2.15
            : 1.9;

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
  const beaconDeterrence = getBeaconDeterrenceBonus(state);
  const deterrence =
    summary.totalDeterrence * 0.35 +
    summary.watchtowerCount * 2 +
    summary.mannedOutpostCount * 5 +
    beaconDeterrence;
  const gain = Math.max(6, Math.round(7 + wealthFactor + diffBonus - deterrence * 0.35));

  def.threatLevel = Math.min(100, def.threatLevel + gain);
  if (def.threatLevel >= 85 && def.raidWarningDays === 0) {
    const dirs: RaidDirection[] = ['north', 'south', 'east', 'west'];
    const dir = dirs[(state.day + state.nextEntityId) % dirs.length];
    const beaconActive = hasActiveBeacon(state);
    def.raidWarningDays = beaconActive ? 2 : 1;
    def.raidWarningDir = dir;
    const dirLabel =
      dir === 'north' ? '北方' : dir === 'south' ? '南方' : dir === 'west' ? '西方' : '東方';
    const warnMsg = beaconActive
      ? `🔥 烽火台急報：山賊偵騎出沒於小鎮【${dirLabel}】邊境，已提前 2 天預警！`
      : `⚠️ 哨探急報：山賊偵騎出沒於小鎮【${dirLabel}】邊境，預計明日來襲！`;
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
