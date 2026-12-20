import { CharterId, DecreeId, GameState } from '../../core/types';
import {
  CHARTERS,
  CHARTER_LIST,
  DECREES,
  DECREE_COOLDOWN_DAYS,
  DECREE_LIST,
  checkCharterUnlockStatus,
  getActiveDecreeId,
  getDecreeCooldownDays,
  isReliefEdictFunded,
} from '../../simulation/CharterSystem';
import { preserveModalScroll } from './modalUtils';

export interface ChartersModalDeps {
  getState: () => GameState;
  onUnlockCharter: (id: CharterId) => boolean;
  onSetDecree: (id: DecreeId | null) => boolean;
  onClose: () => void;
  onPlayClick: () => void;
}

export function renderChartersModal(
  content: HTMLElement,
  deps: ChartersModalDeps
): void {
  const state = deps.getState();
  const goldCur = Math.floor(state.resources.gold);
  const goldBarCur = state.resources.gold_bar ?? 0;
  const unlockedIds = state.charters?.unlockedIds ?? [];
  const activeDecreeId = getActiveDecreeId(state);
  const cooldownDays = getDecreeCooldownDays(state);
  const reliefFunded = isReliefEdictFunded(state);

  const activeDecreeLabel = activeDecreeId
    ? `${DECREES[activeDecreeId].icon} ${DECREES[activeDecreeId].name}${activeDecreeId === 'relief_edict' && !reliefFunded ? '（缺金停效）' : ''}`
    : '無（常規治理）';

  const decreeCardsHtml = DECREE_LIST.map((id) => {
    const d = DECREES[id];
    const isActive = activeDecreeId === id;
    const lockedByCd = !isActive && cooldownDays > 0;
    const statusBadge = isActive
      ? id === 'relief_edict' && !reliefFunded
        ? `<span class="perish-badge" style="background:rgba(217,119,6,0.28);border-color:#fbbf24;color:#fde68a">⚠️ 國庫不足暫停</span>`
        : `<span class="perish-badge" style="background:rgba(22,101,52,0.45);border-color:#86efac;color:#bbf7d0">✅ 施行中</span>`
      : cooldownDays > 0
        ? `<span class="perish-badge" style="background:rgba(71,85,105,0.45);border-color:#94a3b8;color:#cbd5e1">冷卻 ${cooldownDays} 天</span>`
        : '';

    const btnLabel = isActive
      ? cooldownDays > 0
        ? `冷卻中 (${cooldownDays}天)`
        : '撤銷政令'
      : cooldownDays > 0
        ? `冷卻中 (${cooldownDays}天)`
        : '頒行此政令';

    return `
      <div class="almanac-card ${isActive ? 'done' : ''}" style="display:flex;flex-direction:column;gap:5px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <strong>${d.icon} ${d.name}</strong>
          ${statusBadge}
        </div>
        <div style="font-size:11px;color:#86efac">${d.buffText}</div>
        <div style="font-size:11px;color:#fca5a5">權衡：${d.tradeoffText}</div>
        <div style="font-size:10.5px;color:var(--parchment-dim);line-height:1.4">${d.desc}</div>
        <div style="margin-top:auto;padding-top:4px">
          <button
            class="btn-small ${isActive ? '' : 'btn-primary'}"
            data-decree-id="${id}"
            data-decree-action="${isActive ? 'clear' : 'set'}"
            ${lockedByCd || (isActive && cooldownDays > 0) ? 'disabled style="opacity:0.55"' : ''}
            style="width:100%"
          >
            ${btnLabel}
          </button>
        </div>
      </div>
    `;
  }).join('');

  const charterCardsHtml = CHARTER_LIST.map((id) => {
    const c = CHARTERS[id];
    const st = checkCharterUnlockStatus(state, id);
    const reqHtml = st.unlocked
      ? `<div style="font-size:10.5px;color:#86efac">✅ 已永久納入王國法典</div>`
      : st.missingReasons.length === 0
        ? `<div style="font-size:10.5px;color:#fde68a">✨ 條件已達標，可立即頒布</div>`
        : `<div style="font-size:10.5px;color:#fca5a5;line-height:1.4">${st.missingReasons.map((r) => `• ${r}`).join('<br/>')}</div>`;

    return `
      <div class="almanac-card ${st.unlocked ? 'done' : ''}" style="display:flex;flex-direction:column;gap:5px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <strong>${c.icon} ${c.name}</strong>
          <span style="font-size:11px;color:${st.unlocked ? '#86efac' : '#fde68a'}">
            ${st.unlocked ? '✅ 已頒布' : `${c.goldCost}💰 · ${c.goldBarCost}🟨`}
          </span>
        </div>
        <div style="font-size:11px;color:#93c5fd;font-weight:600">${c.shortEffect}</div>
        <div style="font-size:10.5px;color:var(--parchment-dim);line-height:1.4">${c.desc}</div>
        ${reqHtml}
        ${
          st.unlocked
            ? ''
            : `<div style="margin-top:auto;padding-top:4px">
                 <button
                   class="btn-small btn-primary"
                   data-charter-unlock="${id}"
                   ${st.canUnlock ? '' : 'disabled style="opacity:0.55"'}
                   style="width:100%"
                 >
                   ${st.canUnlock ? `👑 頒布典章（-${c.goldCost}💰 -${c.goldBarCost}🟨）` : '尚未達成頒布條件'}
                 </button>
               </div>`
        }
      </div>
    `;
  }).join('');

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>👑 領主典章與城鎮政令</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div class="wf-summary">
        <div class="wf-stat-card"><strong>${goldCur}</strong><span>國庫金幣 💰</span></div>
        <div class="wf-stat-card"><strong>${goldBarCur}</strong><span>重鑄金條 🟨</span></div>
        <div class="wf-stat-card"><strong>${unlockedIds.length}/${CHARTER_LIST.length}</strong><span>已頒布典章</span></div>
        <div class="wf-stat-card"><strong>${cooldownDays > 0 ? `${cooldownDays}天` : '可調'}</strong><span>政令冷卻</span></div>
      </div>
      <div style="font-size:11px;color:var(--parchment-dim);margin-top:4px">
        現行法旨：<strong>${activeDecreeLabel}</strong> · 政令同時僅可啟用 1 項（調整後冷卻 ${DECREE_COOLDOWN_DAYS} 天）。
      </div>
    </div>
    <div class="modal-scroll-body">
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0 6px">📜 城鎮政令（可切換 · 具正負權衡）</div>
      <div class="res-grid-list" style="margin-bottom:12px">${decreeCardsHtml}</div>
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0 6px">👑 領主典章（永久解鎖 · 金條消耗出口）</div>
      <div class="res-grid-list">${charterCardsHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelectorAll<HTMLButtonElement>('[data-decree-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.decreeId as DecreeId;
      const action = btn.dataset.decreeAction;
      deps.onPlayClick();
      deps.onSetDecree(action === 'clear' ? null : id);
      preserveModalScroll(content, () => renderChartersModal(content, deps));
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-charter-unlock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.charterUnlock as CharterId;
      deps.onPlayClick();
      deps.onUnlockCharter(id);
      preserveModalScroll(content, () => renderChartersModal(content, deps));
    });
  });
}
