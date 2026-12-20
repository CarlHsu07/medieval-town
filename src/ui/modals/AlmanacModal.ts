import { GameState } from '../../core/types';
import {
  TOWN_ACHIEVEMENTS,
  TOWN_MILESTONES,
  getCurrentTownTitle,
} from '../../simulation/AlmanacSystem';
import { escapeHtml } from '../escapeHtml';

export function renderAlmanacModal(
  content: HTMLElement,
  state: GameState,
  onClose: () => void
): void {
  const alm = state.almanac;
  const title = getCurrentTownTitle(state);
  const unlockedM = alm?.unlockedMilestones ?? ['hamlet'];
  const unlockedA = alm?.unlockedAchievements ?? [];

  const eventBanner = alm?.activeEvent
    ? `<div class="update-banner" style="background:rgba(66,44,24,0.85);border-color:var(--gold);margin-bottom:8px">
         <div><strong>${escapeHtml(alm.activeEvent.title)}</strong>（剩 ${alm.activeEvent.daysLeft} 天）<br/><small>${escapeHtml(alm.activeEvent.desc)}</small></div>
       </div>`
    : '';

  const milestonesHtml = TOWN_MILESTONES.map((m) => {
    const done = unlockedM.includes(m.id);
    return `
      <div class="almanac-card ${done ? 'done' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${m.title}</strong>
          <span style="font-size:11px;color:${done ? '#86efac' : 'var(--parchment-dim)'}">${done ? '✅ 已晉升' : `獎勵 💰${m.rewardGold}`}</span>
        </div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">${m.desc}</div>
      </div>
    `;
  }).join('');

  const achHtml = TOWN_ACHIEVEMENTS.map((a) => {
    const done = unlockedA.includes(a.id);
    return `
      <div class="almanac-card ${done ? 'done' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${a.icon} ${a.title}</strong>
          <span style="font-size:11px;color:${done ? '#86efac' : 'var(--parchment-dim)'}">${done ? '🏅 已達成' : '未解鎖'}</span>
        </div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">${a.desc}</div>
      </div>
    `;
  }).join('');

  const chronicleHtml =
    (alm?.eventsLog ?? [])
      .map(
        (e) => `
          <div class="log-item">
            <span class="log-day">第${e.year}年 第${e.day}天</span>
            <span>${escapeHtml(e.text)}</span>
          </div>
        `
      )
      .join('') || '<div class="setting-sub">尚無大事記紀錄。</div>';

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>🏆 ${escapeHtml(state.townName || '橡木谷鎮')} · ${title.title}</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      ${eventBanner}
      <div class="wf-summary">
        <div class="wf-stat-card"><strong>${alm?.peakPop ?? state.townies.length}</strong><span>最高人口</span></div>
        <div class="wf-stat-card"><strong>${state.economy.totalTaxCollected ?? 0}</strong><span>累計稅收</span></div>
        <div class="wf-stat-card"><strong>${state.economy.totalTradeGold ?? 0}</strong><span>累計貿易</span></div>
        <div class="wf-stat-card"><strong>${alm?.firesExtinguished ?? 0}</strong><span>撲滅火災</span></div>
        <div class="wf-stat-card"><strong>${alm?.repairsCompleted ?? 0}</strong><span>完成修繕</span></div>
        <div class="wf-stat-card"><strong>${alm?.healingsCompleted ?? 0}</strong><span>醫館治癒</span></div>
      </div>
    </div>
    <div class="modal-scroll-body">
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0">🏰 王國發展階級</div>
      <div class="res-grid-list" style="margin-bottom:10px">${milestonesHtml}</div>
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0">🏅 榮譽成就</div>
      <div class="res-grid-list" style="margin-bottom:10px">${achHtml}</div>
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0">📜 王國編年史</div>
      <div class="log-list">${chronicleHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', onClose);
}
