import { DialogManager } from './DialogManager';
import { InspectorPanel } from './InspectorPanel';
import {
  BuildingType,
  BuildUiCategory,
  CharterId,
  DecreeId,
  DifficultyPreset,
  GameState,
  GridPoint,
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
import { escapeHtml } from './escapeHtml';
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
import {
  getTotalFoodCount,
  getWeatherInfo,
} from '../simulation/EconomySystem';
import { generateRandomTownName } from '../simulation/GameState';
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
import type {
  refreshTradeModalLive as RefreshTradeModalLiveFn,
  TradeExpeditionSubTab,
  TradeMarketSubTab,
  TradeModalTab,
} from './modals/TradeModal';
import { renderAlmanacModal } from './modals/AlmanacModal';
import { renderHotspotModal } from './modals/HotspotModal';
import { renderWorkforceModal } from './modals/WorkforceModal';
import { renderSettingsModal } from './modals/SettingsModal';
import { renderLogModal, renderTaxModal } from './modals/TaxModal';
import type { ManualChapter } from './modals/ManualModal';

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
  onSetDefenseRallyDir: (dir: 'north' | 'south' | 'east' | 'west' | null) => void;
  onSetWatchtowerGarrisonMode: (
    towerId: string,
    mode: 'archer_first' | 'balanced' | 'paused'
  ) => void;
  onRepairAllWalls: () => void;
  onUnlockCharter: (id: CharterId) => boolean;
  onSetDecree: (id: DecreeId | null) => boolean;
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
  | 'charters'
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
  private dialogs: DialogManager;
  private inspector: InspectorPanel;
  private continueReqSeq = 0;
  private modalRenderSeq = 0;
  private refreshTradeModalLiveFn: typeof RefreshTradeModalLiveFn | null = null;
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
    this.dialogs = new DialogManager({
      el: (id) => this.el(id),
      getState: this.cb.getState,
      isPowerSaver: this.cb.isPowerSaver,
      onDiscardResource: this.cb.onDiscardResource,
      onAfterDiscard: () => {
        if (this.activeModal === 'resources') {
          refreshResourcesModalLive(this.el('modal-content'), this.cb.getState());
        }
      },
    });
    this.inspector = new InspectorPanel({
      el: (id) => this.el(id),
      bus: this.bus,
      sound: this.sound,
      cb: this.cb,
      openConfirmDialog: (opts) => this.openConfirmDialog(opts),
      openTaxFiscal: () => {
        this.taxTab = 'fiscal';
        this.openModal('tax');
      },
      openModal: (kind) => this.openModal(kind),
    });

    this.buildQuickDock();
    this.bindControls();
    this.bindHomeControls();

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

    this.updater.onUpdateStatus((info) => this.applyUpdateUI(info));
    this.bus.on('hud:update', () => this.refresh());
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
    const plankIconEl = this.el('icon-plank');
    if (plankIconEl) plankIconEl.innerHTML = RESOURCES.plank.htmlIcon;
    this.refreshHomeContinueButton();
    this.refreshHomeCloudBar();
    this.unsubCloudAuth = subscribeCloudAuth(() => {
      this.refreshHomeCloudBar();
      void this.refreshHomeContinueButton();
      if (this.activeModal === 'save') {
        this.renderActiveModal();
      }
    });
    this.onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (this.isOnHome) {
          this.refreshHomeCloudBar();
          void this.refreshHomeContinueButton();
        }
      } else if (!this.isOnHome) {
        void saveAndSyncNow(AUTOSAVE_SLOT, '自動存檔', this.cb.getState());
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.refresh();
  }

  dispose(): void {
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
    this.inspector.resetCache();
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
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : '無法完成登入，請稍後再試。';
          this.openConfirmDialog({
            title: '⚠️ Google 登入失敗',
            body: escapeHtml(msg),
            confirmLabel: '確定',
            onConfirm: () => {},
          });
        }
      });
      return;
    }
    bar.className = 'home-cloud-bar connected';
    bar.innerHTML = `
      <span>☁️ 已登入 <strong>${escapeHtml(user.displayName)}</strong>（自動同步）</span>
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
    const reqSeq = ++this.continueReqSeq;
    const metas = await listAllSlotMeta();
    if (reqSeq !== this.continueReqSeq) return;
    const latest = pickPreferredContinueMeta(metas);
    const btn = this.el('btn-home-continue');
    if (!btn) return;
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
        this.refreshTradeModalLiveFn?.(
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

  private openResourceInfoDialog(res: ResourceType): void {
    this.dialogs.openResourceInfoDialog(res);
  }

  private openDiscardDialog(res: ResourceType): void {
    this.dialogs.openDiscardDialog(res);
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
    this.dialogs.openAnimatedOverlay(this.el('modal-backdrop'), 'modal');
    this.renderActiveModal();
  }

  private renderActiveModal(): void {
    const content = this.el('modal-content');
    const reqSeq = ++this.modalRenderSeq;
    content.classList.remove('modal-wide', 'modal-fixed-height');
    const showLazyLoading = (title: string, msg: string) => {
      content.classList.add('modal-wide', 'modal-fixed-height');
      content.innerHTML = `<div class="modal-header"><h3>${title}</h3><button class="insp-close" id="modal-close-btn">✕</button></div><div class="modal-scroll-body"><div class="setting-sub" style="padding:12px">${msg}</div></div>`;
      content.querySelector('#modal-close-btn')?.addEventListener('click', () => this.closeModal());
    };
    const showLazyError = (kind: ModalKind, errMsg: string) => {
      if (this.activeModal !== kind || reqSeq !== this.modalRenderSeq) return;
      const body = content.querySelector('.modal-scroll-body');
      if (body) body.textContent = errMsg;
    };

    if (this.activeModal === 'build_catalog') {
      showLazyLoading('🏗️ 建築總覽圖鑑', '載入建築總覽中...');
      import('./modals/BuildCatalogModal')
        .then(({ renderBuildCatalogModal }) => {
          if (this.activeModal !== 'build_catalog' || reqSeq !== this.modalRenderSeq) return;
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
        })
        .catch(() => showLazyError('build_catalog', '無法載入建築總覽模組，請重新整理後再試。'));
    } else if (this.activeModal === 'manual') {
      showLazyLoading('📘 遊戲百科手冊', '載入百科手冊中...');
      import('./modals/ManualModal')
        .then(({ renderManualModal }) => {
          if (this.activeModal !== 'manual' || reqSeq !== this.modalRenderSeq) return;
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
        })
        .catch(() => showLazyError('manual', '無法載入手冊模組，請重新整理後再試。'));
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
      showLazyLoading('💾 城鎮存檔管理', '載入存檔系統中...');
      import('./modals/SaveModal')
        .then(({ renderSaveModal }) => {
          if (this.activeModal !== 'save' || reqSeq !== this.modalRenderSeq) return;
          void renderSaveModal(content, {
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
        })
        .catch(() => showLazyError('save', '無法載入存檔模組，請重新整理後再試。'));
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
        onOpenCharters: () => this.openModal('charters'),
        onOpenManual: () => {
          this.manualChapter = 'intro';
          this.openModal('manual');
        },
        onTogglePeaceMode: this.cb.onTogglePeaceMode,
        onClose: () => this.closeModal(),
        onLog: (cat, msg) => this.pushLog(cat, msg),
      });
    } else if (this.activeModal === 'defense') {
      showLazyLoading('🛡️ 城防軍務總覽', '載入城防面板中...');
      import('./modals/DefenseModal')
        .then(({ renderDefenseModal }) => {
          if (this.activeModal !== 'defense' || reqSeq !== this.modalRenderSeq) return;
          renderDefenseModal(content, {
            getState: this.cb.getState,
            onTogglePeaceMode: this.cb.onTogglePeaceMode,
            onToggleAlarm: this.cb.onToggleAlarm,
            onSetBarracksSoldierTarget: this.cb.onSetBarracksSoldierTarget,
            onSetDefenseRallyDir: this.cb.onSetDefenseRallyDir,
            onSetWatchtowerGarrisonMode: this.cb.onSetWatchtowerGarrisonMode,
            onRepairAllWalls: this.cb.onRepairAllWalls,
            onSelectBuilding: (buildingId, gx, gy) => {
              this.cb.onPanToGrid(gx, gy);
              this.cb.onSelectBuilding(buildingId);
            },
            onClose: () => this.closeModal(),
            onPlayClick: () => this.sound.playClick(),
          });
        })
        .catch(() => showLazyError('defense', '無法載入城防模組，請重新整理後再試。'));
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
      showLazyLoading('🐎 商隊與遠征貿易', '載入貿易商行中...');
      import('./modals/TradeModal')
        .then(({ renderTradeModal, refreshTradeModalLive }) => {
          this.refreshTradeModalLiveFn = refreshTradeModalLive;
          if (this.activeModal !== 'trade' || reqSeq !== this.modalRenderSeq) return;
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
        })
        .catch(() => showLazyError('trade', '無法載入貿易模組，請重新整理後再試。'));
    } else if (this.activeModal === 'almanac') {
      renderAlmanacModal(content, this.cb.getState(), () => this.closeModal(), {
        onOpenCharters: () => this.openModal('charters'),
      });
    } else if (this.activeModal === 'charters') {
      showLazyLoading('👑 領主典章與城鎮政令', '載入典章面板中...');
      import('./modals/ChartersModal')
        .then(({ renderChartersModal }) => {
          if (this.activeModal !== 'charters' || reqSeq !== this.modalRenderSeq) return;
          renderChartersModal(content, {
            getState: this.cb.getState,
            onUnlockCharter: this.cb.onUnlockCharter,
            onSetDecree: this.cb.onSetDecree,
            onClose: () => this.closeModal(),
            onPlayClick: () => this.sound.playClick(),
          });
        })
        .catch(() => showLazyError('charters', '無法載入典章模組，請重新整理後再試。'));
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
    this.dialogs.closeAnimatedOverlay(this.el('modal-backdrop'), 'modal');
    if (this.preTradeSpeed !== null) {
      this.cb.setSpeed(this.preTradeSpeed);
      this.preTradeSpeed = null;
      this.refreshSpeedButtons();
    }
  }
}
