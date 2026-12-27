import { GameState, TerrainGridMode } from '../../core/types';
import { UpdateManager } from '../../core/UpdateManager';
import { APP_RELEASE_HIGHLIGHTS, APP_VERSION } from '../../core/version';
import { BUILD_MENU_ORDER, RESOURCE_LIST } from '../../simulation/ResourceDef';
import { SoundSynth } from '../../audio/SoundSynth';
import { getEffectiveTaxRatePct } from '../../simulation/EconomySystem';
import { CHARTER_LIST } from '../../simulation/CharterSystem';
import { getCurrentCloudUser } from '../../storage/CloudSync';
import { AUTOSAVE_SLOT, saveAndSyncNow } from '../../storage/SaveManager';
import { escapeHtml } from '../escapeHtml';
import { preserveModalScroll } from './modalUtils';

export interface SettingsModalDeps {
  getState: () => GameState;
  sound: SoundSynth;
  updater: UpdateManager;
  getTab: () => 'general' | 'guide' | 'changelog';
  setTab: (tab: 'general' | 'guide' | 'changelog') => void;
  isPowerSaver: () => boolean;
  setPowerSaver: (enabled: boolean) => void;
  isSeasonFxEnabled: () => boolean;
  setSeasonFxEnabled: (enabled: boolean) => void;
  getTerrainGridMode?: () => TerrainGridMode;
  setTerrainGridMode?: (mode: TerrainGridMode) => void;
  isDaylightFxEnabled?: () => boolean;
  setDaylightFxEnabled?: (enabled: boolean) => void;
  isPerfHudEnabled?: () => boolean;
  setPerfHudEnabled?: (enabled: boolean) => void;
  isVolumeLocked: () => boolean;
  setVolumeLocked: (locked: boolean) => void;
  isOnHome: () => boolean;
  showHome: () => void;
  onOpenSaveModal: () => void;
  onOpenTax?: () => void;
  onOpenAlmanac?: () => void;
  onOpenCharters?: () => void;
  onOpenManual: () => void;
  onTogglePeaceMode?: (peace: boolean) => void;
  onClose: () => void;
  onLog: (cat: 'info' | 'alert', msg: string) => void;
}

const GRID_MODE_LABELS: Record<TerrainGridMode, string> = {
  build_only: '僅建造時',
  always: '恆常顯示',
  off: '關閉',
};

const GRID_MODE_ORDER: TerrainGridMode[] = ['build_only', 'always', 'off'];

