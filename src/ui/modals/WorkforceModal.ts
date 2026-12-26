import { GameState } from '../../core/types';
import { BUILDINGS } from '../../simulation/ResourceDef';
import { getBuildingMaxWorkers, getRecipeForSlot } from '../../simulation/BuildingSystem';
import { getTownieStateLabel, getTownieTenureInfo } from '../../simulation/TownieAI';
import { escapeHtml } from '../escapeHtml';
import { preserveModalScroll } from './modalUtils';

export interface WorkforceModalDeps {
  getState: () => GameState;
  onClose: () => void;
  onPlayClick: () => void;
  onSetTargetWorkers: (buildingId: string, target: number) => void;
  onSetSlotRecipe: (buildingId: string, slotIdx: number, recipeId: string) => void;
}

export function renderWorkforceModal(
  content: HTMLElement,
  deps: WorkforceModalDeps
): void {
  const state = deps.getState();
  const totalPop = state.townies.length;
  const workers = state.townies.filter((t) => (t.roleType ?? 'worker') === 'worker');
  const homemakers = totalPop - workers.length;
  const assignedCount = workers.filter((t) => t.workBuildingId !== null).length;
  const carrierCount = workers.length - assignedCount;
  const restingCount = state.townies.filter(
    (t) => t.state === 'RESTING' || t.state === 'WALK_TO_REST'
  ).length;
  const sickCount = state.townies.filter((t) => t.isSick).length;

  const townieMap = new Map(state.townies.map((t) => [t.id, t]));
  const buildingMap = new Map(state.buildings.map((b) => [b.id, b]));

  const workplaces = state.buildings.filter(
    (b) => b.isConstructed && BUILDINGS[b.type].workersNeeded > 0
  );
  const pausedWorkplaces = workplaces.filter(
    (b) => (b.targetWorkers ?? BUILDINGS[b.type].workersNeeded) === 0
  );

  const wpHtml =
    workplaces.length > 0
      ? workplaces
          .map((b) => {
            const def = BUILDINGS[b.type];
            const maxW = getBuildingMaxWorkers(b);
            const targetW = b.targetWorkers ?? def.workersNeeded;
            let bestTierBadge = '';
            for (const wid of b.assignedWorkerIds) {
              const wt = townieMap.get(wid);
              if (!wt) continue;
              const ti = getTownieTenureInfo(wt.tenureDays);
              if (ti.tier === 'master') {
                bestTierBadge =
                  '<span class="perish-badge" style="background:rgba(234,179,8,0.22);border-color:rgba(250,204,21,0.55);color:#fde047">👑匠師</span>';
                break;
              }
              if (ti.tier === 'skilled' && !bestTierBadge) {
                bestTierBadge =
                  '<span class="perish-badge" style="background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.5);color:#bae6fd">⭐熟手</span>';
              }
            }
            let slotsHtml = '';
            if (def.recipes && def.recipes.length > 1 && targetW > 0) {
              const slotRows = Array.from({ length: targetW }, (_, idx) => {
                const curRec = getRecipeForSlot(b, idx);
                const curId = curRec && 'id' in curRec ? curRec.id : def.recipes![0].id;
                const workerId = b.assignedWorkerIds[idx];
                const workerObj = workerId ? townieMap.get(workerId) : undefined;
                const workerTier = workerObj ? getTownieTenureInfo(workerObj.tenureDays) : null;
                const workerLabel = workerObj
                  ? `${escapeHtml(workerObj.name)}${workerTier?.badge ? ` ${workerTier.badge}` : ''}`
                  : '待補';
                const opts = def.recipes!
                  .map(
                    (rec) =>
                      `<option value="${rec.id}" ${rec.id === curId ? 'selected' : ''}>${rec.label}</option>`
                  )
                  .join('');
                return `
                  <div class="wf-slot-row">
                    <span>工位 ${idx + 1} (${workerLabel})</span>
                    <select class="wf-slot-select" data-slot-b="${b.id}" data-slot-i="${idx}">
                      ${opts}
                    </select>
                  </div>
                `;
              }).join('');
              slotsHtml = `<div class="wf-slot-list">${slotRows}</div>`;
            }

            return `
              <div class="wf-row-wrap">
                <div class="wf-row">
                  <div>
                    <strong>${def.icon} ${def.name} <small style="color:var(--parchment-dim)">Lv.${b.level ?? 1}</small></strong> ${bestTierBadge}
                    <div style="font-size:10px;color:var(--parchment-dim)">${escapeHtml(b.statusText)}</div>
                  </div>
                  <span class="worker-ctrl">
                    <button class="worker-btn" data-wf-minus="${b.id}">−</button>
                    <strong>${b.assignedWorkerIds.length}/${targetW}<small style="opacity:0.65">(上限${maxW})</small></strong>
                    <button class="worker-btn" data-wf-plus="${b.id}">＋</button>
                  </span>
                </div>
                ${slotsHtml}
              </div>
            `;
          })
          .join('')
      : '<div style="font-size:11px;color:var(--parchment-dim);padding:6px">尚未興建需指派人力的工坊。</div>';

  const towniesHtml = state.townies
    .map((t) => {
      const isHome = (t.roleType ?? 'worker') === 'homemaker';
      const wb = t.workBuildingId ? buildingMap.get(t.workBuildingId) : undefined;
      const roleLabel = isHome
        ? '🏡 居家家眷'
        : wb
          ? `${BUILDINGS[wb.type].icon} ${BUILDINGS[wb.type].name}`
          : '📦 自由搬運工';
      const tenure = !isHome && t.workBuildingId ? getTownieTenureInfo(t.tenureDays) : null;
      const tenureBadge = tenure?.badge
        ? `<span class="perish-badge" style="background:rgba(250,204,21,0.18);border-color:rgba(250,204,21,0.48);color:#fde68a" title="在職 ${tenure.days} 天 · 產速 ×${tenure.mult.toFixed(2)}">${tenure.badge}</span>`
        : '';
      const energyPct = Math.round(t.energy ?? 100);
      const hungerPct = Math.round(t.hunger);
      const leisurePct = Math.round(t.leisureNeed ?? 0);
      return `
        <div class="wf-row">
          <div>
            <strong>${escapeHtml(t.name)}</strong> <span style="font-size:10px;color:${isHome ? '#86efac' : 'var(--gold)'}">${roleLabel}</span> ${tenureBadge}
            ${t.isSick ? '<span class="perish-badge" style="background:rgba(185,28,28,0.45);border-color:#f87171;color:#fecaca">🤒生病</span>' : ''}
            <div style="font-size:10px;color:var(--parchment-dim)">${escapeHtml(getTownieStateLabel(t))}</div>
          </div>
          <div class="wf-bars">
            <span title="體力" style="color:${energyPct <= 25 ? '#fbbf24' : '#86efac'}">⚡${energyPct}%</span>
            <span title="飢餓度" style="color:${hungerPct >= 75 ? '#fca5a5' : '#cbd5e1'}">🍞${hungerPct}%</span>
            ${!isHome ? `<span title="休假需求" style="color:${leisurePct >= 80 ? '#93c5fd' : '#94a3b8'}">🍻${leisurePct}%</span>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  const wakePausedBtn =
    pausedWorkplaces.length > 0
      ? `<button class="btn-small btn-primary" id="btn-wf-wake-paused" style="margin-bottom:6px">⚡ 喚醒全部停工工坊（${pausedWorkplaces.length} 座）</button>`
      : '';

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>🧑 居民與人力配置總覽</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div class="wf-summary">
        <div class="wf-stat-card"><strong>${totalPop}</strong><span>總人口</span></div>
        <div class="wf-stat-card"><strong>${assignedCount}</strong><span>在職勞工</span></div>
        <div class="wf-stat-card"><strong style="${carrierCount === 0 ? 'color:#fca5a5' : ''}">${carrierCount}</strong><span>自由搬運工</span></div>
        <div class="wf-stat-card"><strong>${homemakers}</strong><span>在家人口 🏡</span></div>
        <div class="wf-stat-card"><strong>${restingCount}</strong><span>休息中 💤</span></div>
        <div class="wf-stat-card"><strong style="${sickCount > 0 ? 'color:#fca5a5' : ''}">${sickCount}</strong><span>生病中 🤒</span></div>
      </div>
      <div style="font-size:11px;color:var(--parchment-dim);margin-bottom:6px">
        每戶約 1/3 為居家家眷（照料家務加速休息）；未指派工坊之勞工即為「自由搬運工」。同崗位累積天數可晉升 ⭐熟手 (+8%) / 👑匠師 (+16%)。
      </div>
      ${wakePausedBtn}
    </div>
    <div class="modal-scroll-body">
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:4px 0">🏭 工坊人力分配</div>
      <div class="wf-list">${wpHtml}</div>
      <div style="font-size:12px;font-weight:700;color:var(--gold);margin:6px 0 4px">👥 居民名冊 (${totalPop})</div>
      <div class="wf-list">${towniesHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelector('#btn-wf-wake-paused')?.addEventListener('click', () => {
    deps.onPlayClick();
    const curState = deps.getState();
    for (const b of curState.buildings) {
      if (!b.isConstructed) continue;
      const baseNeed = BUILDINGS[b.type].workersNeeded;
      if (baseNeed > 0 && (b.targetWorkers ?? baseNeed) === 0) {
        deps.onSetTargetWorkers(b.id, baseNeed);
      }
    }
    preserveModalScroll(content, () => renderWorkforceModal(content, deps));
  });

  content.querySelectorAll<HTMLButtonElement>('[data-wf-minus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.wfMinus!;
      const b = deps.getState().buildings.find((x) => x.id === id);
      if (!b) return;
      deps.onPlayClick();
      deps.onSetTargetWorkers(id, (b.targetWorkers ?? BUILDINGS[b.type].workersNeeded) - 1);
      preserveModalScroll(content, () => renderWorkforceModal(content, deps));
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-wf-plus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.wfPlus!;
      const b = deps.getState().buildings.find((x) => x.id === id);
      if (!b) return;
      deps.onPlayClick();
      deps.onSetTargetWorkers(id, (b.targetWorkers ?? BUILDINGS[b.type].workersNeeded) + 1);
      preserveModalScroll(content, () => renderWorkforceModal(content, deps));
    });
  });

  content.querySelectorAll<HTMLSelectElement>('[data-slot-b]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const bId = sel.dataset.slotB!;
      const slotIdx = Number(sel.dataset.slotI ?? 0);
      deps.onSetSlotRecipe(bId, slotIdx, sel.value);
      preserveModalScroll(content, () => renderWorkforceModal(content, deps));
    });
  });
}
