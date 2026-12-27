import {
  BuildingType,
  BuildUiCategory,
  GameState,
  ResourceCategory,
  ResourceType,
  TradeCart,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { UpdateManager } from '../core/UpdateManager';
import { SoundSynth } from '../audio/SoundSynth';
import { DialogManager } from './DialogManager';
import type { HudCallbacks } from './HudController';
import type {
  refreshTradeModalLive as RefreshTradeModalLiveFn,
  TradeExpeditionSubTab,
  TradeMarketSubTab,
  TradeModalTab,
} from './modals/TradeModal';
import { renderHotspotModal } from './modals/HotspotModal';
import { renderSettingsModal } from './modals/SettingsModal';
import type { ManualChapter } from './modals/ManualModal';

export type ModalKind =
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

export interface ModalRouterDeps {
  el: <T extends HTMLElement = HTMLElement>(id: string) => T;
  bus: EventBus;
  messageLog: MessageLog;
  sound: SoundSynth;
  updater: UpdateManager;
  cb: HudCallbacks;
  dialogs: DialogManager;
  isOnHome: () => boolean;
  showHome: () => void;
  enterGame: () => void;
  refreshSpeedButtons: () => void;
  refreshHomeContinueButton: () => void;
  selectBuildingForBuild: (type: BuildingType) => void;
  pushLog: (cat: LogCategory, msg: string) => void;
  isPerfHudEnabled: () => boolean;
  setPerfHudEnabled: (enabled: boolean) => void;
}

/**
 * Coordinates modal open/close lifecycle, lazy dynamic chunk loading with
 * race guards, per-modal UI state, and non-destructive live refreshes.
 */
export class ModalRouter {
  private catalogCategory: BuildUiCategory = 'gather';
  private catalogSearch = '';
  private catalogAffordableOnly = false;
  private manualChapter: ManualChapter = 'intro';
  private manualSearch = '';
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
  private taxTab: 'morale' | 'fiscal' = 'fiscal';
  private activeModal: ModalKind | null = null;
  private modalRenderSeq = 0;
  private refreshTradeModalLiveFn: typeof RefreshTradeModalLiveFn | null = null;
  private cachedCatalogMod: typeof import('./modals/BuildCatalogModal') | null = null;
  private cachedManualMod: typeof import('./modals/ManualModal') | null = null;
  private cachedSaveMod: typeof import('./modals/SaveModal') | null = null;
  private cachedDefenseMod: typeof import('./modals/DefenseModal') | null = null;
  private cachedTradeMod: typeof import('./modals/TradeModal') | null = null;
  private cachedChartersMod: typeof import('./modals/ChartersModal') | null = null;
  private cachedResourcesMod: typeof import('./modals/ResourcesModal') | null = null;
  private cachedWorkforceMod: typeof import('./modals/WorkforceModal') | null = null;
  private cachedAlmanacMod: typeof import('./modals/AlmanacModal') | null = null;
  private cachedTaxMod: typeof import('./modals/TaxModal') | null = null;

  constructor(private deps: ModalRouterDeps) {}

  getActiveModal(): ModalKind | null {
    return this.activeModal;
  }

  setResourceFilter(f: 'all' | ResourceCategory): void {
    this.resourceFilter = f;
  }

  setTaxTab(t: 'morale' | 'fiscal'): void {
    this.taxTab = t;
  }

  setSettingsTab(t: 'general' | 'guide' | 'changelog'): void {
    this.settingsTab = t;
  }

  openSettingsChangelog(): void {
    this.settingsTab = 'changelog';
    this.open('settings');
    void this.deps.updater.checkForUpdates().then(() => {
      if (this.activeModal === 'settings' && this.settingsTab === 'changelog') {
        this.renderActive();
      }
    });
  }

  openManualIntro(): void {
    this.manualChapter = 'intro';
    this.manualSearch = '';
    this.open('manual');
  }

  resetSessionState(): void {
    this.tradeCarts = {};
    this.selectedMerchantId = null;
    this.preTradeSpeed = null;
    this.activeModal = null;
  }

  refreshResourcesLiveIfOpen(state: GameState): void {
    if (this.activeModal === 'resources') {
      this.cachedResourcesMod?.refreshResourcesModalLive(this.deps.el('modal-content'), state);
    }
  }

  refreshLive(state: GameState): void {
    if (this.deps.el('modal-backdrop').classList.contains('hidden')) return;
    if (this.activeModal === 'resources') {
      this.cachedResourcesMod?.refreshResourcesModalLive(this.deps.el('modal-content'), state);
    } else if (this.activeModal === 'trade') {
      const content = this.deps.el('modal-content');
      const merchants =
        state.trade?.activeMerchants ??
        (state.trade?.activeMerchant ? [state.trade.activeMerchant] : []);
      const curM =
        (this.selectedMerchantId ? merchants.find((m) => m.id === this.selectedMerchantId) : null) ??
        merchants[0] ??
        null;
      const curMerchantKey = curM?.id ?? 'none';
      const domKey =
        content.querySelector('#trade-merchant-banner')?.getAttribute('data-merchant-key') ?? 'none';
      if (this.tradeTab === 'market' && curMerchantKey !== domKey) {
        this.renderActive();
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

  open(kind: ModalKind): void {
    if (kind === 'trade' && this.preTradeSpeed === null) {
      const curSpeed = this.deps.cb.getSpeed();
      if (curSpeed > 0) {
        this.preTradeSpeed = curSpeed;
        this.deps.cb.setSpeed(0);
        this.deps.refreshSpeedButtons();
      }
    } else if (kind !== 'trade' && this.preTradeSpeed !== null) {
      this.deps.cb.setSpeed(this.preTradeSpeed);
      this.preTradeSpeed = null;
      this.deps.refreshSpeedButtons();
    }
    this.activeModal = kind;
    this.renderActive();
    this.deps.dialogs.openAnimatedOverlay(this.deps.el('modal-backdrop'), 'modal');
  }

  close(): void {
    this.activeModal = null;
    this.deps.dialogs.closeAnimatedOverlay(this.deps.el('modal-backdrop'), 'modal');
    if (this.preTradeSpeed !== null) {
      this.deps.cb.setSpeed(this.preTradeSpeed);
      this.preTradeSpeed = null;
      this.deps.refreshSpeedButtons();
    }
  }

  private loadLazyModal<T>(
    kind: ModalKind,
    reqSeq: number,
    cached: T | null,
    loader: () => Promise<T>,
    onCache: (mod: T) => void,
    title: string,
    loadingMsg: string,
    errMsg: string,
    renderFn: (mod: T) => void
  ): void {
    if (cached) {
      renderFn(cached);
      return;
    }
    const content = this.deps.el('modal-content');
    const delayTimer = window.setTimeout(() => {
      if (this.activeModal !== kind || reqSeq !== this.modalRenderSeq) return;
      content.classList.add('modal-wide', 'modal-fixed-height');
      content.innerHTML = `<div class="modal-header"><h3>${title}</h3><button class="insp-close" id="modal-close-btn">✕</button></div><div class="modal-scroll-body"><div class="setting-sub" style="padding:12px">${loadingMsg}</div></div>`;
      content.querySelector('#modal-close-btn')?.addEventListener('click', () => this.close());
    }, 80);

    loader()
      .then((mod) => {
        window.clearTimeout(delayTimer);
        onCache(mod);
        if (this.activeModal !== kind || reqSeq !== this.modalRenderSeq) return;
        renderFn(mod);
      })
      .catch(() => {
        window.clearTimeout(delayTimer);
        if (this.activeModal !== kind || reqSeq !== this.modalRenderSeq) return;
        content.classList.add('modal-wide', 'modal-fixed-height');
        content.innerHTML = `<div class="modal-header"><h3>${title}</h3><button class="insp-close" id="modal-close-btn">✕</button></div><div class="modal-scroll-body"><div class="setting-sub" style="padding:12px">${errMsg}</div></div>`;
        content.querySelector('#modal-close-btn')?.addEventListener('click', () => this.close());
      });
  }

  renderActive(): void {
    const content = this.deps.el('modal-content');
    const reqSeq = ++this.modalRenderSeq;
    content.classList.remove('modal-wide', 'modal-fixed-height');

    if (this.activeModal === 'build_catalog') {
      this.loadLazyModal(
        'build_catalog',
        reqSeq,
        this.cachedCatalogMod,
        () => import('./modals/BuildCatalogModal'),
        (m) => {
          this.cachedCatalogMod = m;
        },
        '🏗️ 建築總覽圖鑑',
        '載入建築總覽中...',
        '無法載入建築總覽模組，請重新整理後再試。',
        ({ renderBuildCatalogModal }) => {
          renderBuildCatalogModal(content, {
            getState: this.deps.cb.getState,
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
            onSelectBuilding: (type) => this.deps.selectBuildingForBuild(type),
            getBuildingThumb: this.deps.cb.getBuildingThumb,
            onOpenManual: () => {
              this.manualChapter = 'buildings';
              this.open('manual');
            },
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
          });
        }
      );
    } else if (this.activeModal === 'manual') {
      this.loadLazyModal(
        'manual',
        reqSeq,
        this.cachedManualMod,
        () => import('./modals/ManualModal'),
        (m) => {
          this.cachedManualMod = m;
        },
        '📘 遊戲百科手冊',
        '載入百科手冊中...',
        '無法載入手冊模組，請重新整理後再試。',
        ({ renderManualModal }) => {
          renderManualModal(content, {
            getChapter: () => this.manualChapter,
            setChapter: (ch) => {
              this.manualChapter = ch;
            },
            getSearch: () => this.manualSearch,
            setSearch: (q) => {
              this.manualSearch = q;
            },
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
          });
        }
      );
    } else if (this.activeModal === 'tax') {
      this.loadLazyModal(
        'tax',
        reqSeq,
        this.cachedTaxMod,
        () => import('./modals/TaxModal'),
        (m) => {
          this.cachedTaxMod = m;
        },
        '⚖️ 民心與財政稅制',
        '載入財政面板中...',
        '無法載入財政模組，請重新整理後再試。',
        ({ renderTaxModal }) => {
          renderTaxModal(
            content,
            this.deps.cb.getState(),
            this.deps.bus,
            () => this.close(),
            () => this.deps.sound.playClick(),
            {
              tab: this.taxTab,
              onSetTab: (t) => {
                this.taxTab = t;
              },
            }
          );
        }
      );
    } else if (this.activeModal === 'save') {
      this.loadLazyModal(
        'save',
        reqSeq,
        this.cachedSaveMod,
        () => import('./modals/SaveModal'),
        (m) => {
          this.cachedSaveMod = m;
        },
        '💾 城鎮存檔管理',
        '載入存檔系統中...',
        '無法載入存檔模組，請重新整理後再試。',
        ({ renderSaveModal }) => {
          void renderSaveModal(content, {
            getState: this.deps.cb.getState,
            setState: this.deps.cb.setState,
            isOnHome: () => this.deps.isOnHome(),
            allowDelete: this.deps.isOnHome(),
            enterGame: () => this.deps.enterGame(),
            onClose: () => this.close(),
            onRefreshHomeContinue: () => this.deps.refreshHomeContinueButton(),
            onLog: (cat, msg) => this.deps.pushLog(cat, msg),
            openConfirmDialog: (opts) => this.deps.dialogs.openConfirmDialog(opts),
            openInputDialog: (opts) => this.deps.dialogs.openInputDialog(opts),
          });
        }
      );
    } else if (this.activeModal === 'settings') {
      renderSettingsModal(content, {
        getState: this.deps.cb.getState,
        sound: this.deps.sound,
        updater: this.deps.updater,
        getTab: () => this.settingsTab,
        setTab: (t) => {
          this.settingsTab = t;
        },
        isPowerSaver: this.deps.cb.isPowerSaver,
        setPowerSaver: this.deps.cb.setPowerSaver,
        isSeasonFxEnabled: this.deps.cb.isSeasonFxEnabled,
        setSeasonFxEnabled: this.deps.cb.setSeasonFxEnabled,
        getTerrainGridMode: this.deps.cb.getTerrainGridMode,
        setTerrainGridMode: this.deps.cb.setTerrainGridMode,
        isDaylightFxEnabled: this.deps.cb.isDaylightFxEnabled,
        setDaylightFxEnabled: this.deps.cb.setDaylightFxEnabled,
        isPerfHudEnabled: this.deps.isPerfHudEnabled,
        setPerfHudEnabled: this.deps.setPerfHudEnabled,
        isVolumeLocked: () => this.volumeSliderLocked,
        setVolumeLocked: (v) => {
          this.volumeSliderLocked = v;
        },
        isOnHome: () => this.deps.isOnHome(),
        showHome: () => this.deps.showHome(),
        onOpenSaveModal: () => this.open('save'),
        onOpenTax: () => {
          this.taxTab = 'fiscal';
          this.open('tax');
        },
        onOpenAlmanac: () => this.open('almanac'),
        onOpenCharters: () => this.open('charters'),
        onOpenManual: () => {
          this.manualChapter = 'intro';
          this.open('manual');
        },
        onTogglePeaceMode: this.deps.cb.onTogglePeaceMode,
        onClose: () => this.close(),
        onLog: (cat, msg) => this.deps.pushLog(cat, msg),
      });
    } else if (this.activeModal === 'defense') {
      this.loadLazyModal(
        'defense',
        reqSeq,
        this.cachedDefenseMod,
        () => import('./modals/DefenseModal'),
        (m) => {
          this.cachedDefenseMod = m;
        },
        '🛡️ 城防軍務總覽',
        '載入城防面板中...',
        '無法載入城防模組，請重新整理後再試。',
        ({ renderDefenseModal }) => {
          renderDefenseModal(content, {
            getState: this.deps.cb.getState,
            onTogglePeaceMode: this.deps.cb.onTogglePeaceMode,
            onToggleAlarm: this.deps.cb.onToggleAlarm,
            onSetBarracksSoldierTarget: this.deps.cb.onSetBarracksSoldierTarget,
            onSetDefenseRallyDir: this.deps.cb.onSetDefenseRallyDir,
            onSetWatchtowerGarrisonMode: this.deps.cb.onSetWatchtowerGarrisonMode,
            onRepairAllWalls: this.deps.cb.onRepairAllWalls,
            onPayRaidTribute: this.deps.cb.onPayRaidTribute,
            onSelectBuilding: (buildingId, gx, gy) => {
              this.deps.cb.onPanToGrid(gx, gy);
              this.deps.cb.onSelectBuilding(buildingId);
            },
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
          });
        }
      );
    } else if (this.activeModal === 'resources') {
      this.loadLazyModal(
        'resources',
        reqSeq,
        this.cachedResourcesMod,
        () => import('./modals/ResourcesModal'),
        (m) => {
          this.cachedResourcesMod = m;
        },
        '📦 全城物資與倉儲總覽',
        '載入物資面板中...',
        '無法載入物資模組，請重新整理後再試。',
        ({ renderResourcesModal }) => {
          renderResourcesModal(content, {
            getState: this.deps.cb.getState,
            getFilter: () => this.resourceFilter,
            setFilter: (f) => {
              this.resourceFilter = f;
            },
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
            onOpenInfo: (res: ResourceType) => this.deps.dialogs.openResourceInfoDialog(res),
            onOpenDiscard: (res: ResourceType) => this.deps.dialogs.openDiscardDialog(res),
            onToggleCapAuto: (res) => this.deps.cb.onToggleResourceCapAuto(res),
            onSetManualCap: (res, cap) => this.deps.cb.onSetManualResourceCap(res, cap),
          });
        }
      );
    } else if (this.activeModal === 'workforce') {
      this.loadLazyModal(
        'workforce',
        reqSeq,
        this.cachedWorkforceMod,
        () => import('./modals/WorkforceModal'),
        (m) => {
          this.cachedWorkforceMod = m;
        },
        '👷 城鎮人力與工坊配置',
        '載入人力配置中...',
        '無法載入人力模組，請重新整理後再試。',
        ({ renderWorkforceModal }) => {
          renderWorkforceModal(content, {
            getState: this.deps.cb.getState,
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
            onSetTargetWorkers: this.deps.cb.onSetTargetWorkers,
            onSetSlotRecipe: this.deps.cb.onSetSlotRecipe,
          });
        }
      );
    } else if (this.activeModal === 'trade') {
      this.loadLazyModal(
        'trade',
        reqSeq,
        this.cachedTradeMod,
        () => import('./modals/TradeModal'),
        (m) => {
          this.cachedTradeMod = m;
          this.refreshTradeModalLiveFn = m.refreshTradeModalLive;
        },
        '🐎 商隊與遠征貿易',
        '載入貿易商行中...',
        '無法載入貿易模組，請重新整理後再試。',
        ({ renderTradeModal, refreshTradeModalLive }) => {
          this.refreshTradeModalLiveFn = refreshTradeModalLive;
          renderTradeModal(content, {
            getState: this.deps.cb.getState,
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
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
            onExecuteCart: this.deps.cb.onExecuteTradeCart,
            onDispatchExpedition: this.deps.cb.onDispatchExpedition,
            onSetAutoRule: this.deps.cb.onSetAutoTradeRule,
            onToggleAutoRuleEnabled: this.deps.cb.onToggleAutoTradeRuleEnabled,
            onToggleRequestedResource: this.deps.cb.onToggleRequestedResource,
            onSetAutoExpeditionEnabled: this.deps.cb.onSetAutoExpeditionEnabled,
            onSetAutoExpeditionReserveGold: this.deps.cb.onSetAutoExpeditionReserveGold,
            onSetAutoExpeditionRule: this.deps.cb.onSetAutoExpeditionRule,
          });
        }
      );
    } else if (this.activeModal === 'almanac') {
      this.loadLazyModal(
        'almanac',
        reqSeq,
        this.cachedAlmanacMod,
        () => import('./modals/AlmanacModal'),
        (m) => {
          this.cachedAlmanacMod = m;
        },
        '🏆 王國年鑑與慶典',
        '載入王國年鑑中...',
        '無法載入年鑑模組，請重新整理後再試。',
        ({ renderAlmanacModal }) => {
          renderAlmanacModal(content, this.deps.cb.getState(), () => this.close(), {
            onOpenCharters: () => this.open('charters'),
            onChooseFestival: this.deps.cb.onChooseFestival,
          });
        }
      );
    } else if (this.activeModal === 'charters') {
      this.loadLazyModal(
        'charters',
        reqSeq,
        this.cachedChartersMod,
        () => import('./modals/ChartersModal'),
        (m) => {
          this.cachedChartersMod = m;
        },
        '👑 領主典章與城鎮政令',
        '載入典章面板中...',
        '無法載入典章模組，請重新整理後再試。',
        ({ renderChartersModal }) => {
          renderChartersModal(content, {
            getState: this.deps.cb.getState,
            onUnlockCharter: this.deps.cb.onUnlockCharter,
            onSetDecree: this.deps.cb.onSetDecree,
            onClose: () => this.close(),
            onPlayClick: () => this.deps.sound.playClick(),
          });
        }
      );
    } else if (this.activeModal === 'hotspots') {
      renderHotspotModal(content, {
        getState: this.deps.cb.getState,
        onClose: () => this.close(),
        onJumpToBuilding: (id, gx, gy) => {
          this.close();
          this.deps.cb.onPanToGrid(gx, gy);
          this.deps.cb.onSelectBuilding(id);
        },
        onOpenWorkforce: () => this.open('workforce'),
      });
    } else if (this.activeModal === 'log') {
      this.loadLazyModal(
        'log',
        reqSeq,
        this.cachedTaxMod,
        () => import('./modals/TaxModal'),
        (m) => {
          this.cachedTaxMod = m;
        },
        '📜 歷史城鎮日誌',
        '載入城鎮日誌中...',
        '無法載入日誌模組，請重新整理後再試。',
        ({ renderLogModal }) => {
          renderLogModal(
            content,
            this.deps.messageLog,
            this.logFilter,
            (f) => {
              this.logFilter = f;
            },
            () => this.close(),
            (gx, gy) => this.deps.cb.onPanToGrid(gx, gy)
          );
        }
      );
    }
  }
}
