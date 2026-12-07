import {
  BuildingType,
  BuildUiCategory,
  DifficultyPreset,
  GameState,
  GridPoint,
  isHousingBuildingType,
  isWallBuildingType,
  MapSizePreset,
  NewGameOptions,
  ResourceCategory,
  ResourceType,
  SoldierClass,
  TerrainPreset,
  ToolMode,
  TradeCart,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { UpdateCheckResult, UpdateManager } from '../core/UpdateManager';
import { APP_VERSION } from '../core/version';
import { SoundSynth } from '../audio/SoundSynth';
import { BUILD_UI_CATEGORIES, BUILDINGS, RESOURCES } from '../simulation/ResourceDef';
import { SOLDIER_SPECS } from '../data/buildings/military';
import {
  getBarracksSoldierCapacity,
  getDefenseSummary,
  getWatchtowerGarrisonCapacity,
  getWatchtowerRange,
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
  getRecipeForSlot,
  getRequiredSiteMaterials,
  getTotalStoredResources,
  getWarehouseCapacity,
  getUpgradeCost,
  getUpgradeDurationSec,
  hasAllSiteMaterials,
  isRoadBuildingType,
  MAX_BUILDING_LEVEL,
  scanBuildingHotspots,
  treatCropPest,
} from '../simulation/BuildingSystem';
import { getSeasonModifiers } from '../simulation/SeasonSystem';
import { getBufferAmount } from '../simulation/LogisticsManager';
import {
  computeSanitationSummary,
  getEffectiveInflationMult,
  getEffectiveTaxRatePct,
  getTotalFoodCount,
  getWeatherInfo,
} from '../simulation/EconomySystem';
import { generateRandomTownName } from '../simulation/GameState';
import { getSingleTradingPostStagingCap } from '../simulation/TradeSystem';
import { getTownieStateLabel } from '../simulation/TownieAI';
import {
  getConnectedDepositCluster,
  getForestWoodSummary,
  getNearbyDepositSummary,
  getTile,
} from '../world/WorldMap';
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  listAllSlotMeta,
  loadFromCloudSlot,
  loadFromSlot,
  pickPreferredContinueMeta,
  saveAndSyncNow,
} from '../storage/SaveManager';
import {
  getCurrentCloudUser,
  signInWithGoogle,
  signOutGoogle,
  subscribeCloudAuth,
} from '../storage/CloudSync';
import { isCloudSyncAvailable } from '../storage/FirebaseConfig';
import { refreshResourcesModalLive, renderResourcesModal } from './modals/ResourcesModal';
import {
  refreshTradeModalLive,
  renderTradeModal,
  TradeExpeditionSubTab,
  TradeMarketSubTab,
  TradeModalTab,
} from './modals/TradeModal';
import { renderAlmanacModal } from './modals/AlmanacModal';
import { renderHotspotModal } from './modals/HotspotModal';
import { renderWorkforceModal } from './modals/WorkforceModal';
import { renderSaveModal } from './modals/SaveModal';
import { renderSettingsModal } from './modals/SettingsModal';
import { renderLogModal, renderTaxModal } from './modals/TaxModal';
import { renderBuildCatalogModal } from './modals/BuildCatalogModal';
import { ManualChapter, renderManualModal } from './modals/ManualModal';
import { renderDefenseModal } from './modals/DefenseModal';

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
  isContinuousBuild: () => boolean;
  setContinuousBuild: (enabled: boolean) => void;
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
  onTogglePeaceMode: (peace: boolean) => void;
  onToggleAlarm: () => void;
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

type ModalKind =
  | 'tax'
  | 'save'
  | 'settings'
  | 'log'
  | 'resources'
  | 'workforce'
  | 'trade'
  | 'almanac'
  | 'hotspots'
  | 'build_catalog'
  | 'manual'
  | 'defense';

