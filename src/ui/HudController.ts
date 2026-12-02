import {
  BuildingCategory,
  BuildingType,
  DifficultyPreset,
  GameState,
  MapSizePreset,
  NewGameOptions,
  ResourceCategory,
  ResourceType,
  TAX_LEVELS,
  TaxLevelId,
  TerrainPreset,
  ToolMode,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { UpdateCheckResult, UpdateManager } from '../core/UpdateManager';
import { APP_RELEASE_HIGHLIGHTS, APP_VERSION } from '../core/version';
import { SoundSynth } from '../audio/SoundSynth';
import {
  BUILD_CATEGORIES,
  BUILD_MENU_ORDER,
  BUILDINGS,
  RESOURCES,
  RESOURCE_LIST,
} from '../simulation/ResourceDef';
import {
  canAfford,
  getBuildingMaxWorkers,
  getFireProtectionRadius,
  getPerResourceCap,
  getTotalStoredResources,
  getUpgradeCost,
  getWarehouseCapacity,
  MAX_BUILDING_LEVEL,
  QUICK_REPAIR_COST,
} from '../simulation/BuildingSystem';
import { getSeasonModifiers } from '../simulation/SeasonSystem';
import { getBufferAmount } from '../simulation/LogisticsManager';
import { getTaxConfig, setTaxLevel } from '../simulation/EconomySystem';
import { getTownieStateLabel } from '../simulation/TownieAI';
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  clearAllSaves,
  deleteSlot,
  exportStateJson,
  hasRawSlot,
  importStateJson,
  listAllSlotMeta,
  loadFromSlot,
  saveToSlot,
} from '../storage/SaveManager';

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
  onCenterCamera: () => void;
  onPanToGrid: (gx: number, gy: number) => void;
  onZoomStep: (factor: number) => void;
  onDemolishBuilding: (gx: number, gy: number) => void;
  onUpgradeBuilding: (buildingId: string) => void;
  onSetTargetWorkers: (buildingId: string, target: number) => void;
  onDiscardResource: (res: ResourceType, amount: number) => void;
  onSetResourceCap: (res: ResourceType, cap: number | null) => void;
  onRepairBuilding: (buildingId: string) => void;
  getSelection: () => { buildingId: string | null; townieId: string | null };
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
  private activeCategory: BuildingCategory = 'gather';
  private logFilter: LogCategory | 'all' = 'all';
  private resourceFilter: 'all' | ResourceCategory = 'all';
  private settingsTab: 'general' | 'guide' | 'changelog' = 'general';
  private volumeSliderLocked = true;
  private selectedMapSize: MapSizePreset = 48;
  private selectedTerrain: TerrainPreset = 'valley';
  private selectedDifficulty: DifficultyPreset = 'normal';
  private isOnHome = true;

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
        if (this.settingsTab === 'changelog' && !this.el('modal-backdrop').classList.contains('hidden')) {
          this.renderSettingsModal();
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

    this.el('btn-resources').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('resources');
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
    this.el('res-happy').textContent = `${Math.round(state.economy.happiness)}%`;
    this.el('res-log').textContent = String(state.resources.log);
    this.el('res-plank').textContent = String(state.resources.plank);
    this.el('res-stone').textContent = String(state.resources.stone);
    this.el('res-food').textContent = String(
      (state.resources.bread ?? 0) +
        (state.resources.fish ?? 0) +
        (state.resources.raw_meat ?? 0) +
        (state.resources.cured_meat ?? 0)
    );
    const sm = getSeasonModifiers(state.season);
    this.el('hud-day').textContent = `${sm.icon} ${sm.name} ${state.year ?? 1}年 第${state.day}天`;
    this.el('hud-day-bar').style.width = `${Math.round(state.dayProgress * 100)}%`;

    const happyEl = this.el('res-happy');
    const h = state.economy.happiness;
    happyEl.style.color = h >= 75 ? '#4ade80' : h < 35 ? '#f87171' : '#fde047';

    const buttons = document.querySelectorAll<HTMLButtonElement>('#build-dock .build-btn[data-building]');
    buttons.forEach((btn) => {
      const type = btn.dataset.building as BuildingType;
      const affordable = canAfford(state, BUILDINGS[type].cost);
      btn.classList.toggle('unaffordable', !affordable);
    });

    this.refreshDockActiveState();
    this.refreshSpeedButtons();
    this.refreshInspector();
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
        detailsHtml += `
          <div class="insp-row"><span>施工進度</span><strong>🏗️ ${pct}%</strong></div>
          <div class="insp-progress">
            <div class="insp-progress-fill build-fill" style="width:${pct}%"></div>
          </div>
          <div class="insp-row"><span style="font-size:11px;color:var(--parchment-dim)">居民會自動前往施工，竣工後立即啟用。</span></div>
        `;
      } else {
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
          const estTax = Math.max(1, Math.round(resCount * 3 * taxCfg.multiplier));
          detailsHtml += `<div class="insp-row"><span>入住居民</span><strong>${resCount} / ${cap}</strong></div>`;
          detailsHtml += `<div class="insp-row"><span>每日自動稅收</span><strong>+${estTax} 💰</strong></div>`;
        }
        if (def.happinessBonus) {
          const bonus = Math.round(def.happinessBonus * (1 + (lvl - 1) * 0.5));
          detailsHtml += `<div class="insp-row"><span>民心加成</span><strong>+${bonus} 😊</strong></div>`;
        }
        if (def.dailyCommerceGold) {
          detailsHtml += `<div class="insp-row"><span>每日商業收益</span><strong>+${def.dailyCommerceGold} 💰</strong></div>`;
        }
        if (def.recipe?.inputs && def.recipe.inputs.length > 0) {
          for (const ing of def.recipe.inputs) {
            const cur = getBufferAmount(b.inputBuffer, ing.resource);
            detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[ing.resource].htmlIcon} ${RESOURCES[ing.resource].name})</span><strong>${cur}</strong></div>`;
          }
        } else if (def.recipe?.input) {
          const res = def.recipe.input.resource;
          const cur = getBufferAmount(b.inputBuffer, res);
          const cap = def.inputMax + (lvl - 1) * 2;
          detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
        }
        if (def.recipe?.altInput) {
          const res = def.recipe.altInput.resource;
          const cur = getBufferAmount(b.inputBuffer, res);
          detailsHtml += `<div class="insp-row"><span>替代原料 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur}</strong></div>`;
        }
        if (def.recipe?.output && b.type !== 'fire_tower') {
          const res = def.recipe.output.resource;
          const cur = getBufferAmount(b.outputBuffer, res);
          const cap = def.outputMax + (lvl - 1) * 3;
          detailsHtml += `<div class="insp-row"><span>產物槽 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
        }
        if (def.recipe?.extraOutput) {
          const res = def.recipe.extraOutput.resource;
          const cur = getBufferAmount(b.outputBuffer, res);
          const cap = def.outputMax + (lvl - 1) * 3;
          detailsHtml += `<div class="insp-row"><span>副產物 (${RESOURCES[res].htmlIcon} ${RESOURCES[res].name})</span><strong>${cur} / ${cap}</strong></div>`;
        }
        if (b.type === 'warehouse') {
          const used = getTotalStoredResources(state);
          const cap = getWarehouseCapacity(state);
          const perCap = getPerResourceCap(state);
          const pct = Math.min(100, Math.round((used / cap) * 100));
          const nonZero = RESOURCE_LIST.filter((r) => !RESOURCES[r].nonWarehouse && state.resources[r] > 0)
            .slice(0, 6)
            .map((r) => `${RESOURCES[r].htmlIcon}${RESOURCES[r].name}:${state.resources[r]}`)
            .join(' · ');
          detailsHtml += `
            <div class="insp-row"><span>總倉儲容量</span><strong>${used} / ${cap} (${pct}%)</strong></div>
            <div class="insp-row"><span>單項物資上限</span><strong>${perCap} 份（滿倉暫停生產）</strong></div>
            <div class="insp-row" style="flex-direction:column;gap:4px"><span>倉庫主要物資</span><strong style="font-size:11px;line-height:1.4">${nonZero || '目前空倉'}</strong></div>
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

      const canUpgrade = b.isConstructed && !b.isDamaged && lvl < MAX_BUILDING_LEVEL;
      const upgCost = canUpgrade ? getUpgradeCost(b) : null;
      const upgAffordable = upgCost ? canAfford(state, upgCost) : false;
      const upgCostText = upgCost
        ? Object.entries(upgCost)
            .map(([k, v]) => (k === 'gold' ? `💰${v}` : `${RESOURCES[k as keyof typeof RESOURCES].htmlIcon}${v}`))
            .join(' ')
        : '';
      const repairAffordable = b.isDamaged ? canAfford(state, QUICK_REPAIR_COST) : false;

      panel.innerHTML = `
        <div class="insp-header">
          <span>${def.icon} ${def.name} <small style="color:var(--parchment-dim)">${b.isConstructed ? `Lv.${lvl}` : '施工中'}</small></span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-desc">${def.shortDesc}</div>
        ${detailsHtml}
        <div class="insp-actions">
          ${b.type === 'warehouse' && b.isConstructed ? `<button class="btn-small btn-primary" id="insp-all-res-btn">📦 物資明細</button>` : ''}
          ${b.isDamaged ? `<button class="btn-small btn-primary" id="insp-repair-btn" ${repairAffordable ? '' : 'disabled style="opacity:0.5"'}>🛠️ 急修 (2板 8金)</button>` : ''}
          ${
            canUpgrade
              ? `<button class="btn-small btn-primary" id="insp-upgrade-btn" ${upgAffordable ? '' : 'disabled style="opacity:0.5"'}>⬆️ 升級 (${upgCostText})</button>`
              : b.isConstructed && !b.isDamaged
                ? `<span style="font-size:11px;color:var(--gold)">✨ 已滿級</span>`
                : ''
          }
          <button class="btn-small btn-danger" id="insp-demolish-btn">🔨 拆除</button>
        </div>
      `;

      this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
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
      this.el('insp-upgrade-btn')?.addEventListener('click', () => {
        this.cb.onUpgradeBuilding(b.id);
      });
      this.el('insp-demolish-btn').addEventListener('click', () => {
        this.openConfirmDialog({
          title: `🔨 拆除「${def.name}」`,
          body: `確定要拆除這座 ${def.icon} ${def.name} ${b.isConstructed ? `(Lv.${lvl})` : '（施工中）'} 嗎？拆除後將退還 50% 基礎建造成本，駐點居民會自動轉為搬運工。`,
          confirmLabel: '確認拆除',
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
      const role = t.workBuildingId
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
        <div class="insp-row"><span>職業</span><strong>${role}</strong></div>
        <div class="insp-row"><span>目前行動</span><strong>${getTownieStateLabel(t)}</strong></div>
        <div class="insp-row"><span>手執物資</span><strong>${carryingStr}</strong></div>
        <div class="insp-row"><span>飢餓度</span><strong>${Math.round(t.hunger)}%</strong></div>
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

  private openModal(kind: 'tax' | 'save' | 'settings' | 'log' | 'resources'): void {
    const backdrop = this.el('modal-backdrop');
    backdrop.classList.remove('hidden');
    if (kind === 'tax') this.renderTaxModal();
    else if (kind === 'save') this.renderSaveModal();
    else if (kind === 'settings') this.renderSettingsModal();
    else if (kind === 'resources') this.renderResourcesModal();
    else this.renderLogModal();
  }

  private renderResourcesModal(): void {
    const state = this.cb.getState();
    const content = this.el('modal-content');
    const used = getTotalStoredResources(state);
    const cap = getWarehouseCapacity(state);
    const perCap = getPerResourceCap(state);
    const pct = Math.min(100, Math.round((used / cap) * 100));

    const wellWaterTotal = state.buildings
      .filter((b) => (b.type === 'well' || b.type === 'fire_tower') && b.isConstructed)
      .reduce((acc, b) => acc + (b.outputBuffer.water ?? 0), 0);

    const filteredRes = RESOURCE_LIST.filter((r) => {
      if (this.resourceFilter === 'all') return true;
      return RESOURCES[r].category === this.resourceFilter;
    });

    const rowsHtml = filteredRes
      .map((r) => {
        const meta = RESOURCES[r];
        if (meta.nonWarehouse) {
          return `
            <div class="res-card-row">
              <div>
                <div class="res-card-name">${meta.htmlIcon} ${meta.name} <span class="perish-badge" style="background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.5);color:#bae6fd">不佔倉庫</span></div>
                <div class="res-card-desc">${meta.desc}</div>
              </div>
              <div class="res-card-right">
                <div class="res-card-qty" style="color:#7dd3fc">${wellWaterTotal}<small style="font-size:10px;opacity:0.7"> (水井/望樓)</small></div>
              </div>
            </div>
          `;
        }

        const qty = state.resources[r] ?? 0;
        const customCap = state.resourceCaps?.[r] ?? null;
        const effCap = Math.min(perCap, customCap ?? Infinity);
        const atCap = qty >= effCap;
        const delta = state.dailyNetDelta?.[r];
        const deltaHtml =
          typeof delta === 'number' && state.day > 1
            ? delta > 0
              ? `<span class="res-delta pos" title="昨日淨變化">▲+${delta}</span>`
              : delta < 0
                ? `<span class="res-delta neg" title="昨日淨變化">▼${delta}</span>`
                : `<span class="res-delta flat" title="昨日淨變化">•0</span>`
            : '';
        const perishTag = meta.perishable
          ? `<span class="perish-badge" title="超過 12 份安全庫存時每日會損耗部分生鮮物資">⏳ 會過期</span>`
          : '';
        const activeBuffTag =
          r === 'boots' && qty > 0
            ? `<span class="perish-badge" style="background:rgba(74,222,128,0.22);border-color:rgba(74,222,128,0.5);color:#bbf7d0">⚡ 移速 +15%</span>`
            : '';
        const dropBtns =
          qty > 0
            ? `
              <div class="res-discard-btns">
                <button class="res-drop-btn" data-drop-res="${r}" data-drop-amt="1">-1</button>
                ${qty >= 5 ? `<button class="res-drop-btn" data-drop-res="${r}" data-drop-amt="5">-5</button>` : ''}
                <button class="res-drop-btn" data-drop-all="${r}">清空</button>
              </div>
            `
            : '';

        return `
          <div class="res-card-row">
            <div>
              <div class="res-card-name">${meta.htmlIcon} ${meta.name}${perishTag}${activeBuffTag}</div>
              <div class="res-card-desc">${meta.desc}</div>
            </div>
            <div class="res-card-right">
              <div class="res-card-qty" style="${atCap ? 'color:#f87171' : ''}">${qty}<small style="font-size:10px;opacity:0.65">/${effCap}</small>${deltaHtml}</div>
              <div style="display:flex;align-items:center;gap:4px;margin-top:2px;flex-wrap:wrap;justify-content:flex-end">
                <select class="res-cap-select" data-cap-res="${r}" title="設定停產上限">
                  <option value="0" ${customCap === null ? 'selected' : ''}>上限:自動(${perCap})</option>
                  <option value="15" ${customCap === 15 ? 'selected' : ''}>停產:15</option>
                  <option value="30" ${customCap === 30 ? 'selected' : ''}>停產:30</option>
                  <option value="60" ${customCap === 60 ? 'selected' : ''}>停產:60</option>
                </select>
                ${dropBtns}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const catTabsHtml = `
      <div class="res-cat-tabs">
        <button class="res-cat-tab ${this.resourceFilter === 'all' ? 'active' : ''}" data-res-cat="all">全部 (${RESOURCE_LIST.length})</button>
        <button class="res-cat-tab ${this.resourceFilter === 'build' ? 'active' : ''}" data-res-cat="build">🪵 建材</button>
        <button class="res-cat-tab ${this.resourceFilter === 'food' ? 'active' : ''}" data-res-cat="food">🍞 糧飲</button>
        <button class="res-cat-tab ${this.resourceFilter === 'craft' ? 'active' : ''}" data-res-cat="craft">🧶 工藝</button>
      </div>
    `;

    content.innerHTML = `
      <div class="modal-header">
        <h3>📦 倉庫物資總覽（共 ${RESOURCE_LIST.length} 種）</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="wh-cap-box">
        <div class="wh-cap-top">
          <span>🏛️ 總倉庫容量：<strong>${used} / ${cap}</strong> 格（${pct}%）</span>
          <span style="color:var(--parchment-dim)">可分類檢視、設定停產上限與昨日漲跌</span>
        </div>
        <div class="wh-cap-bar">
          <div class="wh-cap-fill ${pct >= 85 ? 'near-full' : ''}" style="width:${pct}%"></div>
        </div>
      </div>
      ${catTabsHtml}
      <div class="res-grid-list">${rowsHtml}</div>
    `;
    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());

    content.querySelectorAll<HTMLButtonElement>('[data-res-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.resourceFilter = (btn.dataset.resCat as 'all' | ResourceCategory) ?? 'all';
        this.renderResourcesModal();
      });
    });

    content.querySelectorAll<HTMLSelectElement>('[data-cap-res]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const res = sel.dataset.capRes as ResourceType;
        const val = Number(sel.value);
        this.cb.onSetResourceCap(res, val > 0 ? val : null);
        this.renderResourcesModal();
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-drop-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = btn.dataset.dropRes as ResourceType;
        const amt = Number(btn.dataset.dropAmt);
        this.cb.onDiscardResource(res, amt);
        this.renderResourcesModal();
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-drop-all]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = btn.dataset.dropAll as ResourceType;
        const qty = this.cb.getState().resources[res] ?? 0;
        if (qty <= 0) return;
        this.openConfirmDialog({
          title: `🗑️ 清空倉庫「${RESOURCES[res].name}」`,
          body: `確定要丟棄倉庫內全部 ${qty} 份「${RESOURCES[res].name}」嗎？丟棄後無法復原。`,
          confirmLabel: '確認丟棄',
          danger: true,
          onConfirm: () => {
            this.cb.onDiscardResource(res, qty);
            this.renderResourcesModal();
          },
        });
      });
    });
  }

  closeModal(): void {
    this.el('modal-backdrop').classList.add('hidden');
  }

  private renderTaxModal(): void {
    const state = this.cb.getState();
    const content = this.el('modal-content');
    const curTax = state.economy.taxLevel;

    const optionsHtml = TAX_LEVELS.map(
      (lvl) => `
      <button class="tax-opt ${lvl.id === curTax ? 'active' : ''}" data-tax="${lvl.id}">
        <span>${lvl.label}</span>
        <span>滿意度 ${lvl.happinessDelta >= 0 ? '+' : ''}${lvl.happinessDelta}</span>
      </button>
    `
    ).join('');

    const h = Math.round(state.economy.happiness);
    const bonusText =
      h >= 80 ? '高昂（全鎮效率 +15%）' : h < 30 ? '不滿（全鎮怠工 -35%）' : '平穩（標準效率）';

    content.innerHTML = `
      <div class="modal-header">
        <h3>⚖️ 稅率與民心管理</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="modal-stats">
        <div>目前滿意度：<strong>${h}%</strong>（目標 ${state.economy.targetHappiness}%）</div>
        <div>公共設施加成：<strong>+${state.economy.civicBonus}</strong></div>
        <div>居民士氣：<strong>${bonusText}</strong></div>
        <div>昨日總稅收與商業入帳：<strong>+${state.economy.lastDayTaxIncome} 💰</strong></div>
      </div>
      <div class="tax-list">${optionsHtml}</div>
    `;

    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());
    content.querySelectorAll<HTMLButtonElement>('.tax-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        const id = btn.dataset.tax as TaxLevelId;
        setTaxLevel(this.cb.getState(), this.bus, id);
        this.renderTaxModal();
      });
    });
  }

  private renderSaveModal(): void {
    const content = this.el('modal-content');
    const metas = listAllSlotMeta();
    const canSaveCurrent = !this.isOnHome;

    const renderRow = (slotId: string, defaultLabel: string, allowOverwrite: boolean) => {
      const m = metas[slotId];
      const rawExists = hasRawSlot(slotId);
      const info = m
        ? `第 ${m.day} 天 ｜ 人口 ${m.population} ｜ 💰${m.gold} ｜ ${m.savedAt}`
        : rawExists
          ? '⚠️ 舊版或損毀存檔（建議刪除）'
          : '（空欄位）';
      return `
        <div class="save-slot">
          <div class="save-slot-info">
            <div class="save-slot-title">${defaultLabel}</div>
            <div class="save-slot-sub">${info}</div>
          </div>
          <div class="save-slot-btns">
            ${allowOverwrite && canSaveCurrent ? `<button class="btn-small" data-save-slot="${slotId}" data-label="${defaultLabel}">存檔</button>` : ''}
            ${m ? `<button class="btn-small btn-primary" data-load-slot="${slotId}">讀檔</button>` : ''}
            ${m || rawExists ? `<button class="btn-small btn-danger" data-del-slot="${slotId}">刪除</button>` : ''}
          </div>
        </div>
      `;
    };

    const rowsHtml = [
      renderRow(AUTOSAVE_SLOT, '自動存檔', false),
      ...MANUAL_SLOTS.map((id, idx) => renderRow(id, `手動存檔 ${idx + 1}`, true)),
    ].join('');

    const hasAnySave = [AUTOSAVE_SLOT, ...MANUAL_SLOTS].some((id) => hasRawSlot(id));

    content.innerHTML = `
      <div class="modal-header">
        <h3>💾 城鎮存檔管理</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="save-list">${rowsHtml}</div>
      <div class="save-extra">
        ${canSaveCurrent ? '<button class="btn-small" id="btn-export-json">匯出存檔碼</button>' : ''}
        <button class="btn-small" id="btn-import-json">匯入存檔碼</button>
        ${hasAnySave ? '<button class="btn-small btn-danger" id="btn-clear-all-saves">🗑️ 清除全部存檔</button>' : ''}
      </div>
    `;

    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());

    content.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ok = saveToSlot(btn.dataset.saveSlot!, btn.dataset.label!, this.cb.getState());
        this.pushLog(ok ? 'info' : 'alert', ok ? `已儲存至「${btn.dataset.label}」` : '存檔失敗');
        this.renderSaveModal();
        this.refreshHomeContinueButton();
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const loaded = loadFromSlot(btn.dataset.loadSlot!);
        if (loaded) {
          this.cb.setState(loaded);
          if (this.isOnHome) this.enterGame();
          this.pushLog('info', '讀檔成功！城鎮已恢復運作');
          this.closeModal();
        } else {
          this.pushLog('alert', '讀檔失敗：可能為舊版不相容存檔，請點擊「刪除」移除');
        }
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.dataset.delSlot!;
        this.openConfirmDialog({
          title: '🗑️ 刪除存檔',
          body: '確定要永久刪除此存檔欄位嗎？此動作無法復原。',
          confirmLabel: '確認刪除',
          danger: true,
          onConfirm: () => {
            deleteSlot(slotId);
            this.renderSaveModal();
            this.refreshHomeContinueButton();
          },
        });
      });
    });

    this.el('btn-clear-all-saves')?.addEventListener('click', () => {
      this.openConfirmDialog({
        title: '🗑️ 清除全部存檔',
        body: '確定要清空所有自動與手動存檔嗎？舊版或損毀的存檔都會一併移除。',
        confirmLabel: '全部清除',
        danger: true,
        onConfirm: () => {
          clearAllSaves();
          this.renderSaveModal();
          this.refreshHomeContinueButton();
        },
      });
    });

    this.el('btn-export-json')?.addEventListener('click', () => {
      const code = exportStateJson(this.cb.getState());
      navigator.clipboard?.writeText(code).then(
        () => {
          this.pushLog('info', '已複製存檔碼至剪貼簿');
        },
        () => {
          this.openInputDialog({
            title: '📤 匯出存檔碼',
            body: '請全選並複製下方存檔碼：',
            initialValue: code,
            confirmLabel: '完成',
            onConfirm: () => {},
          });
        }
      );
    });

    this.el('btn-import-json').addEventListener('click', () => {
      this.openInputDialog({
        title: '📥 匯入存檔碼',
        body: '請貼上之前匯出的 JSON 存檔碼：',
        confirmLabel: '載入存檔',
        onConfirm: (code) => {
          if (!code.trim()) return;
          const loaded = importStateJson(code.trim());
          if (loaded) {
            this.cb.setState(loaded);
            if (this.isOnHome) this.enterGame();
            this.pushLog('info', '匯入存檔成功！');
            this.closeModal();
          } else {
            this.pushLog('alert', '無效的存檔碼格式');
          }
        },
      });
    });
  }

  private renderLogModal(): void {
    const content = this.el('modal-content');
    const entries = this.messageLog.getAll(this.logFilter);

    const tabs: { id: LogCategory | 'all'; label: string }[] = [
      { id: 'all', label: '全部' },
      { id: 'alert', label: '🚨 警報' },
      { id: 'economy', label: '💰 經濟' },
      { id: 'production', label: '⚒️ 產線' },
    ];

    const tabsHtml = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${this.logFilter === t.id ? 'active' : ''}" data-log-filter="${t.id}">${t.label}</button>`
      )
      .join('');

    const listHtml =
      entries.length === 0
        ? '<div class="setting-sub">目前尚無此類別的城鎮紀錄。</div>'
        : entries
            .map((e) => {
              const hasCoord = e.gx !== undefined && e.gy !== undefined;
              return `
                <button class="log-item log-${e.category} ${hasCoord ? 'clickable' : ''}" data-gx="${e.gx ?? ''}" data-gy="${e.gy ?? ''}">
                  <span>${e.icon}</span>
                  <span class="log-day">第 ${e.day} 天</span>
                  <span>${e.message}${hasCoord ? ' 📍' : ''}</span>
                </button>
              `;
            })
            .join('');

    content.innerHTML = `
      <div class="modal-header">
        <h3>📜 城鎮歷史日誌</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="modal-tabs">${tabsHtml}</div>
      <div class="log-list">${listHtml}</div>
    `;

    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());
    content.querySelectorAll<HTMLButtonElement>('[data-log-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.logFilter = btn.dataset.logFilter as LogCategory | 'all';
        this.renderLogModal();
      });
    });

    content.querySelectorAll<HTMLButtonElement>('.log-item.clickable').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gx = Number(btn.dataset.gx);
        const gy = Number(btn.dataset.gy);
        if (!Number.isNaN(gx) && !Number.isNaN(gy)) {
          this.cb.onPanToGrid(gx, gy);
          this.closeModal();
        }
      });
    });
  }

  private renderSettingsModal(): void {
    const content = this.el('modal-content');
    const audio = this.sound.getSettings();
    const powerSaver = this.cb.isPowerSaver();
    const upd = this.updater.getLatestInfo();

    let bodyHtml = '';

    if (this.settingsTab === 'general') {
      bodyHtml = `
        <div class="settings-list">
          <div class="setting-row">
            <div>
              <div class="setting-title">🔋 省電模式</div>
              <div class="setting-sub">降低畫布解析度與幀率、關閉炊煙粒子，減少手機發熱耗電</div>
            </div>
            <button id="toggle-power-saver" class="btn-small ${powerSaver ? 'btn-primary' : ''}">
              ${powerSaver ? '已開啟' : '已關閉'}
            </button>
          </div>

          <div class="setting-row">
            <div style="flex:1">
              <div class="setting-title">🔊 遊戲音效（預設關閉）</div>
              <div class="setting-sub">建造、收稅與警報提示音</div>
              <div class="slider-wrap">
                <span style="font-size:11px">音量 ${Math.round(audio.volume * 100)}%</span>
                <input id="audio-volume-slider" type="range" min="0" max="100" value="${Math.round(audio.volume * 100)}" ${this.volumeSliderLocked ? 'disabled' : ''} />
                <button id="toggle-vol-lock" class="btn-small" title="解鎖/鎖定滑桿防誤觸">${this.volumeSliderLocked ? '🔒' : '🔓'}</button>
              </div>
            </div>
            <button id="toggle-sound" class="btn-small ${audio.enabled ? 'btn-primary' : ''}">
              ${audio.enabled ? '已開啟' : '已關閉'}
            </button>
          </div>

          ${
            !this.isOnHome
              ? `
          <div class="setting-row">
            <div>
              <div class="setting-title">🏠 返回遊戲首頁</div>
              <div class="setting-sub">自動保存目前進度並回到首頁切換地圖或開新局</div>
            </div>
            <button id="btn-back-home" class="btn-small">回首頁</button>
          </div>
          `
              : ''
          }
        </div>
      `;
    } else if (this.settingsTab === 'guide') {
      bodyHtml = `
        <div class="guide-box">
          <div class="guide-card">
            <strong>🌸☀️🍂❄️ 四季流轉與冬季備糧</strong><br/>
            每 4 天換一季：春天林木快速再生、秋天農田大豐收、夏天高溫需提防火災；冬天農田休耕且每日消耗木炭或原木取暖（有衣物可額外保暖加民心）。
          </div>
          <div class="guide-card">
            <strong>🚒 消防望樓與火災搶修</strong><br/>
            興建「消防望樓」後，內建蓄水池並駐守消防員，可降低防護圈內 75% 起火率並在失火時急馳滅火！火勢未即時撲滅會使建築進入「受損停工」，居民會免費修復或可手動急修。
          </div>
          <div class="guide-card">
            <strong>🗺️ 小地圖、物資分類與停產上限</strong><br/>
            點擊右側「🗺️ 小地圖」可一鍵傳送視角（起火點會紅燈閃爍）；在「📦 物資」可切換分類、查看昨日淨漲跌並單獨設定每項物資的停產上限。
          </div>
          <div class="guide-card">
            <strong>🏹 狩獵、燻肉與製革製鞋鏈</strong><br/>
            「獵人小屋」帶回生肉與生獸皮；「燻肉坊」製成不過期的燻醃肉；「製革廠（取水）→ 鞋匠鋪」製成皮靴讓全鎮移速 +15%。
          </div>
        </div>
      `;
    } else {
      const updCard = upd.hasUpdate
        ? `
          <div class="update-banner">
            <span>🆕 發現新版本 v${upd.latestVersion}（目前 v${upd.currentVersion}）</span>
            <button id="btn-modal-apply-update" class="btn-small btn-primary">🔄 立即更新</button>
          </div>
        `
        : `
          <div class="setting-row" style="margin-bottom:8px">
            <div>
              <div class="setting-title">目前版本：v${APP_VERSION}</div>
              <div class="setting-sub" id="upd-check-status">點擊右側檢查是否有最新版本</div>
            </div>
            <button id="btn-modal-check-update" class="btn-small">🔍 檢查更新</button>
          </div>
        `;

      bodyHtml = `
        ${updCard}
        <div class="guide-box">
          <div class="guide-card">
            <strong>v1.8 四季流轉、消防望樓、小地圖與底層優化</strong><br/>
            ${APP_RELEASE_HIGHLIGHTS.map((line) => `• ${line}`).join('<br/>')}
          </div>
          <div class="guide-card">
            <strong>v1.7 狩獵、皮革製鞋、倉庫丟棄與特大地圖</strong><br/>
            • 獵人小屋、野生動物、燻肉坊、製革廠、鞋匠鋪、倉庫丟棄、刪除存檔與 80×80 特大地圖。
          </div>
          <div class="guide-card">
            <strong>v1.6 真實產業、工地施工與倉庫容量</strong><br/>
            • 三段紡織（裁縫鋪）、釀酒需水、工地施工階段、森林樹樁再生與生鮮過期機制。
          </div>
        </div>
      `;
    }

    content.innerHTML = `
      <div class="modal-header">
        <h3>⚙️ 系統設定與說明</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="modal-tabs">
        <button class="tab-btn ${this.settingsTab === 'general' ? 'active' : ''}" data-stab="general">設定</button>
        <button class="tab-btn ${this.settingsTab === 'guide' ? 'active' : ''}" data-stab="guide">❓ 說明書</button>
        <button class="tab-btn ${this.settingsTab === 'changelog' ? 'active' : ''}" data-stab="changelog">📜 更新</button>
      </div>
      ${bodyHtml}
    `;

    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());
    content.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settingsTab = btn.dataset.stab as 'general' | 'guide' | 'changelog';
        this.renderSettingsModal();
      });
    });

    if (this.settingsTab === 'general') {
      this.el('toggle-power-saver').addEventListener('click', () => {
        const next = !this.cb.isPowerSaver();
        this.cb.setPowerSaver(next);
        this.pushLog('info', next ? '已開啟省電模式（1× 畫質 / 30fps）' : '已關閉省電模式（高畫質流暢模式）');
        this.renderSettingsModal();
      });

      this.el('toggle-sound').addEventListener('click', () => {
        this.sound.setEnabled(!audio.enabled);
        this.renderSettingsModal();
      });

      this.el('toggle-vol-lock').addEventListener('click', () => {
        this.volumeSliderLocked = !this.volumeSliderLocked;
        this.renderSettingsModal();
      });

      const slider = this.el<HTMLInputElement>('audio-volume-slider');
      slider.addEventListener('input', () => {
        this.sound.setVolume(Number(slider.value) / 100);
        this.renderSettingsModal();
      });

      this.el('btn-back-home')?.addEventListener('click', () => {
        saveToSlot(AUTOSAVE_SLOT, '自動存檔', this.cb.getState());
        this.closeModal();
        this.showHome();
      });
    } else if (this.settingsTab === 'changelog') {
      this.el('btn-modal-apply-update')?.addEventListener('click', () => {
        this.updater.applyUpdate();
      });
      this.el('btn-modal-check-update')?.addEventListener('click', async () => {
        const statusEl = this.el('upd-check-status');
        if (statusEl) statusEl.textContent = '正在檢查伺服器版本...';
        const res = await this.updater.checkForUpdates();
        if (res.hasUpdate) {
          this.renderSettingsModal();
        } else if (statusEl) {
          statusEl.textContent = `已是最新版本 (v${res.currentVersion})`;
        }
      });
    }
  }
}
