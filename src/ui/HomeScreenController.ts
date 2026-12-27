import {
  DifficultyPreset,
  GameState,
  MapSizePreset,
  NewGameOptions,
  TerrainPreset,
} from '../core/types';
import { LogCategory } from '../core/MessageLog';
import { UpdateCheckResult, UpdateManager } from '../core/UpdateManager';
import { SoundSynth } from '../audio/SoundSynth';
import { generateRandomTownName } from '../simulation/GameState';
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  listAllSlotMeta,
  loadFromCloudSlot,
  loadFromSlot,
  pickPreferredContinueMeta,
} from '../storage/SaveManager';
import {
  formatCloudAuthError,
  getCurrentCloudUser,
  signInWithGoogle,
  signOutGoogle,
} from '../storage/CloudSync';
import { isCloudSyncAvailable } from '../storage/FirebaseConfig';
import { escapeHtml } from './escapeHtml';
import { SVG_UI_CLOUD } from '../data/uiIcons';

export interface HomeScreenDeps {
  el: <T extends HTMLElement = HTMLElement>(id: string) => T;
  sound: SoundSynth;
  updater: UpdateManager;
  setState: (next: GameState) => void;
  startNewGame: (options: NewGameOptions) => void;
  enterGame: () => void;
  pushLog: (cat: LogCategory, msg: string) => void;
  openConfirmDialog: (opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }) => void;
  openSaveModal: () => void;
  openSettingsGeneral: () => void;
  openSettingsChangelog: () => void;
  openManualIntro: () => void;
}

/**
 * Manages the title/home screen setup controls, Google cloud sync banner,
 * and race-guarded "Continue latest town" button.
 */
export class HomeScreenController {
  private selectedMapSize: MapSizePreset = 96;
  private selectedTerrain: TerrainPreset = 'valley';
  private selectedDifficulty: DifficultyPreset = 'normal';
  private selectedPeaceMode = false;
  private continueReqSeq = 0;

  constructor(private deps: HomeScreenDeps) {}

