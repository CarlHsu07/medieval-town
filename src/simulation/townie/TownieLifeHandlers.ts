import { GameState, isHousingBuildingType, TownieInstance } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { SimIndex } from '../SimIndex';
import { getBuildingById } from '../BuildingSystem';
import { addBufferAmount } from '../LogisticsManager';
import { advanceAlongPath } from './TownieCommon';
import { assignNextTask } from './TownieTasks';

export function handleTownieLifeState(
  state: GameState,
  bus: EventBus,
  dt: number,
  townie: TownieInstance,
  index: SimIndex
): boolean {
  switch (townie.state) {
      case 'IDLE': {
        if (townie.idleCooldown > 0) {
          townie.idleCooldown -= dt;
        } else {
          assignNextTask(state, townie, bus, index);
        }
        break;
      }


      case 'WALK_TO_REST': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'RESTING';
        }
        break;
      }


      case 'RESTING': {
        const restTarget = getBuildingById(state, townie.job?.targetBuildingId, index);
        const isCamp = restTarget?.type === 'labor_camp';
        const homeHasHomemaker =
          !isCamp &&
          !!restTarget &&
          isHousingBuildingType(restTarget.type) &&
          state.townies.some(
            (t) => t.homeBuildingId === restTarget.id && (t.roleType ?? 'worker') === 'homemaker'
          );
        const furnMult = (state.resources.furniture ?? 0) > 0 ? 1.25 : 1.0;
        const rate = (isCamp ? 24 : 18) * (homeHasHomemaker ? 1.2 : 1.0) * furnMult;
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * rate);
        townie.leisureNeed = Math.max(0, (townie.leisureNeed ?? 0) - dt * 3);
        if (townie.energy >= 95) {
          if (townie.isSick) {
            const restCureChance = homeHasHomemaker ? 0.25 : 0.15;
            if (Math.random() < restCureChance) {
              townie.isSick = false;
              townie.sickDays = 0;
              bus.emit('floating:spawn', {
                gx: townie.x + 0.5,
                gy: townie.y + 0.5,
                text: '🌿 休養康復!',
                color: '#86efac',
              });
            }
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }


      case 'WALK_TO_LEISURE': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'LEISURING';
          townie.actionTimer = 4.0;
        }
        break;
      }


      case 'LEISURING': {
        townie.actionTimer -= dt;
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * 12);
        if (townie.actionTimer <= 0) {
          townie.leisureNeed = 0;
          const spot = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (spot) {
            const leisureMsg =
              spot.type === 'arena'
                ? '⚔️ 觀賞比武!'
                : spot.type === 'grand_plaza'
                  ? '🏟️ 廣場狂歡!'
                  : spot.type === 'festival_pillar'
                    ? '🎋 花柱共舞!'
                    : spot.type === 'cathedral'
                      ? '🕍 大教堂祈福'
                      : spot.type === 'church'
                        ? '⛪ 祈禱休憩'
                        : '🍻 休假舒壓';
            bus.emit('floating:spawn', {
              gx: spot.x + spot.width * 0.5,
              gy: spot.y + spot.height * 0.5,
              text: leisureMsg,
              color: '#bae6fd',
            });
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }


      case 'WALK_TO_HEAL': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'HEALING';
          townie.actionTimer = 4.0;
        }
        break;
      }


      case 'HEALING': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          const inf = getBuildingById(state, townie.job?.targetBuildingId, index);
          let consumedHerb = false;
          if (inf && (inf.inputBuffer.herbs ?? 0) > 0) {
            addBufferAmount(inf.inputBuffer, 'herbs', -1);
            consumedHerb = true;
          } else if ((state.resources.herbs ?? 0) > 0) {
            state.resources.herbs -= 1;
            consumedHerb = true;
          }
          if (consumedHerb) {
            townie.isSick = false;
            townie.sickDays = 0;
            townie.herbShieldDays = 2;
            townie.energy = Math.max(65, townie.energy ?? 65);
            if (state.almanac) state.almanac.healingsCompleted += 1;
            bus.emit('floating:spawn', {
              gx: townie.x + 0.5,
              gy: townie.y + 0.5,
              text: '🩺 痊癒!',
              color: '#86efac',
            });
            bus.emit('hud:update');
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.3;
        }
        break;
      }


      case 'WALK_TO_HERBARY': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'BUYING_HERBS';
          townie.actionTimer = 1.5;
        }
        break;
      }


      case 'BUYING_HERBS': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          const herbary = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (herbary && (herbary.inputBuffer.herbs ?? 0) > 0) {
            addBufferAmount(herbary.inputBuffer, 'herbs', -1);
            state.resources.gold += 3;
            if (townie.isSick) {
              townie.herbShieldDays = 2;
              if (Math.random() < 0.45) {
                townie.isSick = false;
                townie.sickDays = 0;
                townie.energy = Math.max(60, townie.energy ?? 60);
                if (state.almanac) state.almanac.healingsCompleted += 1;
                bus.emit('floating:spawn', {
                  gx: herbary.x + 0.5,
                  gy: herbary.y + 0.5,
                  text: '🌿🩺 藥草治癒! +3g',
                  color: '#86efac',
                });
              } else {
                bus.emit('floating:spawn', {
                  gx: herbary.x + 0.5,
                  gy: herbary.y + 0.5,
                  text: '🌿 +3g 緩解症狀',
                  color: '#a7f3d0',
                });
              }
            } else {
              townie.herbShieldDays = 3;
              bus.emit('floating:spawn', {
                gx: herbary.x + 0.5,
                gy: herbary.y + 0.5,
                text: '🌿 +3g 購草',
                color: '#86efac',
              });
            }
            bus.emit('hud:update');
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.4;
        }
        break;
      }


      case 'WALK_TO_EAT': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'EATING';
          townie.actionTimer = 1.2;
        }
        break;
      }


      case 'EATING': {
        townie.actionTimer -= dt;
        if (townie.actionTimer <= 0) {
          if (townie.job?.preDeducted) {
            townie.hunger = 0;
            if (townie.job.resource === 'sausage') {
              townie.energy = Math.min(100, (townie.energy ?? 100) + 12);
            }
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.raw_meat ?? 0) > 0) {
            state.resources.raw_meat -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.fish ?? 0) > 0) {
            state.resources.fish -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.bread ?? 0) > 0) {
            state.resources.bread -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.sausage ?? 0) > 0) {
            state.resources.sausage -= 1;
            townie.hunger = 0;
            townie.energy = Math.min(100, (townie.energy ?? 100) + 12);
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.cured_meat ?? 0) > 0) {
            state.resources.cured_meat -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else if ((state.resources.smoked_fish ?? 0) > 0) {
            state.resources.smoked_fish -= 1;
            townie.hunger = 0;
            state.economy.fedCountThisDay += 1;
            bus.emit('hud:update');
          } else {
            townie.hunger = 55;
            state.economy.hungryCountThisDay += 1;
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.3;
        }
        break;
      }


      case 'WALK_TO_SHELTER': {
        if (!state.defense?.alarmActive) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.path = [];
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'SHELTERING';
        }
        break;
      }


      case 'SHELTERING': {
        townie.energy = Math.min(100, (townie.energy ?? 100) + dt * 5);
        if (!state.defense?.alarmActive) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }

    default:
      return false;
  }
  return true;
}
