import {
  ResourceType,
  SoldierClass,
  clampBuildingLevel,
  isHousingBuildingType,
  isWallBuildingType,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { SoundSynth } from '../audio/SoundSynth';
import { BUILDINGS, RESOURCES } from '../simulation/ResourceDef';
import { MILITARY_RATION_PRIORITY, SOLDIER_SPECS } from '../data/buildings/military';
import {
  getBarracksSoldierCapacity,
  getWatchtowerGarrisonCapacity,
  getWatchtowerRange,
  isBeaconOnHighland,
} from '../simulation/DefenseSystem';
import {
  canAfford,
  getActiveRecipe,
  getActiveSlotRecipes,
  getAgeStageInfo,
  getBuildingMaxWorkers,
  getBuildingRequiredInputs,
  getFireProtectionRadius,
  getGoldCapacity,
  getManualRepairCost,
  getPerResourceCap,
  getRequiredSiteMaterials,
  getTotalStoredResources,
  getUpgradeCost,
  getUpgradeDurationSec,
  getWarehouseCapacity,
  getWindPumpRadius,
  hasAllSiteMaterials,
  MAX_BUILDING_LEVEL,
  needsBuildingRepair,
  treatCropPest,
  getRecipeForSlot,
} from '../simulation/BuildingSystem';
import { getSeasonModifiers } from '../simulation/SeasonSystem';
import { getBufferAmount } from '../simulation/LogisticsManager';
import {
  computeAppealBonus,
  computeSanitationSummary,
  getEffectiveInflationMult,
  getEffectiveTaxRatePct,
  getWeatherInfo,
} from '../simulation/EconomySystem';
import { getRiverDockStats, getSingleTradingPostStagingCap } from '../simulation/TradeSystem';
import { getTownieStateLabel, getTownieTenureInfo, hasWindPumpIrrigation } from '../simulation/TownieAI';
import {
  getConnectedDepositCluster,
  getForestWoodSummary,
  getNearbyDepositSummary,
  getTile,
} from '../world/WorldMap';
import type { HudCallbacks } from './HudController';
import { escapeHtml } from './escapeHtml';

export interface InspectorPanelDeps {
  el: <T extends HTMLElement = HTMLElement>(id: string) => T;
  bus: EventBus;
  sound: SoundSynth;
  cb: HudCallbacks;
  openConfirmDialog: (opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }) => void;
  openTaxFiscal: () => void;
  openModal: (kind: 'tax' | 'trade' | 'defense' | 'workforce' | 'resources') => void;
}

/**
 * Renders and updates the bottom/side selection inspector for buildings, townies, and map tiles.
 */
export class InspectorPanel {
  private lastInspectorHtml = '';
  private inspectorPointerDown = false;

  constructor(private deps: InspectorPanelDeps) {}

  setPointerDown(down: boolean): void {
    this.inspectorPointerDown = down;
  }

  resetCache(): void {
    this.lastInspectorHtml = '';
  }

  private revealInspector(panel: HTMLElement): void {
    const wasHidden = panel.classList.contains('hidden');
    if (!wasHidden) return;
    if (this.deps.cb.isPowerSaver()) {
      panel.classList.remove('hidden', 'insp-entering');
      return;
    }
    panel.classList.add('insp-entering');
    panel.classList.remove('hidden');
    void panel.offsetWidth;
    panel.classList.remove('insp-entering');
  }

  private applyInspectorHtml(panel: HTMLElement, html: string, bindEvents: () => void): void {
    if (this.inspectorPointerDown) return;
    if (html === this.lastInspectorHtml) return;
    const prevScroll = panel.scrollTop;
    panel.innerHTML = html;
    this.lastInspectorHtml = html;
    panel.scrollTop = prevScroll;
    bindEvents();
  }

