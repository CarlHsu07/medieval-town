import { GameState, TownieInstance } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { BUILDINGS, RESOURCES } from '../ResourceDef';
import { SimIndex } from '../SimIndex';
import {
  addGoldCapped,
  canAfford,
  completeBuildingConstruction,
  completeBuildingRepair,
  completeBuildingUpgrade,
  getArtisanRepairCost,
  getBuildingById,
  getMissingSiteMaterialHint,
  getRecipeForSlot,
  spendCost,
} from '../BuildingSystem';
import { addBufferAmount, getBufferAmount } from '../LogisticsManager';
import { onTradingPostDeliveryArrived } from '../TradeSystem';
import { consumeNearbyDeposit, getBuildingAccessTiles, getTile } from '../../world/WorldMap';
import { findPathToAny } from '../../world/Pathfinder';
import {
  advanceAlongPath,
  cancelTownieJob,
  getCropSiteModifiers,
  getTownieTenureInfo,
  isBuildingIsolated,
  releaseDepletedMineWorkers,
} from './TownieCommon';
import {
  getCharterCraftSpeedMult,
  getCharterCropWearMult,
  getDecreeBuildSpeedMult,
  getDecreeWorkSpeedMult,
} from '../CharterSystem';
import { getFestivalWorkSpeedMult } from '../../data/festivals';