export class HudController {
  private catalogCategory: BuildUiCategory = 'gather';
  private catalogSearch = '';
  private catalogAffordableOnly = false;
  private manualChapter: ManualChapter = 'intro';
  private manualSearch = '';
  private recentBuilding: BuildingType = 'woodcutter';
  private lastBannerSeason: string | null = null;
  private seasonBannerTimeout: number | null = null;
  private logFilter: LogCategory | 'all' = 'all';
  private resourceFilter: 'all' | ResourceCategory = 'all';
  private tradeTab: TradeModalTab = 'market';
  private tradeMarketSubTab: TradeMarketSubTab = 'sell';
  private tradeExpSubTab: TradeExpeditionSubTab = 'sell';
  private tradeHelpOpen = false;
  private selectedMerchantId: string | null = null;
  private tradeCarts: Record<string, TradeCart> = {};
  private preTradeSpeed: number | null = null;
  private settingsTab: 'general' | 'guide' | 'changelog' = 'general';
  private volumeSliderLocked = true;
  private selectedMapSize: MapSizePreset = 96;
  private selectedTerrain: TerrainPreset = 'valley';
  private selectedDifficulty: DifficultyPreset = 'normal';
  private selectedPeaceMode = false;
  private isOnHome = true;
  private activeModal: ModalKind | null = null;
  private taxTab: 'morale' | 'fiscal' = 'fiscal';
  private modalCloseTimer: number | null = null;
  private dialogCloseTimer: number | null = null;
  private lastInspectorHtml = '';
  private inspectorPointerDown = false;

