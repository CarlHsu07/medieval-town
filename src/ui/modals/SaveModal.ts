import { GameState } from '../../core/types';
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
} from '../../storage/SaveManager';

export interface SaveModalDeps {
  getState: () => GameState;
  setState: (s: GameState) => void;
  isOnHome: () => boolean;
  enterGame: () => void;
  onClose: () => void;
  onRefreshHomeContinue: () => void;
  onLog: (cat: 'info' | 'alert', msg: string) => void;
  openConfirmDialog: (opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }) => void;
  openInputDialog: (opts: {
    title: string;
    body: string;
    initialValue?: string;
    confirmLabel: string;
    onConfirm: (val: string) => void;
  }) => void;
}

export function renderSaveModal(content: HTMLElement, deps: SaveModalDeps): void {
  const metas = listAllSlotMeta();
  const canSaveCurrent = !deps.isOnHome();

  const renderRow = (slotId: string, defaultLabel: string, allowOverwrite: boolean) => {
    const m = metas[slotId];
    const rawExists = hasRawSlot(slotId);
    const info = m
      ? `第 ${m.day} 天 ｜ 人口 ${m.population} ｜ 💰${m.gold} ｜ ${m.savedAt}`
      : rawExists
        ? '⚠️ 舊版或損毀存檔（建議刪除）'
        : '（空欄位）';
    const slotTitle = m ? `🏰 ${m.townName || '橡木谷鎮'} · ${defaultLabel}` : defaultLabel;
    return `
      <div class="save-slot">
        <div class="save-slot-info">
          <div class="save-slot-title">${slotTitle}</div>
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
    <div class="modal-scroll-body">
      <div class="save-list">${rowsHtml}</div>
      <div class="save-extra">
        ${canSaveCurrent ? '<button class="btn-small" id="btn-export-json">匯出存檔碼</button>' : ''}
        <button class="btn-small" id="btn-import-json">匯入存檔碼</button>
        ${hasAnySave ? '<button class="btn-small btn-danger" id="btn-clear-all-saves">🗑️ 清除全部存檔</button>' : ''}
      </div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ok = saveToSlot(btn.dataset.saveSlot!, btn.dataset.label!, deps.getState());
      deps.onLog(ok ? 'info' : 'alert', ok ? `已儲存至「${btn.dataset.label}」` : '存檔失敗');
      renderSaveModal(content, deps);
      deps.onRefreshHomeContinue();
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const loaded = loadFromSlot(btn.dataset.loadSlot!);
      if (loaded) {
        deps.setState(loaded);
        if (deps.isOnHome()) deps.enterGame();
        deps.onLog('info', '讀檔成功！城鎮已恢復運作');
        deps.onClose();
      } else {
        deps.onLog('alert', '讀檔失敗：可能為舊版不相容存檔，請點擊「刪除」移除');
      }
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-del-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slotId = btn.dataset.delSlot!;
      deps.openConfirmDialog({
        title: '🗑️ 刪除存檔',
        body: '確定要永久刪除此存檔欄位嗎？此動作無法復原。',
        confirmLabel: '確認刪除',
        danger: true,
        onConfirm: () => {
          deleteSlot(slotId);
          renderSaveModal(content, deps);
          deps.onRefreshHomeContinue();
        },
      });
    });
  });

  content.querySelector('#btn-clear-all-saves')?.addEventListener('click', () => {
    deps.openConfirmDialog({
      title: '🗑️ 清除全部存檔',
      body: '確定要清空所有自動與手動存檔嗎？舊版或損毀的存檔都會一併移除。',
      confirmLabel: '全部清除',
      danger: true,
      onConfirm: () => {
        clearAllSaves();
        renderSaveModal(content, deps);
        deps.onRefreshHomeContinue();
      },
    });
  });

  content.querySelector('#btn-export-json')?.addEventListener('click', () => {
    const code = exportStateJson(deps.getState());
    navigator.clipboard?.writeText(code).then(
      () => {
        deps.onLog('info', '已複製存檔碼至剪貼簿');
      },
      () => {
        deps.openInputDialog({
          title: '📤 匯出存檔碼',
          body: '請全選並複製下方存檔碼：',
          initialValue: code,
          confirmLabel: '完成',
          onConfirm: () => {},
        });
      }
    );
  });

  content.querySelector('#btn-import-json')?.addEventListener('click', () => {
    deps.openInputDialog({
      title: '📥 匯入存檔碼',
      body: '請貼上之前匯出的 JSON 存檔碼：',
      confirmLabel: '載入存檔',
      onConfirm: (code) => {
        if (!code.trim()) return;
        const loaded = importStateJson(code.trim());
        if (loaded) {
          deps.setState(loaded);
          if (deps.isOnHome()) deps.enterGame();
          deps.onLog('info', '匯入存檔成功！');
          deps.onClose();
        } else {
          deps.onLog('alert', '無效的存檔碼格式');
        }
      },
    });
  });
}
