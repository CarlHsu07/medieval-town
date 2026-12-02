import { GameState } from '../../core/types';
import { UpdateManager } from '../../core/UpdateManager';
import { APP_RELEASE_HIGHLIGHTS, APP_VERSION } from '../../core/version';
import { SoundSynth } from '../../audio/SoundSynth';
import { AUTOSAVE_SLOT, saveToSlot } from '../../storage/SaveManager';

export interface SettingsModalDeps {
  getState: () => GameState;
  sound: SoundSynth;
  updater: UpdateManager;
  getTab: () => 'general' | 'guide' | 'changelog';
  setTab: (tab: 'general' | 'guide' | 'changelog') => void;
  isPowerSaver: () => boolean;
  setPowerSaver: (enabled: boolean) => void;
  isVolumeLocked: () => boolean;
  setVolumeLocked: (locked: boolean) => void;
  isOnHome: () => boolean;
  showHome: () => void;
  onClose: () => void;
  onLog: (cat: 'info' | 'alert', msg: string) => void;
}

export function renderSettingsModal(
  content: HTMLElement,
  deps: SettingsModalDeps
): void {
  const tab = deps.getTab();
  const audio = deps.sound.getSettings();
  const powerSaver = deps.isPowerSaver();
  const upd = deps.updater.getLatestInfo();
  const volLocked = deps.isVolumeLocked();

  let bodyHtml = '';

  if (tab === 'general') {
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
  } else if (tab === 'guide') {
    bodyHtml = `
      <div class="guide-box">
        <div class="guide-card">
          <strong>⛏️ 礦脈分類、冶煉與用火燃料（v2.0）</strong><br/>
          地圖分布石材、河岸陶土、鐵礦、金礦四類礦脈（鐵/金礦場可切換兼採石材）。冶煉爐將原礦煉成鐵錠／金塊，再於鍛造坊、金匠坊、軍械坊或家具坊深加工；用火建築須消耗原木或木炭！
        </div>
        <div class="guide-card">
          <strong>🐎 馬車驛站與王國年鑑</strong><br/>
          興建「🐎 馬車驛站」後，商隊每 2 天依季節更新高價收購與特惠貨品，支援手動買賣及自動上下限委託；點擊頂部「🏆」可查看王國稱號、成就與大事記。
        </div>
        <div class="guide-card">
          <strong>🏡 在家人口、疲勞工寮、休假與藥劑醫館</strong><br/>
          民宅居民包含勞動人口與居家家眷；重勞動工種疲勞更快，可於遠區蓋「⛺ 工寮」就近休息。勞工定期休假；飢餓或受寒生病時，須建「🩺 藥劑醫館」耗藥草治療，民眾也可到「🌿 草藥鋪」買藥草養生！
        </div>
        <div class="guide-card">
          <strong>📦 雙排物資視窗與熱點輪巡</strong><br/>
          物資視窗標題固定不滾動，每項物資下方可切換「🤖 自動 / ✋ 手動記憶」並用 ±1/±10/±100 微調；訊息列右側「⚠️」可一鍵定位失火、受損或卡料建築。
        </div>
        <div class="guide-card">
          <strong>🏗️ 藍圖備料、建築老化與修繕工坊</strong><br/>
          擺放藍圖只預扣金幣，由自由搬運工運齊建材後才動工；修繕工坊巡檢保養與大修會消耗木板、石材與金幣。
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
          <strong>v2.0 商業王國、礦冶軍工、農畜醫療生態與物資介面革新</strong><br/>
          ${APP_RELEASE_HIGHLIGHTS.map((line) => `• ${line}`).join('<br/>')}
        </div>
        <div class="guide-card">
          <strong>v1.9 藍圖備料、建築老化與修繕工坊、人力總覽與道路瞄準</strong><br/>
          • 藍圖先扣金幣再運料動工、建築老化與修繕工坊、錯峰休息、等角小地圖與道路瞄準手把。
        </div>
        <div class="guide-card">
          <strong>v1.8 四季流轉、消防望樓、小地圖與底層優化</strong><br/>
          • 四季與冬雪、自帶蓄水池消防望樓、火災受損停工、物資分類與 Binary Heap 尋路優化。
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
      <button class="tab-btn ${tab === 'general' ? 'active' : ''}" data-stab="general">設定</button>
      <button class="tab-btn ${tab === 'guide' ? 'active' : ''}" data-stab="guide">❓ 說明書</button>
      <button class="tab-btn ${tab === 'changelog' ? 'active' : ''}" data-stab="changelog">📜 更新</button>
    </div>
    <div class="modal-scroll-body">
      ${bodyHtml}
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.setTab(btn.dataset.stab as 'general' | 'guide' | 'changelog');
      renderSettingsModal(content, deps);
    });
  });

  if (tab === 'general') {
    content.querySelector('#toggle-power-saver')?.addEventListener('click', () => {
      const next = !deps.isPowerSaver();
      deps.setPowerSaver(next);
      deps.onLog('info', next ? '已開啟省電模式（1× 畫質 / 30fps）' : '已關閉省電模式（高畫質流暢模式）');
      renderSettingsModal(content, deps);
    });

    content.querySelector('#toggle-sound')?.addEventListener('click', () => {
      deps.sound.setEnabled(!audio.enabled);
      renderSettingsModal(content, deps);
    });

    content.querySelector('#toggle-vol-lock')?.addEventListener('click', () => {
      deps.setVolumeLocked(!deps.isVolumeLocked());
      renderSettingsModal(content, deps);
    });

    const slider = content.querySelector<HTMLInputElement>('#audio-volume-slider');
    slider?.addEventListener('input', () => {
      deps.sound.setVolume(Number(slider.value) / 100);
      renderSettingsModal(content, deps);
    });

    content.querySelector('#btn-back-home')?.addEventListener('click', () => {
      saveToSlot(AUTOSAVE_SLOT, '自動存檔', deps.getState());
      deps.onClose();
      deps.showHome();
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
        renderSettingsModal(content, deps);
      } else if (statusEl) {
        statusEl.textContent = `已是最新版本 (v${res.currentVersion})`;
      }
    });
  }
}