  bind(): void {
    const nameInput = document.getElementById('setup-town-name') as HTMLInputElement | null;
    if (nameInput && !nameInput.value.trim()) {
      nameInput.value = generateRandomTownName();
    }
    document.getElementById('btn-random-town-name')?.addEventListener('click', () => {
      this.deps.sound.playClick();
      if (!nameInput) return;
      const cur = nameInput.value.trim();
      let next = generateRandomTownName();
      for (let i = 0; i < 6 && next === cur; i++) {
        next = generateRandomTownName();
      }
      nameInput.value = next;
    });

    this.deps.el('setup-size-group').querySelectorAll<HTMLButtonElement>('.setup-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.deps.sound.playClick();
        this.selectedMapSize = Number(btn.dataset.size) as MapSizePreset;
        this.deps.el('setup-size-group')
          .querySelectorAll('.setup-opt')
          .forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    this.deps.el('setup-difficulty-group')
      ?.querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.selectedDifficulty = btn.dataset.diff as DifficultyPreset;
          this.deps.el('setup-difficulty-group')
            .querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    this.deps.el('setup-terrain-group')
      .querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.selectedTerrain = btn.dataset.terrain as TerrainPreset;
          this.deps.el('setup-terrain-group')
            .querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    document.getElementById('setup-enemy-group')
      ?.querySelectorAll<HTMLButtonElement>('.setup-opt')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.deps.sound.playClick();
          this.selectedPeaceMode = btn.dataset.peace === 'true';
          document.getElementById('setup-enemy-group')
            ?.querySelectorAll('.setup-opt')
            .forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

    this.deps.el('btn-home-continue').addEventListener('click', async () => {
      this.deps.sound.playClick();
      const metas = await listAllSlotMeta();
      const latest = pickPreferredContinueMeta(metas);
      const enterLoaded = (loaded: GameState | null) => {
        if (loaded) {
          this.deps.setState(loaded);
          this.deps.enterGame();
          this.deps.pushLog('info', `歡迎回到「${loaded.townName || '橡木谷鎮'}」！已載入第 ${loaded.day} 天的進度`);
        } else {
          this.deps.openConfirmDialog({
            title: '⚠️ 存檔讀取失敗',
            body: '偵測到舊版或異常存檔資料，建議開啟存檔管理刪除舊紀錄並建立新王國。',
            confirmLabel: '開啟存檔管理',
            onConfirm: () => this.deps.openSaveModal(),
          });
        }
      };

      if (latest?.cloudIsNewer) {
        const cloudDayLabel = latest.cloudDay ?? latest.day;
        this.deps.openConfirmDialog({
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

    this.deps.el('btn-home-new').addEventListener('click', () => {
      this.deps.sound.playClick();
      const townName = nameInput?.value.trim() || generateRandomTownName();
      if (nameInput) nameInput.value = townName;
      this.deps.startNewGame({
        mapSize: this.selectedMapSize,
        terrain: this.selectedTerrain,
        difficulty: this.selectedDifficulty,
        peaceMode: this.selectedPeaceMode,
        seed: Date.now() & 0x7fffffff,
        townName,
      });
      this.deps.enterGame();
      this.deps.pushLog(
        'info',
        `新王國「${townName}」已建立（${this.selectedPeaceMode ? '🕊️ 和平模式' : '⚔️ 敵襲模式'}）！點選下方建築開始規劃小鎮`
      );
    });

    this.deps.el('btn-home-load').addEventListener('click', () => {
      this.deps.sound.playClick();
      this.deps.openSaveModal();
    });

    this.deps.el('btn-home-settings').addEventListener('click', () => {
      this.deps.sound.playClick();
      this.deps.openSettingsGeneral();
    });

    this.deps.el('btn-home-updates').addEventListener('click', () => {
      this.deps.sound.playClick();
      this.deps.openSettingsChangelog();
    });

    this.deps.el('btn-home-guide').addEventListener('click', () => {
      this.deps.sound.playClick();
      this.deps.openManualIntro();
    });

    this.deps.el('btn-home-apply-update').addEventListener('click', () => {
      this.deps.updater.applyUpdate();
    });
  }

  refreshCloudBar(): void {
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
        <span style="display:inline-flex;align-items:center;gap:4px">${SVG_UI_CLOUD} 尚未綁定 Google 雲端存檔</span>
        <button id="btn-home-cloud-signin" class="btn-small btn-primary">Google 登入同步</button>
      `;
      bar.querySelector('#btn-home-cloud-signin')?.addEventListener('click', async () => {
        this.deps.sound.playClick();
        try {
          await signInWithGoogle();
        } catch (err: unknown) {
          const msg = formatCloudAuthError(err);
          this.deps.openConfirmDialog({
            title: 'Google 登入失敗',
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
      <span style="display:inline-flex;align-items:center;gap:4px">${SVG_UI_CLOUD} 已登入 <strong>${escapeHtml(user.displayName)}</strong>（自動同步）</span>
      <button id="btn-home-cloud-signout" class="btn-small">登出</button>
    `;
    bar.querySelector('#btn-home-cloud-signout')?.addEventListener('click', async () => {
      this.deps.sound.playClick();
      await signOutGoogle();
    });
  }

  async refreshContinueButton(): Promise<void> {
    const reqSeq = ++this.continueReqSeq;
    const metas = await listAllSlotMeta();
    if (reqSeq !== this.continueReqSeq) return;
    const latest = pickPreferredContinueMeta(metas);
    const btn = this.deps.el('btn-home-continue');
    if (!btn) return;
    if (latest) {
      const useCloud = Boolean(latest.cloudIsNewer || latest.syncStatus === 'cloud_only');
      const townLabel = (useCloud ? latest.cloudTownName : latest.townName) || latest.townName || '橡木谷鎮';
      const showDay = useCloud && latest.cloudDay !== undefined ? latest.cloudDay : latest.day;
      const showPop = useCloud && latest.cloudPopulation !== undefined ? latest.cloudPopulation : latest.population;
      const cloudTag = useCloud ? ' · 雲端最新' : '';
      btn.textContent = `▶ 繼續「${townLabel}」（第 ${showDay} 天 · 人口 ${showPop}${cloudTag}）`;
      btn.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
    }
  }

  applyUpdateUI(info: UpdateCheckResult): void {
    const homeBanner = this.deps.el('home-update-banner');
    const homeText = this.deps.el('home-update-text');
    const hudBtn = this.deps.el('btn-hud-update');

    if (info.hasUpdate) {
      homeBanner.classList.remove('hidden');
      homeText.textContent =
        info.latestVersion !== info.currentVersion
          ? `發現新版本 v${info.latestVersion}！`
          : '新版本已下載完成！';
      hudBtn.classList.remove('hidden');
    } else {
      homeBanner.classList.add('hidden');
      hudBtn.classList.add('hidden');
    }
  }
}
