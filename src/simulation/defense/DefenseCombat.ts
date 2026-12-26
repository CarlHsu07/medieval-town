import { EventBus } from '../../core/EventBus';
import {
  BuildingInstance,
  GameState,
  GridPoint,
  RaidDirection,
  RaiderUnit,
  SoldierUnit,
} from '../../core/types';
import { SOLDIER_SPECS } from '../../data/buildings/military';
import { findPathToAny } from '../../world/Pathfinder';
import { getBuildingAccessTiles, isTileWalkable } from '../../world/WorldMap';
import { getDecreeDefenseMult } from '../CharterSystem';
import { SimIndex, lookupBuilding } from '../SimIndex';
import {
  consumeSupplyItem,
  ensureDefenseState,
  getWatchtowerRange,
  hasActiveBeacon,
  hashStringId,
} from './DefenseState';

export function stepEntityAlongPath(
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

export function getPreferredArmorSupplyBuilding(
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

export function tickSoldiers(state: GameState, bus: EventBus, dt: number, index: SimIndex): void {
  const def = ensureDefenseState(state, false);
  const beaconSpeedMult = hasActiveBeacon(state) && (def.raidActive || def.rallyDir) ? 1.1 : 1.0;

  for (const s of def.soldiers) {
    s.prevX = s.x;
    s.prevY = s.y;
    s.attackCooldown = Math.max(0, s.attackCooldown - dt);
    const spec = SOLDIER_SPECS[s.soldierClass];

    if (s.state === 'WOUNDED' || s.state === 'HEALING') {
      const infirmary = findNearestInfirmary(state, s.x, s.y);
      const barracks = s.barracksId ? lookupBuilding(state, s.barracksId, index) : undefined;
      const destBuilding = infirmary ?? barracks;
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
        if (s.path.length === 0 && (s.pathRetryTick ?? 0) <= state.tick) {
          const start = { x: Math.round(s.x), y: Math.round(s.y) };
          const acc = getBuildingAccessTiles(state, destBuilding);
          let foundPath = acc.length > 0 ? findPathToAny(state, start, acc.slice(0, 3)) : null;
          if (!foundPath && barracks && barracks.id !== destBuilding.id) {
            const bAcc = getBuildingAccessTiles(state, barracks);
            foundPath = bAcc.length > 0 ? findPathToAny(state, start, bAcc.slice(0, 3)) : null;
          }
          if (foundPath && foundPath.length > 0) {
            s.path = foundPath;
            s.pathRetryTick = undefined;
          } else {
            s.pathRetryTick = state.tick + 20;
          }
        }
        if (s.path.length > 0) {
          stepEntityAlongPath(s, spec.moveSpeed * 0.85, dt);
        } else {
          // Unreachable infirmary/barracks fallback: slow field triage so soldier never deadlocks
          s.hp = Math.min(s.maxHp, s.hp + 2.5 * dt);
          if (s.hp >= s.maxHp * 0.92) {
            s.hp = s.maxHp;
            s.pathRetryTick = undefined;
            s.state = s.stationBuildingId ? 'GARRISON' : 'PATROL';
          }
        }
      } else {
        s.state = 'HEALING';
        const healRate = infirmary ? (infirmary.assignedWorkerIds.length > 0 ? 15 : 9) : 3.2;
        s.hp = Math.min(s.maxHp, s.hp + healRate * dt);
        if (s.hp >= s.maxHp * 0.92) {
          s.hp = s.maxHp;
          s.pathRetryTick = undefined;
          s.state = s.stationBuildingId ? 'GARRISON' : 'PATROL';
        }
      }
      continue;
    }

    // Stationed on watchtower or border_outpost
    if (s.state === 'GARRISON' && s.stationBuildingId) {
      const tower = lookupBuilding(state, s.stationBuildingId, index);
      if (!tower || !tower.isConstructed || tower.isDamaged || tower.isOnFire || tower.garrisonMode === 'paused') {
        s.stationBuildingId = null;
        s.state = 'PATROL';
        continue;
      }
      const postX = tower.x + tower.width * 0.5 - 0.5;
      const postY = tower.y + tower.height * 0.5 - 0.5;
      const towerRange = getWatchtowerRange(tower);

      // Border outpost melee soldiers actively sally out to intercept raiders within defenseRadius + 4
      if (tower.type === 'border_outpost' && s.soldierClass !== 'archer' && def.raiders.length > 0) {
        const sallyRange = towerRange + 4;
        let sallyTarget: RaiderUnit | null = null;
        let sallyDist = Infinity;
        for (const r of def.raiders) {
          if (r.hp <= 0) continue;
          const dFromPost = Math.hypot(r.x - postX, r.y - postY);
          const dFromSelf = Math.hypot(r.x - s.x, r.y - s.y);
          if (dFromPost <= sallyRange && dFromSelf < sallyDist) {
            sallyDist = dFromSelf;
            sallyTarget = r;
          }
        }
        if (sallyTarget) {
          if (sallyDist <= spec.attackRange) {
            s.path = [];
            if (s.attackCooldown <= 0) {
              fireShot(state, bus, s, sallyTarget, Math.round(spec.attackDamage * 1.1), '#f8fafc', index);
              s.attackCooldown = spec.attackCooldownSec;
            }
          } else {
            const needRepath =
              (s.path.length === 0 && (s.pathRetryTick ?? 0) <= state.tick) ||
              (s.path.length > 0 && state.tick % 10 === 0);
            if (needRepath) {
              const p = findPathToAny(
                state,
                { x: Math.round(s.x), y: Math.round(s.y) },
                [{ x: Math.round(sallyTarget.x), y: Math.round(sallyTarget.y) }],
                undefined,
                isTileWalkable
              );
              if (p && p.length > 0) {
                s.path = p;
                s.pathRetryTick = undefined;
              } else {
                s.path = [];
                s.pathRetryTick = state.tick + 18;
              }
            }
            stepEntityAlongPath(s, spec.moveSpeed * 1.1 * beaconSpeedMult, dt);
          }
          continue;
        }
      }

      const distTower = Math.hypot(s.x - postX, s.y - postY);
      if (distTower > 1.2) {
        if (s.path.length === 0 && (s.pathRetryTick ?? 0) <= state.tick) {
          const acc = getBuildingAccessTiles(state, tower);
          const p = findPathToAny(
            state,
            { x: Math.round(s.x), y: Math.round(s.y) },
            acc.length ? acc.slice(0, 3) : [{ x: Math.round(postX), y: Math.round(postY) }]
          );
          if (p && p.length > 0) {
            s.path = p;
            s.pathRetryTick = undefined;
          } else {
            s.pathRetryTick = state.tick + 20;
          }
        }
        stepEntityAlongPath(s, spec.moveSpeed * beaconSpeedMult, dt);
      } else {
        s.x = postX;
        s.y = postY;
      }

      if (def.raiders.length > 0 && s.attackCooldown <= 0) {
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
        const needRepath =
          (s.path.length === 0 && (s.pathRetryTick ?? 0) <= state.tick) ||
          (s.path.length > 0 && state.tick % 10 === 0);
        if (needRepath) {
          const p = findPathToAny(
            state,
            { x: Math.round(s.x), y: Math.round(s.y) },
            [{ x: Math.round(targetRaider.x), y: Math.round(targetRaider.y) }],
            undefined,
            isTileWalkable
          );
          if (p && p.length > 0) {
            s.path = p;
            s.pathRetryTick = undefined;
          } else {
            s.path = [];
            s.pathRetryTick = state.tick + 18;
          }
        }
        stepEntityAlongPath(s, spec.moveSpeed * 1.1 * beaconSpeedMult, dt);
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
    stepEntityAlongPath(s, spec.moveSpeed * 0.72 * beaconSpeedMult, dt);
  }
}
