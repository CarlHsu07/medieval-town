import { GameState } from '../../core/types';
import {
  formatCloudAuthError,
  getCurrentCloudUser,
  signInWithGoogle,
  signOutGoogle,
} from '../../storage/CloudSync';
import { preserveModalScrollAsync } from './modalUtils';
import { escapeHtml, sanitizeImageUrl } from '../escapeHtml';
import {
  isCloudSyncConfigured,
  isSingleFileOfflineProtocol,
} from '../../storage/FirebaseConfig';
import {
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  MergedSlotMeta,
  clearAllSaves,
  deleteSlot,
  exportStateJson,
  importStateJson,
  listAllSlotMeta,
  loadFromCloudSlot,
  loadFromSlot,
  pushLocalSlotToCloud,
  saveAndSyncNow,
  syncAllPendingSlots,
} from '../../storage/SaveManager';

export interface SaveModalDeps {
  getState: () => GameState;
  setState: (s: GameState) => void;
  isOnHome: () => boolean;
  allowDelete?: boolean;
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

function formatSyncBadge(m: MergedSlotMeta): string {
  const sizeKb = m.byteSize ? ` · ${Math.max(1, Math.round(m.byteSize / 1024))}KB` : '';
  if (m.syncStatus === 'cloud_only') {
    return `<span class="sync-badge cloud">☁️ 僅雲端${sizeKb}</span>`;
  }
  if (m.cloudIsNewer) {
    return `<span class="sync-badge warn">⚠️ 雲端較新${sizeKb}</span>`;
  }
  if (m.syncStatus === 'synced') {
    return `<span class="sync-badge synced">☁️ 已同步${sizeKb}</span>`;
  }
  if (m.syncStatus === 'pending') {
    return `<span class="sync-badge pending">⏳ 待上傳${sizeKb}</span>`;
  }
  return `<span class="sync-badge local">📱 本機${sizeKb}</span>`;
}

function renderCloudBannerHtml(): string {
  if (isSingleFileOfflineProtocol()) {
    return `
      <div class="cloud-sync-box muted">
        <div><strong>📴 離線單檔版模式</strong></div>
        <div class="cloud-sync-sub">已啟用 IndexedDB + Gzip 大容量本機存檔；Google 帳號雲端同步僅支援線上版。</div>
      </div>
    `;
  }
  if (!isCloudSyncConfigured()) {
    return `
      <div class="cloud-sync-box muted">
        <div><strong>☁️ 雲端同步準備就緒（待設定 Firebase 專案）</strong></div>
        <div class="cloud-sync-sub">已啟用 IndexedDB + Gzip 大容量本機存檔；填入 Firebase 設定後即可綁定 Google 帳號跨裝置同步。</div>
      </div>
    `;
  }
  const user = getCurrentCloudUser();
  if (!user) {
    return `
      <div class="cloud-sync-box">
        <div>
          <div><strong>☁️ Google 雲端存檔同步</strong></div>
          <div class="cloud-sync-sub">綁定 Google 帳號，跨裝置同步城鎮進度並突破瀏覽器空間限制</div>
        </div>
        <button class="btn-small btn-primary" id="btn-cloud-signin">🔵 綁定 Google 帳號</button>
      </div>
    `;
  }
  const safeAvatarUrl = sanitizeImageUrl(user.photoURL);
  return `
    <div class="cloud-sync-box connected">
      <div class="cloud-user-row">
        ${safeAvatarUrl ? `<img class="cloud-avatar" src="${safeAvatarUrl}" alt="" referrerpolicy="no-referrer" />` : '<span style="font-size:20px">👤</span>'}
        <div>
          <div><strong>${escapeHtml(user.displayName)}</strong> <span class="sync-badge synced">已連線</span></div>
          <div class="cloud-sync-sub">${escapeHtml(user.email)}</div>
        </div>
      </div>
      <div class="cloud-user-actions">
        <button class="btn-small btn-primary" id="btn-cloud-sync-all">🔄 立即同步</button>
        <button class="btn-small" id="btn-cloud-signout">登出</button>
      </div>
    </div>
  `;
}

let saveModalRenderSeq = 0;

function buildSlotTitleHtml(m: MergedSlotMeta | null, defaultLabel: string): string {
  const safeLabel = escapeHtml(defaultLabel);
  const slotTitle = m
    ? `🏰 ${escapeHtml(m.townName || '橡木谷鎮')} · ${safeLabel}`
    : safeLabel;
  const badge = m ? formatSyncBadge(m) : '';
  return `${slotTitle} ${badge}`;
}

export async function renderSaveModal(content: HTMLElement, deps: SaveModalDeps): Promise<void> {
  const mySeq = ++saveModalRenderSeq;
  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>💾 城鎮存檔管理</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-scroll-body" id="save-modal-body">
      ${renderCloudBannerHtml()}
      <div class="setting-sub" style="padding:12px 4px">讀取存檔清單中...</div>
    </div>
  `;
  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  const metas = await listAllSlotMeta();
  if (mySeq !== saveModalRenderSeq || !content.isConnected) return;
  const bodyEl = content.querySelector('#save-modal-body');
  if (!bodyEl) return;

  const canSaveCurrent = !deps.isOnHome();
  const allowDelete = deps.allowDelete ?? deps.isOnHome();
  const cloudUser = getCurrentCloudUser();
  const diffLabel = (d?: string) => (d === 'easy' ? '寬裕' : d === 'hard' ? '艱困' : '標準');

  const buildSlotMetaText = (m: MergedSlotMeta | null) => {
    const sizeText = m?.mapSize ? `${m.mapSize}×${m.mapSize}` : '';
    const diffText = m?.difficulty ? diffLabel(m.difficulty) : '';
    const mapSpec = [sizeText, diffText].filter(Boolean).join('·');
    return m
      ? `${mapSpec ? `${mapSpec} ｜ ` : ''}第 ${m.day} 天 ｜ 人口 ${m.population} ｜ 💰${m.gold} ｜ ${m.savedAt}`
      : '（空欄位）';
  };

  const setBtnSpinner = (btn: HTMLButtonElement, label: string) => {
    btn.disabled = true;
    btn.classList.remove('is-success');
    btn.innerHTML = `<span class="btn-spinner"></span>${escapeHtml(label)}`;
  };

  const setBtnDone = (
    btn: HTMLButtonElement,
    ok: boolean,
    okText: string,
    failText: string,
    origHtml: string
  ) => {
    if (ok) {
      btn.classList.add('is-success');
      btn.innerHTML = `✓ ${escapeHtml(okText)}`;
    } else {
      btn.innerHTML = escapeHtml(failText);
    }
    window.setTimeout(() => {
      if (!btn.isConnected) return;
      btn.classList.remove('is-success');
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }, 1500);
  };

  const renderRow = (slotId: string, defaultLabel: string, allowOverwrite: boolean) => {
    const m = metas[slotId];
    const info = escapeHtml(buildSlotMetaText(m));
    const safeLabel = escapeHtml(defaultLabel);
    const canUploadLocal = Boolean(
      cloudUser && m && (m.syncStatus === 'local' || m.syncStatus === 'pending')
    );
    return `
      <div class="save-slot" data-slot-row="${slotId}" data-default-label="${safeLabel}">
        <div class="save-slot-info">
          <div class="save-slot-title">${buildSlotTitleHtml(m, defaultLabel)}</div>
          <div class="save-slot-sub">${info}</div>
        </div>
        <div class="save-slot-btns">
          ${allowOverwrite && canSaveCurrent ? `<button class="btn-small" data-save-slot="${slotId}" data-label="${safeLabel}">存檔</button>` : ''}
          ${canUploadLocal ? `<button class="btn-small" data-upload-slot="${slotId}" title="上傳至 Google 雲端">☁️ 上傳</button>` : ''}
          ${m ? `<button class="btn-small btn-primary" data-load-slot="${slotId}">讀檔</button>` : ''}
          ${m && allowDelete ? `<button class="btn-small btn-danger" data-del-slot="${slotId}">刪除</button>` : ''}
        </div>
      </div>
    `;
  };

  const rowsHtml = [
    renderRow(AUTOSAVE_SLOT, '自動存檔', false),
    ...MANUAL_SLOTS.map((id, idx) => renderRow(id, `手動存檔 ${idx + 1}`, true)),
  ].join('');

  const hasAnySave = [AUTOSAVE_SLOT, ...MANUAL_SLOTS].some((id) => Boolean(metas[id]));

  bodyEl.innerHTML = `
    ${renderCloudBannerHtml()}
    <div class="save-list">${rowsHtml}</div>
    <div class="save-extra">
      ${canSaveCurrent ? '<button class="btn-small" id="btn-export-json">匯出存檔碼</button>' : ''}
      <button class="btn-small" id="btn-import-json">匯入存檔碼</button>
      ${hasAnySave && allowDelete ? '<button class="btn-small btn-danger" id="btn-clear-all-saves">🗑️ 清除全部存檔</button>' : ''}
    </div>
  `;

  const refreshSlotRowsInPlace = async (slotIds: string[]) => {
    const freshMetas = await listAllSlotMeta();
    if (mySeq !== saveModalRenderSeq || !bodyEl.isConnected) return;
    Object.assign(metas, freshMetas);
    for (const slotId of slotIds) {
      const m = freshMetas[slotId] ?? null;
      const row = bodyEl.querySelector<HTMLElement>(`[data-slot-row="${slotId}"]`);
      if (!row) continue;
      const defaultLabel = row.dataset.defaultLabel || slotId;
      const titleEl = row.querySelector<HTMLElement>('.save-slot-title');
      const subEl = row.querySelector<HTMLElement>('.save-slot-sub');
      if (titleEl) {
        titleEl.innerHTML = buildSlotTitleHtml(m, defaultLabel);
      }
      if (subEl) {
        subEl.textContent = buildSlotMetaText(m);
      }
      const btnsEl = row.querySelector<HTMLElement>('.save-slot-btns');
      if (btnsEl && m) {
        if (!btnsEl.querySelector(`[data-load-slot="${slotId}"]`)) {
          const loadBtn = document.createElement('button');
          loadBtn.className = 'btn-small btn-primary';
          loadBtn.dataset.loadSlot = slotId;
          loadBtn.textContent = '讀檔';
          loadBtn.addEventListener('click', () => handleLoadClick(slotId));
          btnsEl.appendChild(loadBtn);
        }
        const uploadBtn = btnsEl.querySelector<HTMLButtonElement>(`[data-upload-slot="${slotId}"]`);
        if (uploadBtn && m.syncStatus === 'synced') {
          window.setTimeout(() => {
            if (uploadBtn.isConnected) uploadBtn.remove();
          }, 1500);
        }
      }
    }
  };

  const handleLoadClick = async (slotId: string) => {
    const meta = metas[slotId];
    const finishLoad = (loaded: GameState | null) => {
      if (loaded) {
        deps.setState(loaded);
        if (deps.isOnHome()) deps.enterGame();
        deps.onLog('info', `讀檔成功！已載入「${loaded.townName || '橡木谷鎮'}」`);
        deps.onClose();
      } else {
        deps.onLog('alert', '讀檔失敗：存檔資料異常');
      }
    };

    if (meta?.cloudIsNewer) {
      deps.openConfirmDialog({
        title: '☁️ 偵測到較新的雲端存檔',
        body: '雲端上的此欄位進度比本機更新，要下載並載入雲端存檔嗎？',
        confirmLabel: '載入雲端進度',
        onConfirm: async () => {
          finishLoad(await loadFromCloudSlot(slotId));
        },
      });
      return;
    }

    finishLoad(await loadFromSlot(slotId));
  };

  bodyEl.querySelector('#btn-cloud-signin')?.addEventListener('click', async () => {
    try {
      const user = await signInWithGoogle();
      if (user) {
        deps.onLog('info', `☁️ 已綁定 Google 帳號「${user.displayName}」，正在同步存檔清單...`);
        await preserveModalScrollAsync(content, () => renderSaveModal(content, deps));
        deps.onRefreshHomeContinue();
      }
    } catch (err: unknown) {
      const msg = formatCloudAuthError(err);
      deps.onLog('alert', `Google 登入失敗：${msg}`);
      deps.openConfirmDialog({
        title: '⚠️ Google 登入失敗',
        body: escapeHtml(msg),
        confirmLabel: '確定',
        onConfirm: () => {},
      });
    }
  });

  bodyEl.querySelector('#btn-cloud-signout')?.addEventListener('click', async () => {
    await signOutGoogle();
    deps.onLog('info', '已登出 Google 雲端存檔帳號');
    await preserveModalScrollAsync(content, () => renderSaveModal(content, deps));
    deps.onRefreshHomeContinue();
  });

  bodyEl.querySelector('#btn-cloud-sync-all')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const origHtml = btn.innerHTML;
    setBtnSpinner(btn, '同步中');
    try {
      const res = await syncAllPendingSlots();
      deps.onLog(
        'info',
        res.failed > 0
          ? `☁️ 已上傳 ${res.uploaded} 筆存檔，${res.failed} 筆待重試`
          : `☁️ 雲端同步完成（本次上傳 ${res.uploaded} 筆）`
      );
      await refreshSlotRowsInPlace([AUTOSAVE_SLOT, ...MANUAL_SLOTS]);
      setBtnDone(btn, res.failed === 0, '已同步', '部分失敗', origHtml);
      deps.onRefreshHomeContinue();
    } catch {
      setBtnDone(btn, false, '已同步', '失敗', origHtml);
    }
  });

  bodyEl.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slotId = btn.dataset.saveSlot!;
      const label = btn.dataset.label!;
      const origHtml = btn.innerHTML;
      setBtnSpinner(btn, '同步中');
      const res = await saveAndSyncNow(slotId, label, deps.getState());
      deps.onLog(
        res.ok ? 'info' : 'alert',
        res.ok
          ? res.cloudSynced
            ? `已儲存至「${label}」並同步雲端`
            : `已儲存至本機「${label}」`
          : '存檔失敗'
      );
      if (res.ok) {
        await refreshSlotRowsInPlace([AUTOSAVE_SLOT, ...MANUAL_SLOTS]);
      }
      setBtnDone(btn, res.ok, res.cloudSynced ? '已同步' : '已儲存', '失敗', origHtml);
      deps.onRefreshHomeContinue();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>('[data-upload-slot]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slotId = btn.dataset.uploadSlot!;
      const origHtml = btn.innerHTML;
      setBtnSpinner(btn, '上傳中');
      const ok = await pushLocalSlotToCloud(slotId);
      deps.onLog(ok ? 'info' : 'alert', ok ? '☁️ 已上傳至 Google 雲端' : '☁️ 上傳失敗，請檢查網路');
      if (ok) {
        await refreshSlotRowsInPlace([slotId]);
      }
      setBtnDone(btn, ok, '已上傳', '失敗', origHtml);
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((btn) => {
    btn.addEventListener('click', () => handleLoadClick(btn.dataset.loadSlot!));
  });

  bodyEl.querySelectorAll<HTMLButtonElement>('[data-del-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slotId = btn.dataset.delSlot!;
      deps.openConfirmDialog({
        title: '🗑️ 刪除存檔',
        body: '確定要永久刪除此存檔欄位（含雲端備份）嗎？此動作無法復原。',
        confirmLabel: '確認刪除',
        danger: true,
        onConfirm: async () => {
          await deleteSlot(slotId);
          await preserveModalScrollAsync(content, () => renderSaveModal(content, deps));
          deps.onRefreshHomeContinue();
        },
      });
    });
  });

  bodyEl.querySelector('#btn-clear-all-saves')?.addEventListener('click', () => {
    deps.openConfirmDialog({
      title: '🗑️ 清除全部存檔',
      body: '確定要清空所有自動與手動存檔（含雲端備份）嗎？此動作無法復原。',
      confirmLabel: '全部清除',
      danger: true,
      onConfirm: async () => {
        await clearAllSaves();
        await preserveModalScrollAsync(content, () => renderSaveModal(content, deps));
        deps.onRefreshHomeContinue();
      },
    });
  });

  bodyEl.querySelector('#btn-export-json')?.addEventListener('click', () => {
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

  bodyEl.querySelector('#btn-import-json')?.addEventListener('click', () => {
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