export function renderSettingsModal(
  content: HTMLElement,
  deps: SettingsModalDeps
): void {
  const tab = deps.getTab();
  const state = deps.getState();
  const isPeaceMode = Boolean(state.defense?.peaceMode);
  const audio = deps.sound.getSettings();
  const powerSaver = deps.isPowerSaver();
  const seasonFx = deps.isSeasonFxEnabled();
  const gridMode: TerrainGridMode = deps.getTerrainGridMode?.() ?? 'build_only';
  const daylightFx = deps.isDaylightFxEnabled?.() ?? true;
  const upd = deps.updater.getLatestInfo();
  const volLocked = deps.isVolumeLocked();
  const cloudUser = getCurrentCloudUser();

  let bodyHtml = '';

  if (tab === 'general') {
    const taxRatePct = getEffectiveTaxRatePct(state);
    const unlockedCount = state.almanac?.unlockedAchievements?.length ?? 0;
    const charterCount = state.charters?.unlockedIds?.length ?? 0;
    const kingdomHubHtml = !deps.isOnHome()
      ? `
        <div class="setting-row" style="flex-direction:column;align-items:stretch;gap:8px;background:rgba(180,138,86,0.12);border-color:rgba(214,178,122,0.45)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <div class="setting-title">🏰 王國政務與存檔捷徑</div>
            <span style="font-size:11px;color:${cloudUser ? '#86efac' : '#d6b27a'}">${cloudUser ? `☁️ ${escapeHtml(cloudUser.displayName)}` : '📱 本機模式'}</span>
          </div>
          <div class="settings-quick-grid">
            ${deps.onOpenTax ? `<button id="btn-settings-open-tax" class="btn-small btn-primary">⚖️ 稅率財政 (${taxRatePct}%)</button>` : ''}
            ${deps.onOpenCharters ? `<button id="btn-settings-open-charters" class="btn-small btn-primary">👑 領主典章 (${charterCount}/${CHARTER_LIST.length})</button>` : ''}
            ${deps.onOpenAlmanac ? `<button id="btn-settings-open-almanac" class="btn-small">🏆 王國年鑑 (${unlockedCount})</button>` : ''}
            <button id="btn-settings-open-saves" class="btn-small">💾 存檔與雲端同步</button>
          </div>
        </div>
      `
      : `
        <div class="setting-row">
          <div>
            <div class="setting-title">☁️ 雲端帳號與存檔管理</div>
            <div class="setting-sub">綁定 Google 帳號同步進度，或管理／刪除本機與雲端存檔</div>
          </div>
          <button id="btn-settings-open-saves" class="btn-small btn-primary">開啟存檔</button>
        </div>
      `;

    bodyHtml = `
      <div class="settings-list">
        ${kingdomHubHtml}

        <div class="setting-row">
          <div>
            <div class="setting-title">🔋 省電模式</div>
            <div class="setting-sub">降低畫布解析度與幀率、關閉炊煙與天氣粒子，減少手機發熱耗電</div>
          </div>
          <button id="toggle-power-saver" class="btn-small ${powerSaver ? 'btn-primary' : ''}">
            ${powerSaver ? '已開啟' : '已關閉'}
          </button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">🌸 季節轉場與天氣粒子</div>
            <div class="setting-sub">開啟四季柔和地面轉場、落葉飛雪與季節橫幅（省電模式下自動關閉）</div>
          </div>
          <button id="toggle-season-fx" class="btn-small ${seasonFx ? 'btn-primary' : ''}" ${powerSaver ? 'disabled style="opacity:0.5"' : ''}>
            ${seasonFx ? '已開啟' : '已關閉'}
          </button>
        </div>

        ${
          deps.getTerrainGridMode && deps.setTerrainGridMode
            ? `
        <div class="setting-row">
          <div>
            <div class="setting-title">📐 草地網格顯示</div>
            <div class="setting-sub">平時瀏覽保持自然無格線草地，可自由切換「僅建造時／恆常顯示／關閉」</div>
          </div>
          <button id="cycle-terrain-grid" class="btn-small ${gridMode !== 'off' ? 'btn-primary' : ''}">
            ${GRID_MODE_LABELS[gridMode]}
          </button>
        </div>
        `
            : ''
        }

        ${
          deps.isDaylightFxEnabled && deps.setDaylightFxEnabled
            ? `
        <div class="setting-row">
          <div>
            <div class="setting-title">🌅 動態晝夜微光氛圍</div>
            <div class="setting-sub">隨日照進度呈現晨光、黃昏琥珀與月夜窗火微光（省電模式自動關閉）</div>
          </div>
          <button id="toggle-daylight-fx" class="btn-small ${daylightFx ? 'btn-primary' : ''}" ${powerSaver ? 'disabled style="opacity:0.5"' : ''}>
            ${daylightFx ? '已開啟' : '已關閉'}
          </button>
        </div>
        `
            : ''
        }

        ${
          deps.isPerfHudEnabled && deps.setPerfHudEnabled
            ? `
        <div class="setting-row">
          <div>
            <div class="setting-title">📊 極簡效能浮標（FPS / tick ms）</div>
            <div class="setting-sub">於右側小地圖下方顯示即時畫面幀率與單 tick 邏輯耗時</div>
          </div>
          <button id="toggle-perf-hud" class="btn-small ${deps.isPerfHudEnabled() ? 'btn-primary' : ''}">
            ${deps.isPerfHudEnabled() ? '已開啟' : '已關閉'}
          </button>
        </div>
        `
            : ''
        }

        ${
          !deps.isOnHome() && deps.onTogglePeaceMode
            ? `
        <div class="setting-row">
          <div>
            <div class="setting-title">🕊️ 和平建城模式（無敵人）</div>
            <div class="setting-sub">目前：${isPeaceMode ? '🕊️ 已啟用和平（無山賊來犯）' : '⚔️ 敵襲模式開啟中'}</div>
          </div>
          <button id="toggle-peace-mode" class="btn-small ${isPeaceMode ? 'btn-primary' : ''}">
            ${isPeaceMode ? '和平模式' : '敵襲開啟'}
          </button>
        </div>
        `
            : ''
        }

        <div class="setting-row">
          <div style="flex:1">
            <div class="setting-title">🔊 遊戲音效（預設關閉）</div>
            <div class="setting-sub">建造、收稅與警報提示音</div>
            <div class="slider-wrap">
              <span id="audio-vol-label" style="font-size:11px">音量 ${Math.round(audio.volume * 100)}%</span>
              <input id="audio-volume-slider" type="range" min="0" max="100" value="${Math.round(audio.volume * 100)}" ${volLocked ? 'disabled' : ''} />
              <button id="toggle-vol-lock" class="btn-small" title="解鎖/鎖定滑桿防誤觸">${volLocked ? '🔒' : '🔓'}</button>
            </div>
          </div>
          <button id="toggle-sound" class="btn-small ${audio.enabled ? 'btn-primary' : ''}">
            ${audio.enabled ? '已開啟' : '已關閉'}
          </button>
        </div>

        ${
          !deps.isOnHome()
            ? `
        <div class="setting-row">
          <div>
            <div class="setting-title">🏠 儲存並返回首頁</div>
            <div class="setting-sub">保存目前進度並立即同步至雲端後返回首頁</div>
          </div>
          <button id="btn-back-home" class="btn-small">回首頁</button>
        </div>
        `
            : ''
        }
      </div>
    `;
  } else if (tab === 'guide') {
    bodyHtml = `
      <div class="guide-box">
        <div class="setting-row">
          <div>
            <div class="setting-title">📘 完整領主百科手冊（v${APP_VERSION}）</div>
            <div class="setting-sub">收錄全 ${BUILD_MENU_ORDER.length} 座建築用途配方、${RESOURCE_LIST.length} 種物資生態、典章政令與季節財政規則</div>
          </div>
          <button id="btn-open-full-manual" class="btn-small btn-primary">開啟手冊</button>
        </div>
        <div class="guide-card">
          <strong>⛏️ 地下礦脈、六大民心與衛生系統</strong><br/>
          礦脈埋藏於地表之下可跨格採集；民心分為飲食、安居衛生、日用器物、奢華雅賞、信仰庇佑、市井娛樂六大維度，可點擊頂部民心膠囊隨時查閱明細。
        </div>
        <div class="guide-card">
          <strong>⌨️ 電腦版鍵盤快捷鍵</strong><br/>
          <code>Space</code> 暫停／恢復、<code>0 / 1 / 2 / 3</code> 切換倍速、<code>WASD</code> 或方向鍵平滑移動鏡頭、<code>B</code> 開關建造目錄、<code>M</code> 收合小地圖、<code>H</code> 鏡頭回城鎮中心、<code>Esc</code> 關閉視窗或退出建造模式。
        </div>
        <div class="guide-card">
          <strong>🎪 建造目錄與連建流程</strong><br/>
          點擊底部「🏗️ 建造目錄」開啟分類建築總覽（附「？」詳細用途/耗用/產出）；選定後即可於預覽列使用「📌 連建」快速重複鋪設。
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
          <strong>v${APP_VERSION} 最新版本重點更新</strong><br/>
          ${APP_RELEASE_HIGHLIGHTS.map((line) => `• ${line}`).join('<br/>')}
        </div>
        <div class="guide-card">
          <strong>v3.5 軍事調度深化、城牆一鍵修繕與 16 項健檢修復</strong><br/>
          • 新增兵營內聯兵種微調、箭塔駐防模式、四向集結令與一鍵修補城牆；修正山賊撤退／重甲耐久與牆體升級血量，並新增「園林領主」成就。
        </div>
        <div class="guide-card">
          <strong>v3.0–v3.4 軍事城防、造景連通城牆、零 any 型別與分包重構</strong><br/>
          • 實裝 76 座建築／9 大分類、64–160 格 LOD 地圖、4-bit 自動連通城牆、雙崗位輪班、SimIndex 索引與 PWA 分包。
        </div>
      </div>
    `;
  }

  content.classList.add('modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>⚙️ 系統設定與說明</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-tabs">
      <button class="tab-btn ${tab === 'general' ? 'active' : ''}" data-stab="general">設定</button>
      <button class="tab-btn ${tab === 'guide' ? 'active' : ''}" data-stab="guide">📘 百科手冊</button>
      <button class="tab-btn ${tab === 'changelog' ? 'active' : ''}" data-stab="changelog">📜 更新</button>
    </div>
    <div class="modal-scroll-body">
      ${bodyHtml}
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.sound.playClick();
      deps.setTab(btn.dataset.stab as 'general' | 'guide' | 'changelog');
      renderSettingsModal(content, deps);
      content.querySelector('.modal-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  if (tab === 'general') {
    content.querySelector('#toggle-power-saver')?.addEventListener('click', () => {
      const next = !deps.isPowerSaver();
      deps.setPowerSaver(next);
      deps.onLog('info', next ? '已開啟省電模式（1× 畫質 / 30fps）' : '已關閉省電模式（高畫質流暢模式）');
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-season-fx')?.addEventListener('click', () => {
      const next = !deps.isSeasonFxEnabled();
      deps.setSeasonFxEnabled(next);
      deps.onLog('info', next ? '已開啟季節柔和轉場與天氣粒子' : '已關閉季節粒子動畫');
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#cycle-terrain-grid')?.addEventListener('click', () => {
      if (!deps.getTerrainGridMode || !deps.setTerrainGridMode) return;
      deps.sound.playClick();
      const cur = deps.getTerrainGridMode();
      const next = GRID_MODE_ORDER[(GRID_MODE_ORDER.indexOf(cur) + 1) % GRID_MODE_ORDER.length];
      deps.setTerrainGridMode(next);
      deps.onLog('info', `草地網格顯示已切換為「${GRID_MODE_LABELS[next]}」`);
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-daylight-fx')?.addEventListener('click', () => {
      if (!deps.isDaylightFxEnabled || !deps.setDaylightFxEnabled) return;
      deps.sound.playClick();
      const next = !deps.isDaylightFxEnabled();
      deps.setDaylightFxEnabled(next);
      deps.onLog('info', next ? '已開啟動態晝夜微光氛圍' : '已關閉動態晝夜氛圍（維持恆亮白晝）');
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-perf-hud')?.addEventListener('click', () => {
      if (!deps.isPerfHudEnabled || !deps.setPerfHudEnabled) return;
      const next = !deps.isPerfHudEnabled();
      deps.setPerfHudEnabled(next);
      deps.onLog('info', next ? '📊 已開啟極簡效能浮標（FPS / tick ms）' : '📊 已關閉效能浮標');
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-peace-mode')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onTogglePeaceMode?.(!isPeaceMode);
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-sound')?.addEventListener('click', () => {
      deps.sound.setEnabled(!audio.enabled);
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    content.querySelector('#toggle-vol-lock')?.addEventListener('click', () => {
      deps.setVolumeLocked(!deps.isVolumeLocked());
      preserveModalScroll(content, () => renderSettingsModal(content, deps));
    });

    const slider = content.querySelector<HTMLInputElement>('#audio-volume-slider');
    const volLbl = content.querySelector<HTMLElement>('#audio-vol-label');
    slider?.addEventListener('input', () => {
      const pct = Number(slider.value);
      deps.sound.setVolume(pct / 100);
      if (volLbl) volLbl.textContent = `音量 ${pct}%`;
    });

    content.querySelector('#btn-settings-open-tax')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onOpenTax?.();
    });

    content.querySelector('#btn-settings-open-charters')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onOpenCharters?.();
    });

    content.querySelector('#btn-settings-open-almanac')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onOpenAlmanac?.();
    });

    content.querySelector('#btn-settings-open-saves')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onOpenSaveModal();
    });

    content.querySelector('#btn-back-home')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      btn.innerHTML = `<span class="btn-spinner"></span>同步中...`;
      const res = await saveAndSyncNow(AUTOSAVE_SLOT, '自動存檔', deps.getState());
      deps.onLog(
        'info',
        res.cloudSynced ? '☁️ 已保存進度並同步至 Google 雲端' : '💾 已保存本機進度'
      );
      deps.onClose();
      deps.showHome();
    });
  } else if (tab === 'guide') {
    content.querySelector('#btn-open-full-manual')?.addEventListener('click', () => {
      deps.sound.playClick();
      deps.onOpenManual();
    });
  } else if (tab === 'changelog') {
    content.querySelector('#btn-modal-apply-update')?.addEventListener('click', () => {
      deps.updater.applyUpdate();
    });
    content.querySelector('#btn-modal-check-update')?.addEventListener('click', async () => {
      const statusEl = content.querySelector('#upd-check-status');
      if (statusEl) statusEl.textContent = '正在檢查伺服器版本...';
      const res = await deps.updater.checkForUpdates();
      if (res.hasUpdate) {
        preserveModalScroll(content, () => renderSettingsModal(content, deps));
      } else if (statusEl) {
        statusEl.textContent = `已是最新版本 (v${res.currentVersion})`;
      }
    });
  }
}
