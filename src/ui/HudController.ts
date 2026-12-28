import {
  BuildingLevel, BuildingType,
  CharterId,
  DecreeId,
  FestivalChoiceId,
  GameState,
  GridPoint,
  NewGameOptions,
  ResourceType,
  SoldierClass,
  TerrainGridMode,
  ToolMode,
  TradeCart,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { UpdateManager } from '../core/UpdateManager';
import { APP_VERSION } from '../core/version';
import { SoundSynth } from '../audio/SoundSynth';
import { BUILD_UI_CATEGORIES, BUILDINGS, RESOURCES } from '../simulation/ResourceDef';
import { getDefenseSummary } from '../simulation/DefenseSystem';
import {
  canAfford,
  getGoldCapacity,
  hasAllSiteMaterials,
  isRoadBuildingType,
  scanBuildingHotspots,
} from '../simulation/BuildingSystem';
import { getSeasonModifiers } from '../simulation/SeasonSystem';
import { getTotalFoodCount, getTotalFoodDailyDelta, getWeatherInfo } from '../simulation/EconomySystem';
import { AUTOSAVE_SLOT, saveAndSyncNow } from '../storage/SaveManager';
import { subscribeCloudAuth } from '../storage/CloudSync';
import { DialogManager } from './DialogManager';
import { InspectorPanel } from './InspectorPanel';
import { HomeScreenController } from './HomeScreenController';
import { ModalKind, ModalRouter } from './ModalRouter';
import { mountHudMedievalIcons } from './HudIconMount';
import { SVG_UI_CATALOG, SVG_UI_DEMOLISH, SVG_UI_GOLD } from '../data/uiIcons';

const PERF_HUD_KEY = 'medieval_town_perf_hud_v1';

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
  isSeasonFxEnabled: () => boolean;
  setSeasonFxEnabled: (enabled: boolean) => void;
  getTerrainGridMode?: () => TerrainGridMode;
  setTerrainGridMode?: (mode: TerrainGridMode) => void;
  isDaylightFxEnabled?: () => boolean;
  setDaylightFxEnabled?: (enabled: boolean) => void;
  isContinuousBuild: () => boolean;
  setContinuousBuild: (enabled: boolean) => void;
  isRoadBrushMode?: () => boolean;
  setRoadBrushMode?: (enabled: boolean) => void;
  getBuildingThumb?: (type: BuildingType, level?: BuildingLevel) => string | null;
  onCenterCamera: () => void;
  onPanToGrid: (gx: number, gy: number) => void;
  onZoomStep: (factor: number) => void;
  onDemolishBuilding: (gx: number, gy: number) => void;
  onUpgradeBuilding: (buildingId: string) => void;
  onCancelUpgrade: (buildingId: string) => void;
  onSetBuildingRecipe: (buildingId: string, recipeId: string) => void;
  onSetSlotRecipe: (buildingId: string, slotIdx: number, recipeId: string) => void;
  onSetTargetWorkers: (buildingId: string, target: number) => void;
  onDiscardResource: (res: ResourceType, amount: number) => void;
  onSetResourceCap: (res: ResourceType, cap: number | null) => void;
  onToggleResourceCapAuto: (res: ResourceType) => void;
  onSetManualResourceCap: (res: ResourceType, cap: number) => void;
  onManualTrade: (res: ResourceType, side: 'buy' | 'sell', amount: number) => void;
  onExecuteTradeCart: (cart: TradeCart, merchantId?: string) => boolean;
  onDispatchExpedition: (cart: TradeCart) => boolean;
  onSetAutoTradeRule: (res: ResourceType, sellAbove?: number, buyBelow?: number) => void;
  onToggleAutoTradeRuleEnabled: (res: ResourceType) => boolean;
  onToggleRequestedResource: (res: ResourceType) => boolean;
  onSetAutoExpeditionEnabled: (enabled: boolean) => void;
  onSetAutoExpeditionReserveGold: (gold: number) => void;
  onSetAutoExpeditionRule: (
    mode: 'sell' | 'buy',
    res: ResourceType,
    threshold: number | undefined
  ) => void;
  onRepairBuilding: (buildingId: string) => void;
  onSetBarracksSoldierTarget: (barracksId: string, cls: SoldierClass, target: number) => void;
  onSetDefenseRallyDir: (dir: 'north' | 'south' | 'east' | 'west' | null) => void;
  onSetWatchtowerGarrisonMode: (
    towerId: string,
    mode: 'archer_first' | 'balanced' | 'paused'
  ) => void;
  onRepairAllWalls: () => void;
  onPayRaidTribute: () => { ok: boolean; cost: number; reason?: string };
  onChooseFestival: (id: FestivalChoiceId) => boolean;
  onUnlockCharter: (id: CharterId) => boolean;
  onSetDecree: (id: DecreeId | null) => boolean;
  onTogglePeaceMode: (peace: boolean) => void;
  onToggleAlarm: () => void;
  getPerfStats?: () => { fps: number; tickMs: number };
  getSelection: () => {
    buildingId: string | null;
    townieId: string | null;
    tile: GridPoint | null;
  };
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

export class HudController {
  private recentBuilding: BuildingType = 'woodcutter';
  private lastBannerSeason: string | null = null;
  private seasonBannerTimeout: number | null = null;
  private isOnHome = true;
  private perfHudEnabled = false;
  private perfHudTimer: number | null = null;
  private hudRefreshRaf: number | null = null;
  private dockButtons: HTMLButtonElement[] = [];
  private dockBuildingButtons: HTMLButtonElement[] = [];
  private dialogs: DialogManager;
  private inspector: InspectorPanel;
  private home: HomeScreenController;
  private modals: ModalRouter;
  private unsubCloudAuth: (() => void) | null = null;
  private onVisibilityChange: (() => void) | null = null;
  private onReleaseInspectorPointer: (() => void) | null = null;

  constructor(
    private bus: EventBus,
    private messageLog: MessageLog,
    private sound: SoundSynth,
    private updater: UpdateManager,
    private cb: HudCallbacks
  ) {
    try {
      this.perfHudEnabled = window.localStorage.getItem(PERF_HUD_KEY) === '1';
    } catch {
      this.perfHudEnabled = false;
    }
    this.dialogs = new DialogManager({
      el: (id) => this.el(id),
      getState: this.cb.getState,
      isPowerSaver: this.cb.isPowerSaver,
      onDiscardResource: this.cb.onDiscardResource,
      onAfterDiscard: () => {
        this.modals.refreshResourcesLiveIfOpen(this.cb.getState());
      },
    });
    this.modals = new ModalRouter({
      el: (id) => this.el(id),
      bus: this.bus,
      messageLog: this.messageLog,
      sound: this.sound,
      updater: this.updater,
      cb: this.cb,
      dialogs: this.dialogs,
      isOnHome: () => this.isOnHome,
      showHome: () => this.showHome(),
      enterGame: () => this.enterGame(),
      refreshSpeedButtons: () => this.refreshSpeedButtons(),
      refreshHomeContinueButton: () => {
        void this.home.refreshContinueButton();
      },
      selectBuildingForBuild: (type) => this.selectBuildingForBuild(type),
      pushLog: (cat, msg) => this.pushLog(cat, msg),
      isPerfHudEnabled: () => this.perfHudEnabled,
      setPerfHudEnabled: (enabled) => this.setPerfHudEnabled(enabled),
    });
    this.inspector = new InspectorPanel({
      el: (id) => this.el(id),
      bus: this.bus,
      sound: this.sound,
      cb: this.cb,
      openConfirmDialog: (opts) => this.openConfirmDialog(opts),
      openTaxFiscal: () => {
        this.modals.setTaxTab('fiscal');
        this.openModal('tax');
      },
      openModal: (kind) => this.openModal(kind),
    });
    this.home = new HomeScreenController({
      el: (id) => this.el(id),
      sound: this.sound,
      updater: this.updater,
      setState: this.cb.setState,
      startNewGame: this.cb.startNewGame,
      enterGame: () => this.enterGame(),
      pushLog: (cat, msg) => this.pushLog(cat, msg),
      openConfirmDialog: (opts) => this.openConfirmDialog(opts),
      openSaveModal: () => this.openModal('save'),
      openSettingsGeneral: () => {
        this.modals.setSettingsTab('general');
        this.openModal('settings');
      },
      openSettingsChangelog: () => this.modals.openSettingsChangelog(),
      openManualIntro: () => this.modals.openManualIntro(),
    });

    this.buildQuickDock();
    this.bindControls();
    this.home.bind();

    const inspPanel = this.el('inspector-panel');
    let pointerDown = false;
    inspPanel.addEventListener('pointerdown', () => {
      pointerDown = true;
      this.inspector.setPointerDown(true);
    });
    const releaseInspectorPointer = () => {
      if (!pointerDown) return;
      window.setTimeout(() => {
        pointerDown = false;
        this.inspector.setPointerDown(false);
      }, 80);
    };
    this.onReleaseInspectorPointer = releaseInspectorPointer;
    window.addEventListener('pointerup', releaseInspectorPointer);
    window.addEventListener('pointercancel', releaseInspectorPointer);

    this.updater.onUpdateStatus((info) => this.home.applyUpdateUI(info));
    this.bus.on('hud:update', () => this.scheduleRefresh());
    this.bus.on('selection:changed', () => {
      pointerDown = false;
      this.inspector.setPointerDown(false);
      this.inspector.resetCache();
      this.refreshInspector();
    });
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
    mountHudMedievalIcons();
    void this.home.refreshContinueButton();
    this.home.refreshCloudBar();
    this.unsubCloudAuth = subscribeCloudAuth(() => {
      this.home.refreshCloudBar();
      void this.home.refreshContinueButton();
      if (this.modals.getActiveModal() === 'save') {
        this.modals.renderActive();
      }
    });
    this.onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (this.isOnHome) {
          this.home.refreshCloudBar();
          void this.home.refreshContinueButton();
        }
      } else if (!this.isOnHome) {
        void saveAndSyncNow(AUTOSAVE_SLOT, '自動存檔', this.cb.getState());
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.refresh();
  }

  scheduleRefresh(): void {
    if (this.hudRefreshRaf !== null) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      this.refresh();
      return;
    }
    this.hudRefreshRaf = window.requestAnimationFrame(() => {
      this.hudRefreshRaf = null;
      this.refresh();
    });
  }

  dispose(): void {
    if (this.hudRefreshRaf !== null) {
      window.cancelAnimationFrame(this.hudRefreshRaf);
      this.hudRefreshRaf = null;
    }
    if (this.unsubCloudAuth) {
      this.unsubCloudAuth();
      this.unsubCloudAuth = null;
    }
    if (this.onVisibilityChange) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.onVisibilityChange = null;
    }
    if (this.onReleaseInspectorPointer) {
      window.removeEventListener('pointerup', this.onReleaseInspectorPointer);
      window.removeEventListener('pointercancel', this.onReleaseInspectorPointer);
      this.onReleaseInspectorPointer = null;
    }
    if (this.seasonBannerTimeout !== null) {
      window.clearTimeout(this.seasonBannerTimeout);
      this.seasonBannerTimeout = null;
    }
    this.stopPerfHudTimer();
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  private setPerfHudEnabled(enabled: boolean): void {
    this.perfHudEnabled = enabled;
    try {
      window.localStorage.setItem(PERF_HUD_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    this.syncPerfHud();
  }

  private stopPerfHudTimer(): void {
    if (this.perfHudTimer !== null) {
      window.clearInterval(this.perfHudTimer);
      this.perfHudTimer = null;
    }
  }

  private syncPerfHud(): void {
    const el = document.getElementById('perf-hud');
    const shouldShow = this.perfHudEnabled && !this.isOnHome;
    if (el) el.classList.toggle('hidden', !shouldShow);
    if (!shouldShow) {
      this.stopPerfHudTimer();
      return;
    }
    this.refreshPerfHud();
    if (this.perfHudTimer === null) {
      this.perfHudTimer = window.setInterval(() => this.refreshPerfHud(), 500);
    }
  }

  private refreshPerfHud(): void {
    if (!this.perfHudEnabled || this.isOnHome) return;
    const el = document.getElementById('perf-hud');
    if (!el) return;
    const stats = this.cb.getPerfStats?.();
    if (!stats) return;
    el.textContent = `${Math.round(stats.fps)} FPS · ${stats.tickMs.toFixed(1)}ms`;
  }

  showHome(): void {
    this.isOnHome = true;
    this.syncPerfHud();
    if (this.seasonBannerTimeout !== null) {
      window.clearTimeout(this.seasonBannerTimeout);
      this.seasonBannerTimeout = null;
    }
    document.getElementById('season-banner')?.classList.add('hidden');
    this.lastBannerSeason = null;
    this.modals.resetSessionState();
    this.inspector.resetCache();
    this.el('inspector-panel').classList.add('hidden');
    this.el('modal-backdrop').classList.add('hidden');
    this.el('dialog-backdrop').classList.add('hidden');
    this.el('home-screen').classList.remove('hidden');
    this.el('hud-root').classList.add('hidden');
    void this.home.refreshContinueButton();
    this.home.refreshCloudBar();
    this.cb.onExitToHome();
  }

  enterGame(): void {
    this.isOnHome = false;
    this.el('home-screen').classList.add('hidden');
    this.el('hud-root').classList.remove('hidden');
    this.cb.onEnterGame();
    this.syncPerfHud();
    this.refresh();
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

  private selectBuildingForBuild(type: BuildingType): void {
    const def = BUILDINGS[type];
    if (type !== 'road' && type !== 'townhouse') {
      this.recentBuilding = type;
      this.buildQuickDock();
    }
    this.cb.setToolMode({ kind: 'build', buildingType: type });
    this.pushLog('info', `建造模式：${def.name}（可拖曳預覽框或於上方開啟📌連建）`);
    this.refresh();
  }

  private buildQuickDock(): void {
    const dock = this.el('build-dock');
    dock.innerHTML = '';
    this.dockButtons = [];
    this.dockBuildingButtons = [];

    const catalogBtn = document.createElement('button');
    catalogBtn.id = 'btn-open-build-catalog';
    catalogBtn.className = 'build-btn build-btn-catalog';
    catalogBtn.innerHTML = `
      <span class="b-icon">${SVG_UI_CATALOG}</span>
      <span class="b-name">建造目錄</span>
      <span class="b-cost">${BUILD_UI_CATEGORIES.length}類 · ${Object.keys(BUILDINGS).length}座</span>
    `;
    catalogBtn.title = '開啟完整分類建造目錄（含？詳細配方說明）';
    catalogBtn.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('build_catalog');
    });
    dock.appendChild(catalogBtn);
    this.dockButtons.push(catalogBtn);

    const quickTypes: BuildingType[] = ['road', 'townhouse', this.recentBuilding];
    for (const type of quickTypes) {
      const def = BUILDINGS[type];
      const btn = document.createElement('button');
      btn.className = 'build-btn';
      btn.dataset.building = type;
      if (type === this.recentBuilding && type !== 'road' && type !== 'townhouse') {
        btn.id = 'btn-quick-recent';
      } else {
        btn.id = `btn-quick-${type}`;
      }

      const costParts: string[] = [];
      if (def.cost.gold) costParts.push(`${SVG_UI_GOLD}${def.cost.gold}`);
      if (def.cost.log) costParts.push(`${RESOURCES.log.htmlIcon}${def.cost.log}`);
      if (def.cost.plank) costParts.push(`${RESOURCES.plank.htmlIcon}${def.cost.plank}`);
      if (def.cost.stone) costParts.push(`${RESOURCES.stone.htmlIcon}${def.cost.stone}`);

      const thumb = this.cb.getBuildingThumb?.(type) ?? null;
      const iconHtml = thumb
        ? `<span class="b-thumb-frame"><img class="b-thumb" src="${thumb}" alt="${def.name}" width="30" height="30" /></span>`
        : `<span class="b-icon">${def.icon}</span>`;

      btn.innerHTML = `
        ${iconHtml}
        <span class="b-name">${def.name}</span>
        <span class="b-cost">${costParts.slice(0, 2).join(' ')}</span>
      `;
      btn.title = def.shortDesc;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        const cur = this.cb.getToolMode();
        if (cur.kind === 'build' && cur.buildingType === type) {
          this.cb.setToolMode({ kind: 'inspect' });
        } else {
          this.selectBuildingForBuild(type);
        }
        this.refreshDockActiveState();
      });
      dock.appendChild(btn);
      this.dockButtons.push(btn);
      this.dockBuildingButtons.push(btn);
    }

    const demoBtn = document.createElement('button');
    demoBtn.className = 'build-btn build-btn-danger';
    demoBtn.dataset.tool = 'demolish';
    demoBtn.innerHTML = `
      <span class="b-icon">${SVG_UI_DEMOLISH}</span>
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
    this.dockButtons.push(demoBtn);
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
    document.getElementById('btn-food-pill')?.addEventListener('click', () => {
      this.sound.playClick();
      this.modals.setResourceFilter('food');
      this.openModal('resources');
    });
    document.getElementById('btn-defense')?.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('defense');
    });
    document.getElementById('btn-alarm')?.addEventListener('click', () => {
      this.cb.onToggleAlarm();
    });
    this.el('btn-trade').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('trade');
    });
    document.getElementById('btn-almanac')?.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('almanac');
    });
    document.getElementById('btn-happy-pill')?.addEventListener('click', () => {
      this.sound.playClick();
      this.modals.setTaxTab('morale');
      this.openModal('tax');
    });
    document.getElementById('btn-tax')?.addEventListener('click', () => {
      this.sound.playClick();
      this.modals.setTaxTab('fiscal');
      this.openModal('tax');
    });
    document.getElementById('btn-save')?.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('save');
    });
    this.el('btn-settings').addEventListener('click', () => {
      this.sound.playClick();
      this.modals.setSettingsTab('general');
      this.openModal('settings');
    });
    this.el('btn-hud-update').addEventListener('click', () => {
      this.sound.playClick();
      this.modals.setSettingsTab('changelog');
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
    document.getElementById('btn-road-brush-mode')?.addEventListener('click', () => {
      this.sound.playClick();
      this.cb.setRoadBrushMode?.(!(this.cb.isRoadBrushMode?.() ?? false));
      this.refreshDockActiveState();
    });
    document.getElementById('btn-map-quick-ok')?.addEventListener('click', () => {
      this.cb.onConfirmBuild();
      this.refreshDockActiveState();
    });
    document.getElementById('btn-map-quick-reset')?.addEventListener('click', () => {
      this.sound.playClick();
      this.cb.onResetBuildPreview();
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
    const goldEl = this.el('res-gold');
    const goldCap = getGoldCapacity(state);
    goldEl.textContent = String(Math.floor(state.resources.gold));
    if (goldEl.parentElement) {
      const gDelta = state.day > 1 ? state.economy.dailyGoldNetDelta : undefined;
      const gDeltaStr =
        typeof gDelta === 'number'
          ? ` · 近1日 ${gDelta > 0 ? `+${gDelta}` : String(gDelta)}`
          : '';
      goldEl.parentElement.title = `金幣庫存 ${Math.floor(state.resources.gold)} / ${goldCap} · 通膨 ${Math.round(state.economy.inflationPct ?? 0)}%${gDeltaStr}`;
    }
    this.el('res-pop').textContent = String(state.townies.length);

    const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
    const freeCarriers = workers.filter((t) => t.workBuildingId === null).length;
    const hasPendingMaterials = state.buildings.some(
      (b) => (!b.isConstructed || b.isUpgrading) && !hasAllSiteMaterials(b)
    );
    const carrierEl = this.el('res-carriers');
    carrierEl.textContent = `📦${freeCarriers}`;
    carrierEl.classList.toggle('warn', freeCarriers === 0 && hasPendingMaterials);

    const defBtn = document.getElementById('btn-defense');
    const alarmBtn = document.getElementById('btn-alarm');
    const defSum = getDefenseSummary(state);
    if (defBtn) {
      defBtn.classList.toggle('alert-pulse', defSum.raidActive || defSum.raidWarningDays > 0);
      defBtn.title = defSum.peaceMode
        ? '城防軍備（和平模式中）'
        : `城防軍備｜現役 ${defSum.totalSoldiers} 兵 · 威脅 ${defSum.threatLevel}%`;
    }
    if (alarmBtn) {
      alarmBtn.classList.toggle('active', defSum.alarmActive);
      alarmBtn.classList.toggle('alert-pulse', defSum.alarmActive);
      alarmBtn.title = defSum.alarmActive
        ? '城鎮警報鐘（警戒避險中，點擊解除）'
        : '城鎮警報鐘（緊急避險）';
    }

    this.el('res-happy').textContent = `${Math.round(state.economy.happiness)}%`;
    this.el('res-log').textContent = String(state.resources.log);
    this.el('res-plank').textContent = String(state.resources.plank);
    this.el('res-stone').textContent = String(state.resources.stone);
    const totalFood = getTotalFoodCount(state);
    const foodEl = this.el('res-food');
    foodEl.textContent = String(totalFood);
    const foodPill = document.getElementById('btn-food-pill');
    if (foodPill) {
      const fDelta = getTotalFoodDailyDelta(state);
      const fDeltaStr =
        fDelta !== null ? ` · 近1日 ${fDelta > 0 ? `+${fDelta}` : String(fDelta)}` : '';
      foodPill.title = `總糧食 ${totalFood}${fDeltaStr}（點擊開啟食物明細）`;
    }
    const sm = getSeasonModifiers(state.season);
    const wi = getWeatherInfo(state.weather);
    const festTag = state.almanac?.pendingFestivalChoice
      ? ' 🎪!'
      : (state.festivalBuffDays ?? 0) > 0 || state.almanac?.activeFestivalChoice
        ? ' 🎪'
        : '';
    this.el('hud-day').textContent = `${sm.icon}${wi.icon} ${sm.name} ${state.year ?? 1}年 第${state.day}天${festTag}`;
    this.el('hud-day-bar').style.width = `${Math.round(state.dayProgress * 100)}%`;

    if (
      this.lastBannerSeason !== null &&
      this.lastBannerSeason !== state.season &&
      !this.isOnHome &&
      this.cb.isSeasonFxEnabled() &&
      !this.cb.isPowerSaver()
    ) {
      const sb = this.el('season-banner');
      if (sb) {
        sb.innerHTML = `<span class="season-banner-icon">${sm.icon}</span><div><strong>進入第 ${state.year ?? 1} 年 · ${sm.name}</strong><div style="font-size:11px;opacity:0.9">${sm.desc}</div></div>`;
        sb.className = `season-banner season-${state.season}`;
        if (this.seasonBannerTimeout !== null) window.clearTimeout(this.seasonBannerTimeout);
        this.seasonBannerTimeout = window.setTimeout(() => {
          sb.classList.add('hidden');
        }, 4200);
      }
    }
    this.lastBannerSeason = state.season;

    const happyEl = this.el('res-happy');
    const h = state.economy.happiness;
    happyEl.style.color = h >= 75 ? '#4ade80' : h < 35 ? '#f87171' : '#fde047';

    const hotspots = scanBuildingHotspots(state);
    this.el('hotspot-count').textContent = String(hotspots.length);
    const hsBtn = this.el('btn-hotspots');
    const hasUrgent = hotspots.some((x) => x.priority <= 4);
    hsBtn.classList.toggle('urgent', hasUrgent);
    hsBtn.classList.toggle('has-issues', !hasUrgent && hotspots.length > 0);

    for (const btn of this.dockBuildingButtons) {
      const type = btn.dataset.building as BuildingType;
      const affordable = canAfford(state, BUILDINGS[type].cost);
      btn.classList.toggle('unaffordable', !affordable);
    }

    this.refreshDockActiveState();
    this.refreshSpeedButtons();
    this.refreshInspector();
    this.modals.refreshLive(state);
  }

  refreshDockActiveState(): void {
    const mode = this.cb.getToolMode();
    for (const btn of this.dockButtons) {
      const bType = btn.dataset.building;
      const tool = btn.dataset.tool;
      const active =
        (mode.kind === 'build' && bType === mode.buildingType) ||
        (mode.kind === 'demolish' && tool === 'demolish');
      btn.classList.toggle('active', active);
    }

    const banner = this.el('mode-banner');
    const confirmBtn = this.el<HTMLButtonElement>('btn-confirm-mode');
    const resetBtn = this.el<HTMLButtonElement>('btn-reset-mode');
    const contBtn = this.el<HTMLButtonElement>('btn-continuous-build');
    const brushBtn = document.getElementById('btn-road-brush-mode');
    const nudgeGroup = this.el('nudge-group');

    if (mode.kind === 'inspect') {
      banner.classList.add('hidden');
      brushBtn?.classList.add('hidden');
    } else if (mode.kind === 'demolish') {
      banner.classList.remove('hidden');
      this.el('mode-banner-text').textContent = '拆除模式：點建築或道路拆除';
      confirmBtn.classList.add('hidden');
      resetBtn.classList.add('hidden');
      contBtn.classList.add('hidden');
      brushBtn?.classList.add('hidden');
      nudgeGroup.classList.add('hidden');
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

      const isLineType =
        isRoadBuildingType(mode.buildingType) ||
        mode.buildingType === 'palisade' ||
        mode.buildingType === 'stone_wall';
      if (brushBtn) {
        brushBtn.classList.toggle('hidden', !isLineType);
        const isBrush = this.cb.isRoadBrushMode?.() ?? false;
        brushBtn.textContent = isBrush ? '✏️ 拉線:開' : '✋ 移圖模式';
        brushBtn.classList.toggle('btn-primary', isBrush);
      }

      const showContinuous = mode.kind === 'build' && !isLineType;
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
    this.inspector.refresh();
  }

  openConfirmDialog(opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }): void {
    this.dialogs.openConfirmDialog(opts);
  }

  openInputDialog(opts: {
    title: string;
    body: string;
    initialValue?: string;
    confirmLabel: string;
    onConfirm: (val: string) => void;
  }): void {
    this.dialogs.openInputDialog(opts);
  }

  closeDialog(): void {
    this.dialogs.closeDialog();
  }

  private openModal(kind: ModalKind): void {
    this.modals.open(kind);
  }

  closeModal(): void {
    this.modals.close();
  }

  syncSpeedButtons(): void {
    this.refreshSpeedButtons();
  }

  toggleBuildCatalog(): void {
    if (this.modals.getActiveModal() === 'build_catalog') {
      this.closeModal();
    } else {
      this.sound.playClick();
      this.openModal('build_catalog');
    }
  }

  handleEscapeKey(): boolean {
    const dialogBackdrop = document.getElementById('dialog-backdrop');
    if (dialogBackdrop && !dialogBackdrop.classList.contains('hidden')) {
      this.closeDialog();
      return true;
    }
    if (this.modals.getActiveModal() !== null) {
      this.closeModal();
      return true;
    }
    return false;
  }
}
