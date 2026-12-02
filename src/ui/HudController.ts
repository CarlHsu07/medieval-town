import {
  BuildingCategory,
  BuildingType,
  DifficultyPreset,
  GameState,
  MapSizePreset,
  NewGameOptions,
  ResourceCategory,
  ResourceType,
  TerrainPreset,
  ToolMode,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { UpdateCheckResult, UpdateManager } from '../core/UpdateManager';
import { APP_VERSION } from '../core/version';
import { SoundSynth } from '../audio/SoundSynth';
import {
  BUILD_CATEGORIES,
  BUILD_MENU_ORDER,
  BUILDINGS,
  RESOURCES,
} from '../simulation/ResourceDef';
import {
  canAfford,
  getActiveRecipe,
  getAgeStageInfo,
  getBuildingMaxWorkers,
  getFireProtectionRadius,
  getManualRepairCost,
  getPerResourceCap,
  getRequiredSiteMaterials,
  getTotalStoredResources,
  getWarehouseCapacity,
  getUpgradeCost,
  getUpgradeDurationSec,
  hasAllSiteMaterials,
  isRoadBuildingType,
  MAX_BUILDING_LEVEL,
  scanBuildingHotspots,
} from '../simulation/BuildingSystem';
import { getSeasonModifiers } from '../simulation/SeasonSystem';
import { getBufferAmount } from '../simulation/LogisticsManager';
import { getTaxConfig } from '../simulation/EconomySystem';
import { getTownieStateLabel } from '../simulation/TownieAI';
import { AUTOSAVE_SLOT, MANUAL_SLOTS, listAllSlotMeta, loadFromSlot } from '../storage/SaveManager';
import { refreshResourcesModalLive, renderResourcesModal } from './modals/ResourcesModal';
import { renderTradeModal } from './modals/TradeModal';
import { renderAlmanacModal } from './modals/AlmanacModal';
import { renderHotspotModal } from './modals/HotspotModal';
import { renderWorkforceModal } from './modals/WorkforceModal';
import { renderSaveModal } from './modals/SaveModal';
import { renderSettingsModal } from './modals/SettingsModal';
import { renderLogModal, renderTaxModal } from './modals/TaxModal';

export interface HudCallbacks {
  getState: () => GameState;
  setState: (next: GameState) => void;
  startNewGame: (options: NewGameOptions) => void;
  getToolMode: () => ToolMode;
  setToolMode: (mode: ToolMode) => void;
  getSpeed: () => number;
  setSpeed: (speed: number) => void;
  isPowerSaver: () => boolean;
  setPowerSaver: (enabled: boolean) => void;
  isContinuousBuild: () => boolean;
  setContinuousBuild: (enabled: boolean) => void;
  onCenterCamera: () => void;
  onPanToGrid: (gx: number, gy: number) => void;
  onZoomStep: (factor: number) => void;
  onDemolishBuilding: (gx: number, gy: number) => void;
  onUpgradeBuilding: (buildingId: string) => void;
  onCancelUpgrade: (buildingId: string) => void;
  onSetBuildingRecipe: (buildingId: string, recipeId: string) => void;
  onSetTargetWorkers: (buildingId: string, target: number) => void;
  onDiscardResource: (res: ResourceType, amount: number) => void;
  onSetResourceCap: (res: ResourceType, cap: number | null) => void;
  onToggleResourceCapAuto: (res: ResourceType) => void;
  onSetManualResourceCap: (res: ResourceType, cap: number) => void;
  onManualTrade: (res: ResourceType, side: 'buy' | 'sell', amount: number) => void;
  onSetAutoTradeRule: (res: ResourceType, sellAbove?: number, buyBelow?: number) => void;
  onRepairBuilding: (buildingId: string) => void;
  getSelection: () => { buildingId: string | null; townieId: string | null };
  onSelectBuilding: (buildingId: string) => void;
  clearSelection: () => void;
  getBuildBannerState: () => {
    text: string;
    canConfirm: boolean;
    showConfirm: boolean;
    confirmLabel: string;
    showReset: boolean;
    showNudge: boolean;
  };
  onConfirmBuild: () => void;
  onResetBuildPreview: () => void;
  onNudgeBuildPreview: (dx: number, dy: number) => void;
  onEnterGame: () => void;
  onExitToHome: () => void;
}

type ModalKind =
  | 'tax'
  | 'save'
  | 'settings'
  | 'log'
  | 'resources'
  | 'workforce'
  | 'trade'
  | 'almanac'
  | 'hotspots';

export class HudController {
  private activeCategory: BuildingCategory = 'gather';
  private logFilter: LogCategory | 'all' = 'all';
  private resourceFilter: 'all' | ResourceCategory = 'all';
  private tradeTab: 'market' | 'auto' = 'market';
  private settingsTab: 'general' | 'guide' | 'changelog' = 'general';
  private volumeSliderLocked = true;
  private selectedMapSize: MapSizePreset = 48;
  private selectedTerrain: TerrainPreset = 'valley';
  private selectedDifficulty: DifficultyPreset = 'normal';
  private isOnHome = true;
  private activeModal: ModalKind | null = null;

  constructor(
    private bus: EventBus,
    private messageLog: MessageLog,
    private sound: SoundSynth,
    private updater: UpdateManager,
    private cb: HudCallbacks
  ) {
    this.buildCategoryTabs();
    this.buildDockForCategory();
    this.bindControls();
    this.bindHomeControls();

    this.updater.onUpdateStatus((info) => this.applyUpdateUI(info));
    this.bus.on('hud:update', () => this.refresh());
    this.bus.on('selection:changed', () => this.refreshInspector());
    this.bus.on('log:message', ({ message, category, gx, gy }) => {
      this.pushLog(
        category ?? 'info',
        message,
        gx !== undefined && gy !== undefined ? { gx, gy } : undefined
      );
    });
    this.bus.on('alert:critical', ({ message, gx, gy }) => {
      const coords = gx !== undefined && gy !== undefined ? { gx, gy } : undefined;
      if (this.cb.getSpeed() > 1) {
        this.cb.setSpeed(1);
        this.refreshSpeedButtons();
        this.pushLog('alert', `${message}（已自動降回 1× 速度保護小鎮）`, coords);
      } else {
        this.pushLog('alert', message, coords);
      }
      this.sound.playAlert();
    });

    this.el('home-version').textContent = `v${APP_VERSION}`;
    const plankIconEl = this.el('icon-plank');
    if (plankIconEl) plankIconEl.innerHTML = RESOURCES.plank.htmlIcon;
    this.refreshHomeContinueButton();
    this.refresh();
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  showHome(): void {
    this.isOnHome = true;
    this.el('home-screen').classList.remove('hidden');
    this.el('hud-root').classList.add('hidden');
    this.refreshHomeContinueButton();
    this.cb.onExitToHome();
  }

  enterGame(): void {
    this.isOnHome = false;
    this.el('home-screen').classList.add('hidden');
    this.el('hud-root').classList.remove('hidden');
    this.cb.onEnterGame();
    this.refresh();
  }

  private refreshHomeContinueButton(): void {
    const metas = listAllSlotMeta();
    const hasAuto = Boolean(metas[AUTOSAVE_SLOT]);
    const hasAnyManual = MANUAL_SLOTS.some((id) => Boolean(metas[id]));
    const btn = this.el('btn-home-continue');
    if (hasAuto || hasAnyManual) {
      const latest = metas[AUTOSAVE_SLOT] ?? MANUAL_SLOTS.map((id) => metas[id]).find(Boolean)!;
      btn.textContent = `▶ 繼續上次城鎮（第 ${latest.day} 天 · 人口 ${latest.population}）`;
      btn.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
    }
  }

  private applyUpdateUI(info: UpdateCheckResult): void {
    const homeBanner = this.el('home-update-banner');
    const homeText = this.el('home-update-text');
    const hudBtn = this.el('btn-hud-update');

    if (info.hasUpdate) {
      homeBanner.classList.remove('hidden');
      homeText.textContent =
        info.latestVersion !== info.currentVersion
          ? `🆕 發現新版本 v${info.latestVersion}！`
          : '🆕 新版本已下載完成！';
      hudBtn.classList.remove('hidden');
    } else {
      homeBanner.classList.add('hidden');
      hudBtn.classList.add('hidden');
    }
  }

  private bindHomeControls(): void {
    this.el('setup-size-group').querySelectorAll<HTMLButtonElement>('.setup-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.selectedMapSize = Number(btn.dataset.size) as MapSizePreset;
        this.el('setup-size-group')
          .querySelectorAll('.setup-opt')
          .forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    this.el('setup-difficulty-group')
      ?.querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          this.selectedDifficulty = btn.dataset.diff as DifficultyPreset;
          this.el('setup-difficulty-group')
            .querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    this.el('setup-terrain-group')
      .querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          this.selectedTerrain = btn.dataset.terrain as TerrainPreset;
          this.el('setup-terrain-group')
            .querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    this.el('btn-home-continue').addEventListener('click', () => {
      this.sound.playClick();
      const loaded =
        loadFromSlot(AUTOSAVE_SLOT) ??
        MANUAL_SLOTS.map((id) => loadFromSlot(id)).find((s) => s !== null) ??
        null;
      if (loaded) {
        this.cb.setState(loaded);
        this.enterGame();
        this.pushLog('info', `歡迎回來！已載入第 ${loaded.day} 天的城鎮進度`);
      } else {
        this.openConfirmDialog({
          title: '⚠️ 存檔讀取失敗',
          body: '偵測到舊版或異常存檔資料，建議開啟存檔管理刪除舊紀錄並建立新王國。',
          confirmLabel: '開啟存檔管理',
          onConfirm: () => this.openModal('save'),
        });
      }
    });

    this.el('btn-home-new').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.startNewGame({
        mapSize: this.selectedMapSize,
        terrain: this.selectedTerrain,
        difficulty: this.selectedDifficulty,
        seed: Date.now() & 0x7fffffff,
      });
      this.enterGame();
      this.pushLog('info', '新王國已建立！點選下方建築開始規劃你的小鎮');
    });

    this.el('btn-home-load').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('save');
    });

    this.el('btn-home-settings').addEventListener('click', () => {
      this.sound.playClick();
      this.settingsTab = 'general';
      this.openModal('settings');
    });

    this.el('btn-home-updates').addEventListener('click', () => {
      this.sound.playClick();
      this.settingsTab = 'changelog';
      this.openModal('settings');
      this.updater.checkForUpdates().then(() => {
        if (this.activeModal === 'settings' && this.settingsTab === 'changelog') {
          this.renderActiveModal();
        }
      });
    });

    this.el('btn-home-guide').addEventListener('click', () => {
      this.sound.playClick();
      this.settingsTab = 'guide';
      this.openModal('settings');
    });

    this.el('btn-home-apply-update').addEventListener('click', () => {
      this.updater.applyUpdate();
    });
  }

  pushLog(
    category: LogCategory,
    message: string,
    coords?: { gx: number; gy: number }
  ): void {
    const day = this.cb.getState().day;
    const entry = this.messageLog.push(day, category, message, coords);
    const bar = this.el('msg-bar');
    bar.className = `msg-bar msg-${entry.category}`;
    this.el('msg-bar-icon').textContent = entry.icon;
    this.el('msg-bar-text').textContent = `第 ${entry.day} 天｜${entry.message}`;
  }

  private buildCategoryTabs(): void {
    const wrap = this.el('build-cat-tabs');
    wrap.innerHTML = '';

    for (const cat of BUILD_CATEGORIES) {
      const btn = document.createElement('button');
      btn.className = `cat-tab-btn ${cat.id === this.activeCategory ? 'active' : ''}`;
      btn.dataset.cat = cat.id;
      btn.textContent = `${cat.icon} ${cat.label}`;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.activeCategory = cat.id;
        wrap.querySelectorAll('.cat-tab-btn').forEach((b) => {
          b.classList.toggle('active', (b as HTMLElement).dataset.cat === cat.id);
        });
        this.buildDockForCategory();
        this.refresh();
      });
      wrap.appendChild(btn);
    }
  }

  private buildDockForCategory(): void {
    const dock = this.el('build-dock');
    dock.innerHTML = '';

    const list = BUILD_MENU_ORDER.filter((t) => BUILDINGS[t].category === this.activeCategory);
    for (const type of list) {
      const def = BUILDINGS[type];
      const btn = document.createElement('button');
      btn.className = 'build-btn';
      btn.dataset.building = type;

      const costParts: string[] = [];
      if (def.cost.gold) costParts.push(`💰${def.cost.gold}`);
      if (def.cost.log) costParts.push(`🪵${def.cost.log}`);
      if (def.cost.plank) costParts.push(`${RESOURCES.plank.htmlIcon}${def.cost.plank}`);
      if (def.cost.stone) costParts.push(`🪨${def.cost.stone}`);
      if (def.cost.tools) costParts.push(`🔧${def.cost.tools}`);

      btn.innerHTML = `
        <span class="b-icon">${def.icon}</span>
        <span class="b-name">${def.name}</span>
        <span class="b-cost">${costParts.join(' ')}</span>
      `;
      btn.title = def.shortDesc;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        const cur = this.cb.getToolMode();
        if (cur.kind === 'build' && cur.buildingType === type) {
          this.cb.setToolMode({ kind: 'inspect' });
        } else {
          this.cb.setToolMode({ kind: 'build', buildingType: type });
          this.pushLog('info', `建造模式：${def.name}（可直接拖曳預覽框或點地圖調整位置）`);
        }
        this.refreshDockActiveState();
      });
      dock.appendChild(btn);
    }

    const demoBtn = document.createElement('button');
    demoBtn.className = 'build-btn build-btn-danger';
    demoBtn.dataset.tool = 'demolish';
    demoBtn.innerHTML = `
      <span class="b-icon">🔨</span>
      <span class="b-name">拆除</span>
      <span class="b-cost">退還50%</span>
    `;
    demoBtn.addEventListener('click', () => {
      this.sound.playClick();
      const cur = this.cb.getToolMode();
      if (cur.kind === 'demolish') {
        this.cb.setToolMode({ kind: 'inspect' });
      } else {
        this.cb.setToolMode({ kind: 'demolish' });
        this.pushLog('alert', '拆除模式已開啟：點擊建築或道路即可拆除');
      }
      this.refreshDockActiveState();
    });
    dock.appendChild(demoBtn);
  }

  private bindControls(): void {
    for (const sp of [0, 1, 2, 3]) {
      this.el(`btn-speed-${sp}`).addEventListener('click', () => {
        this.sound.playClick();
        this.cb.setSpeed(sp);
        this.refreshSpeedButtons();
      });
    }

    this.el('btn-workforce').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('workforce');
    });
    this.el('btn-resources').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('resources');
    });
    this.el('btn-trade').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('trade');
    });
    this.el('btn-almanac').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('almanac');
    });
    this.el('btn-tax').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('tax');
    });
    this.el('btn-save').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('save');
    });
    this.el('btn-settings').addEventListener('click', () => {
      this.sound.playClick();
      this.settingsTab = 'general';
      this.openModal('settings');
    });
    this.el('btn-hud-update').addEventListener('click', () => {
      this.sound.playClick();
      this.settingsTab = 'changelog';
      this.openModal('settings');
    });
    this.el('msg-bar').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('log');
    });
    this.el('btn-hotspots').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('hotspots');
    });

    this.el('btn-center').addEventListener('click', () => this.cb.onCenterCamera());
    this.el('btn-zoom-in').addEventListener('click', () => this.cb.onZoomStep(1.2));
    this.el('btn-zoom-out').addEventListener('click', () => this.cb.onZoomStep(1 / 1.2));

    this.el('btn-nudge-ul').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onNudgeBuildPreview(-1, 0);
      this.refreshDockActiveState();
    });
    this.el('btn-nudge-ur').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onNudgeBuildPreview(0, -1);
      this.refreshDockActiveState();
    });
    this.el('btn-nudge-dl').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onNudgeBuildPreview(0, 1);
      this.refreshDockActiveState();
    });
    this.el('btn-nudge-dr').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onNudgeBuildPreview(1, 0);
      this.refreshDockActiveState();
    });

    this.el('btn-continuous-build').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.setContinuousBuild(!this.cb.isContinuousBuild());
      this.refreshDockActiveState();
    });

    this.el('btn-confirm-mode').addEventListener('click', () => {
      this.cb.onConfirmBuild();
      this.refreshDockActiveState();
    });
    this.el('btn-reset-mode').addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onResetBuildPreview();
      this.refreshDockActiveState();
    });
    this.el('btn-cancel-mode').addEventListener('click', () => {
      this.cb.setToolMode({ kind: 'inspect' });
      this.refreshDockActiveState();
    });
    this.el('modal-backdrop').addEventListener('click', (e) => {
      if (e.target === this.el('modal-backdrop')) {
        this.closeModal();
      }
    });
    this.el('dialog-backdrop').addEventListener('click', (e) => {
      if (e.target === this.el('dialog-backdrop')) {
        this.closeDialog();
      }
    });
  }

  refresh(): void {
    const state = this.cb.getState();
    this.el('res-gold').textContent = String(Math.floor(state.resources.gold));
    this.el('res-pop').textContent = String(state.townies.length);

    const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
    const freeCarriers = workers.filter((t) => t.workBuildingId === null).length;
    const hasPendingMaterials = state.buildings.some(
      (b) => (!b.isConstructed || b.isUpgrading) && !hasAllSiteMaterials(b)
    );
    const carrierEl = this.el('res-carriers');
    carrierEl.textContent = `📦${freeCarriers}`;
    carrierEl.classList.toggle('warn', freeCarriers === 0 && hasPendingMaterials);

    this.el('res-happy').textContent = `${Math.round(state.economy.happiness)}%`;
    this.el('res-log').textContent = String(state.resources.log);
    this.el('res-plank').textContent = String(state.resources.plank);
    this.el('res-stone').textContent = String(state.resources.stone);
    this.el('res-food').textContent = String(
      (state.resources.bread ?? 0) +
        (state.resources.fish ?? 0) +
        (state.resources.raw_meat ?? 0) +
        (state.resources.sausage ?? 0) +
        (state.resources.cured_meat ?? 0)
    );
    const sm = getSeasonModifiers(state.season);
    const festTag = (state.festivalBuffDays ?? 0) > 0 ? ` 🎪` : '';
    this.el('hud-day').textContent = `${sm.icon} ${sm.name} ${state.year ?? 1}年 第${state.day}天${festTag}`;
    this.el('hud-day-bar').style.width = `${Math.round(state.dayProgress * 100)}%`;

    const happyEl = this.el('res-happy');
    const h = state.economy.happiness;
    happyEl.style.color = h >= 75 ? '#4ade80' : h < 35 ? '#f87171' : '#fde047';

    // Update Hotspot badge
    const hotspots = scanBuildingHotspots(state);
    this.el('hotspot-count').textContent = String(hotspots.length);
    const hsBtn = this.el('btn-hotspots');
    const hasUrgent = hotspots.some((x) => x.priority <= 4);
    hsBtn.classList.toggle('urgent', hasUrgent);
    hsBtn.classList.toggle('has-issues', !hasUrgent && hotspots.length > 0);

    const buttons = document.querySelectorAll<HTMLButtonElement>('#build-dock .build-btn[data-building]');
    buttons.forEach((btn) => {
      const type = btn.dataset.building as BuildingType;
      const affordable = canAfford(state, BUILDINGS[type].cost);
      btn.classList.toggle('unaffordable', !affordable);
    });

    this.refreshDockActiveState();
    this.refreshSpeedButtons();
    this.refreshInspector();

    // Non-destructive live refresh for open ResourcesModal (zero button/scroll jump!)
    if (
      this.activeModal === 'resources' &&
      !this.el('modal-backdrop').classList.contains('hidden')
    ) {
      refreshResourcesModalLive(this.el('modal-content'), state);
    }
  }

  refreshDockActiveState(): void {
    const mode = this.cb.getToolMode();
    const buttons = document.querySelectorAll<HTMLButtonElement>('#build-dock .build-btn');
    buttons.forEach((btn) => {
      const bType = btn.dataset.building;
      const tool = btn.dataset.tool;
      const active =
        (mode.kind === 'build' && bType === mode.buildingType) ||
        (mode.kind === 'demolish' && tool === 'demolish');
      btn.classList.toggle('active', active);
    });

    const banner = this.el('mode-banner');
    const confirmBtn = this.el<HTMLButtonElement>('btn-confirm-mode');
    const resetBtn = this.el<HTMLButtonElement>('btn-reset-mode');
    const nudgeGroup = this.el('nudge-group');
    const contBtn = this.el<HTMLButtonElement>('btn-continuous-build');

    if (mode.kind === 'inspect') {
      banner.classList.add('hidden');
    } else {
      banner.classList.remove('hidden');
      const info = this.cb.getBuildBannerState();
      this.el('mode-banner-text').textContent = info.text;
      nudgeGroup.classList.toggle('hidden', !info.showNudge);
      confirmBtn.classList.toggle('hidden', !info.showConfirm);
      confirmBtn.textContent = info.confirmLabel;
      confirmBtn.disabled = !info.canConfirm;
      confirmBtn.style.opacity = info.canConfirm ? '1' : '0.45';
      resetBtn.classList.toggle('hidden', !info.showReset);

      const showContinuous = mode.kind === 'build' && !isRoadBuildingType(mode.buildingType);
      contBtn.classList.toggle('hidden', !showContinuous);
      const isCont = this.cb.isContinuousBuild();
      contBtn.textContent = isCont ? '📌 連建:開' : '📌 連建:關';
      contBtn.classList.toggle('btn-primary', isCont);
    }
  }

  private refreshSpeedButtons(): void {
    const sp = this.cb.getSpeed();
    for (const s of [0, 1, 2, 3]) {
      this.el(`btn-speed-${s}`).classList.toggle('active', sp === s);
    }
  }

  refreshInspector(): void {
    const panel = this.el('inspector-panel');
    const { buildingId, townieId } = this.cb.getSelection();
    const state = this.cb.getState();

    if (buildingId) {
      const b = state.buildings.find((x) => x.id === buildingId);
      if (!b) {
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

      panel.classList.remove('hidden');

      let detailsHtml = `<div class="insp-row"><span>狀態</span><strong>${b.statusText}</strong></div>`;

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

        if (def.recipes && def.recipes.length > 0) {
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
          detailsHtml += `
            <div class="insp-row">
              <span>人力指派 (0=停工)</span>
              <span class="worker-ctrl">
                <button class="worker-btn" id="insp-w-minus">−</button>
                <strong>${b.assignedWorkerIds.length} / ${targetW} (上限${maxW})</strong>
                <button class="worker-btn" id="insp-w-plus">＋</button>
              </span>
            </div>
          `;
        }
        if (def.housingCapacity > 0) {
          const cap = def.housingCapacity + (lvl - 1) * 2;
          const resCount = state.townies.filter((t) => t.homeBuildingId === b.id).length;
          const taxCfg = getTaxConfig(state.economy.taxLevel);
          const estTax = Math.max(1, Math.round(resCount * 3 * taxCfg.multiplier * ageInfo.taxMult));
          detailsHtml += `<div class="insp-row"><span>入住居民</span><strong>${resCount} / ${cap}</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>每日自動稅收</span><strong>+${estTax} 💰</strong></div>`;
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
        }
        if (activeRecipe?.inputs && activeRecipe.inputs.length > 0) {
          for (const ing of activeRecipe.inputs) {
            const cur = getBufferAmount(b.inputBuffer, ing.resource);
            detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[ing.resource].htmlIcon} ${RESOURCES[ing.resource].name})</span><strong>${cur}</strong></div>`;
          }
        } else if (activeRecipe?.input) {
          const res = activeRecipe.input.resource;
          const cur = getBufferAmount(b.inputBuffer, res);
          const cap = def.inputMax + (lvl - 1) * 2;
          detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
        }
        if (activeRecipe?.altInput) {
          const res = activeRecipe.altInput.resource;
          const cur = getBufferAmount(b.inputBuffer, res);
          detailsHtml += `<div class="insp-row"><span>替代原料 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur}</strong></div>`;
        }
        if (activeRecipe?.output && b.type !== 'fire_tower') {
          const res = activeRecipe.output.resource;
          const cur = getBufferAmount(b.outputBuffer, res);
          const cap = def.outputMax + (lvl - 1) * 3;
          detailsHtml += `<div class="insp-row"><span>產物槽 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
        }
        if (activeRecipe?.extraOutput) {
          const res = activeRecipe.extraOutput.resource;
          const cur = getBufferAmount(b.outputBuffer, res);
          const cap = def.outputMax + (lvl - 1) * 3;
          detailsHtml += `<div class="insp-row"><span>副產物 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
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
        if (b.isWorking) {
          detailsHtml += `
            <div class="insp-progress">
              <div class="insp-progress-fill" style="width:${Math.round(b.productionProgress * 100)}%"></div>
            </div>
          `;
        }
      }

      const condNow = b.condition ?? 100;
      const canManualRepair = b.isConstructed && !b.isOnFire && (b.isDamaged || condNow < 98);
      const repairCost = getManualRepairCost(b);
      const repairAffordable = canManualRepair && canAfford(state, repairCost);
      const repairCostText = `🪵${repairCost.plank ?? 0}${repairCost.stone ? ` 🪨${repairCost.stone}` : ''} 💰${repairCost.gold ?? 0}`;

      const canUpgrade = b.isConstructed && !b.isDamaged && !b.isUpgrading && lvl < MAX_BUILDING_LEVEL;
      const upgCost = canUpgrade ? getUpgradeCost(b) : null;
      const upgGoldOk = upgCost ? state.resources.gold >= (upgCost.gold ?? 0) : false;
      const upgDur = canUpgrade ? getUpgradeDurationSec(b) : 0;
      const upgCostText = upgCost
        ? Object.entries(upgCost)
            .map(([k, v]) => (k === 'gold' ? `💰${v}` : `${RESOURCES[k as keyof typeof RESOURCES].htmlIcon}${v}`))
            .join(' ')
        : '';

      panel.innerHTML = `
        <div class="insp-header">
          <span>${def.icon} ${def.name} <small style="color:var(--parchment-dim)">${b.isConstructed ? `Lv.${lvl}` : '藍圖工地'}</small></span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-desc">${def.shortDesc}</div>
        ${detailsHtml}
        <div class="insp-actions">
          ${(def.storageCapacity ?? 0) > 0 && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-all-res-btn">📦 物資明細</button>` : ''}
          ${b.type === 'trading_post' && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-trade-btn">🐎 開啟貿易</button>` : ''}
          ${canManualRepair ? `<button class="btn-small btn-primary" id="insp-repair-btn" ${repairAffordable ? '' : 'disabled style="opacity:0.5"'}>🛠️ ${b.isDamaged ? '急修' : '修繕'} (${repairCostText})</button>` : ''}
          ${b.isUpgrading ? `<button class="btn-small btn-danger" id="insp-cancel-upg-btn">❌ 取消升級</button>` : ''}
          ${
            canUpgrade
              ? `<button class="btn-small btn-primary" id="insp-upgrade-btn" ${upgGoldOk ? '' : 'disabled style="opacity:0.5"'} title="預計施工時間 ${upgDur}s">⬆️ 升級 (${upgCostText})</button>`
              : b.isConstructed && !b.isDamaged && !b.isUpgrading
                ? `<span style="font-size:11px;color:var(--gold)">✨ 已滿級</span>`
                : ''
          }
          <button class="btn-small btn-danger" id="insp-demolish-btn">${b.isConstructed ? '🔨 拆除' : '❌ 取消藍圖'}</button>
        </div>
      `;

      this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
      this.el('insp-open-wf-btn')?.addEventListener('click', () => {
        this.sound.playClick();
        this.openModal('workforce');
      });
      this.el('insp-open-trade-btn')?.addEventListener('click', () => {
        this.sound.playClick();
        this.openModal('trade');
      });
      panel.querySelectorAll<HTMLButtonElement>('[data-insp-recipe]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onSetBuildingRecipe(b.id, btn.dataset.inspRecipe!);
          this.refreshInspector();
        });
      });
      this.el('insp-w-minus')?.addEventListener('click', () => {
        this.sound.playClick();
        this.cb.onSetTargetWorkers(b.id, targetW - 1);
      });
      this.el('insp-w-plus')?.addEventListener('click', () => {
        this.sound.playClick();
        this.cb.onSetTargetWorkers(b.id, targetW + 1);
      });
      this.el('insp-all-res-btn')?.addEventListener('click', () => {
        this.sound.playClick();
        this.openModal('resources');
      });
      this.el('insp-repair-btn')?.addEventListener('click', () => {
        this.cb.onRepairBuilding(b.id);
      });
      this.el('insp-cancel-upg-btn')?.addEventListener('click', () => {
        this.cb.onCancelUpgrade(b.id);
      });
      this.el('insp-upgrade-btn')?.addEventListener('click', () => {
        this.cb.onUpgradeBuilding(b.id);
      });
      this.el('insp-demolish-btn').addEventListener('click', () => {
        this.openConfirmDialog({
          title: b.isConstructed ? `🔨 拆除「${def.name}」` : `❌ 取消「${def.name}」藍圖`,
          body: b.isConstructed
            ? `確定要拆除這座 ${def.icon} ${def.name} (Lv.${lvl}) 嗎？拆除後將退還 50% 基礎建造成本。`
            : `確定要取消這座尚未完工的 ${def.icon} ${def.name} 藍圖嗎？將全額（100%）退還金幣與已搬運建材。`,
          confirmLabel: b.isConstructed ? '確認拆除' : '確認取消',
          danger: true,
          onConfirm: () => {
            this.cb.onDemolishBuilding(b.x, b.y);
            this.cb.clearSelection();
          },
        });
      });
      return;
    }

    if (townieId) {
      const t = state.townies.find((x) => x.id === townieId);
      if (!t) {
        panel.classList.add('hidden');
        return;
      }
      panel.classList.remove('hidden');
      const isHome = (t.roleType ?? 'worker') === 'homemaker';
      const role = isHome
        ? '居家照料家眷 🏡'
        : t.workBuildingId
          ? `${BUILDINGS[state.buildings.find((b) => b.id === t.workBuildingId)?.type ?? 'woodcutter'].name} 工人`
          : '自由搬運工';
      const carryingStr = t.carrying
        ? `${RESOURCES[t.carrying.resource].htmlIcon} ${RESOURCES[t.carrying.resource].name} ×${t.carrying.amount}`
        : '空手';

      panel.innerHTML = `
        <div class="insp-header">
          <span>🧑 居民：${t.name}</span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-row"><span>身分／職業</span><strong>${role}</strong></div>
        <div class="insp-row"><span>目前行動</span><strong>${getTownieStateLabel(t)}</strong></div>
        <div class="insp-row"><span>健康狀況</span><strong style="color:${t.isSick ? '#fca5a5' : '#86efac'}">${t.isSick ? '🤒 生病中（須醫館）' : (t.herbShieldDays ?? 0) > 0 ? '🌿 藥草養生中' : '✨ 健康'}</strong></div>
        <div class="insp-row"><span>手執物資</span><strong>${carryingStr}</strong></div>
        <div class="insp-row"><span>飢餓度</span><strong>${Math.round(t.hunger)}%</strong></div>
        <div class="insp-row"><span>體力 / 休假壓力</span><strong>⚡${Math.round(t.energy ?? 100)}% · 🍻${Math.round(t.leisureNeed ?? 0)}%</strong></div>
      `;
      this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
      return;
    }

    panel.classList.add('hidden');
  }

  openConfirmDialog(opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }): void {
    const backdrop = this.el('dialog-backdrop');
    const box = this.el('dialog-box');
    backdrop.classList.remove('hidden');
    box.innerHTML = `
      <h4 class="dialog-title">${opts.title}</h4>
      <div class="dialog-body">${opts.body}</div>
      <div class="dialog-actions">
        <button id="dlg-cancel" class="btn-small">取消</button>
        <button id="dlg-ok" class="btn-small ${opts.danger ? 'btn-danger' : 'btn-primary'}">${opts.confirmLabel}</button>
      </div>
    `;
    this.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
    this.el('dlg-ok').addEventListener('click', () => {
      this.closeDialog();
      opts.onConfirm();
    });
  }

  openInputDialog(opts: {
    title: string;
    body: string;
    initialValue?: string;
    confirmLabel: string;
    onConfirm: (val: string) => void;
  }): void {
    const backdrop = this.el('dialog-backdrop');
    const box = this.el('dialog-box');
    backdrop.classList.remove('hidden');
    box.innerHTML = `
      <h4 class="dialog-title">${opts.title}</h4>
      <div class="dialog-body">${opts.body}</div>
      <input id="dlg-input" class="dialog-input" type="text" />
      <div class="dialog-actions">
        <button id="dlg-cancel" class="btn-small">關閉</button>
        <button id="dlg-ok" class="btn-small btn-primary">${opts.confirmLabel}</button>
      </div>
    `;
    const input = this.el<HTMLInputElement>('dlg-input');
    input.value = opts.initialValue ?? '';
    this.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
    this.el('dlg-ok').addEventListener('click', () => {
      const val = input.value;
      this.closeDialog();
      opts.onConfirm(val);
    });
  }

  closeDialog(): void {
    this.el('dialog-backdrop').classList.add('hidden');
  }

  private openResourceInfoDialog(res: ResourceType): void {
    const meta = RESOURCES[res];
    const backdrop = this.el('dialog-backdrop');
    const box = this.el('dialog-box');
    backdrop.classList.remove('hidden');
    box.innerHTML = `
      <h4 class="dialog-title">${meta.htmlIcon} ${meta.name} — 用途說明</h4>
      <div class="dialog-body">
        ${meta.desc}
        ${meta.perishable ? '<br/><br/>⏳ <strong>生鮮屬性</strong>：超過安全庫存每日會損耗部分存貨（倉庫有🏺陶器時損耗減半）。' : ''}
        ${meta.nonWarehouse ? '<br/><br/>💧 <strong>現場供水</strong>：不佔倉庫空間，直接儲存在水井或消防望樓蓄水池中按需取用。' : ''}
      </div>
      <div class="dialog-actions">
        <button id="dlg-info-ok" class="btn-small btn-primary">了解</button>
      </div>
    `;
    this.el('dlg-info-ok').addEventListener('click', () => this.closeDialog());
  }

  private openDiscardDialog(res: ResourceType): void {
    const meta = RESOURCES[res];
    const maxQty = this.cb.getState().resources[res] ?? 0;
    if (maxQty <= 0) return;

    let dropQty = 1;
    const backdrop = this.el('dialog-backdrop');
    const box = this.el('dialog-box');
    backdrop.classList.remove('hidden');

    const renderDlg = () => {
      box.innerHTML = `
        <h4 class="dialog-title">🗑️ 丟棄「${meta.name}」</h4>
        <div class="dialog-body">
          目前倉庫存量：<strong>${maxQty}</strong> 份。請使用加減鈕調整欲丟棄數量（丟棄後無法復原）：
          <div class="discard-dlg-stepper">
            <button id="dlg-drop-m10" class="res-step-btn">-10</button>
            <button id="dlg-drop-m1" class="res-step-btn">-1</button>
            <span class="discard-dlg-val">${dropQty}</span>
            <button id="dlg-drop-p1" class="res-step-btn">+1</button>
            <button id="dlg-drop-p10" class="res-step-btn">+10</button>
          </div>
        </div>
        <div class="dialog-actions">
          <button id="dlg-cancel" class="btn-small">取消</button>
          <button id="dlg-ok" class="btn-small btn-danger">確認丟棄 ${dropQty} 份</button>
        </div>
      `;
      this.el('dlg-drop-m10').addEventListener('click', () => {
        dropQty = Math.max(1, dropQty - 10);
        renderDlg();
      });
      this.el('dlg-drop-m1').addEventListener('click', () => {
        dropQty = Math.max(1, dropQty - 1);
        renderDlg();
      });
      this.el('dlg-drop-p1').addEventListener('click', () => {
        dropQty = Math.min(maxQty, dropQty + 1);
        renderDlg();
      });
      this.el('dlg-drop-p10').addEventListener('click', () => {
        dropQty = Math.min(maxQty, dropQty + 10);
        renderDlg();
      });
      this.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
      this.el('dlg-ok').addEventListener('click', () => {
        this.closeDialog();
        this.cb.onDiscardResource(res, dropQty);
        if (this.activeModal === 'resources') {
          refreshResourcesModalLive(this.el('modal-content'), this.cb.getState());
        }
      });
    };

    renderDlg();
  }

  private openModal(kind: ModalKind): void {
    this.activeModal = kind;
    this.el('modal-backdrop').classList.remove('hidden');
    this.renderActiveModal();
  }

  private renderActiveModal(): void {
    const content = this.el('modal-content');
    if (this.activeModal === 'tax') {
      renderTaxModal(
        content,
        this.cb.getState(),
        this.bus,
        () => this.closeModal(),
        () => this.sound.playClick()
      );
    } else if (this.activeModal === 'save') {
      renderSaveModal(content, {
        getState: this.cb.getState,
        setState: this.cb.setState,
        isOnHome: () => this.isOnHome,
        enterGame: () => this.enterGame(),
        onClose: () => this.closeModal(),
        onRefreshHomeContinue: () => this.refreshHomeContinueButton(),
        onLog: (cat, msg) => this.pushLog(cat, msg),
        openConfirmDialog: (opts) => this.openConfirmDialog(opts),
        openInputDialog: (opts) => this.openInputDialog(opts),
      });
    } else if (this.activeModal === 'settings') {
      renderSettingsModal(content, {
        getState: this.cb.getState,
        sound: this.sound,
        updater: this.updater,
        getTab: () => this.settingsTab,
        setTab: (t) => {
          this.settingsTab = t;
        },
        isPowerSaver: this.cb.isPowerSaver,
        setPowerSaver: this.cb.setPowerSaver,
        isVolumeLocked: () => this.volumeSliderLocked,
        setVolumeLocked: (v) => {
          this.volumeSliderLocked = v;
        },
        isOnHome: () => this.isOnHome,
        showHome: () => this.showHome(),
        onClose: () => this.closeModal(),
        onLog: (cat, msg) => this.pushLog(cat, msg),
      });
    } else if (this.activeModal === 'resources') {
      renderResourcesModal(content, {
        getState: this.cb.getState,
        getFilter: () => this.resourceFilter,
        setFilter: (f) => {
          this.resourceFilter = f;
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
        onOpenInfo: (res) => this.openResourceInfoDialog(res),
        onOpenDiscard: (res) => this.openDiscardDialog(res),
        onToggleCapAuto: (res) => this.cb.onToggleResourceCapAuto(res),
        onSetManualCap: (res, cap) => this.cb.onSetManualResourceCap(res, cap),
      });
    } else if (this.activeModal === 'workforce') {
      renderWorkforceModal(content, {
        getState: this.cb.getState,
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
        onSetTargetWorkers: this.cb.onSetTargetWorkers,
      });
    } else if (this.activeModal === 'trade') {
      renderTradeModal(content, {
        getState: this.cb.getState,
        getTab: () => this.tradeTab,
        setTab: (t) => {
          this.tradeTab = t;
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
        onManualTrade: this.cb.onManualTrade,
        onSetAutoRule: this.cb.onSetAutoTradeRule,
      });
    } else if (this.activeModal === 'almanac') {
      renderAlmanacModal(content, this.cb.getState(), () => this.closeModal());
    } else if (this.activeModal === 'hotspots') {
      renderHotspotModal(content, {
        getState: this.cb.getState,
        onClose: () => this.closeModal(),
        onJumpToBuilding: (id, gx, gy) => {
          this.closeModal();
          this.cb.onPanToGrid(gx, gy);
          this.cb.onSelectBuilding(id);
        },
        onOpenWorkforce: () => this.openModal('workforce'),
      });
    } else if (this.activeModal === 'log') {
      renderLogModal(
        content,
        this.messageLog,
        this.logFilter,
        (f) => {
          this.logFilter = f;
        },
        () => this.closeModal(),
        (gx, gy) => this.cb.onPanToGrid(gx, gy)
      );
    }
  }

  closeModal(): void {
    this.activeModal = null;
    this.el('modal-backdrop').classList.add('hidden');
  }
}
