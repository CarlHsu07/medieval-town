import { FestivalChoiceId, GameState } from '../../core/types';
import { FESTIVAL_CHOICE_SPECS } from '../../data/festivals';
import {
  TOWN_ACHIEVEMENTS,
  TOWN_MILESTONES,
  getCurrentTownTitle,
} from '../../simulation/AlmanacSystem';
import { CHARTER_LIST } from '../../simulation/CharterSystem';
import { BUILDINGS } from '../../simulation/ResourceDef';
import { escapeHtml } from '../escapeHtml';

export function renderAlmanacModal(
  content: HTMLElement,
  state: GameState,
  onClose: () => void,
  options?: {
    onOpenCharters?: () => void;
    onChooseFestival?: (id: FestivalChoiceId) => boolean;
  }
): void {
  const alm = state.almanac;
  const title = getCurrentTownTitle(state);
  const unlockedM = alm?.unlockedMilestones ?? ['hamlet'];
  const unlockedA = alm?.unlockedAchievements ?? [];
  const raidsDefended = Math.max(alm?.raidsDefended ?? 0, state.defense?.raidsDefended ?? 0);
  const decorCount = state.buildings.filter((b) => b.isConstructed && BUILDINGS[b.type].isDecor).length;
  const charterCount = state.charters?.unlockedIds?.length ?? 0;

  const eventBanner = alm?.activeEvent
    ? `<div class="update-banner" style="background:rgba(66,44,24,0.85);border-color:var(--gold);margin-bottom:8px">
         <div><strong>${escapeHtml(alm.activeEvent.title)}</strong>（剩 ${alm.activeEvent.daysLeft} 天）<br/><small>${escapeHtml(alm.activeEvent.desc)}</small></div>
       </div>`
    : '';

  const festivalBanner = alm?.pendingFestivalChoice && options?.onChooseFestival
    ? `<div class="guide-card" style="border-color:rgba(250,204,21,0.7);background:rgba(120,53,15,0.34);margin-bottom:8px">
         <div style="font-weight:700;color:var(--gold);margin-bottom:4px">🎪 本季慶典敕令（三選一 · 持續 3 天）</div>
         <div style="display:flex;flex-wrap:wrap;gap:6px">
           ${FESTIVAL_CHOICE_SPECS.map(
             (spec) => `
               <button class="btn-small btn-primary" data-festival-choice="${spec.id}" title="${escapeHtml(spec.desc)}" style="flex:1;min-width:140px;text-align:left;padding:6px 8px">
                 <div><strong>${spec.icon} ${spec.title}</strong></div>
                 <div style="font-size:10px;opacity:0.9">${spec.shortTag}</div>
               </button>
             `
           ).join('')}
         </div>
       </div>`
    : alm?.activeFestivalChoice
      ? `<div class="update-banner" style="background:rgba(20,83,45,0.45);border-color:#4ade80;margin-bottom:8px">
           <div><strong>🎪 慶典進行中：${escapeHtml(alm.activeFestivalChoice.title)}</strong>（剩 ${alm.activeFestivalChoice.daysLeft} 天）<br/><small>${escapeHtml(alm.activeFestivalChoice.desc)}</small></div>
         </div>`
      : '';

  const charterShortcut = options?.onOpenCharters
    ? `<div class="setting-row" style="margin-bottom:8px;padding:7px 10px;background:rgba(180,138,86,0.12);border-color:rgba(214,178,122,0.45)">
         <div>
           <strong style="font-size:12px">👑 領主典章與城鎮政令</strong>
           <div class="setting-sub">已頒布 ${charterCount}/${CHARTER_LIST.length} 項 · 可消耗重鑄金條解鎖永久加成</div>
         </div>
         <button id="btn-almanac-open-charters" class="btn-small btn-primary">開啟典章</button>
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
      ${festivalBanner}
      ${eventBanner}
      ${charterShortcut}
      <div class="wf-summary">
        <div class="wf-stat-card"><strong>${alm?.peakPop ?? state.townies.length}</strong><span>最高人口</span></div>
        <div class="wf-stat-card"><strong>${state.economy.totalTaxCollected ?? 0}</strong><span>累計稅收</span></div>
        <div class="wf-stat-card"><strong>${state.economy.totalTradeGold ?? 0}</strong><span>累計貿易</span></div>
        <div class="wf-stat-card"><strong>${alm?.firesExtinguished ?? 0}</strong><span>撲滅火災</span></div>
        <div class="wf-stat-card"><strong>${alm?.repairsCompleted ?? 0}</strong><span>完成修繕</span></div>
        <div class="wf-stat-card"><strong>${alm?.healingsCompleted ?? 0}</strong><span>醫館治癒</span></div>
        <div class="wf-stat-card"><strong>${raidsDefended}</strong><span>擊退敵襲</span></div>
        <div class="wf-stat-card"><strong>${decorCount}</strong><span>造景數</span></div>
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
  content.querySelector('#btn-almanac-open-charters')?.addEventListener('click', () => {
    options?.onOpenCharters?.();
  });
  content.querySelectorAll<HTMLButtonElement>('[data-festival-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.festivalChoice as FestivalChoiceId;
      if (options?.onChooseFestival?.(id)) {
        renderAlmanacModal(content, state, onClose, options);
      }
    });
  });
}