  refresh(): void {
    const panel = this.deps.el('inspector-panel');
    const { buildingId, townieId, tile } = this.deps.cb.getSelection();
    const state = this.deps.cb.getState();

    if (buildingId) {
      const b = state.buildings.find((x) => x.id === buildingId);
      if (!b) {
        this.lastInspectorHtml = '';
        panel.classList.add('hidden');
        return;
      }
      const def = BUILDINGS[b.type];
      const lvl = b.level ?? 1;
      const maxW = getBuildingMaxWorkers(b);
      const targetW = b.targetWorkers ?? def.workersNeeded;
      const activeRecipe = getActiveRecipe(b);
      const freeCarriers = state.townies.filter(
        (t) => (t.roleType ?? 'worker') === 'worker' && t.workBuildingId === null
      ).length;

      this.revealInspector(panel);

      let detailsHtml = `<div class="insp-row"><span>狀態</span><strong>${escapeHtml(b.statusText)}</strong></div>`;

      if (b.isOnFire) {
        const fp = Math.min(100, Math.round(b.fireProgress ?? 0));
        detailsHtml += `
          <div class="insp-fire-box">
            🔥 <strong>火災警報</strong>：火勢程度 ${fp}%（100% 將導致受損停工）<br/>
            消防望樓人員與附近居民正急馳滅火！
          </div>
        `;
      } else if (b.isDamaged) {
        const rp = Math.floor(b.repairProgress ?? 0);
        detailsHtml += `
          <div class="insp-damaged-box">
            🛠️ <strong>受損停工</strong>：火後結構受損，待修復後才能復工（搶修進度 ${rp}%）
          </div>
        `;
      }

      if (!b.isConstructed) {
        const pct = Math.round(b.constructionProgress * 100);
        const matReqs = getRequiredSiteMaterials(b);
        const matHtml = matReqs
          .map(
            (r) =>
              `<span style="margin-right:6px;color:${r.delivered >= r.required ? '#86efac' : '#fde68a'}">${RESOURCES[r.resource].htmlIcon}${RESOURCES[r.resource].name} ${r.delivered}/${r.required}</span>`
          )
          .join('');
        detailsHtml += `
          <div class="insp-row" style="flex-direction:column;gap:3px"><span>📦 工地備料進度</span><div style="font-size:11px;line-height:1.45">${matHtml || '無需額外材料'}</div></div>
          <div class="insp-row"><span>施工進度</span><strong>🏗️ ${pct}%</strong></div>
          <div class="insp-progress">
            <div class="insp-progress-fill build-fill" style="width:${pct}%"></div>
          </div>
          ${freeCarriers === 0 && !hasAllSiteMaterials(b) ? `<div class="insp-fire-box" style="margin:6px 0">⚠️ 目前無自由搬運工！<button class="btn-small btn-primary" id="insp-open-wf-btn" style="margin-top:4px;display:block">👷 調派搬運工</button></div>` : ''}
          <div class="insp-row"><span style="font-size:11px;color:var(--parchment-dim)">運齊建材後開工；開工前取消可 100% 全額退款。</span></div>
        `;
      } else {
        const cond = Math.round(b.condition ?? 100);
        const ageInfo = getAgeStageInfo(cond);
        detailsHtml += `<div class="insp-row"><span>建物耐久度</span><strong style="color:${cond < 45 ? '#fca5a5' : cond < 75 ? '#fde68a' : '#86efac'}">${cond}% (${ageInfo.label})</strong></div>`;
        if (cond < 75) {
          detailsHtml += `<div class="insp-row"><span style="font-size:10px;color:#fcd34d">⚠️ 陳舊影響：稅收 ×${Math.round(ageInfo.taxMult * 100)}% · 火險 ×${ageInfo.fireMult}${ageInfo.moodPenalty > 0 ? ` · 民心 -${ageInfo.moodPenalty}` : ''}</span></div>`;
        }

        if (b.type === 'woodcutter') {
          const woodSum = getForestWoodSummary(state, b.x, b.y, b.width, b.height, 12);
          detailsHtml += `<div class="insp-row"><span>🌲 採伐範圍林木</span><strong>${woodSum.matureTrees} 格成熟 · 約 ${woodSum.harvestableLogs} 原木</strong></div>`;
        } else if (def.requiresDeposit) {
          const depSum = getNearbyDepositSummary(
            state,
            b.x,
            b.y,
            b.width,
            b.height,
            def.requiresDeposit,
            3
          );
          const pctDep = depSum.max > 0 ? Math.round((depSum.total / depSum.max) * 100) : 0;
          detailsHtml += `<div class="insp-row"><span>⛰️ 周邊礦脈儲量</span><strong style="color:${depSum.total <= 0 ? '#fca5a5' : '#fde047'}">${depSum.total} / ${depSum.max} (${pctDep}%)</strong></div>`;
        }

        if (def.recipes && def.recipes.length > 0) {
          if (def.recipes.length > 1 && targetW > 1) {
            const slotHtml = Array.from({ length: targetW }, (_, idx) => {
              const cur = getRecipeForSlot(b, idx);
              const curId = cur && 'id' in cur ? cur.id : def.recipes![0].id;
              const wId = b.assignedWorkerIds[idx];
              const wObj = wId ? state.townies.find((t) => t.id === wId) : undefined;
              const pills = def.recipes!
                .map(
                  (rec) =>
                    `<button class="recipe-pill-btn ${rec.id === curId ? 'active' : ''}" data-insp-slot="${idx}" data-insp-srec="${rec.id}">${rec.label}</button>`
                )
                .join('');
              return `
                <div class="insp-slot-block">
                  <span style="color:var(--parchment-dim);font-size:10px">👷 崗位 ${idx + 1} (${wObj ? escapeHtml(wObj.name) : '待補'})</span>
                  <div class="insp-recipe-pills">${pills}</div>
                </div>
              `;
            }).join('');
            detailsHtml += `
              <div class="insp-recipe-row">
                <span style="color:var(--parchment-dim);font-size:10px">⚙️ 各工位生產項目指派</span>
                ${slotHtml}
              </div>
            `;
          } else {
            const pills = def.recipes
              .map(
                (rec) =>
                  `<button class="recipe-pill-btn ${rec.id === (activeRecipe && 'id' in activeRecipe ? activeRecipe.id : '') ? 'active' : ''}" data-insp-recipe="${rec.id}">${rec.label}</button>`
              )
              .join('');
            detailsHtml += `
              <div class="insp-recipe-row">
                <span style="color:var(--parchment-dim);font-size:10px">⚙️ 生產項目切換</span>
                <div class="insp-recipe-pills">${pills}</div>
              </div>
            `;
          }
        }

        if (b.isUpgrading) {
          const pct = Math.round((b.upgradeProgress ?? 0) * 100);
          const matReqs = getRequiredSiteMaterials(b);
          const matHtml = matReqs
            .map(
              (r) =>
                `<span style="margin-right:6px;color:${r.delivered >= r.required ? '#86efac' : '#fde68a'}">${RESOURCES[r.resource].htmlIcon}${r.delivered}/${r.required}</span>`
            )
            .join('');
          detailsHtml += `
            <div class="insp-damaged-box" style="background:rgba(88,28,135,0.35);border-color:rgba(192,132,252,0.55);color:#e9d5ff">
              ⬆️ <strong>升級至 Lv.${lvl + 1} 工程中</strong>（工時 ${b.upgradeDurationSec ?? 10}s）<br/>
              <div style="margin-top:3px">${matHtml || '材料已齊'}</div>
              <div class="insp-progress" style="margin-top:5px">
                <div class="insp-progress-fill" style="width:${pct}%;background:#c084fc"></div>
              </div>
            </div>
          `;
        }

        if (b.type === 'fire_tower') {
          const waterBuckets = b.outputBuffer.water ?? 0;
          const waterCap = def.outputMax + (lvl - 1) * 3;
          const radius = getFireProtectionRadius(b);
          detailsHtml += `
            <div class="insp-row"><span>🚒 內建蓄水池</span><strong>${waterBuckets} / ${waterCap} 桶</strong></div>
            <div class="insp-row"><span>🛡️ 防護半徑</span><strong>${radius} 格（火險 -75%）</strong></div>
          `;
        }
        if (maxW > 0) {
          const staffBadges = b.assignedWorkerIds
            .map((wid) => {
              const wt = state.townies.find((x) => x.id === wid);
              const ti = wt ? getTownieTenureInfo(wt.tenureDays) : null;
              return ti && ti.badge ? `${escapeHtml(wt!.name)} ${ti.badge}` : '';
            })
            .filter(Boolean);
          detailsHtml += `
            <div class="insp-row">
              <span>人力指派 (0=停工)</span>
              <span class="worker-ctrl">
                <button class="worker-btn" id="insp-w-minus">−</button>
                <strong>${b.assignedWorkerIds.length} / ${targetW} (上限${maxW})</strong>
                <button class="worker-btn" id="insp-w-plus">＋</button>
              </span>
            </div>
            ${
              staffBadges.length > 0
                ? `<div class="insp-row"><span>⚒️ 熟練工匠</span><strong style="color:#fde047">${staffBadges.join(' · ')}</strong></div>`
                : ''
            }
          `;
        }
        if (def.housingCapacity > 0) {
          const cap = def.housingCapacity + (lvl - 1) * Math.max(1, Math.ceil(def.housingCapacity * 0.5));
          const resCount = state.townies.filter((t) => t.homeBuildingId === b.id).length;
          const taxRateFrac = getEffectiveTaxRatePct(state) / 100;
          const estTax = taxRateFrac <= 0 ? 0 : Math.max(1, Math.round(resCount * 3 * taxRateFrac * ageInfo.taxMult));
          detailsHtml += `<div class="insp-row"><span>入住居民</span><strong>${resCount} / ${cap}</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>每日自動稅收</span><strong>+${estTax} 💰</strong></div>`;
          if (isHousingBuildingType(b.type)) {
            const fuelCap = 4 + Math.max(0, lvl - 1) * 2;
            const cFuel = getBufferAmount(b.inputBuffer, 'charcoal');
            const lFuel = getBufferAmount(b.inputBuffer, 'log');
            const totalFuel = cFuel + lFuel;
            const seasonTag = getSeasonModifiers(state.season).winterHeating ? '❄️ 冬季取暖消耗中' : '☀️ 非冬季備儲';
            detailsHtml += `<div class="insp-row"><span>🔥 暖爐燃料 (${seasonTag})</span><strong style="color:${totalFuel > 0 ? '#fde68a' : '#fca5a5'}">⚫${cFuel} 🪵${lFuel} / ${fuelCap}</strong></div>`;
          }
        }
        if (def.dailySalaryPerWorker) {
          const perW = def.dailySalaryPerWorker + Math.max(0, lvl - 1);
          const staffed = Math.min(b.assignedWorkerIds.length, targetW);
          const unpaid = (state.economy.unpaidSalaryDays ?? 0) > 0;
          detailsHtml += `<div class="insp-row"><span>📜 每日公職薪俸</span><strong style="color:${unpaid ? '#fca5a5' : '#fde68a'}">${staffed * perW} 💰/日 (${staffed}人×${perW}💰)${unpaid ? ' · ⚠️欠薪停效' : ''}</strong></div>`;
        }
        if (b.type === 'farm' || b.type === 'vineyard' || b.type === 'herb_garden') {
          const fert = Math.round(b.soilFertility ?? 85);
          const wi = getWeatherInfo(state.weather);
          const pestDays = b.pestDaysLeft ?? 0;
          detailsHtml += `<div class="insp-row"><span>🌱 地力 / 當日天候</span><strong style="color:${fert >= 75 ? '#86efac' : fert < 50 ? '#fca5a5' : '#fde68a'}">${fert}% · ${wi.icon}${wi.name}</strong></div>`;
          if (hasWindPumpIrrigation(state, b)) {
            detailsHtml += `<div class="insp-row"><span>🎡 水車灌溉</span><strong style="color:#7dd3fc">產速 +15% · 免旱 · 地力緩衰</strong></div>`;
          }
          if (pestDays > 0) {
            detailsHtml += `<div class="insp-row"><span>🐛 病蟲害侵襲</span><strong style="color:#fca5a5">產量減半（剩 ${pestDays} 天）</strong></div>`;
          }
        } else if (b.type === 'wind_pump') {
          const rad = getWindPumpRadius(b);
          const cx = b.x + b.width * 0.5;
          const cy = b.y + b.height * 0.5;
          const covered = state.buildings.filter(
            (x) =>
              x.isConstructed &&
              (x.type === 'farm' || x.type === 'vineyard' || x.type === 'herb_garden') &&
              Math.hypot(x.x + x.width * 0.5 - cx, x.y + x.height * 0.5 - cy) <= rad
          ).length;
          detailsHtml += `<div class="insp-row"><span>🎡 灌溉半徑</span><strong style="color:#7dd3fc">${rad} 格（覆蓋 ${covered} 座農園）</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>灌溉增益</span><strong>免旱 1.0× · 產速 +15% · 地力耗損 -35%</strong></div>`;
        } else if (b.type === 'river_dock') {
          const dockStats = getRiverDockStats(state);
          detailsHtml += `<div class="insp-row"><span>⚓ 水運協同</span><strong style="color:#7dd3fc">${dockStats.mannedCount > 0 ? '啟用中（商隊上限 +1 / 航程 -1 天）' : '待指派船務員'}</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>遠征加成</span><strong>載量 +${dockStats.extraCargoCap} 格 · 護衛費 -${Math.round(dockStats.escortDiscountRate * 100)}%</strong></div>`;
        } else if (b.type === 'mountain_beacon') {
          const highland = isBeaconOnHighland(state, b);
          detailsHtml += `<div class="insp-row"><span>🔥 敵襲預警</span><strong style="color:#fde047">提前 2 天預警 · 戰時行軍 +10%</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>地形視野威懾</span><strong>${highland ? '⛰️ 高地石脈視野（+8 威懾）' : '平地視野（+4 威懾）'}</strong></div>`;
        } else if (b.type === 'compost_yard' || b.type === 'bathhouse') {
          const san = computeSanitationSummary(state);
          detailsHtml += `<div class="insp-row"><span>🧼 全鎮衛生潔淨度</span><strong style="color:${san.sanitationPct >= 75 ? '#86efac' : '#fde68a'}">${san.sanitationPct}%（${san.cleaningCapacity}/${san.pollutionLoad}）</strong></div>`;
        } else if (b.type === 'treasury_vault' || b.type === 'town_hall') {
          detailsHtml += `<div class="insp-row"><span>🏦 全鎮金幣上限</span><strong>${Math.floor(state.resources.gold)} / ${getGoldCapacity(state)} 💰</strong></div>`;
        } else if (b.type === 'exchequer') {
          const infPct = Math.round((state.economy.inflationPct ?? 0) * 10) / 10;
          const priceMult = Math.round(getEffectiveInflationMult(state) * 100);
          detailsHtml += `<div class="insp-row"><span>⚖️ 通貨膨脹率</span><strong>${infPct}%（物價 ×${priceMult}%）</strong></div>`;
        }
        if (def.happinessBonus) {
          const bonus = Math.round(def.happinessBonus * (1 + (lvl - 1) * 0.5));
          detailsHtml += `<div class="insp-row"><span>民心加成</span><strong>+${bonus} 😊</strong></div>`;
        }
        if (def.dailyCommerceGold) {
          detailsHtml += `<div class="insp-row"><span>每日商業收益</span><strong>+${Math.round(def.dailyCommerceGold * ageInfo.taxMult)} 💰</strong></div>`;
        }
        if ((state.festivalBuffDays ?? 0) > 0 && (b.type === 'grand_plaza' || b.type === 'festival_pillar')) {
          detailsHtml += `<div class="insp-row"><span>慶典狀態</span><strong style="color:#fde047">🎪 慶典歡騰（剩 ${state.festivalBuffDays} 天 · +8民心/+15%稅）</strong></div>`;
        }
        if (b.type === 'arena') {
          detailsHtml += `<div class="insp-row"><span>當季特色</span><strong>${state.season === 'summer' ? '☀️ 夏季比武主場 (1.35× 門票)' : '⚔️ 跨季比武／射箭自動輪替'}</strong></div>`;
        } else if (b.type === 'cathedral') {
          detailsHtml += `<div class="insp-row"><span>宗教庇護</span><strong style="color:#bae6fd">🕍 減半建築老化扣心 · 全鎮抗病賜福</strong></div>`;
        } else if (b.type === 'trading_post') {
          const postCap = getSingleTradingPostStagingCap(b);
          const pendingTotal = (state.trade?.pendingDeliveries ?? []).reduce(
            (acc, d) => acc + Math.max(0, d.qtyRemaining),
            0
          );
          const merchants = state.trade?.activeMerchants ?? (state.trade?.activeMerchant ? [state.trade.activeMerchant] : []);
          const mText =
            merchants.length > 0
              ? `${merchants.length} 位駐留（${merchants.map((m) => m.name).join('、')}）`
              : `暫無（第 ${state.trade?.nextArrivalDay ?? state.day + 1} 天抵達）`;
          detailsHtml += `<div class="insp-row"><span>駐留商隊</span><strong>${mText}</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>待運容量 / 自動委託</span><strong>📦 ${pendingTotal}/${postCap} 格 · ${lvl >= 2 ? '✅ Lv.2+已解鎖' : '🔒 Lv.2解鎖'}</strong></div>`;
        } else if (isWallBuildingType(b.type)) {
          const wHp = Math.round(b.wallHp ?? def.wallHp ?? 120);
          const wMax = Math.round(b.wallMaxHp ?? def.wallHp ?? 120);
          detailsHtml += `<div class="insp-row"><span>🛡️ 城防結構耐久</span><strong style="color:${wHp < wMax * 0.5 ? '#fca5a5' : '#86efac'}">${wHp} / ${wMax} HP</strong></div>`;
          if (def.isGate) {
            detailsHtml += `<div class="insp-row"><span>通行控制</span><strong>✅ 友軍與商隊通行 · ⛔ 阻隔山賊</strong></div>`;
          }
        } else if (b.type === 'barracks') {
          const cap = getBarracksSoldierCapacity(b);
          const curSoldiers = (state.defense?.soldiers ?? []).filter((s) => s.barracksId === b.id);
          const targets = b.soldierTargets ?? { archer: 2, swordsman: 2, heavy_guard: 1 };
          const rows = (['archer', 'swordsman', 'heavy_guard'] as SoldierClass[])
            .map((cls) => {
              const sp = SOLDIER_SPECS[cls];
              const activeCnt = curSoldiers.filter((s) => s.soldierClass === cls).length;
              const tgt = targets[cls] ?? 0;
              return `
                <div class="insp-row">
                  <span>${sp.icon} ${sp.name}（現役 ${activeCnt}）</span>
                  <span class="worker-ctrl">
                    <button class="worker-btn" data-barrack-cls="${cls}" data-barrack-delta="-1">−</button>
                    <strong>目標 ${tgt}</strong>
                    <button class="worker-btn" data-barrack-cls="${cls}" data-barrack-delta="1">＋</button>
                  </span>
                </div>
              `;
            })
            .join('');
          const rationSum = MILITARY_RATION_PRIORITY.reduce(
            (acc, r) => acc + getBufferAmount(b.inputBuffer, r),
            0
          );
          const milCap = def.inputMax + (lvl - 1) * 8;
          detailsHtml += `
            <div class="insp-row"><span>⚔️ 兵營駐訓人數（${milCap}格軍需倉）</span><strong>${curSoldiers.length} / ${cap} 兵</strong></div>
            ${rows}
            <div class="insp-row"><span>軍糧／弓箭／刀劍／防具</span><strong>🍞${rationSum} 🏹${getBufferAmount(b.inputBuffer, 'arrows')} ⚔️${getBufferAmount(b.inputBuffer, 'sword')} 🛡️${getBufferAmount(b.inputBuffer, 'armor')}</strong></div>
          `;
          if ((b.trainingProgress ?? 0) > 0) {
            detailsHtml += `
              <div class="insp-progress">
                <div class="insp-progress-fill" style="width:${Math.round((b.trainingProgress ?? 0) * 100)}%;background:#60a5fa"></div>
              </div>
            `;
          }
        } else if (b.type === 'watchtower' || b.type === 'border_outpost') {
          const isOutpost = b.type === 'border_outpost';
          const cap = getWatchtowerGarrisonCapacity(b);
          const garrison = (b.assignedSoldierIds ?? []).length;
          const range = getWatchtowerRange(b);
          const rationSum = MILITARY_RATION_PRIORITY.reduce(
            (acc, r) => acc + getBufferAmount(b.inputBuffer, r),
            0
          );
          const milCap = def.inputMax + (lvl - 1) * 8;
          const mode = b.garrisonMode ?? (isOutpost ? 'balanced' : 'archer_first');
          detailsHtml += `
            <div class="insp-row"><span>${isOutpost ? '🚩 哨站駐防士兵' : '🗼 哨塔駐防士兵'}</span><strong>${garrison} / ${cap} 名</strong></div>
            <div class="insp-row"><span>🎯 守禦射程（${milCap}格軍需倉）</span><strong>${range} 格${isOutpost ? '（近戰主動出擊）' : ''}</strong></div>
            <div class="insp-row"><span>駐點軍需儲備</span><strong>🍞${rationSum} 🏹${getBufferAmount(b.inputBuffer, 'arrows')} ⚔️${getBufferAmount(b.inputBuffer, 'sword')} 🛡️${getBufferAmount(b.inputBuffer, 'armor')}</strong></div>
            <div class="insp-row">
              <span>駐防策略</span>
              <span style="display:flex;gap:3px">
                <button class="worker-btn ${mode === 'archer_first' ? 'btn-primary' : ''}" data-insp-tw-mode="archer_first" title="優先進駐弓箭手">🏹</button>
                <button class="worker-btn ${mode === 'balanced' ? 'btn-primary' : ''}" data-insp-tw-mode="balanced" title="均衡駐防">⚖️</button>
                <button class="worker-btn ${mode === 'paused' ? 'btn-danger' : ''}" data-insp-tw-mode="paused" title="暫停駐防">⏸</button>
              </span>
            </div>
          `;
        } else if (isWallBuildingType(b.type) && b.wallMaxHp) {
          const nextHp = lvl < MAX_BUILDING_LEVEL && def.wallHp ? Math.round(def.wallHp * (1 + lvl * 0.5)) : null;
          detailsHtml += `
            <div class="insp-row"><span>🧱 城防耐久（每級 +50%）</span><strong>${Math.round(b.wallHp ?? b.wallMaxHp)} / ${b.wallMaxHp} HP${nextHp ? `（升級→${nextHp}）` : ''}</strong></div>
          `;
        }
        const aggInputs = getBuildingRequiredInputs(b);
        if (aggInputs.primary.length > 0) {
          const cap = def.inputMax + (lvl - 1) * 2;
          for (const ing of aggInputs.primary) {
            const cur = getBufferAmount(b.inputBuffer, ing.resource);
            detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[ing.resource].htmlIcon} ${RESOURCES[ing.resource].name})</span><strong>${cur}${aggInputs.primary.length === 1 ? ` / ${cap}` : ''}</strong></div>`;
          }
          for (const ap of aggInputs.altPairs) {
            const cur = getBufferAmount(b.inputBuffer, ap.alt);
            detailsHtml += `<div class="insp-row"><span>替代原料 (${RESOURCES[ap.alt].htmlIcon} ${RESOURCES[ap.alt].name})</span><strong>${cur}</strong></div>`;
          }
        }
        const slotRecs = getActiveSlotRecipes(b);
        const shownOut = new Set<ResourceType>();
        for (const rec of slotRecs) {
          if (rec.output && b.type !== 'fire_tower' && !shownOut.has(rec.output.resource)) {
            shownOut.add(rec.output.resource);
            const cur = getBufferAmount(b.outputBuffer, rec.output.resource);
            const cap = def.outputMax + (lvl - 1) * 3;
            detailsHtml += `<div class="insp-row"><span>產物槽 (${RESOURCES[rec.output.resource].htmlIcon} ${RESOURCES[rec.output.resource].name})</span><strong>${cur} / ${cap}</strong></div>`;
          }
          if (rec.extraOutput && !shownOut.has(rec.extraOutput.resource)) {
            shownOut.add(rec.extraOutput.resource);
            const cur = getBufferAmount(b.outputBuffer, rec.extraOutput.resource);
            const cap = def.outputMax + (lvl - 1) * 3;
            detailsHtml += `<div class="insp-row"><span>副產物 (${RESOURCES[rec.extraOutput.resource].htmlIcon} ${RESOURCES[rec.extraOutput.resource].name})</span><strong>${cur} / ${cap}</strong></div>`;
          }
        }
        if ((def.storageCapacity ?? 0) > 0) {
          const used = getTotalStoredResources(state);
          const cap = getWarehouseCapacity(state);
          const perCap = getPerResourceCap(state);
          const pct = Math.min(100, Math.round((used / cap) * 100));
          const selfCap = (def.storageCapacity ?? 0) + (lvl - 1) * (b.type === 'warehouse' ? 160 : 80);
          detailsHtml += `
            <div class="insp-row"><span>本建築儲量貢獻</span><strong>+${selfCap} 格</strong></div>
            <div class="insp-row"><span>全鎮總倉儲</span><strong>${used} / ${cap} (${pct}%)</strong></div>
            <div class="insp-row"><span>自動單項上限</span><strong>${perCap} 份（可於物資窗微調）</strong></div>
          `;
        }
        if (def.isDecor) {
          const appeal = computeAppealBonus(state);
          const r = def.appealRadius ?? 3;
          const bx = b.x + b.width * 0.5;
          const by = b.y + b.height * 0.5;
          const nearbyHouses = state.buildings.filter((hb) => {
            if (!hb.isConstructed || !isHousingBuildingType(hb.type)) return false;
            const dx = hb.x + hb.width * 0.5 - bx;
            const dy = hb.y + hb.height * 0.5 - by;
            return dx * dx + dy * dy <= r * r;
          }).length;
          const prestige = b.type === 'statue' ? appeal.statuePrestigeBonus : 0;
          detailsHtml += `
            <div class="insp-row"><span>✨ 造景魅力值（半徑 ${r} 格）</span><strong>+${(def.appealValue ?? 0) + prestige}${prestige > 0 ? `（含榮耀 +${prestige}）` : ''}</strong></div>
            <div class="insp-row"><span>🏘️ 覆蓋鄰近民宅數</span><strong>${nearbyHouses} 棟</strong></div>
            <div class="insp-row"><span>🌿 全鎮造景魅力總覽</span><strong>+${appeal.bonus} / +${appeal.maxBonus}（已美化 ${appeal.coveredHouses}/${appeal.totalHouses} 棟）</strong></div>
            <div class="insp-row"><span>🛡️ 結構維護特性</span><strong>免工人 · 免老化 · 不失火</strong></div>
          `;
        }
        if (b.isWorking) {
          detailsHtml += `
            <div class="insp-progress">
              <div class="insp-progress-fill" style="width:${Math.round(b.productionProgress * 100)}%"></div>
            </div>
          `;
        }
      }

      const canManualRepair = needsBuildingRepair(b);
      const repairCost = getManualRepairCost(b, state);
      const repairAffordable = canManualRepair && canAfford(state, repairCost);
      const repairCostParts: string[] = [];
      if (repairCost.log) repairCostParts.push(`${RESOURCES.log.htmlIcon}${repairCost.log}`);
      if (repairCost.plank) repairCostParts.push(`${RESOURCES.plank.htmlIcon}${repairCost.plank}`);
      if (repairCost.stone) repairCostParts.push(`${RESOURCES.stone.htmlIcon}${repairCost.stone}`);
      if (repairCost.gold) repairCostParts.push(`💰${repairCost.gold}`);
      const repairCostText = repairCostParts.join(' ');

      const canUpgrade = !def.isDecor && b.isConstructed && !b.isDamaged && !b.isUpgrading && lvl < MAX_BUILDING_LEVEL;
      const upgCost = canUpgrade ? getUpgradeCost(b) : null;
      const upgGoldOk = upgCost ? state.resources.gold >= (upgCost.gold ?? 0) : false;
      const upgDur = canUpgrade ? getUpgradeDurationSec(b) : 0;
      const upgCostText = upgCost
        ? Object.entries(upgCost)
            .map(([k, v]) => (k === 'gold' ? `💰${v}` : `${RESOURCES[k as keyof typeof RESOURCES].htmlIcon}${v}`))
            .join(' ')
        : '';

      const bThumb =
        this.deps.cb.getBuildingThumb?.(b.type, b.isConstructed ? clampBuildingLevel(b.level) : 1) ?? null;
      const headerThumbHtml = bThumb
        ? `<span class="insp-thumb-frame"><img class="insp-thumb" src="${bThumb}" alt="${escapeHtml(def.name)}" width="34" height="34" /></span>`
        : `${def.icon}`;

      const html = `
        <div class="insp-header">
          <span class="insp-title-with-thumb">${headerThumbHtml} <span>${def.name} <small style="color:var(--parchment-dim)">${b.isConstructed ? `Lv.${lvl}` : '藍圖工地'}</small></span></span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-desc">${def.shortDesc}</div>
        ${detailsHtml}
        <div class="insp-actions">
          ${b.isConstructed && (b.pestDaysLeft ?? 0) > 0 ? `<button class="btn-small btn-primary" id="insp-cure-pest-btn" ${(state.resources.herbs ?? 0) < 1 ? 'disabled style="opacity:0.5"' : ''}>🌿 藥草驅蟲 (-1🌿)</button>` : ''}
          ${(def.storageCapacity ?? 0) > 0 && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-all-res-btn">📦 物資明細</button>` : ''}
          ${(b.type === 'trading_post' || b.type === 'river_dock') && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-trade-btn">🐎 開啟貿易</button>` : ''}
          ${(b.type === 'barracks' || b.type === 'watchtower' || b.type === 'mountain_beacon' || b.type === 'border_outpost') && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-defense-btn">🛡️ 軍防總覽</button>` : ''}
          ${b.type === 'exchequer' && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-tax-btn">⚖️ 國庫鑄條</button>` : ''}
          ${canManualRepair ? `<button class="btn-small btn-primary" id="insp-repair-btn" ${repairAffordable ? '' : 'disabled style="opacity:0.5"'}>🛠️ ${b.isDamaged ? '急修' : '修繕'} (${repairCostText})</button>` : ''}
          ${b.isUpgrading ? `<button class="btn-small btn-danger" id="insp-cancel-upg-btn">❌ 取消升級</button>` : ''}
          ${
            canUpgrade
              ? `<button class="btn-small btn-primary" id="insp-upgrade-btn" ${upgGoldOk ? '' : 'disabled style="opacity:0.5"'} title="預計施工時間 ${upgDur}s">⬆️ 升級 (${upgCostText})</button>`
              : !def.isDecor && b.isConstructed && !b.isDamaged && !b.isUpgrading
                ? `<span style="font-size:11px;color:var(--gold)">✨ 已滿級</span>`
                : ''
          }
          <button class="btn-small btn-danger" id="insp-demolish-btn">${b.isConstructed ? '🔨 拆除' : '❌ 取消藍圖'}</button>
        </div>
      `;

      this.applyInspectorHtml(panel, html, () => {
        this.deps.el('insp-close-btn').addEventListener('click', () => this.deps.cb.clearSelection());
        this.deps.el('insp-open-defense-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.openModal('defense');
        });
        panel.querySelectorAll<HTMLButtonElement>('[data-insp-tw-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const mode = btn.dataset.inspTwMode as 'archer_first' | 'balanced' | 'paused';
            this.deps.cb.onSetWatchtowerGarrisonMode(b.id, mode);
            this.refresh();
          });
        });
        panel.querySelectorAll<HTMLButtonElement>('[data-barrack-cls]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const cls = btn.dataset.barrackCls as SoldierClass;
            const delta = Number(btn.dataset.barrackDelta ?? 0);
            const defaults: Record<SoldierClass, number> = {
              archer: 2,
              swordsman: 2,
              heavy_guard: 1,
            };
            const curTgt = b.soldierTargets?.[cls] ?? defaults[cls];
            this.deps.cb.onSetBarracksSoldierTarget(b.id, cls, curTgt + delta);
            this.refresh();
          });
        });
        this.deps.el('insp-cure-pest-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          treatCropPest(state, this.deps.bus, b.id);
          this.refresh();
        });
        this.deps.el('insp-open-tax-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.openTaxFiscal();
        });
        this.deps.el('insp-open-wf-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.openModal('workforce');
        });
        this.deps.el('insp-open-trade-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.openModal('trade');
        });
        panel.querySelectorAll<HTMLButtonElement>('[data-insp-recipe]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.deps.cb.onSetBuildingRecipe(b.id, btn.dataset.inspRecipe!);
            this.refresh();
          });
        });
        panel.querySelectorAll<HTMLButtonElement>('[data-insp-slot]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const sIdx = Number(btn.dataset.inspSlot ?? 0);
            const recId = btn.dataset.inspSrec!;
            this.deps.cb.onSetSlotRecipe(b.id, sIdx, recId);
            this.refresh();
          });
        });
        this.deps.el('insp-w-minus')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.cb.onSetTargetWorkers(b.id, targetW - 1);
        });
        this.deps.el('insp-w-plus')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.cb.onSetTargetWorkers(b.id, targetW + 1);
        });
        this.deps.el('insp-all-res-btn')?.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.deps.openModal('resources');
        });
        this.deps.el('insp-repair-btn')?.addEventListener('click', () => {
          this.deps.cb.onRepairBuilding(b.id);
        });
        this.deps.el('insp-cancel-upg-btn')?.addEventListener('click', () => {
          this.deps.cb.onCancelUpgrade(b.id);
        });
        this.deps.el('insp-upgrade-btn')?.addEventListener('click', () => {
          this.deps.cb.onUpgradeBuilding(b.id);
        });
        this.deps.el('insp-demolish-btn').addEventListener('click', () => {
          this.deps.openConfirmDialog({
            title: b.isConstructed ? `🔨 拆除「${def.name}」` : `❌ 取消「${def.name}」藍圖`,
            body: b.isConstructed
              ? `確定要拆除這座 ${def.icon} ${def.name} (Lv.${lvl}) 嗎？拆除後將退還 50% 基礎建造成本。`
              : `確定要取消這座尚未完工的 ${def.icon} ${def.name} 藍圖嗎？將全額（100%）退還金幣與已搬運建材。`,
            confirmLabel: b.isConstructed ? '確認拆除' : '確認取消',
            danger: true,
            onConfirm: () => {
              this.deps.cb.onDemolishBuilding(b.x, b.y);
              this.deps.cb.clearSelection();
            },
          });
        });
      });
      return;
    }

    if (townieId) {
      const t = state.townies.find((x) => x.id === townieId);
      if (!t) {
        this.lastInspectorHtml = '';
        panel.classList.add('hidden');
        return;
      }
      this.revealInspector(panel);
      const isHome = (t.roleType ?? 'worker') === 'homemaker';
      const role = isHome
        ? '居家照料家眷 🏡'
        : t.workBuildingId
          ? `${BUILDINGS[state.buildings.find((b) => b.id === t.workBuildingId)?.type ?? 'woodcutter'].name} 工人`
          : '自由搬運工';
      const carryingStr = t.carrying
        ? `${RESOURCES[t.carrying.resource].htmlIcon} ${RESOURCES[t.carrying.resource].name} ×${t.carrying.amount}`
        : '空手';

      const tenure = !isHome && t.workBuildingId ? getTownieTenureInfo(t.tenureDays) : null;
      const tenureRow = tenure
        ? `<div class="insp-row"><span>⚒️ 任職熟練度</span><strong style="color:${tenure.tier === 'master' ? '#fde047' : tenure.tier === 'skilled' ? '#86efac' : 'var(--parchment)'}">${tenure.badge || tenure.label}（在職 ${tenure.days} 天 · 產速 ×${Math.round(tenure.mult * 100)}%）</strong></div>`
        : '';

      const html = `
        <div class="insp-header">
          <span>🧑 居民：${escapeHtml(t.name)}</span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-row"><span>身分／職業</span><strong>${role}</strong></div>
        ${tenureRow}
        <div class="insp-row"><span>目前行動</span><strong>${escapeHtml(getTownieStateLabel(t))}</strong></div>
        <div class="insp-row"><span>健康狀況</span><strong style="color:${t.isSick ? '#fca5a5' : '#86efac'}">${t.isSick ? `🤒 生病第 ${(t.sickDays ?? 0) + 1} 天（醫館/草藥/休養可痊癒）` : (t.herbShieldDays ?? 0) > 0 ? '🌿 藥草養生中' : '✨ 健康'}</strong></div>
        <div class="insp-row"><span>手執物資</span><strong>${carryingStr}</strong></div>
        <div class="insp-row"><span>飢餓度</span><strong>${Math.round(t.hunger)}%</strong></div>
        <div class="insp-row"><span>體力 / 休假壓力</span><strong>⚡${Math.round(t.energy ?? 100)}% · 🍻${Math.round(t.leisureNeed ?? 0)}%</strong></div>
      `;
      this.applyInspectorHtml(panel, html, () => {
        this.deps.el('insp-close-btn').addEventListener('click', () => this.deps.cb.clearSelection());
      });
      return;
    }

    if (tile) {
      const t = getTile(state, tile.x, tile.y);
      if (t && t.terrain === 'forest') {
        const healthPct = Math.round(t.treeHealth);
        const estLogs = t.treeHealth >= 50 ? Math.floor(t.treeHealth / 50) * 2 : 0;
        const woodSum = getForestWoodSummary(state, t.x, t.y, 1, 1, 4);
        const extraDep =
          t.depositType && (t.depositAmount ?? 0) > 0
            ? `<div class="insp-row" style="margin-top:4px"><span>⛏️ 地下礦脈 (${t.depositType})</span><strong style="color:#fde047">${Math.round(t.depositAmount ?? 0)} / ${Math.round(t.depositMax ?? t.depositAmount ?? 0)}</strong></div>`
            : '';
        this.revealInspector(panel);
        const html = `
          <div class="insp-header">
            <span>🌲 森林資源地塊 <small style="color:var(--parchment-dim)">(${t.x}, ${t.y})</small></span>
            <button class="insp-close" id="insp-close-btn">✕</button>
          </div>
          <div class="insp-desc">伐木屋工人可於 12 格範圍內採伐森林原木；春／夏／秋季會隨自然生長逐漸恢復。</div>
          <div class="insp-row"><span>林木健康／成熟度</span><strong style="color:${healthPct >= 50 ? '#86efac' : '#fde68a'}">${healthPct}%</strong></div>
          <div class="insp-progress"><div class="insp-progress-fill" style="width:${healthPct}%;background:#4ade80"></div></div>
          <div class="insp-row" style="margin-top:6px"><span>單格估計可採原木</span><strong>🪵 約 ${estLogs} 根</strong></div>
          <div class="insp-row"><span>鄰近林區合計 (${woodSum.matureTrees} 成熟/${woodSum.regrowingTrees} 再生)</span><strong>🪵 約 ${woodSum.harvestableLogs} 根</strong></div>
          ${extraDep}
        `;
        this.applyInspectorHtml(panel, html, () => {
          this.deps.el('insp-close-btn').addEventListener('click', () => this.deps.cb.clearSelection());
        });
        return;
      }

      if (t && t.depositType && (t.depositAmount ?? 0) > 0) {
        const depTitle =
          t.depositType === 'stone'
            ? '⛰️ 地下岩石礦脈'
            : t.depositType === 'clay'
              ? '🟤 地下陶土礦床'
              : t.depositType === 'iron'
                ? '🔩 地下鐵礦脈'
                : '🪙 地下金礦脈';
        const mineName =
          t.depositType === 'stone'
            ? '「⛏️ 採石場」或「⚒️ 鐵礦場（副採石）」'
            : t.depositType === 'clay'
              ? '「🏺 採陶場」'
              : t.depositType === 'iron'
                ? '「⚒️ 鐵礦場」'
                : '「🪙 金礦場」';
        const curAmt = Math.round(t.depositAmount ?? 0);
        const maxAmt = Math.max(curAmt, Math.round(t.depositMax ?? curAmt));
        const pct = maxAmt > 0 ? Math.round((curAmt / maxAmt) * 100) : 0;
        const richnessLabel =
          maxAmt >= 260 ? '💎 極富礦脈' : maxAmt >= 160 ? '✨ 富礦' : maxAmt <= 75 ? '🔸 貧礦' : '🔹 標準礦脈';
        const cluster = getConnectedDepositCluster(state, t.x, t.y);
        this.revealInspector(panel);
        const html = `
          <div class="insp-header">
            <span>${depTitle} <small style="color:var(--parchment-dim)">(${t.x}, ${t.y})</small></span>
            <button class="insp-close" id="insp-close-btn">✕</button>
          </div>
          <div class="insp-desc">地下礦脈不阻擋建築或道路！將 ${mineName} 覆蓋於上方或 3 格範圍內即可開採。</div>
          <div class="insp-row"><span>礦脈潛量等級</span><strong style="color:#fde047">${richnessLabel}</strong></div>
          <div class="insp-row"><span>單格剩餘蘊藏</span><strong style="color:${pct < 25 ? '#fca5a5' : '#fde047'}">${curAmt} / ${maxAmt} (${pct}%)</strong></div>
          <div class="insp-progress"><div class="insp-progress-fill" style="width:${pct}%"></div></div>
          <div class="insp-row" style="margin-top:6px"><span>相連礦區總藏量 (${cluster.tiles} 格)</span><strong>${cluster.total} / ${cluster.max}</strong></div>
        `;
        this.applyInspectorHtml(panel, html, () => {
          this.deps.el('insp-close-btn').addEventListener('click', () => this.deps.cb.clearSelection());
        });
        return;
      }
    }

    this.lastInspectorHtml = '';
    panel.classList.add('hidden');
  }
}
