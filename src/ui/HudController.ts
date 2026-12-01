import {
  BuildingCategory,
  BuildingType,
  GameState,
  TAX_LEVELS,
  TaxLevelId,
  ToolMode,
} from '../core/types';
import { EventBus } from '../core/EventBus';
import { LogCategory, MessageLog } from '../core/MessageLog';
import { SoundSynth } from '../audio/SoundSynth';
import {
  BUILD_CATEGORIES,
  BUILD_MENU_ORDER,
  BUILDINGS,
  RESOURCES,
  RESOURCE_LIST,
} from '../simulation/ResourceDef';
import { canAfford } from '../simulation/BuildingSystem';
import { getBufferAmount } from '../simulation/LogisticsManager';
import { getTaxConfig, setTaxLevel } from '../simulation/EconomySystem';
import { getTownieStateLabel } from '../simulation/TownieAI';
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  deleteSlot,
  exportStateJson,
  importStateJson,
  listAllSlotMeta,
  loadFromSlot,
  saveToSlot,
} from '../storage/SaveManager';

export interface HudCallbacks {
  getState: () => GameState;
  setState: (next: GameState) => void;
  resetGame: () => void;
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
}

export class HudController {
  private activeCategory: BuildingCategory = 'gather';
  private logFilter: LogCategory | 'all' = 'all';
  private settingsTab: 'general' | 'guide' | 'changelog' = 'general';
  private volumeSliderLocked = true;

