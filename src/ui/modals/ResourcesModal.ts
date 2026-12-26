import { GameState, ResourceCategory, ResourceType } from '../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../simulation/ResourceDef';
import {
  getGoldCapacity,
  getPerResourceCap,
  getStoragePoolBreakdown,
  getTotalStoredResources,
  getWarehouseCapacity,
} from '../../simulation/BuildingSystem';
import { getBasketLogisticsInfo, getCartLogisticsInfo } from '../../simulation/LogisticsManager';

export interface ResourcesModalDeps {
  getState: () => GameState;
  getFilter: () => 'all' | ResourceCategory;
  setFilter: (f: 'all' | ResourceCategory) => void;
  onClose: () => void;
  onPlayClick: () => void;
  onOpenInfo: (res: ResourceType) => void;
  onOpenDiscard: (res: ResourceType) => void;
  onToggleCapAuto: (res: ResourceType) => void;
  onSetManualCap: (res: ResourceType, nextCap: number) => void;
}

function getRowVisualData(state: GameState, res: ResourceType, perCap: number) {
  const qty = state.resources[res] ?? 0;
  const manualSet = state.resourceCaps?.[res];
  const isManual = manualSet !== undefined;
  const effCap = Math.min(perCap, manualSet ?? Infinity);
  const displayCapVal = isManual ? manualSet! : perCap;
  const atCap = qty >= effCap;
  const delta = state.dailyNetDelta?.[res];
  const deltaText =
    typeof delta === 'number' && state.day > 1
      ? delta > 0
        ? `▲+${delta}`
        : delta < 0
          ? `▼${delta}`
          : '•0'
      : '';
  const deltaClass =
    typeof delta === 'number' && state.day > 1
      ? delta > 0
        ? 'res-delta pos'
        : delta < 0
          ? 'res-delta neg'
          : 'res-delta flat'
      : 'res-delta flat';
  return { qty, isManual, effCap, displayCapVal, atCap, deltaText, deltaClass };
}

function buildPoolPillsHtml(state: GameState): string {
  const b = getStoragePoolBreakdown(state);
  const goldCap = getGoldCapacity(state);
  const goldCur = Math.floor(state.resources.gold);
  const goldDelta = state.day > 1 ? state.economy.dailyGoldNetDelta : undefined;
  const goldDeltaTag =
    typeof goldDelta === 'number'
      ? ` <small style="color:${goldDelta > 0 ? '#4ade80' : goldDelta < 0 ? '#f87171' : '#cbd5e1'}">${goldDelta > 0 ? `▲+${goldDelta}` : goldDelta < 0 ? `▼${goldDelta}` : '•0'}/日</small>`
      : '';
  const basket = getBasketLogisticsInfo(state);
  const cart = getCartLogisticsInfo(state);
  return `
    <div class="pool-pills-grid">
      <div class="pool-pill"><span>🏛️ 通用倉儲</span><strong>${b.general.used}/${b.general.cap}</strong></div>
      <div class="pool-pill"><span>🌾 糧穀專倉</span><strong>${b.grain.cap > 0 ? `${b.grain.used}/${b.grain.cap}` : '未建'}</strong></div>
      <div class="pool-pill"><span>🍷 陰涼地窖</span><strong>${b.cellar.cap > 0 ? `${b.cellar.used}/${b.cellar.cap}` : '未建'}</strong></div>
      <div class="pool-pill"><span>🏦 金庫礦藏</span><strong>${b.metal.cap > 0 ? `${b.metal.used}/${b.metal.cap}` : '未建'}</strong></div>
      <div class="pool-pill"><span>💰 金幣上限</span><strong>${goldCur}/${goldCap}${goldDeltaTag}</strong></div>
      <div class="pool-pill"><span>🧺 編織籃運力</span><strong>${basket.active ? `×${basket.carryMult} (${basket.stock})` : '×1 (0)'}</strong></div>
      <div class="pool-pill"><span>🛞 推車重運</span><strong>${cart.active ? `×${cart.heavyMult} · +12%速 (${cart.stock})` : '×1 (0)'}</strong></div>
    </div>
  `;
}

