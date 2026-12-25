import { GameState, ResourceType } from '../core/types';
import { RESOURCES } from '../simulation/ResourceDef';
import { escapeHtml } from './escapeHtml';

export interface DialogManagerDeps {
  el: <T extends HTMLElement = HTMLElement>(id: string) => T;
  getState: () => GameState;
  isPowerSaver: () => boolean;
  onDiscardResource: (res: ResourceType, amount: number) => void;
  onAfterDiscard?: () => void;
}

/**
 * Manages animated modal/dialog backdrop transitions and reusable confirmation,
 * text input, resource info, and discard stepper dialogs.
 */
export class DialogManager {
  private modalCloseTimer: number | null = null;
  private dialogCloseTimer: number | null = null;

  constructor(private deps: DialogManagerDeps) {}

  openAnimatedOverlay(backdrop: HTMLElement, kind: 'modal' | 'dialog'): void {
    const timer = kind === 'modal' ? this.modalCloseTimer : this.dialogCloseTimer;
    if (timer !== null) {
      window.clearTimeout(timer);
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }

    const alreadyVisible =
      !backdrop.classList.contains('hidden') &&
      backdrop.classList.contains('is-open') &&
      !backdrop.classList.contains('is-closing');

    if (alreadyVisible) {
      // Switching modal content while already open: keep backdrop steady without flashing
      if (kind === 'modal' && !this.deps.isPowerSaver()) {
        const content = backdrop.querySelector('#modal-content') as HTMLElement | null;
        if (content) {
          content.classList.remove('modal-swap-anim');
          void content.offsetWidth;
          content.classList.add('modal-swap-anim');
        }
      }
      return;
    }

    backdrop.classList.remove('hidden', 'is-closing');
    if (this.deps.isPowerSaver()) {
      backdrop.classList.add('is-instant', 'is-open');
      return;
    }

    backdrop.classList.remove('is-instant', 'is-open');
    // Commit base opacity:0 frame before transitioning to .is-open (zero flash)
    void backdrop.offsetWidth;
    backdrop.classList.add('is-open');
  }

  closeAnimatedOverlay(backdrop: HTMLElement, kind: 'modal' | 'dialog'): void {
    const prevTimer = kind === 'modal' ? this.modalCloseTimer : this.dialogCloseTimer;
    if (prevTimer !== null) {
      window.clearTimeout(prevTimer);
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }
    if (this.deps.isPowerSaver() || backdrop.classList.contains('hidden')) {
      backdrop.classList.remove('is-open', 'is-closing', 'is-instant');
      backdrop.classList.add('hidden');
      return;
    }
    backdrop.classList.remove('is-open', 'is-instant');
    backdrop.classList.add('is-closing');
    const t = window.setTimeout(() => {
      backdrop.classList.remove('is-closing');
      backdrop.classList.add('hidden');
      if (kind === 'modal') this.modalCloseTimer = null;
      else this.dialogCloseTimer = null;
    }, 150);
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
    const backdrop = this.deps.el('dialog-backdrop');
    const box = this.deps.el('dialog-box');
    box.innerHTML = `
      <h4 class="dialog-title">${opts.title}</h4>
      <div class="dialog-body">${opts.body}</div>
      <div class="dialog-actions">
        <button id="dlg-cancel" class="btn-small">取消</button>
        <button id="dlg-ok" class="btn-small ${opts.danger ? 'btn-danger' : 'btn-primary'}">${escapeHtml(opts.confirmLabel)}</button>
      </div>
    `;
    this.openAnimatedOverlay(backdrop, 'dialog');
    this.deps.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
    this.deps.el('dlg-ok').addEventListener('click', () => {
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
    const backdrop = this.deps.el('dialog-backdrop');
    const box = this.deps.el('dialog-box');
    box.innerHTML = `
      <h4 class="dialog-title">${opts.title}</h4>
      <div class="dialog-body">${opts.body}</div>
      <input id="dlg-input" class="dialog-input" type="text" />
      <div class="dialog-actions">
        <button id="dlg-cancel" class="btn-small">關閉</button>
        <button id="dlg-ok" class="btn-small btn-primary">${escapeHtml(opts.confirmLabel)}</button>
      </div>
    `;
    const input = this.deps.el<HTMLInputElement>('dlg-input');
    input.value = opts.initialValue ?? '';
    this.openAnimatedOverlay(backdrop, 'dialog');
    this.deps.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
    this.deps.el('dlg-ok').addEventListener('click', () => {
      const val = input.value;
      this.closeDialog();
      opts.onConfirm(val);
    });
  }

  closeDialog(): void {
    this.closeAnimatedOverlay(this.deps.el('dialog-backdrop'), 'dialog');
  }

  openResourceInfoDialog(res: ResourceType): void {
    const meta = RESOURCES[res];
    const backdrop = this.deps.el('dialog-backdrop');
    const box = this.deps.el('dialog-box');
    box.innerHTML = `
      <h4 class="dialog-title">${meta.htmlIcon} ${escapeHtml(meta.name)} — 用途說明</h4>
      <div class="dialog-body">
        ${escapeHtml(meta.desc)}
        ${meta.perishable ? '<br/><br/>⏳ <strong>生鮮屬性</strong>：超過安全庫存每日會損耗部分存貨（倉庫有🏺陶器／穀倉／地窖可降低損耗）。' : ''}
        ${meta.nonWarehouse ? '<br/><br/>💧 <strong>現場供水</strong>：不佔倉庫空間，直接儲存在水井或消防望樓蓄水池中按需取用。' : ''}
      </div>
      <div class="dialog-actions">
        <button id="dlg-info-ok" class="btn-small btn-primary">了解</button>
      </div>
    `;
    this.openAnimatedOverlay(backdrop, 'dialog');
    this.deps.el('dlg-info-ok').addEventListener('click', () => this.closeDialog());
  }

  openDiscardDialog(res: ResourceType): void {
    const meta = RESOURCES[res];
    const maxQty = this.deps.getState().resources[res] ?? 0;
    if (maxQty <= 0) return;

    let dropQty = 1;
    const backdrop = this.deps.el('dialog-backdrop');
    const box = this.deps.el('dialog-box');

    const renderDlg = () => {
      box.innerHTML = `
        <h4 class="dialog-title">🗑️ 丟棄「${escapeHtml(meta.name)}」</h4>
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
      this.deps.el('dlg-drop-m10').addEventListener('click', () => {
        dropQty = Math.max(1, dropQty - 10);
        renderDlg();
      });
      this.deps.el('dlg-drop-m1').addEventListener('click', () => {
        dropQty = Math.max(1, dropQty - 1);
        renderDlg();
      });
      this.deps.el('dlg-drop-p1').addEventListener('click', () => {
        dropQty = Math.min(maxQty, dropQty + 1);
        renderDlg();
      });
      this.deps.el('dlg-drop-p10').addEventListener('click', () => {
        dropQty = Math.min(maxQty, dropQty + 10);
        renderDlg();
      });
      this.deps.el('dlg-cancel').addEventListener('click', () => this.closeDialog());
      this.deps.el('dlg-ok').addEventListener('click', () => {
        this.closeDialog();
        this.deps.onDiscardResource(res, dropQty);
        this.deps.onAfterDiscard?.();
      });
    };

    renderDlg();
    this.openAnimatedOverlay(backdrop, 'dialog');
  }
}