export function handleTownieWorkState(
  state: GameState,
  bus: EventBus,
  dt: number,
  townie: TownieInstance,
  moodMult: number,
  toolsMult: number,
  index: SimIndex
): boolean {
  switch (townie.state) {
      case 'WALK_TO_BUILD': {
        if (advanceAlongPath(state, townie, dt)) {
          const site = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (!site || (site.isConstructed && !site.isUpgrading)) {
            townie.job = null;
            townie.state = 'IDLE';
            break;
          }
          townie.state = 'BUILDING';
          site.isWorking = true;
        }
        break;
      }


      case 'BUILDING': {
        const site = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!site || (site.isConstructed && !site.isUpgrading)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const sickRate = townie.isSick ? 0.6 : 1.0;
        const buildDecreeMult = getDecreeBuildSpeedMult(state) * getFestivalWorkSpeedMult(state);
        if (site.isUpgrading) {
          const upgDur = Math.max(4, site.upgradeDurationSec ?? 10);
          site.isWorking = true;
          site.upgradeProgress = Math.min(
            1,
            (site.upgradeProgress ?? 0) + (dt / upgDur) * moodMult * toolsMult * sickRate * buildDecreeMult
          );
          site.statusText = `⬆️ 升級施工中 (${Math.min(99, Math.floor((site.upgradeProgress ?? 0) * 100))}%)`;
          if (site.upgradeProgress >= 1) {
            completeBuildingUpgrade(state, bus, site);
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.25;
          }
          break;
        }

        const def = BUILDINGS[site.type];
        const buildDur = Math.max(2, def.buildTimeSec ?? 6);
        site.isWorking = true;
        site.constructionProgress = Math.min(
          1,
          site.constructionProgress + (dt / buildDur) * moodMult * toolsMult * sickRate * buildDecreeMult
        );
        site.statusText = `施工建造中 (${Math.min(99, Math.floor(site.constructionProgress * 100))}%)`;

        if (site.constructionProgress >= 1) {
          completeBuildingConstruction(state, bus, site);
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.25;
        }
        break;
      }


      case 'WALK_TO_CHOP': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (!wb) {
            cancelTownieJob(state, townie.id, index);
            break;
          }
          const def = BUILDINGS[wb.type];
          townie.state = 'CHOPPING';
          townie.actionTimer =
            (def.recipe?.durationSec ?? 8) /
            (moodMult * (townie.isSick ? 0.6 : 1) * getDecreeWorkSpeedMult(state));
          wb.isWorking = true;
          wb.statusText = '伐木作業中';
        }
        break;
      }


      case 'CHOPPING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!wb) {
          cancelTownieJob(state, townie.id, index);
          break;
        }
        const totalDur =
          (BUILDINGS[wb.type].recipe?.durationSec ?? 8) /
          (moodMult * (townie.isSick ? 0.6 : 1) * getDecreeWorkSpeedMult(state));
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (townie.job?.targetTile) {
            const ft = getTile(state, townie.job.targetTile.x, townie.job.targetTile.y);
            if (ft && ft.terrain === 'forest') {
              ft.treeHealth = Math.max(0, ft.treeHealth - 50);
            }
          }
          const amt = townie.job?.amount ?? 1;
          townie.carrying = { resource: 'log', amount: amt };
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.path = path;
            townie.state = 'WALK_TO_DELIVER';
          } else {
            addBufferAmount(wb.outputBuffer, 'log', amt);
            townie.carrying = null;
            townie.job = null;
            townie.state = 'IDLE';
          }
        }
        break;
      }


      case 'WALK_TO_HUNT': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (!wb) {
            cancelTownieJob(state, townie.id, index);
            break;
          }
          const def = BUILDINGS[wb.type];
          const baseDur = def.recipe?.durationSec ?? 9;
          let usedArrow = Boolean(townie.job?.usedArrow) && (state.resources.arrows ?? 0) > 0;
          if (usedArrow) {
            state.resources.arrows -= 1;
          } else if (townie.job) {
            townie.job.usedArrow = false;
            townie.job.amount = 2;
            townie.job.extraResource = def.recipe?.extraOutput?.resource ?? 'hide';
            townie.job.extraAmount = def.recipe?.extraOutput?.amount ?? 1;
          }
          const durMult = usedArrow ? 1.0 : 1.6;
          townie.state = 'HUNTING';
          townie.actionTimer =
            (baseDur * durMult) /
            (moodMult * toolsMult * (townie.isSick ? 0.6 : 1) * getDecreeWorkSpeedMult(state));
          wb.isWorking = true;
          wb.statusText = usedArrow ? '🏹 林間射獵中' : '⚠️ 缺箭矢（陷阱狩獵 2 肉）';
        }
        break;
      }


      case 'HUNTING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!wb) {
          cancelTownieJob(state, townie.id, index);
          break;
        }
        const durMult = townie.job?.usedArrow ? 1.0 : 1.6;
        const totalDur =
          ((BUILDINGS[wb.type].recipe?.durationSec ?? 9) * durMult) /
          (moodMult * toolsMult * (townie.isSick ? 0.6 : 1) * getDecreeWorkSpeedMult(state));
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (townie.job?.targetAnimalId && state.wildlife) {
            const idx = state.wildlife.findIndex((w) => w.id === townie.job!.targetAnimalId);
            if (idx !== -1) state.wildlife.splice(idx, 1);
          }
          const amt = townie.job?.amount ?? 1;
          const mainRes = townie.job?.resource ?? 'raw_meat';
          townie.carrying = { resource: mainRes, amount: amt };
          const access = getBuildingAccessTiles(state, wb);
          const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
          if (path !== null) {
            townie.path = path;
            townie.state = 'WALK_TO_DELIVER';
          } else {
            addBufferAmount(wb.outputBuffer, mainRes, amt);
            if (townie.job?.extraResource && townie.job?.extraAmount) {
              addBufferAmount(wb.outputBuffer, townie.job.extraResource, townie.job.extraAmount);
            }
            townie.carrying = null;
            townie.job = null;
            townie.state = 'IDLE';
          }
        }
        break;
      }


      case 'WALK_TO_WORK': {
        if (advanceAlongPath(state, townie, dt)) {
          const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
          if (!wb || wb.isOnFire || wb.isDamaged) {
            if (wb) wb.isWorking = false;
            cancelTownieJob(state, townie.id, index);
            break;
          }
          const def = BUILDINGS[wb.type];
          const slotIdx = Math.max(0, wb.assignedWorkerIds.indexOf(townie.id));
          const jobRecId = townie.job?.recipeId;
          const recipe =
            (jobRecId ? def.recipes?.find((r) => r.id === jobRecId) : undefined) ??
            getRecipeForSlot(wb, slotIdx);
          if (!recipe) {
            cancelTownieJob(state, townie.id, index);
            break;
          }
          const cropMod = getCropSiteModifiers(state, wb);
          if (cropMod.isCrop && cropMod.seasonRate <= 0) {
            wb.isWorking = false;
            wb.statusText = '❄️ 冬季休耕（春天恢復）';
            townie.job = null;
            townie.state = 'IDLE';
            break;
          }

          let duration = recipe.durationSec;
          if (recipe.inputs && recipe.inputs.length > 0) {
            const primaryIng = recipe.inputs[0];
            const primaryOk = getBufferAmount(wb.inputBuffer, primaryIng.resource) >= primaryIng.amount;
            const altOk =
              !primaryOk &&
              recipe.altInput &&
              getBufferAmount(wb.inputBuffer, recipe.altInput.resource) >= recipe.altInput.amount;
            let secondaryOk = true;
            for (let k = 1; k < recipe.inputs.length; k++) {
              if (getBufferAmount(wb.inputBuffer, recipe.inputs[k].resource) < recipe.inputs[k].amount) {
                secondaryOk = false;
                break;
              }
            }
            if ((!primaryOk && !altOk) || !secondaryOk) {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = '等待原料';
              break;
            }
            if (primaryOk) {
              addBufferAmount(wb.inputBuffer, primaryIng.resource, -primaryIng.amount);
            } else if (recipe.altInput) {
              addBufferAmount(wb.inputBuffer, recipe.altInput.resource, -recipe.altInput.amount);
              duration = recipe.altInput.durationSec ?? duration;
            }
            for (let k = 1; k < recipe.inputs.length; k++) {
              addBufferAmount(wb.inputBuffer, recipe.inputs[k].resource, -recipe.inputs[k].amount);
            }
          } else if (recipe.input) {
            const primaryAvail = getBufferAmount(wb.inputBuffer, recipe.input.resource);
            if (primaryAvail >= recipe.input.amount) {
              addBufferAmount(wb.inputBuffer, recipe.input.resource, -recipe.input.amount);
            } else if (
              recipe.altInput &&
              getBufferAmount(wb.inputBuffer, recipe.altInput.resource) >=
                recipe.altInput.amount
            ) {
              addBufferAmount(
                wb.inputBuffer,
                recipe.altInput.resource,
                -recipe.altInput.amount
              );
              duration = recipe.altInput.durationSec ?? duration;
            } else {
              townie.job = null;
              townie.state = 'IDLE';
              wb.statusText = `等待原料: ${RESOURCES[recipe.input.resource].name}`;
              break;
            }
          }

          const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
          const sickRate = townie.isSick ? 0.6 : 1.0;
          const craftCharterMult = !cropMod.isCrop && recipe.output ? getCharterCraftSpeedMult(state) : 1.0;
          const workDecreeMult = getDecreeWorkSpeedMult(state);
          const tenureMult =
            townie.workBuildingId === wb.id ? getTownieTenureInfo(townie.tenureDays).mult : 1.0;
          const festWorkMult = getFestivalWorkSpeedMult(state);
          townie.state = 'WORKING';
          townie.actionTimer =
            duration /
            (moodMult *
              toolsMult *
              levelMult *
              cropMod.speedMult *
              sickRate *
              craftCharterMult *
              workDecreeMult *
              tenureMult *
              festWorkMult);
          wb.isWorking = true;
          wb.productionProgress = 0;
          wb.statusText = recipe.output
            ? wb.type === 'compost_yard'
              ? '♻️ 收集夜肥熟化中'
              : (wb.pestDaysLeft ?? 0) > 0
                ? `🐛 蟲害減產 (${RESOURCES[recipe.output.resource].name})`
                : `生產中 (${RESOURCES[recipe.output.resource].name})`
            : wb.type === 'arena'
              ? '⚔️ 比武賽事進行中'
              : wb.type === 'grand_plaza'
                ? '🏟️ 籌辦廣場慶典中'
                : wb.type === 'cathedral'
                  ? '🕍 大教堂聖典祈福中'
                  : wb.type === 'tavern'
                    ? '🍺 酒館營業供餐中'
                    : wb.type === 'bathhouse'
                      ? '🛁 澡堂熱水潔浴營業中'
                      : recipe.goldOutput
                        ? '鑄幣鍛造中 💰'
                        : '營業服務中';
        }
        break;
      }


      case 'WORKING': {
        const wb = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!wb || wb.isOnFire || wb.isDamaged) {
          if (wb) wb.isWorking = false;
          cancelTownieJob(state, townie.id, index);
          break;
        }
        const def = BUILDINGS[wb.type];
        const slotIdx = Math.max(0, wb.assignedWorkerIds.indexOf(townie.id));
        const jobRecId = townie.job?.recipeId;
        const recipe =
          (jobRecId ? def.recipes?.find((r) => r.id === jobRecId) : undefined) ??
          getRecipeForSlot(wb, slotIdx);
        const cropMod = getCropSiteModifiers(state, wb);
        if (cropMod.isCrop && cropMod.seasonRate <= 0) {
          wb.isWorking = false;
          wb.statusText = '❄️ 冬季休耕（春天恢復）';
          townie.job = null;
          townie.state = 'IDLE';
          break;
        }
        const levelMult = 1 + Math.max(0, (wb.level ?? 1) - 1) * 0.25;
        const sickRate = townie.isSick ? 0.6 : 1.0;
        const craftCharterMult = !cropMod.isCrop && recipe?.output ? getCharterCraftSpeedMult(state) : 1.0;
        const workDecreeMult = getDecreeWorkSpeedMult(state);
        const tenureMult =
          townie.workBuildingId === wb.id ? getTownieTenureInfo(townie.tenureDays).mult : 1.0;
        const festWorkMult = getFestivalWorkSpeedMult(state);
        const totalDur =
          (recipe?.durationSec ?? 6) /
          (moodMult *
            toolsMult *
            levelMult *
            cropMod.speedMult *
            sickRate *
            craftCharterMult *
            workDecreeMult *
            tenureMult *
            festWorkMult);
        townie.actionTimer -= dt;
        wb.productionProgress = Math.max(0, Math.min(1, 1 - townie.actionTimer / totalDur));

        if (townie.actionTimer <= 0) {
          wb.isWorking = false;
          wb.productionProgress = 0;
          if (recipe?.output) {
            const out = recipe.output;
            let producedAmt = out.amount;
            if (cropMod.isSoilCrop) {
              producedAmt = Math.max(1, Math.round(out.amount * cropMod.yieldMult));
              const curFert = wb.soilFertility ?? 80;
              if (getBufferAmount(wb.inputBuffer, 'fertilizer') >= 1) {
                addBufferAmount(wb.inputBuffer, 'fertilizer', -1);
                wb.soilFertility = Math.min(100, curFert + 28);
                bus.emit('floating:spawn', {
                  gx: wb.x + wb.width * 0.5,
                  gy: wb.y + wb.height * 0.5 - 0.3,
                  text: '💩 施肥 +28地力',
                  color: '#86efac',
                });
              } else {
                const rawWear = (wb.pestDaysLeft ?? 0) > 0 ? 9 : state.weather === 'rain' ? 3 : 5;
                const pumpWearMult = cropMod.hasWindPumpIrrigation ? 0.65 : 1.0;
                const wear = Math.max(1, Math.round(rawWear * getCharterCropWearMult(state) * pumpWearMult));
                wb.soilFertility = Math.max(0, curFert - wear);
              }
            }
            if (def.requiresDeposit) {
              const recId = 'id' in recipe ? recipe.id : undefined;
              const mineDeps =
                (wb.type === 'iron_mine' || wb.type === 'gold_mine') && recId === 'mine_stone'
                  ? (['stone'] as const)
                  : def.requiresDeposit;
              const mined = consumeNearbyDeposit(
                state,
                wb.x,
                wb.y,
                wb.width,
                wb.height,
                mineDeps,
                out.amount,
                3
              );
              if (!mined.ok) {
                releaseDepletedMineWorkers(state, wb, bus, index);
                townie.job = null;
                townie.state = 'IDLE';
                townie.idleCooldown = 0.5;
                break;
              }
              if (mined.depleted) {
                bus.emit('terrain:dirty', { gx: wb.x, gy: wb.y });
                bus.emit('log:message', {
                  message: `⛏️ 「${def.name}」旁一處礦脈已開採完畢！`,
                  category: 'info',
                  gx: wb.x + wb.width * 0.5,
                  gy: wb.y + wb.height * 0.5,
                });
              }
            }
            addBufferAmount(wb.outputBuffer, out.resource, producedAmt);
            if (recipe.extraOutput) {
              addBufferAmount(wb.outputBuffer, recipe.extraOutput.resource, recipe.extraOutput.amount);
            }
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: `+${producedAmt} ${RESOURCES[out.resource].icon}`,
              color: '#fef08a',
            });
          } else if (recipe?.goldOutput) {
            let goldGain = recipe.goldOutput;
            let floatLabel = `+${goldGain} 💰`;
            if (wb.type === 'arena') {
              if (state.season === 'summer') goldGain = Math.round(goldGain * 1.35);
              if (state.almanac) {
                state.almanac.tournamentsHeld = (state.almanac.tournamentsHeld ?? 0) + 1;
              }
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 40);
              }
              floatLabel = `⚔️ 比武 +${goldGain}💰`;
            } else if (wb.type === 'grand_plaza') {
              if (state.season === 'autumn' || state.season === 'winter') {
                goldGain = Math.round(goldGain * 1.25);
              }
              state.festivalBuffDays = Math.max(state.festivalBuffDays ?? 0, 2);
              state.festivalTheme = state.season === 'autumn' ? '秋收慶典' : '城鎮盛典';
              if (state.almanac) {
                state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
              }
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 35);
              }
              floatLabel = `🏟️ 慶典 +${goldGain}💰`;
            } else if (wb.type === 'cathedral') {
              const shieldBoost = state.season === 'winter' ? 2 : 1;
              for (const t of state.townies) {
                t.herbShieldDays = Math.max(t.herbShieldDays ?? 0, shieldBoost);
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 20);
              }
              if (state.almanac) {
                state.almanac.festivalsHosted = (state.almanac.festivalsHosted ?? 0) + 1;
              }
              floatLabel = `🕍 聖典祝福 +${goldGain}💰`;
            } else if (wb.type === 'tavern') {
              const recId = 'id' in recipe ? recipe.id : undefined;
              const hasMeat = recId === 'tavern_sausage' || recId === 'tavern_cured_meat';
              floatLabel = hasMeat ? `🍺🥩 酒肉飄香 +${goldGain}💰` : `🍺 歡樂乾杯 +${goldGain}💰`;
            } else if (wb.type === 'bathhouse') {
              for (const t of state.townies) {
                t.leisureNeed = Math.max(0, (t.leisureNeed ?? 0) - 10);
              }
              floatLabel = `🛁 潔淨暖浴 +${goldGain}💰`;
            }
            addGoldCapped(state, bus, goldGain);
            bus.emit('sound:play', 'coin');
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: floatLabel,
              color: '#fde047',
            });
            bus.emit('hud:update');
          } else if (wb.type === 'tavern') {
            bus.emit('floating:spawn', {
              gx: wb.x + wb.width * 0.5,
              gy: wb.y + wb.height * 0.5,
              text: '🍺 歡樂乾杯!',
              color: '#fde68a',
            });
          }
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.25;
        }
        break;
      }


      case 'WALK_TO_PICKUP': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'PICKUP_ACTION';
          townie.actionTimer = 0.35;
        }
        break;
      }


      case 'PICKUP_ACTION': {
        townie.actionTimer -= dt;
        if (townie.actionTimer > 0) break;

        const job = townie.job;
        if (!job || !job.sourceBuildingId || !job.targetBuildingId || !job.resource || !job.amount) {
          cancelTownieJob(state, townie.id, index);
          break;
        }

        const src = getBuildingById(state, job.sourceBuildingId, index);
        const dst = getBuildingById(state, job.targetBuildingId, index);
        if (!src || !dst) {
          cancelTownieJob(state, townie.id, index);
          break;
        }

        const res = job.resource;
        const amt = job.amount;

        addBufferAmount(src.reservedOut, res, -amt);
        let taken = 0;
        if ((BUILDINGS[src.type].storageCapacity ?? 0) > 0) {
          taken = Math.min(amt, state.resources[res] ?? 0);
          state.resources[res] -= taken;
        } else if (src.type === 'trading_post' && getBufferAmount(src.inputBuffer, res) > 0) {
          taken = Math.min(amt, getBufferAmount(src.inputBuffer, res));
          addBufferAmount(src.inputBuffer, res, -taken);
        } else {
          taken = Math.min(amt, getBufferAmount(src.outputBuffer, res));
          addBufferAmount(src.outputBuffer, res, -taken);
        }

        if (taken <= 0) {
          addBufferAmount(dst.reservedIn, res, -amt);
          townie.job = null;
          townie.state = 'IDLE';
          break;
        }

        if (taken < amt) {
          addBufferAmount(dst.reservedIn, res, -(amt - taken));
          job.amount = taken;
        }

        townie.carrying = { resource: res, amount: taken };

        const access = getBuildingAccessTiles(state, dst);
        const path = findPathToAny(state, { x: townie.x, y: townie.y }, access);
        if (path !== null) {
          townie.path = path;
          townie.state = 'WALK_TO_DELIVER';
          bus.emit('hud:update');
        } else {
          if (isBuildingIsolated(state, dst, access)) {
            dst.unreachableCooldown = 4;
          }
          cancelTownieJob(state, townie.id, index);
        }
        break;
      }


      case 'WALK_TO_DELIVER': {
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'DELIVER_ACTION';
          townie.actionTimer = 0.35;
        }
        break;
      }


      case 'DELIVER_ACTION': {
        townie.actionTimer -= dt;
        if (townie.actionTimer > 0) break;

        const job = townie.job;
        const carrying = townie.carrying;
        if (!carrying) {
          cancelTownieJob(state, townie.id, index);
          break;
        }

        const dst = getBuildingById(state, job?.targetBuildingId, index);
        if (!dst) {
          if (!RESOURCES[carrying.resource].nonWarehouse) {
            state.resources[carrying.resource] += carrying.amount;
          }
        } else if (job?.kind === 'chop') {
          addBufferAmount(dst.outputBuffer, carrying.resource, carrying.amount);
          bus.emit('floating:spawn', {
            gx: dst.x + 0.5,
            gy: dst.y + 0.5,
            text: `+${carrying.amount} 🪵`,
            color: '#fde68a',
          });
        } else if (job?.kind === 'hunt') {
          addBufferAmount(dst.outputBuffer, carrying.resource, carrying.amount);
          if (job.extraResource && job.extraAmount) {
            addBufferAmount(dst.outputBuffer, job.extraResource, job.extraAmount);
          }
          bus.emit('floating:spawn', {
            gx: dst.x + 0.5,
            gy: dst.y + 0.5,
            text: job.extraAmount
              ? `+${carrying.amount} 🥩 +${job.extraAmount} 獸皮`
              : `+${carrying.amount} 🥩`,
            color: '#fca5a5',
          });
        } else if (!dst.isConstructed || dst.isUpgrading) {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          dst.constructionDelivered ??= {};
          dst.constructionDelivered[carrying.resource] =
            (dst.constructionDelivered[carrying.resource] ?? 0) + carrying.amount;
          const missing = getMissingSiteMaterialHint(dst);
          dst.statusText = missing
            ? `${dst.isUpgrading ? '⬆️ 升級備料' : '待運建材'}：${missing}`
            : dst.isUpgrading
              ? '⬆️ 升級建材齊全，等待施工'
              : '🏗️ 建材齊全，等待施工';
          bus.emit('floating:spawn', {
            gx: dst.x + dst.width * 0.5,
            gy: dst.y + dst.height * 0.5,
            text: `+${carrying.amount} ${RESOURCES[carrying.resource].icon} 建材`,
            color: '#bae6fd',
          });
          bus.emit('hud:update');
        } else if ((BUILDINGS[dst.type].storageCapacity ?? 0) > 0) {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          if (!RESOURCES[carrying.resource].nonWarehouse) {
            state.resources[carrying.resource] += carrying.amount;
          }
          bus.emit('hud:update');
        } else if (dst.type === 'trading_post') {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          onTradingPostDeliveryArrived(state, bus, carrying.resource, carrying.amount);
        } else {
          addBufferAmount(dst.reservedIn, carrying.resource, -carrying.amount);
          addBufferAmount(dst.inputBuffer, carrying.resource, carrying.amount);
        }

        townie.carrying = null;
        townie.job = null;
        townie.state = 'IDLE';
        townie.idleCooldown = 0.2;
        break;
      }


      case 'WALK_TO_EXTINGUISH': {
        const b = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!b || !b.isOnFire) {
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'EXTINGUISHING';
          townie.actionTimer = 0;
        }
        break;
      }


      case 'EXTINGUISHING': {
        const b = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!b || !b.isOnFire) {
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const workB = getBuildingById(state, townie.workBuildingId ?? undefined, index);
        const isFirefighter = workB?.type === 'fire_tower';
        const hasWater = townie.carrying?.resource === 'water';
        const rate = hasWater ? 34 : isFirefighter ? 24 : 12;
        b.fireProgress = Math.max(0, (b.fireProgress ?? 0) - dt * rate);
        b.statusText = `🚒 滅火救援中 (${Math.ceil(b.fireProgress)}%)`;
        if (b.fireProgress <= 0) {
          b.isOnFire = false;
          b.fireProgress = 0;
          b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
          if (state.almanac) state.almanac.firesExtinguished += 1;
          bus.emit('floating:spawn', {
            gx: b.x + b.width * 0.5,
            gy: b.y + b.height * 0.5,
            text: '💦 火勢撲滅',
            color: '#60a5fa',
          });
          bus.emit('log:message', {
            message: `✅ 「${BUILDINGS[b.type].name}」火勢已成功撲滅！`,
            category: 'production',
            gx: b.x + b.width * 0.5,
            gy: b.y + b.height * 0.5,
          });
          bus.emit('hud:update');
          townie.carrying = null;
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
        }
        break;
      }


      case 'WALK_TO_REPAIR': {
        const b = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!b || b.isOnFire || (!b.isDamaged && (b.condition ?? 100) >= 99)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        if (advanceAlongPath(state, townie, dt)) {
          townie.state = 'REPAIRING';
          townie.actionTimer = 0;
        }
        break;
      }


      case 'REPAIRING': {
        const b = getBuildingById(state, townie.job?.targetBuildingId, index);
        if (!b || b.isOnFire || (!b.isDamaged && (b.condition ?? 100) >= 100)) {
          townie.job = null;
          townie.state = 'IDLE';
          townie.idleCooldown = 0.2;
          break;
        }
        const cost = getArtisanRepairCost(b);
        if (b.isDamaged) {
          b.repairProgress = Math.min(100, (b.repairProgress ?? 0) + dt * 20);
          b.statusText = `🛠️ 搶修重建中 (${Math.floor(b.repairProgress)}%)`;
          if (b.repairProgress >= 100) {
            if (!canAfford(state, cost)) {
              b.repairProgress = 95;
              b.statusText = '⚠️ 缺木板/石材/金幣暫停修繕';
            } else {
              spendCost(state, cost);
              completeBuildingRepair(bus, b);
              if (state.almanac) state.almanac.repairsCompleted += 1;
            }
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        } else {
          b.condition = Math.min(100, (b.condition ?? 100) + dt * 22);
          b.statusText = `🧰 工匠保養修繕中 (${Math.floor(b.condition)}%)`;
          if (b.condition >= 100) {
            if (!canAfford(state, cost)) {
              b.condition = 95;
              b.statusText = '⚠️ 缺木板/金幣暫停保養';
            } else {
              spendCost(state, cost);
              b.condition = 100;
              b.statusText = b.targetWorkers === 0 ? '已停工（未指派人力）' : '待機中';
              if (state.almanac) state.almanac.repairsCompleted += 1;
              bus.emit('floating:spawn', {
                gx: b.x + b.width * 0.5,
                gy: b.y + b.height * 0.5,
                text: `🧰 修繕 (-${cost.plank ?? 0}🪵 -${cost.gold ?? 0}💰)`,
                color: '#86efac',
              });
              bus.emit('hud:update');
            }
            townie.job = null;
            townie.state = 'IDLE';
            townie.idleCooldown = 0.2;
          }
        }
        break;
      }


    default:
      return false;
  }
  return true;
}