export function renderResourcesModal(
  content: HTMLElement,
  deps: ResourcesModalDeps
): void {
  const state = deps.getState();
  const filter = deps.getFilter();
  const used = getTotalStoredResources(state);
  const cap = getWarehouseCapacity(state);
  const perCap = getPerResourceCap(state);
  const pct = Math.min(100, Math.round((used / cap) * 100));

  const wellWaterTotal = state.buildings
    .filter((b) => (b.type === 'well' || b.type === 'fire_tower') && b.isConstructed)
    .reduce((acc, b) => acc + (b.outputBuffer.water ?? 0), 0);

  const filteredRes = RESOURCE_LIST.filter((r) => {
    if (filter === 'all') return true;
    return RESOURCES[r].category === filter;
  });

  const rowsHtml = filteredRes
    .map((r) => {
      const meta = RESOURCES[r];
      if (meta.nonWarehouse) {
        return `
          <div class="res-card-row" data-res-row="${r}">
            <div class="res-row-top">
              <div class="res-card-name">
                ${meta.htmlIcon} <span>${meta.name}</span>
                <span class="perish-badge" style="background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.5);color:#bae6fd">不佔倉庫</span>
                <button class="res-info-btn" data-info-res="${r}" title="查看用途說明">？</button>
              </div>
              <div class="res-top-right">
                <div class="res-card-qty" data-water-qty style="color:#7dd3fc">${wellWaterTotal} <small style="font-size:10px;opacity:0.7">(水井/望樓)</small></div>
              </div>
            </div>
          </div>
        `;
      }

      const v = getRowVisualData(state, r, perCap);
      const perishTag = meta.perishable
        ? `<span class="perish-badge" title="超過安全庫存時每日會損耗（有陶器／穀倉／地窖可延長保存）">⏳</span>`
        : '';
      const buffTag =
        r === 'boots' && v.qty > 0
          ? `<span class="perish-badge" style="background:rgba(74,222,128,0.22);border-color:rgba(74,222,128,0.5);color:#bbf7d0">⚡</span>`
          : r === 'pottery' && v.qty > 0
            ? `<span class="perish-badge" style="background:rgba(251,146,60,0.22);border-color:rgba(251,146,60,0.55);color:#fed7aa">🛡️保鮮</span>`
            : r === 'furniture' && v.qty > 0
              ? `<span class="perish-badge" style="background:rgba(250,204,21,0.2);border-color:rgba(250,204,21,0.5);color:#fef08a">💤舒適</span>`
              : r === 'baskets' && v.qty > 0
                ? `<span class="perish-badge" style="background:rgba(217,119,6,0.24);border-color:rgba(217,119,6,0.55);color:#fde68a">🧺運力×2</span>`
                : r === 'carts' && v.qty > 0
                  ? `<span class="perish-badge" style="background:rgba(234,179,8,0.24);border-color:rgba(250,204,21,0.55);color:#fef08a">🛞重運×3</span>`
                  : '';

      return `
        <div class="res-card-row" data-res-row="${r}">
          <div class="res-row-top">
            <div class="res-card-name">
              ${meta.htmlIcon} <span>${meta.name}</span>${perishTag}${buffTag}
              <button class="res-info-btn" data-info-res="${r}" title="查看用途說明">？</button>
            </div>
            <div class="res-top-right">
              <div class="res-card-qty" data-res-qty="${r}" style="${v.atCap ? 'color:#f87171' : ''}">
                ${v.qty}<small style="font-size:10px;opacity:0.68">/${v.effCap}</small>
              </div>
              <span class="${v.deltaClass}" data-res-delta="${r}">${v.deltaText}</span>
              <button class="res-drop-open-btn ${v.qty > 0 ? '' : 'is-empty'}" data-open-drop="${r}" title="丟棄部分庫存">🗑️</button>
            </div>
          </div>
          <div class="res-row-cap">
            <button class="res-mode-btn ${v.isManual ? 'manual' : ''}" data-cap-toggle="${r}" title="點擊在自動上限與上次手動設定值之間切換">
              ${v.isManual ? '✋ 手動' : '🤖 自動'}
            </button>
            <div class="res-stepper">
              <button class="res-step-btn big" data-cap-res="${r}" data-cap-delta="-100">-100</button>
              <button class="res-step-btn" data-cap-res="${r}" data-cap-delta="-10">-10</button>
              <button class="res-step-btn" data-cap-res="${r}" data-cap-delta="-1">-1</button>
              <span class="res-step-val" data-cap-val="${r}">${v.displayCapVal}</span>
              <button class="res-step-btn" data-cap-res="${r}" data-cap-delta="1">+1</button>
              <button class="res-step-btn" data-cap-res="${r}" data-cap-delta="10">+10</button>
              <button class="res-step-btn big" data-cap-res="${r}" data-cap-delta="100">+100</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>📦 倉庫物資總覽（共 ${RESOURCE_LIST.length} 種）</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div class="wh-cap-box">
        <div class="wh-cap-top">
          <span id="wh-cap-summary">🏛️ 總儲量：<strong>${used} / ${cap}</strong> 格（${pct}%）</span>
          <span style="color:var(--parchment-dim)">自動上限 ${perCap} · ±100 可調</span>
        </div>
        <div class="wh-cap-bar">
          <div id="wh-cap-bar-fill" class="wh-cap-fill ${pct >= 85 ? 'near-full' : ''}" style="width:${pct}%"></div>
        </div>
        <div id="wh-pool-pills">${buildPoolPillsHtml(state)}</div>
      </div>
      <div class="res-cat-tabs">
        <button class="res-cat-tab ${filter === 'all' ? 'active' : ''}" data-res-cat="all">全部 (${RESOURCE_LIST.length})</button>
        <button class="res-cat-tab ${filter === 'build' ? 'active' : ''}" data-res-cat="build">🪵 建材礦冶</button>
        <button class="res-cat-tab ${filter === 'food' ? 'active' : ''}" data-res-cat="food">🍞 糧飲醫藥</button>
        <button class="res-cat-tab ${filter === 'craft' ? 'active' : ''}" data-res-cat="craft">🧶 工藝民生</button>
        <button class="res-cat-tab ${filter === 'military' ? 'active' : ''}" data-res-cat="military">⚔️ 軍需裝備</button>
      </div>
    </div>
    <div class="modal-scroll-body">
      <div class="res-grid-list">${rowsHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelectorAll<HTMLButtonElement>('[data-res-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setFilter((btn.dataset.resCat as 'all' | ResourceCategory) ?? 'all');
      renderResourcesModal(content, deps);
      content.querySelector('.modal-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-info-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.onOpenInfo(btn.dataset.infoRes as ResourceType);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-open-drop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.onOpenDiscard(btn.dataset.openDrop as ResourceType);
    });
  });

  const updateRowInPlace = (res: ResourceType) => {
    const curState = deps.getState();
    const curPerCap = getPerResourceCap(curState);
    const v = getRowVisualData(curState, res, curPerCap);
    const toggleBtn = content.querySelector<HTMLButtonElement>(`[data-cap-toggle="${res}"]`);
    const valSpan = content.querySelector<HTMLElement>(`[data-cap-val="${res}"]`);
    const qtyEl = content.querySelector<HTMLElement>(`[data-res-qty="${res}"]`);
    if (toggleBtn) {
      toggleBtn.classList.toggle('manual', v.isManual);
      toggleBtn.textContent = v.isManual ? '✋ 手動' : '🤖 自動';
    }
    if (valSpan) {
      valSpan.textContent = String(v.displayCapVal);
    }
    if (qtyEl) {
      qtyEl.style.color = v.atCap ? '#f87171' : '';
      qtyEl.innerHTML = `${v.qty}<small style="font-size:10px;opacity:0.68">/${v.effCap}</small>`;
    }
  };

  content.querySelectorAll<HTMLButtonElement>('[data-cap-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.capToggle as ResourceType;
      deps.onPlayClick();
      deps.onToggleCapAuto(res);
      updateRowInPlace(res);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cap-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.capRes as ResourceType;
      const delta = Number(btn.dataset.capDelta);
      const curState = deps.getState();
      const curPerCap = getPerResourceCap(curState);
      const maxCap = getWarehouseCapacity(curState);
      const base = curState.resourceCaps?.[res] ?? curPerCap;
      const nextCap = Math.max(1, Math.min(maxCap, base + delta));
      deps.onPlayClick();
      deps.onSetManualCap(res, nextCap);
      updateRowInPlace(res);
    });
  });
}

/**
 * Updates live warehouse numbers & deltas in-place without recreating steppers or resetting scroll.
 */
export function refreshResourcesModalLive(content: HTMLElement, state: GameState): void {
  const used = getTotalStoredResources(state);
  const cap = getWarehouseCapacity(state);
  const perCap = getPerResourceCap(state);
  const pct = Math.min(100, Math.round((used / cap) * 100));

  const sumEl = content.querySelector('#wh-cap-summary');
  if (sumEl) {
    sumEl.innerHTML = `🏛️ 總儲量：<strong>${used} / ${cap}</strong> 格（${pct}%）`;
  }
  const fillEl = content.querySelector<HTMLElement>('#wh-cap-bar-fill');
  if (fillEl) {
    fillEl.style.width = `${pct}%`;
    fillEl.classList.toggle('near-full', pct >= 85);
  }
  const poolsEl = content.querySelector<HTMLElement>('#wh-pool-pills');
  if (poolsEl) {
    poolsEl.innerHTML = buildPoolPillsHtml(state);
  }

  const waterEl = content.querySelector<HTMLElement>('[data-water-qty]');
  if (waterEl) {
    const wellWaterTotal = state.buildings
      .filter((b) => (b.type === 'well' || b.type === 'fire_tower') && b.isConstructed)
      .reduce((acc, b) => acc + (b.outputBuffer.water ?? 0), 0);
    waterEl.innerHTML = `${wellWaterTotal} <small style="font-size:10px;opacity:0.7">(水井/望樓)</small>`;
  }

  content.querySelectorAll<HTMLElement>('[data-res-qty]').forEach((qtyEl) => {
    const res = qtyEl.dataset.resQty as ResourceType;
    const v = getRowVisualData(state, res, perCap);
    qtyEl.style.color = v.atCap ? '#f87171' : '';
    qtyEl.innerHTML = `${v.qty}<small style="font-size:10px;opacity:0.68">/${v.effCap}</small>`;

    const deltaEl = content.querySelector<HTMLElement>(`[data-res-delta="${res}"]`);
    if (deltaEl) {
      deltaEl.className = v.deltaClass;
      deltaEl.textContent = v.deltaText;
    }

    const dropBtn = content.querySelector<HTMLElement>(`[data-open-drop="${res}"]`);
    if (dropBtn) {
      dropBtn.classList.toggle('is-empty', v.qty <= 0);
    }

    // If resource is in Auto mode, keep displayed auto value synced cleanly
    if (!v.isManual) {
      const valSpan = content.querySelector<HTMLElement>(`[data-cap-val="${res}"]`);
      if (valSpan) valSpan.textContent = String(v.displayCapVal);
    }
  });
}