  constructor(
    private bus: EventBus,
    private messageLog: MessageLog,
    private sound: SoundSynth,
    private updater: UpdateManager,
    private cb: HudCallbacks
  ) {
    this.buildQuickDock();
    this.bindControls();
    this.bindHomeControls();

    const inspPanel = this.el('inspector-panel');
    inspPanel.addEventListener('pointerdown', () => {
      this.inspectorPointerDown = true;
    });
    const releaseInspectorPointer = () => {
      if (!this.inspectorPointerDown) return;
      window.setTimeout(() => {
        this.inspectorPointerDown = false;
      }, 80);
    };
    window.addEventListener('pointerup', releaseInspectorPointer);
    window.addEventListener('pointercancel', releaseInspectorPointer);

    this.updater.onUpdateStatus((info) => this.applyUpdateUI(info));
    this.bus.on('hud:update', () => this.refresh());
    this.bus.on('selection:changed', () => {
      this.inspectorPointerDown = false;
      this.lastInspectorHtml = '';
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
    const plankIconEl = this.el('icon-plank');
    if (plankIconEl) plankIconEl.innerHTML = RESOURCES.plank.htmlIcon;
    this.refreshHomeContinueButton();
    this.refreshHomeCloudBar();
    subscribeCloudAuth(() => {
      this.refreshHomeCloudBar();
      void this.refreshHomeContinueButton();
      if (this.activeModal === 'save') {
        this.renderActiveModal();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (this.isOnHome) {
          this.refreshHomeCloudBar();
          void this.refreshHomeContinueButton();
        }
      } else if (!this.isOnHome) {
        void saveAndSyncNow(AUTOSAVE_SLOT, '自動存檔', this.cb.getState());
      }
    });
    this.refresh();
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  showHome(): void {
    this.isOnHome = true;
    if (this.seasonBannerTimeout !== null) {
      window.clearTimeout(this.seasonBannerTimeout);
      this.seasonBannerTimeout = null;
    }
    document.getElementById('season-banner')?.classList.add('hidden');
    this.lastBannerSeason = null;
    this.tradeCarts = {};
    this.selectedMerchantId = null;
    this.preTradeSpeed = null;
    this.activeModal = null;
    this.lastInspectorHtml = '';
    this.el('inspector-panel').classList.add('hidden');
    this.el('modal-backdrop').classList.add('hidden');
    this.el('dialog-backdrop').classList.add('hidden');
    this.el('home-screen').classList.remove('hidden');
    this.el('hud-root').classList.add('hidden');
    this.refreshHomeContinueButton();
    this.refreshHomeCloudBar();
    this.cb.onExitToHome();
  }

  private refreshHomeCloudBar(): void {
    const bar = document.getElementById('home-cloud-bar');
    if (!bar) return;
    if (!isCloudSyncAvailable()) {
      bar.className = 'home-cloud-bar hidden';
      bar.innerHTML = '';
      return;
    }
    const user = getCurrentCloudUser();
    if (!user) {
      bar.className = 'home-cloud-bar';
      bar.innerHTML = `
        <span>☁️ 尚未綁定 Google 雲端存檔</span>
        <button id="btn-home-cloud-signin" class="btn-small btn-primary">🔵 Google 登入同步</button>
      `;
      bar.querySelector('#btn-home-cloud-signin')?.addEventListener('click', async () => {
        this.sound.playClick();
        try {
          await signInWithGoogle();
        } catch (err: any) {
          this.openConfirmDialog({
            title: '⚠️ Google 登入失敗',
            body: err?.message ?? '無法完成登入，請稍後再試。',
            confirmLabel: '確定',
            onConfirm: () => {},
          });
        }
      });
      return;
    }
    bar.className = 'home-cloud-bar connected';
    bar.innerHTML = `
      <span>☁️ 已登入 <strong>${user.displayName}</strong>（自動同步）</span>
      <button id="btn-home-cloud-signout" class="btn-small">登出</button>
    `;
    bar.querySelector('#btn-home-cloud-signout')?.addEventListener('click', async () => {
      this.sound.playClick();
      await signOutGoogle();
    });
  }

  enterGame(): void {
    this.isOnHome = false;
    this.el('home-screen').classList.add('hidden');
    this.el('hud-root').classList.remove('hidden');
    this.cb.onEnterGame();
    this.refresh();
  }

  private async refreshHomeContinueButton(): Promise<void> {
    const metas = await listAllSlotMeta();
    const latest = pickPreferredContinueMeta(metas);
    const btn = this.el('btn-home-continue');
    if (latest) {
      const useCloud = Boolean(latest.cloudIsNewer || latest.syncStatus === 'cloud_only');
      const townLabel = (useCloud ? latest.cloudTownName : latest.townName) || latest.townName || '橡木谷鎮';
      const showDay = useCloud && latest.cloudDay !== undefined ? latest.cloudDay : latest.day;
      const showPop = useCloud && latest.cloudPopulation !== undefined ? latest.cloudPopulation : latest.population;
      const cloudTag = useCloud ? ' · ☁️雲端最新' : '';
      btn.textContent = `▶ 繼續「${townLabel}」（第 ${showDay} 天 · 人口 ${showPop}${cloudTag}）`;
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
    const nameInput = document.getElementById('setup-town-name') as HTMLInputElement | null;
    if (nameInput && !nameInput.value.trim()) {
      nameInput.value = generateRandomTownName();
    }
    document.getElementById('btn-random-town-name')?.addEventListener('click', () => {
      this.sound.playClick();
      if (!nameInput) return;
      const cur = nameInput.value.trim();
      let next = generateRandomTownName();
      for (let i = 0; i < 6 && next === cur; i++) {
        next = generateRandomTownName();
      }
      nameInput.value = next;
    });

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

    document.getElementById('setup-enemy-group')
      ?.querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          this.selectedPeaceMode = btn.dataset.peace === 'true';
          document.getElementById('setup-enemy-group')
            ?.querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    this.el('btn-home-continue').addEventListener('click', async () => {
      this.sound.playClick();
      const metas = await listAllSlotMeta();
      const latest = pickPreferredContinueMeta(metas);
      const enterLoaded = (loaded: GameState | null) => {
        if (loaded) {
          this.cb.setState(loaded);
          this.enterGame();
          this.pushLog('info', `歡迎回到「${loaded.townName || '橡木谷鎮'}」！已載入第 ${loaded.day} 天的進度`);
        } else {
          this.openConfirmDialog({
            title: '⚠️ 存檔讀取失敗',
            body: '偵測到舊版或異常存檔資料，建議開啟存檔管理刪除舊紀錄並建立新王國。',
            confirmLabel: '開啟存檔管理',
            onConfirm: () => this.openModal('save'),
          });
        }
      };

      if (latest?.cloudIsNewer) {
        const cloudDayLabel = latest.cloudDay ?? latest.day;
        this.openConfirmDialog({
          title: '☁️ 雲端有較新進度',
          body: `偵測到雲端存檔比此裝置更新（☁️ 第 ${cloudDayLabel} 天 vs 本機 第 ${latest.day} 天），要直接下載並載入雲端最新進度嗎？`,
          confirmLabel: '☁️ 載入雲端最新進度',
          onConfirm: async () => {
            enterLoaded(await loadFromCloudSlot(latest.slotId));
          },
        });
        return;
      }

      if (latest?.syncStatus === 'cloud_only') {
        enterLoaded(await loadFromCloudSlot(latest.slotId));
        return;
      }

      let loaded = latest ? await loadFromSlot(latest.slotId) : null;
      if (!loaded) {
        loaded = await loadFromSlot(AUTOSAVE_SLOT);
      }
      if (!loaded) {
        for (const id of MANUAL_SLOTS) {
          loaded = await loadFromSlot(id);
          if (loaded) break;
        }
      }
      enterLoaded(loaded);
    });

    this.el('btn-home-new').addEventListener('click', () => {
      this.sound.playClick();
      const townName = nameInput?.value.trim() || generateRandomTownName();
      if (nameInput) nameInput.value = townName;
      this.cb.startNewGame({
        mapSize: this.selectedMapSize,
        terrain: this.selectedTerrain,
        difficulty: this.selectedDifficulty,
        peaceMode: this.selectedPeaceMode,
        seed: Date.now() & 0x7fffffff,
        townName,
      });
      this.enterGame();
      this.pushLog(
        'info',
        `新王國「${townName}」已建立（${this.selectedPeaceMode ? '🕊️ 和平模式' : '⚔️ 敵襲模式'}）！點選下方建築開始規劃小鎮`
      );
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
      this.manualChapter = 'intro';
      this.manualSearch = '';
      this.openModal('manual');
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

    const catalogBtn = document.createElement('button');
    catalogBtn.id = 'btn-open-build-catalog';
    catalogBtn.className = 'build-btn build-btn-catalog';
    catalogBtn.innerHTML = `
      <span class="b-icon">🏗️</span>
      <span class="b-name">建造目錄</span>
      <span class="b-cost">${BUILD_UI_CATEGORIES.length}類 · ${Object.keys(BUILDINGS).length}座</span>
    `;
    catalogBtn.title = '開啟完整分類建造目錄（含？詳細配方說明）';
    catalogBtn.addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('build_catalog');
    });
    dock.appendChild(catalogBtn);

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
      if (def.cost.gold) costParts.push(`💰${def.cost.gold}`);
      if (def.cost.log) costParts.push(`🪵${def.cost.log}`);
      if (def.cost.plank) costParts.push(`${RESOURCES.plank.htmlIcon}${def.cost.plank}`);
      if (def.cost.stone) costParts.push(`🪨${def.cost.stone}`);

      btn.innerHTML = `
        <span class="b-icon">${def.icon}</span>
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
    document.getElementById('btn-food-pill')?.addEventListener('click', () => {
      this.sound.playClick();
      this.resourceFilter = 'food';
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
      this.taxTab = 'morale';
      this.openModal('tax');
    });
    document.getElementById('btn-tax')?.addEventListener('click', () => {
      this.sound.playClick();
      this.taxTab = 'fiscal';
      this.openModal('tax');
    });
    document.getElementById('btn-save')?.addEventListener('click', () => {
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
    const goldEl = this.el('res-gold');
    const goldCap = getGoldCapacity(state);
    goldEl.textContent = String(Math.floor(state.resources.gold));
    if (goldEl.parentElement) {
      goldEl.parentElement.title = `金幣庫存 ${Math.floor(state.resources.gold)} / ${goldCap} · 通膨 ${Math.round(state.economy.inflationPct ?? 0)}%`;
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
      alarmBtn.textContent = defSum.alarmActive ? '🚨' : '🔔';
    }

    this.el('res-happy').textContent = `${Math.round(state.economy.happiness)}%`;
    this.el('res-log').textContent = String(state.resources.log);
    this.el('res-plank').textContent = String(state.resources.plank);
    this.el('res-stone').textContent = String(state.resources.stone);
    this.el('res-food').textContent = String(getTotalFoodCount(state));
    const sm = getSeasonModifiers(state.season);
    const wi = getWeatherInfo(state.weather);
    const festTag = (state.festivalBuffDays ?? 0) > 0 ? ` 🎪` : '';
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

    // Non-destructive live refresh for open ResourcesModal / TradeModal (zero button/scroll jump!)
    if (
      this.activeModal === 'resources' &&
      !this.el('modal-backdrop').classList.contains('hidden')
    ) {
      refreshResourcesModalLive(this.el('modal-content'), state);
    } else if (
      this.activeModal === 'trade' &&
      !this.el('modal-backdrop').classList.contains('hidden')
    ) {
      const content = this.el('modal-content');
      const merchants = state.trade?.activeMerchants ?? (state.trade?.activeMerchant ? [state.trade.activeMerchant] : []);
      const curM =
        (this.selectedMerchantId ? merchants.find((m) => m.id === this.selectedMerchantId) : null) ??
        merchants[0] ??
        null;
      const curMerchantKey = curM?.id ?? 'none';
      const domKey =
        content.querySelector('#trade-merchant-banner')?.getAttribute('data-merchant-key') ?? 'none';
      if (this.tradeTab === 'market' && curMerchantKey !== domKey) {
        this.renderActiveModal();
      } else {
        const activeCart =
          this.tradeTab === 'expedition'
            ? (this.tradeCarts['__expedition__'] ??= { sell: {}, buy: {} })
            : curM
              ? (this.tradeCarts[curM.id] ??= { sell: {}, buy: {} })
              : { sell: {}, buy: {} };
        refreshTradeModalLive(
          content,
          state,
          activeCart,
          this.tradeTab,
          curM?.id ?? null,
          this.tradeHelpOpen
        );
      }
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

  private revealInspector(panel: HTMLElement): void {
    const wasHidden = panel.classList.contains('hidden');
    panel.classList.remove('hidden');
    if (wasHidden && !this.cb.isPowerSaver()) {
      panel.classList.add('insp-entering');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          panel.classList.remove('insp-entering');
        });
      });
    }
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

  refreshInspector(): void {
    const panel = this.el('inspector-panel');
    const { buildingId, townieId, tile } = this.cb.getSelection();
    const state = this.cb.getState();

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
                  <span style="color:var(--parchment-dim);font-size:10px">👷 崗位 ${idx + 1} (${wObj ? wObj.name : '待補'})</span>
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
          if (pestDays > 0) {
            detailsHtml += `<div class="insp-row"><span>🐛 病蟲害侵襲</span><strong style="color:#fca5a5">產量減半（剩 ${pestDays} 天）</strong></div>`;
          }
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
          detailsHtml += `
            <div class="insp-row"><span>⚔️ 兵營駐訓人數（40格軍需倉）</span><strong>${curSoldiers.length} / ${cap} 兵</strong></div>
            ${rows}
            <div class="insp-row"><span>軍糧／弓箭／刀劍／防具</span><strong>🏹${getBufferAmount(b.inputBuffer, 'arrows')} ⚔️${getBufferAmount(b.inputBuffer, 'sword')} 🛡️${getBufferAmount(b.inputBuffer, 'armor')}</strong></div>
          `;
          if ((b.trainingProgress ?? 0) > 0) {
            detailsHtml += `
              <div class="insp-progress">
                <div class="insp-progress-fill" style="width:${Math.round((b.trainingProgress ?? 0) * 100)}%;background:#60a5fa"></div>
              </div>
            `;
          }
        } else if (b.type === 'watchtower') {
          const cap = getWatchtowerGarrisonCapacity(b);
          const garrison = (b.assignedSoldierIds ?? []).length;
          const range = getWatchtowerRange(b);
          detailsHtml += `
            <div class="insp-row"><span>🗼 哨塔駐防士兵</span><strong>${garrison} / ${cap} 名</strong></div>
            <div class="insp-row"><span>🎯 守禦射程（24格軍需倉）</span><strong>${range} 格</strong></div>
            <div class="insp-row"><span>塔內軍需儲備</span><strong>🏹${getBufferAmount(b.inputBuffer, 'arrows')} ⚔️${getBufferAmount(b.inputBuffer, 'sword')}</strong></div>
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

      const html = `
        <div class="insp-header">
          <span>${def.icon} ${def.name} <small style="color:var(--parchment-dim)">${b.isConstructed ? `Lv.${lvl}` : '藍圖工地'}</small></span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-desc">${def.shortDesc}</div>
        ${detailsHtml}
        <div class="insp-actions">
          ${b.isConstructed && (b.pestDaysLeft ?? 0) > 0 ? `<button class="btn-small btn-primary" id="insp-cure-pest-btn" ${(state.resources.herbs ?? 0) < 1 ? 'disabled style="opacity:0.5"' : ''}>🌿 藥草驅蟲 (-1🌿)</button>` : ''}
          ${(def.storageCapacity ?? 0) > 0 && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-all-res-btn">📦 物資明細</button>` : ''}
          ${b.type === 'trading_post' && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-trade-btn">🐎 開啟貿易</button>` : ''}
          ${(b.type === 'barracks' || b.type === 'watchtower') && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-defense-btn">🛡️ 軍防總覽</button>` : ''}
          ${b.type === 'exchequer' && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-open-tax-btn">⚖️ 國庫鑄條</button>` : ''}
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

      this.applyInspectorHtml(panel, html, () => {
        this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
        this.el('insp-open-defense-btn')?.addEventListener('click', () => {
          this.sound.playClick();
          this.openModal('defense');
        });
        panel.querySelectorAll<HTMLButtonElement>('[data-barrack-cls]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const cls = btn.dataset.barrackCls as SoldierClass;
            const delta = Number(btn.dataset.barrackDelta ?? 0);
            const curTgt = b.soldierTargets?.[cls] ?? 0;
            this.cb.onSetBarracksSoldierTarget(b.id, cls, curTgt + delta);
            this.refreshInspector();
          });
        });
        this.el('insp-cure-pest-btn')?.addEventListener('click', () => {
          this.sound.playClick();
          treatCropPest(state, this.bus, b.id);
          this.refreshInspector();
        });
        this.el('insp-open-tax-btn')?.addEventListener('click', () => {
          this.sound.playClick();
          this.taxTab = 'fiscal';
          this.openModal('tax');
        });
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
        panel.querySelectorAll<HTMLButtonElement>('[data-insp-slot]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const sIdx = Number(btn.dataset.inspSlot ?? 0);
            const recId = btn.dataset.inspSrec!;
            this.cb.onSetSlotRecipe(b.id, sIdx, recId);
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

      const html = `
        <div class="insp-header">
          <span>🧑 居民：${t.name}</span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-row"><span>身分／職業</span><strong>${role}</strong></div>
        <div class="insp-row"><span>目前行動</span><strong>${getTownieStateLabel(t)}</strong></div>
        <div class="insp-row"><span>健康狀況</span><strong style="color:${t.isSick ? '#fca5a5' : '#86efac'}">${t.isSick ? `🤒 生病第 ${(t.sickDays ?? 0) + 1} 天（醫館/草藥/休養可痊癒）` : (t.herbShieldDays ?? 0) > 0 ? '🌿 藥草養生中' : '✨ 健康'}</strong></div>
        <div class="insp-row"><span>手執物資</span><strong>${carryingStr}</strong></div>
        <div class="insp-row"><span>飢餓度</span><strong>${Math.round(t.hunger)}%</strong></div>
        <div class="insp-row"><span>體力 / 休假壓力</span><strong>⚡${Math.round(t.energy ?? 100)}% · 🍻${Math.round(t.leisureNeed ?? 0)}%</strong></div>
      `;
      this.applyInspectorHtml(panel, html, () => {
        this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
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
          this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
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
          this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
        });
        return;
      }
    }

    this.lastInspectorHtml = '';
    panel.classList.add('hidden');
  }

  private openAnimatedOverlay(backdrop: HTMLElement, kind: 'modal' | 'dialog'): void {
    const timer = kind === 'modal' ? this.modalCloseTimer : this.dialogCloseTimer;
    if (timer !== null) {
      window.clearTimeout(timer);
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }
    backdrop.classList.remove('hidden', 'is-closing');
    if (this.cb.isPowerSaver()) {
      backdrop.classList.add('is-open');
      return;
    }
    backdrop.classList.remove('is-open');
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!backdrop.classList.contains('hidden')) {
          backdrop.classList.add('is-open');
        }
      });
    });
  }

  private closeAnimatedOverlay(backdrop: HTMLElement, kind: 'modal' | 'dialog'): void {
    const prevTimer = kind === 'modal' ? this.modalCloseTimer : this.dialogCloseTimer;
    if (prevTimer !== null) {
      window.clearTimeout(prevTimer);
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }
    if (this.cb.isPowerSaver() || backdrop.classList.contains('hidden')) {
      backdrop.classList.remove('is-open', 'is-closing');
      backdrop.classList.add('hidden');
      return;
    }
    backdrop.classList.remove('is-open');
    backdrop.classList.add('is-closing');
    const t = window.setTimeout(() => {
      backdrop.classList.remove('is-closing');
      backdrop.classList.add('hidden');
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }, 160);
    if (kind === 'modal') this.modalCloseTimer = t;
    else this.dialogCloseTimer = t;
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
    this.openAnimatedOverlay(backdrop, 'dialog');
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
    this.openAnimatedOverlay(backdrop, 'dialog');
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
    this.closeAnimatedOverlay(this.el('dialog-backdrop'), 'dialog');
  }

  private openResourceInfoDialog(res: ResourceType): void {
    const meta = RESOURCES[res];
    const backdrop = this.el('dialog-backdrop');
    const box = this.el('dialog-box');
    this.openAnimatedOverlay(backdrop, 'dialog');
    box.innerHTML = `
      <h4 class="dialog-title">${meta.htmlIcon} ${meta.name} — 用途說明</h4>
      <div class="dialog-body">
        ${meta.desc}
        ${meta.perishable ? '<br/><br/>⏳ <strong>生鮮屬性</strong>：超過安全庫存每日會損耗部分存貨（倉庫有🏺陶器／穀倉／地窖可降低損耗）。' : ''}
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
    this.openAnimatedOverlay(backdrop, 'dialog');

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
    if (kind === 'trade' && this.preTradeSpeed === null) {
      const curSpeed = this.cb.getSpeed();
      if (curSpeed > 0) {
        this.preTradeSpeed = curSpeed;
        this.cb.setSpeed(0);
        this.refreshSpeedButtons();
      }
    } else if (kind !== 'trade' && this.preTradeSpeed !== null) {
      this.cb.setSpeed(this.preTradeSpeed);
      this.preTradeSpeed = null;
      this.refreshSpeedButtons();
    }
    this.activeModal = kind;
    this.openAnimatedOverlay(this.el('modal-backdrop'), 'modal');
    this.renderActiveModal();
  }

  private renderActiveModal(): void {
    const content = this.el('modal-content');
    content.classList.remove('modal-wide', 'modal-fixed-height');
    if (this.activeModal === 'build_catalog') {
      renderBuildCatalogModal(content, {
        getState: this.cb.getState,
        getCategory: () => this.catalogCategory,
        setCategory: (cat) => {
          this.catalogCategory = cat;
        },
        getSearch: () => this.catalogSearch,
        setSearch: (q) => {
          this.catalogSearch = q;
        },
        isAffordableOnly: () => this.catalogAffordableOnly,
        setAffordableOnly: (v) => {
          this.catalogAffordableOnly = v;
        },
        onSelectBuilding: (type) => this.selectBuildingForBuild(type),
        onOpenManual: () => {
          this.manualChapter = 'buildings';
          this.openModal('manual');
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
      });
    } else if (this.activeModal === 'manual') {
      renderManualModal(content, {
        getChapter: () => this.manualChapter,
        setChapter: (ch) => {
          this.manualChapter = ch;
        },
        getSearch: () => this.manualSearch,
        setSearch: (q) => {
          this.manualSearch = q;
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
      });
    } else if (this.activeModal === 'tax') {
      renderTaxModal(
        content,
        this.cb.getState(),
        this.bus,
        () => this.closeModal(),
        () => this.sound.playClick(),
        {
          tab: this.taxTab,
          onSetTab: (t) => {
            this.taxTab = t;
          },
        }
      );
    } else if (this.activeModal === 'save') {
      renderSaveModal(content, {
        getState: this.cb.getState,
        setState: this.cb.setState,
        isOnHome: () => this.isOnHome,
        allowDelete: this.isOnHome,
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
        isSeasonFxEnabled: this.cb.isSeasonFxEnabled,
        setSeasonFxEnabled: this.cb.setSeasonFxEnabled,
        isVolumeLocked: () => this.volumeSliderLocked,
        setVolumeLocked: (v) => {
          this.volumeSliderLocked = v;
        },
        isOnHome: () => this.isOnHome,
        showHome: () => this.showHome(),
        onOpenSaveModal: () => this.openModal('save'),
        onOpenTax: () => {
          this.taxTab = 'fiscal';
          this.openModal('tax');
        },
        onOpenAlmanac: () => this.openModal('almanac'),
        onOpenManual: () => {
          this.manualChapter = 'intro';
          this.openModal('manual');
        },
        onTogglePeaceMode: this.cb.onTogglePeaceMode,
        onClose: () => this.closeModal(),
        onLog: (cat, msg) => this.pushLog(cat, msg),
      });
    } else if (this.activeModal === 'defense') {
      renderDefenseModal(content, {
        getState: this.cb.getState,
        onTogglePeaceMode: this.cb.onTogglePeaceMode,
        onToggleAlarm: this.cb.onToggleAlarm,
        onSelectBuilding: (buildingId, gx, gy) => {
          this.cb.onPanToGrid(gx, gy);
          this.cb.onSelectBuilding(buildingId);
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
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
        onSetSlotRecipe: this.cb.onSetSlotRecipe,
      });
    } else if (this.activeModal === 'trade') {
      renderTradeModal(content, {
        getState: this.cb.getState,
        getTab: () => this.tradeTab,
        setTab: (t) => {
          this.tradeTab = t;
        },
        getMarketSubTab: () => this.tradeMarketSubTab,
        setMarketSubTab: (st) => {
          this.tradeMarketSubTab = st;
        },
        getExpeditionSubTab: () => this.tradeExpSubTab,
        setExpeditionSubTab: (st) => {
          this.tradeExpSubTab = st;
        },
        getHelpOpen: () => this.tradeHelpOpen,
        setHelpOpen: (open) => {
          this.tradeHelpOpen = open;
        },
        getSelectedMerchantId: () => this.selectedMerchantId,
        setSelectedMerchantId: (id) => {
          this.selectedMerchantId = id;
        },
        getCart: (merchantId) => (this.tradeCarts[merchantId] ??= { sell: {}, buy: {} }),
        setCart: (merchantId, next) => {
          this.tradeCarts[merchantId] = next;
        },
        onClose: () => this.closeModal(),
        onPlayClick: () => this.sound.playClick(),
        onExecuteCart: this.cb.onExecuteTradeCart,
        onDispatchExpedition: this.cb.onDispatchExpedition,
        onSetAutoRule: this.cb.onSetAutoTradeRule,
        onToggleAutoRuleEnabled: this.cb.onToggleAutoTradeRuleEnabled,
        onToggleRequestedResource: this.cb.onToggleRequestedResource,
        onSetAutoExpeditionEnabled: this.cb.onSetAutoExpeditionEnabled,
        onSetAutoExpeditionReserveGold: this.cb.onSetAutoExpeditionReserveGold,
        onSetAutoExpeditionRule: this.cb.onSetAutoExpeditionRule,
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
    this.closeAnimatedOverlay(this.el('modal-backdrop'), 'modal');
    if (this.preTradeSpeed !== null) {
      this.cb.setSpeed(this.preTradeSpeed);
      this.preTradeSpeed = null;
      this.refreshSpeedButtons();
    }
  }
}