  constructor(
    private bus: EventBus,
    private messageLog: MessageLog,
    private sound: SoundSynth,
    private cb: HudCallbacks
  ) {
    this.buildCategoryTabs();
    this.buildDockForCategory();
    this.bindControls();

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

    this.refresh();
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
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
      if (def.cost.plank) costParts.push(`🪚${def.cost.plank}`);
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
          this.pushLog('info', `建造模式：${def.name}（${def.shortDesc}）`);
        }
        this.refreshDockActiveState();
      });
      dock.appendChild(btn);
    }

    // Persistent demolish tool button at end of every category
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
    this.el('msg-bar').addEventListener('click', () => {
      this.sound.playClick();
      this.openModal('log');
    });

    this.el('btn-center').addEventListener('click', () => this.cb.onCenterCamera());
    this.el('btn-zoom-in').addEventListener('click', () => this.cb.onZoomStep(1.2));
    this.el('btn-zoom-out').addEventListener('click', () => this.cb.onZoomStep(1 / 1.2));

    // 4-way isometric 1-tile nudge controls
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
  }

  refresh(): void {
    const state = this.cb.getState();
    this.el('res-gold').textContent = String(Math.floor(state.resources.gold));
    this.el('res-pop').textContent = String(state.townies.length);
    this.el('res-happy').textContent = `${Math.round(state.economy.happiness)}%`;
    for (const r of RESOURCE_LIST) {
      this.el(`res-${r}`).textContent = String(state.resources[r]);
    }
    this.el('hud-day').textContent = `第 ${state.day} 天`;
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
      panel.classList.remove('hidden');

      let detailsHtml = `<div class="insp-row"><span>狀態</span><strong>${b.statusText}</strong></div>`;

      if (def.workersNeeded > 0) {
        detailsHtml += `<div class="insp-row"><span>駐點工人</span><strong>${b.assignedWorkerIds.length} / ${def.workersNeeded}</strong></div>`;
      }
      if (def.housingCapacity > 0) {
        const resCount = state.townies.filter((t) => t.homeBuildingId === b.id).length;
        const taxCfg = getTaxConfig(state.economy.taxLevel);
        const estTax = Math.max(1, Math.round(resCount * 3 * taxCfg.multiplier));
        detailsHtml += `<div class="insp-row"><span>入住居民</span><strong>${resCount} / ${def.housingCapacity}</strong></div>`;
        detailsHtml += `<div class="insp-row"><span>每日自動稅收</span><strong>+${estTax} 💰</strong></div>`;
      }
      if (def.happinessBonus) {
        detailsHtml += `<div class="insp-row"><span>民心加成</span><strong>+${def.happinessBonus} 😊</strong></div>`;
      }
      if (def.dailyCommerceGold) {
        detailsHtml += `<div class="insp-row"><span>每日商業收益</span><strong>+${def.dailyCommerceGold} 💰</strong></div>`;
      }
      if (def.recipe?.inputs && def.recipe.inputs.length > 0) {
        for (const ing of def.recipe.inputs) {
          const cur = getBufferAmount(b.inputBuffer, ing.resource);
          detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[ing.resource].icon} ${RESOURCES[ing.resource].name})</span><strong>${cur}</strong></div>`;
        }
      } else if (def.recipe?.input) {
        const res = def.recipe.input.resource;
        const cur = getBufferAmount(b.inputBuffer, res);
        detailsHtml += `<div class="insp-row"><span>原料槽 (${RESOURCES[res].icon} ${RESOURCES[res].name})</span><strong>${cur} / ${def.inputMax}</strong></div>`;
      }
      if (def.recipe?.altInput) {
        const res = def.recipe.altInput.resource;
        const cur = getBufferAmount(b.inputBuffer, res);
        detailsHtml += `<div class="insp-row"><span>替代原料 (${RESOURCES[res].icon} ${RESOURCES[res].name})</span><strong>${cur}</strong></div>`;
      }
      if (def.recipe?.output) {
        const res = def.recipe.output.resource;
        const cur = getBufferAmount(b.outputBuffer, res);
        detailsHtml += `<div class="insp-row"><span>產物槽 (${RESOURCES[res].icon} ${RESOURCES[res].name})</span><strong>${cur} / ${def.outputMax}</strong></div>`;
      }
      if (b.type === 'warehouse') {
        const list = RESOURCE_LIST.map((r) => `${RESOURCES[r].icon}${state.resources[r]}`).join(' ');
        detailsHtml += `<div class="insp-row"><span>庫存總覽</span><strong>${list}</strong></div>`;
      }
      if (b.isWorking) {
        detailsHtml += `
          <div class="insp-progress">
            <div class="insp-progress-fill" style="width:${Math.round(b.productionProgress * 100)}%"></div>
          </div>
        `;
      }

      panel.innerHTML = `
        <div class="insp-header">
          <span>${def.icon} ${def.name}</span>
          <button class="insp-close" id="insp-close-btn">✕</button>
        </div>
        <div class="insp-desc">${def.shortDesc}</div>
        ${detailsHtml}
        <div class="insp-actions">
          <button class="btn-small btn-danger" id="insp-demolish-btn">🔨 拆除建築</button>
        </div>
      `;

      this.el('insp-close-btn').addEventListener('click', () => this.cb.clearSelection());
      this.el('insp-demolish-btn').addEventListener('click', () => {
        if (window.confirm(`確定要拆除「${def.name}」嗎？（退還 50% 建材）`)) {
          this.cb.onDemolishBuilding(b.x, b.y);
          this.cb.clearSelection();
        }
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
        ? `${RESOURCES[t.carrying.resource].icon} ${RESOURCES[t.carrying.resource].name} ×${t.carrying.amount}`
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

  private openModal(kind: 'tax' | 'save' | 'settings' | 'log'): void {
    const backdrop = this.el('modal-backdrop');
    backdrop.classList.remove('hidden');
    if (kind === 'tax') this.renderTaxModal();
    else if (kind === 'save') this.renderSaveModal();
    else if (kind === 'settings') this.renderSettingsModal();
    else this.renderLogModal();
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
        <div>公共設施加成（水井/市集/酒館/教堂）：<strong>+${state.economy.civicBonus}</strong></div>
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

    const renderRow = (slotId: string, defaultLabel: string, allowOverwrite: boolean) => {
      const m = metas[slotId];
      const info = m
        ? `第 ${m.day} 天 ｜ 人口 ${m.population} ｜ 💰${m.gold} ｜ ${m.savedAt}`
        : '（空欄位）';
      return `
        <div class="save-slot">
          <div class="save-slot-info">
            <div class="save-slot-title">${defaultLabel}</div>
            <div class="save-slot-sub">${info}</div>
          </div>
          <div class="save-slot-btns">
            ${allowOverwrite ? `<button class="btn-small" data-save-slot="${slotId}" data-label="${defaultLabel}">存檔</button>` : ''}
            ${m ? `<button class="btn-small btn-primary" data-load-slot="${slotId}">讀檔</button>` : ''}
            ${m && allowOverwrite ? `<button class="btn-small btn-danger" data-del-slot="${slotId}">刪除</button>` : ''}
          </div>
        </div>
      `;
    };

    const rowsHtml = [
      renderRow(AUTOSAVE_SLOT, '自動存檔', false),
      ...MANUAL_SLOTS.map((id, idx) => renderRow(id, `手動存檔 ${idx + 1}`, true)),
    ].join('');

    content.innerHTML = `
      <div class="modal-header">
        <h3>💾 城鎮存檔管理</h3>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
      <div class="save-list">${rowsHtml}</div>
      <div class="save-extra">
        <button class="btn-small" id="btn-export-json">匯出存檔碼</button>
        <button class="btn-small" id="btn-import-json">匯入存檔碼</button>
      </div>
    `;

    this.el('modal-close-btn').addEventListener('click', () => this.closeModal());

    content.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ok = saveToSlot(btn.dataset.saveSlot!, btn.dataset.label!, this.cb.getState());
        this.pushLog(ok ? 'info' : 'alert', ok ? `已儲存至「${btn.dataset.label}」` : '存檔失敗');
        this.renderSaveModal();
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const loaded = loadFromSlot(btn.dataset.loadSlot!);
        if (loaded) {
          this.cb.setState(loaded);
          this.pushLog('info', '讀檔成功！城鎮已恢復運作');
          this.closeModal();
        } else {
          this.pushLog('alert', '讀檔失敗：資料損毀');
        }
      });
    });

    content.querySelectorAll<HTMLButtonElement>('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.confirm('確定要刪除此存檔欄位嗎？')) {
          deleteSlot(btn.dataset.delSlot!);
          this.renderSaveModal();
        }
      });
    });

    this.el('btn-export-json').addEventListener('click', () => {
      const code = exportStateJson(this.cb.getState());
      navigator.clipboard?.writeText(code).then(
        () => this.pushLog('info', '已複製存檔碼至剪貼簿'),
        () => window.prompt('請複製以下存檔碼：', code)
      );
    });

    this.el('btn-import-json').addEventListener('click', () => {
      const code = window.prompt('請貼上存檔碼：');
      if (!code) return;
      const loaded = importStateJson(code);
      if (loaded) {
        this.cb.setState(loaded);
        this.pushLog('info', '匯入存檔成功！');
        this.closeModal();
      } else {
        this.pushLog('alert', '無效的存檔碼格式');
      }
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

          <div class="setting-row">
            <div>
              <div class="setting-title">🔄 重新開局</div>
              <div class="setting-sub">重置目前小鎮並回到第 1 天（不影響已儲存的欄位）</div>
            </div>
            <button id="btn-reset-town" class="btn-small btn-danger">重開</button>
          </div>
        </div>
      `;
    } else if (this.settingsTab === 'guide') {
      bodyHtml = `
        <div class="guide-box">
          <div class="guide-card">
            <strong>🪵 建材與鍛造產線</strong><br/>
            「伐木小屋」→「鋸木廠」產木板；「木炭窯」燒原木成木炭；岩脈旁「採石場 / 鐵礦場」→「鍛造坊」合製工具（有工具庫存時全鎮產速 +15%）！
          </div>
          <div class="guide-card">
            <strong>🥖 糧食、釀酒與衣物鏈</strong><br/>
            「小麥農場」→「風車磨坊 / 麵包坊 / 釀酒廠（麥酒給酒館）」；水邊「漁夫小屋」捕鮮魚；「牧羊場」→「織布坊」產衣物供「市集」貿易生財！
          </div>
          <div class="guide-card">
            <strong>🏰 公共設施與市政</strong><br/>
            「水井、草藥鋪（減緩飢餓）、酒館、教堂」提升民心；「市政廳」讓民宅稅收 +25%；「石板路」移速 +90%！
          </div>
          <div class="guide-card">
            <strong>👆 精準建造與鋪路</strong><br/>
            點擊地圖後建築中心對齊落點，可用「↖ ↗ ↙ ↘」微調一格，確認再按「✅ 確認建造」。
          </div>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="guide-box">
          <div class="guide-card">
            <strong>v1.3 完整中世紀產業鏈登場</strong><br/>
            • 新增 8 種建設：牧羊場、織布坊、鐵礦場、木炭窯、鍛造坊、釀酒廠、草藥鋪與市政廳（全鎮共 23 種建設、13 種物資）！<br/>
            • 鍛造坊支援雙原料合成「工具」，全鎮工坊效率提升 15%。<br/>
            • 市集會自動販售衣物賺取額外金幣，酒館優先供應麥酒，市政廳提升 25% 民宅稅收。
          </div>
          <div class="guide-card">
            <strong>v1.2 建築大擴充與精準建造</strong><br/>
            • 新增石板路、採石場、漁夫小屋、風車磨坊、水井、酒館、市集與教堂，並升級微像素畫風與中心對齊微調。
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
        <button class="tab-btn ${this.settingsTab === 'changelog' ? 'active' : ''}" data-stab="changelog">📜 更新紀錄</button>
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

      this.el('btn-reset-town').addEventListener('click', () => {
        if (window.confirm('確定要重新開局嗎？目前未儲存的進度將會遺失。')) {
          this.cb.resetGame();
          this.pushLog('info', '已重新建立中世紀小鎮');
          this.closeModal();
        }
      });
    }
  }
}
