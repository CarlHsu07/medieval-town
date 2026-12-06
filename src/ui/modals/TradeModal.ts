import { GameState, ResourceType, TradeCart, VisitingMerchant } from '../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../simulation/BuildingSystem';
import {
  EXPEDITION_IMPORT_POOL,
  getAvailableSellStock,
  getExpeditionPrice,
  getExpeditionStats,
  getMaxWishlistCount,
  getPendingDeliveryQty,
  getTradeQuote,
  getTradingPostStats,
  getVisitingMerchants,
  previewExpedition,
  previewTradeCart,
} from '../../simulation/TradeSystem';

export type TradeModalTab = 'market' | 'expedition' | 'auto' | 'wishlist';

const EXPEDITION_CART_KEY = '__expedition__';

export interface TradeModalDeps {
  getState: () => GameState;
  getTab: () => TradeModalTab;
  setTab: (t: TradeModalTab) => void;
  getSelectedMerchantId: () => string | null;
  setSelectedMerchantId: (id: string | null) => void;
  getCart: (merchantId: string) => TradeCart;
  setCart: (merchantId: string, next: TradeCart) => void;
  onClose: () => void;
  onPlayClick: () => void;
  onExecuteCart: (cart: TradeCart, merchantId: string) => boolean;
  onDispatchExpedition: (cart: TradeCart) => boolean;
  onSetAutoRule: (res: ResourceType, sellAbove?: number, buyBelow?: number) => void;
  onToggleAutoRuleEnabled: (res: ResourceType) => boolean;
  onToggleRequestedResource: (res: ResourceType) => boolean;
}

const TRADEABLE_RESOURCES: ResourceType[] = RESOURCE_LIST.filter(
  (r) => !RESOURCES[r].nonWarehouse
);

const EXPEDITION_BUY_ORDER: ResourceType[] = [
  ...EXPEDITION_IMPORT_POOL,
  ...TRADEABLE_RESOURCES.filter((r) => !EXPEDITION_IMPORT_POOL.includes(r)),
];

function resolveActiveMerchant(
  state: GameState,
  selectedId: string | null
): VisitingMerchant | null {
  const list = getVisitingMerchants(state);
  if (list.length === 0) return null;
  if (selectedId) {
    const found = list.find((m) => m.id === selectedId);
    if (found) return found;
  }
  return list[0];
}

function buildPendingSummaryHtml(state: GameState): string {
  const deliveries = (state.trade?.pendingDeliveries ?? []).filter((d) => d.qtyRemaining > 0);
  if (deliveries.length === 0) return '';
  const items = deliveries
    .map((d) => `${RESOURCES[d.resource].icon}${RESOURCES[d.resource].name}×${d.qtyRemaining}`)
    .join('、');
  return `<div class="mb-pending">🚚 待運交貨（關窗後自動搬往驛站撥款）：<strong>${items}</strong></div>`;
}

function buildMerchantBannerHtml(state: GameState, selectedId: string | null): string {
  const trade = state.trade;
  const stats = getTradingPostStats(state);
  const merchants = getVisitingMerchants(state);
  const merchant = resolveActiveMerchant(state, selectedId);

  if (stats.builtCount <= 0) {
    return `
      <div class="merchant-banner away">
        <div class="mb-top">
          <strong>🐎 尚未興建馬車驛站</strong>
          <span class="quota-badge warn">⏸️ 交易暫停計時中</span>
        </div>
        <div class="mb-desc">興建「🐎 馬車驛站」並指派人員後，即可接待商隊與派出自家遠征商隊；升級可解鎖自動貿易與擴增商隊容量。</div>
      </div>
    `;
  }

  if (merchant) {
    const daysLeft = Math.max(0, merchant.departureDay - state.day);
    const leaveText = merchant.awaitingDeparture
      ? `⏳ 等待最後交貨後啟程`
      : daysLeft <= 1
        ? `第 ${merchant.departureDay} 天啟程`
        : `第 ${merchant.departureDay} 天啟程（剩 ${daysLeft} 天）`;
    const staffedBadge =
      stats.mannedCount > 0
        ? `<span class="quota-badge ok">⏸️ 暫停中 · Lv.${stats.maxLevel} (容量 ${stats.stagingCapacity})</span>`
        : `<span class="quota-badge warn">⚠️ 請指派驛站人力</span>`;

    const switcherHtml =
      merchants.length > 1
        ? `<div class="merchant-switcher">${merchants
            .map(
              (m) => `
            <button class="merchant-chip ${m.id === merchant.id ? 'active' : ''}" data-pick-merchant="${m.id}">
              ${m.title.split(' ')[0]} ${m.name}${m.awaitingDeparture ? ' (待發)' : ''}
            </button>`
            )
            .join('')}</div>`
        : '';

    return `
      <div class="merchant-banner visiting">
        <div class="mb-top">
          <span><strong>${merchant.title}「${merchant.name}」</strong></span>
          ${staffedBadge}
        </div>
        <div class="mb-desc">${merchant.desc}</div>
        <div class="mb-meta">
          <span>${leaveText}</span>
          <span>📦 待運 ${getPendingDeliveryQty(state)}/${stats.stagingCapacity}</span>
          <span>🏛️ 倉庫 ${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</span>
          <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
        </div>
        ${buildPendingSummaryHtml(state)}
        ${switcherHtml}
      </div>
    `;
  }

  const nextDay = trade?.nextArrivalDay ?? state.day + 1;
  const eta = Math.max(1, nextDay - state.day);
  return `
    <div class="merchant-banner away">
      <div class="mb-top">
        <strong>🛤️ 目前無外來商隊駐留</strong>
        <span class="quota-badge">⏸️ 暫停中 · 預計第 ${nextDay} 天抵達（還有 ${eta} 天）</span>
      </div>
      <div class="mb-desc">外來商隊正在趕路，您仍可切換至「🧭 自家商隊」主動派隊出征買礦或外銷商品。</div>
      <div class="mb-meta">
        <span>🐎 驛站 Lv.${stats.maxLevel}（上限 ${stats.maxMerchants} 商 / 容量 ${stats.stagingCapacity}）</span>
        <span>🏛️ 倉庫 ${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</span>
        <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
      </div>
      ${buildPendingSummaryHtml(state)}
    </div>
  `;
}

function patchFooterInPlace(
  content: HTMLElement,
  state: GameState,
  cart: TradeCart,
  merchantId: string
): void {
  const footer = content.querySelector<HTMLElement>('#trade-cart-footer');
  if (!footer) return;
  const pv = previewTradeCart(state, cart, merchantId);
  const netStr = pv.netGold >= 0 ? `+${pv.netGold}` : `${pv.netGold}`;
  const netCls = pv.netGold > 0 ? 'pos' : pv.netGold < 0 ? 'neg' : '';
  const whDeltaStr =
    pv.netWarehouseDelta > 0 ? `+${pv.netWarehouseDelta}` : `${pv.netWarehouseDelta}`;

  const incEl = footer.querySelector<HTMLElement>('[data-cf="income"]');
  const expEl = footer.querySelector<HTMLElement>('[data-cf="expense"]');
  const netEl = footer.querySelector<HTMLElement>('[data-cf="net"]');
  const afterEl = footer.querySelector<HTMLElement>('[data-cf="after"]');
  const whEl = footer.querySelector<HTMLElement>('[data-cf="wh"]');
  const statusEl = footer.querySelector<HTMLElement>('#trade-cf-status');
  const clearBtn = footer.querySelector<HTMLButtonElement>('#trade-cart-clear');
  const confirmBtn = footer.querySelector<HTMLButtonElement>('#trade-cart-confirm');

  if (incEl) incEl.textContent = `+${pv.goldIncome} 💰`;
  if (expEl) expEl.textContent = `-${pv.goldExpense} 💰`;
  if (netEl) {
    netEl.textContent = `${netStr} 💰`;
    netEl.className = netCls;
  }
  if (afterEl) afterEl.textContent = `${Math.floor(pv.goldAfter)} 💰`;
  if (whEl) whEl.textContent = `${whDeltaStr} 格`;

  if (statusEl) {
    if (pv.unitsMoved === 0) {
      statusEl.innerHTML = `<span class="cf-hint">選好數量後按確認（關窗後才恢復時間與自動派送賣出物資）</span>`;
    } else if (pv.canConfirm) {
      statusEl.innerHTML = `<span class="cf-hint ok">✅ 已選 ${pv.sellLines.length} 項賣出 / ${pv.buyLines.length} 項買入（可多次成交）</span>`;
    } else {
      statusEl.innerHTML = `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法成交'}</span>`;
    }
  }
  if (clearBtn) clearBtn.disabled = pv.unitsMoved === 0;
  if (confirmBtn) confirmBtn.disabled = !pv.canConfirm;
}

function buildCartFooterShell(
  state: GameState,
  cart: TradeCart,
  merchantId: string
): string {
  const pv = previewTradeCart(state, cart, merchantId);
  const netStr = pv.netGold >= 0 ? `+${pv.netGold}` : `${pv.netGold}`;
  const netCls = pv.netGold > 0 ? 'pos' : pv.netGold < 0 ? 'neg' : '';
  const whDeltaStr =
    pv.netWarehouseDelta > 0 ? `+${pv.netWarehouseDelta}` : `${pv.netWarehouseDelta}`;
  const statusHtml =
    pv.unitsMoved === 0
      ? `<span class="cf-hint">選好數量後按確認（關窗後才恢復時間與自動派送賣出物資）</span>`
      : pv.canConfirm
        ? `<span class="cf-hint ok">✅ 已選 ${pv.sellLines.length} 項賣出 / ${pv.buyLines.length} 項買入（可多次成交）</span>`
        : `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法成交'}</span>`;

  return `
    <div class="trade-cart-footer" id="trade-cart-footer">
      <div class="cf-numbers">
        <div class="cf-stat"><span>預計進帳</span><strong class="pos" data-cf="income">+${pv.goldIncome} 💰</strong></div>
        <div class="cf-stat"><span>採購支出</span><strong class="neg" data-cf="expense">-${pv.goldExpense} 💰</strong></div>
        <div class="cf-stat"><span>淨收支</span><strong class="${netCls}" data-cf="net">${netStr} 💰</strong></div>
        <div class="cf-stat"><span>結算後金幣</span><strong data-cf="after">${Math.floor(pv.goldAfter)} 💰</strong></div>
        <div class="cf-stat"><span>倉庫變化</span><strong data-cf="wh">${whDeltaStr} 格</strong></div>
      </div>
      <div class="cf-status" id="trade-cf-status">${statusHtml}</div>
      <div class="cf-actions">
        <button class="btn-small" id="trade-cart-clear" ${pv.unitsMoved === 0 ? 'disabled' : ''}>🔄 清空</button>
        <button class="btn-small btn-primary cf-confirm" id="trade-cart-confirm" ${pv.canConfirm ? '' : 'disabled'}>✅ 確認成交</button>
      </div>
    </div>
  `;
}

function patchExpeditionFooterInPlace(
  content: HTMLElement,
  state: GameState,
  cart: TradeCart
): void {
  const footer = content.querySelector<HTMLElement>('#trade-exp-footer');
  if (!footer) return;
  const pv = previewExpedition(state, cart);

  const upEl = footer.querySelector<HTMLElement>('[data-ef="upfront"]');
  const incEl = footer.querySelector<HTMLElement>('[data-ef="income"]');
  const feeEl = footer.querySelector<HTMLElement>('[data-ef="fee"]');
  const loadEl = footer.querySelector<HTMLElement>('[data-ef="load"]');
  const statusEl = footer.querySelector<HTMLElement>('#trade-ef-status');
  const clearBtn = footer.querySelector<HTMLButtonElement>('#exp-cart-clear');
  const confirmBtn = footer.querySelector<HTMLButtonElement>('#exp-cart-confirm');

  if (upEl) upEl.textContent = `-${pv.upfrontGoldCost} 💰`;
  if (incEl) incEl.textContent = `+${pv.expectedGoldIncome} 💰`;
  if (feeEl) feeEl.textContent = `${pv.escortFee} 💰`;
  if (loadEl) loadEl.textContent = `出${pv.sellUnits} / 歸${pv.buyUnits} (上限${pv.cargoCapacity})`;

  if (statusEl) {
    if (pv.sellUnits + pv.buyUnits === 0) {
      statusEl.innerHTML = `<span class="cf-hint">挑選外銷品與遠方採購礦產物資，往返 ${pv.tripDays} 天後返鎮結算</span>`;
    } else if (pv.canDispatch) {
      statusEl.innerHTML = `<span class="cf-hint ok">✅ 整備就緒：預計第 ${state.day + pv.tripDays} 天凱旋帶回進帳＋物資</span>`;
    } else {
      statusEl.innerHTML = `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法派遣'}</span>`;
    }
  }
  if (clearBtn) clearBtn.disabled = pv.sellUnits + pv.buyUnits === 0;
  if (confirmBtn) confirmBtn.disabled = !pv.canDispatch;
}

function buildExpeditionFooterShell(state: GameState, cart: TradeCart): string {
  const pv = previewExpedition(state, cart);
  const statusHtml =
    pv.sellUnits + pv.buyUnits === 0
      ? `<span class="cf-hint">挑選外銷品與遠方採購礦產物資，往返 ${pv.tripDays} 天後返鎮結算</span>`
      : pv.canDispatch
        ? `<span class="cf-hint ok">✅ 整備就緒：預計第 ${state.day + pv.tripDays} 天凱旋帶回進帳＋物資</span>`
        : `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法派遣'}</span>`;

  return `
    <div class="trade-cart-footer" id="trade-exp-footer">
      <div class="cf-numbers">
        <div class="cf-stat"><span>啟程預付</span><strong class="neg" data-ef="upfront">-${pv.upfrontGoldCost} 💰</strong></div>
        <div class="cf-stat"><span>凱旋預計進帳</span><strong class="pos" data-ef="income">+${pv.expectedGoldIncome} 💰</strong></div>
        <div class="cf-stat"><span>護衛運費</span><strong data-ef="fee">${pv.escortFee} 💰</strong></div>
        <div class="cf-stat"><span>載貨規劃</span><strong data-ef="load">出${pv.sellUnits} / 歸${pv.buyUnits} (上限${pv.cargoCapacity})</strong></div>
      </div>
      <div class="cf-status" id="trade-ef-status">${statusHtml}</div>
      <div class="cf-actions">
        <button class="btn-small" id="exp-cart-clear" ${pv.sellUnits + pv.buyUnits === 0 ? 'disabled' : ''}>🔄 清空</button>
        <button class="btn-small btn-primary cf-confirm" id="exp-cart-confirm" ${pv.canDispatch ? '' : 'disabled'}>🧭 派出遠征商隊 (${pv.tripDays}天)</button>
      </div>
    </div>
  `;
}

export function renderTradeModal(content: HTMLElement, deps: TradeModalDeps): void {
  (content as any).__tradeDeps = deps;
  if (!(content as any).__tradeDelegatedBound) {
    (content as any).__tradeDelegatedBound = true;
    content.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const pickBtn = target?.closest<HTMLButtonElement>('[data-pick-merchant]');
      if (pickBtn) {
        const curDeps = (content as any).__tradeDeps as TradeModalDeps | undefined;
        if (!curDeps) return;
        curDeps.onPlayClick();
        curDeps.setSelectedMerchantId(pickBtn.dataset.pickMerchant ?? null);
        curDeps.setTab('market');
        renderTradeModal(content, curDeps);
        content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
      }
    });
  }

  const state = deps.getState();
  const tab = deps.getTab();
  const stats = getTradingPostStats(state);
  const expStats = getExpeditionStats(state);
  const merchant = resolveActiveMerchant(state, deps.getSelectedMerchantId());
  if (merchant && deps.getSelectedMerchantId() !== merchant.id) {
    deps.setSelectedMerchantId(merchant.id);
  }
  const merchantId = merchant?.id ?? 'none';
  const cart = merchant ? deps.getCart(merchant.id) : { sell: {}, buy: {} };
  const expCart = deps.getCart(EXPEDITION_CART_KEY);

  let bodyHtml = '';

  if (tab === 'market') {
    if (!merchant) {
      bodyHtml = `
        <div class="trade-empty-box">
          <div style="font-size:28px;margin-bottom:6px">🐪</div>
          <div><strong>外來商隊目前正在趕集路上</strong></div>
          <p style="font-size:11px;color:var(--parchment-dim);margin:6px 0 0">
            每次商隊進駐停留 2 天，關窗後時間會恢復推進。<br/>
            若急需礦石或想主動外銷，可點上方「🧭 自家商隊」自行派出遠征車隊！
          </p>
        </div>
      `;
    } else {
      const sellRows = merchant.buying
        .map((demand) => {
          const res = demand.resource;
          const m = RESOURCES[res];
          const avail = getAvailableSellStock(state, res);
          const qty = Math.min(cart.sell[res] ?? 0, Math.min(avail, demand.quotaRemaining));
          const sub = qty * demand.price;
          const tag = demand.hot ? `<span class="trade-tag hot">🔥 高價</span>` : '';
          return `
            <div class="trade-row" data-trade-sell-row="${res}">
              <div class="trade-row-head">
                <div class="trade-title-part">
                  <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                  ${tag}
                </div>
                <div class="trade-info-part">
                  <span class="trade-unit-price pos">+${demand.price}💰</span>
                  <span class="stage-badge ${avail > 0 ? 'ready' : 'empty'}" data-msell-avail="${res}">可賣 ${avail}</span>
                  <span class="quota-badge ${demand.quotaRemaining <= 0 ? 'warn' : ''}" data-msell-quota="${res}">額度 ${demand.quotaRemaining}/${demand.quotaMax}</span>
                </div>
              </div>
              <div class="trade-row-ctrl">
                <div class="trade-stepper">
                  <button class="trade-step-btn" data-cart-sell="${res}" data-delta="-10">-10</button>
                  <button class="trade-step-btn" data-cart-sell="${res}" data-delta="-1">-1</button>
                  <span class="trade-step-val" data-cart-sell-val="${res}">${qty}</span>
                  <button class="trade-step-btn" data-cart-sell="${res}" data-delta="1">+1</button>
                  <button class="trade-step-btn" data-cart-sell="${res}" data-delta="10">+10</button>
                  <button class="trade-step-btn max-btn" data-cart-sell-max="${res}">全</button>
                </div>
                <div class="cart-subtotal pos" data-cart-sell-sub="${res}">${qty > 0 ? `+${sub}💰` : '—'}</div>
              </div>
            </div>
          `;
        })
        .join('');

      const buyRows = merchant.selling
        .map((offer) => {
          const res = offer.resource;
          const m = RESOURCES[res];
          const whQty = state.resources[res] ?? 0;
          const qty = Math.min(cart.buy[res] ?? 0, offer.stock);
          const sub = qty * offer.price;
          const tag = offer.discount ? `<span class="trade-tag discount">🏷️ 特惠</span>` : '';
          return `
            <div class="trade-row" data-trade-buy-row="${res}">
              <div class="trade-row-head">
                <div class="trade-title-part">
                  <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                  ${tag}
                </div>
                <div class="trade-info-part">
                  <span class="trade-unit-price neg">-${offer.price}💰</span>
                  <span class="quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}" data-mbuy-stock="${res}">庫存 ${offer.stock}/${offer.maxStock}</span>
                  <span class="stage-badge muted" data-mbuy-wh="${res}">倉庫 ${whQty}</span>
                </div>
              </div>
              <div class="trade-row-ctrl">
                <div class="trade-stepper">
                  <button class="trade-step-btn" data-cart-buy="${res}" data-delta="-10">-10</button>
                  <button class="trade-step-btn" data-cart-buy="${res}" data-delta="-1">-1</button>
                  <span class="trade-step-val" data-cart-buy-val="${res}">${qty}</span>
                  <button class="trade-step-btn" data-cart-buy="${res}" data-delta="1">+1</button>
                  <button class="trade-step-btn" data-cart-buy="${res}" data-delta="10">+10</button>
                  <button class="trade-step-btn max-btn" data-cart-buy-max="${res}">全</button>
                </div>
                <div class="cart-subtotal neg" data-cart-buy-sub="${res}">${qty > 0 ? `-${sub}💰` : '—'}</div>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="trade-sec-title">💰 賣出給商隊 <small>（關窗後自動運送至驛站並撥款）</small></div>
        <div class="trade-list">${sellRows}</div>
        <div class="trade-sec-title" style="margin-top:10px">🛒 向商隊採購 <small>（成交立即入庫）</small></div>
        <div class="trade-list">${buyRows}</div>
      `;
    }
  } else if (tab === 'expedition') {
    const activeExps = state.trade?.activeExpeditions ?? [];
    const activeHtml =
      activeExps.length > 0
        ? `<div class="staging-top-box" style="margin-bottom:8px;border-color:rgba(250,204,21,0.5)">
            <div style="font-size:11px;font-weight:700">🚚 遠征途中的自家商隊 (${activeExps.length}/${expStats.maxConcurrent})：</div>
            ${activeExps
              .map((ex, i) => {
                const daysLeft = Math.max(1, ex.returnDay - state.day);
                const buyEntries = Object.entries(ex.buyItems ?? {}) as [ResourceType, number][];
                const sellEntries = Object.entries(ex.sellItems ?? {}) as [ResourceType, number][];
                const buyTxt =
                  buyEntries.length > 0
                    ? `帶回 ${buyEntries.map(([res, q]) => `${RESOURCES[res].icon}${RESOURCES[res].name}×${q}`).join('、')}`
                    : '';
                const sellTxt =
                  sellEntries.length > 0 ? `外銷收回 +${ex.expectedSellGold}💰` : '';
                return `<div style="font-size:10.5px;margin-top:3px">• 「${ex.leaderName || `第 ${i + 1}`}隊」（剩 ${daysLeft} 天 / 第 ${ex.returnDay} 天凱旋）：${[sellTxt, buyTxt].filter(Boolean).join(' · ')}</div>`;
              })
              .join('')}
          </div>`
        : '';

    const expSellCandidates = TRADEABLE_RESOURCES.filter(
      (r) => getAvailableSellStock(state, r) > 0 || (expCart.sell[r] ?? 0) > 0
    );
    const expSellRows =
      expSellCandidates.length === 0
        ? `<div class="setting-sub" style="padding:8px 2px">目前倉庫尚無可外銷的存貨（可直接點下方遠方採購礦石物資）。</div>`
        : expSellCandidates
            .map((res) => {
              const m = RESOURCES[res];
              const avail = getAvailableSellStock(state, res);
              const qty = Math.min(expCart.sell[res] ?? 0, avail);
              const { sellPrice } = getExpeditionPrice(state, res);
              return `
                <div class="trade-row">
                  <div class="trade-row-head">
                    <div class="trade-title-part">
                      <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                      <span class="trade-tag hot">遠銷 1.25×</span>
                    </div>
                    <div class="trade-info-part">
                      <span class="trade-unit-price pos">+${sellPrice}💰</span>
                      <span class="stage-badge ready" data-esell-avail="${res}">可派 ${avail}</span>
                    </div>
                  </div>
                  <div class="trade-row-ctrl">
                    <div class="trade-stepper">
                      <button class="trade-step-btn" data-exp-sell="${res}" data-delta="-10">-10</button>
                      <button class="trade-step-btn" data-exp-sell="${res}" data-delta="-1">-1</button>
                      <span class="trade-step-val" data-exp-sell-val="${res}">${qty}</span>
                      <button class="trade-step-btn" data-exp-sell="${res}" data-delta="1">+1</button>
                      <button class="trade-step-btn" data-exp-sell="${res}" data-delta="10">+10</button>
                      <button class="trade-step-btn max-btn" data-exp-sell-max="${res}">全</button>
                    </div>
                    <div class="cart-subtotal pos" data-exp-sell-sub="${res}">${qty > 0 ? `+${qty * sellPrice}💰` : '—'}</div>
                  </div>
                </div>
              `;
            })
            .join('');

    const expBuyRows = EXPEDITION_BUY_ORDER.map((res) => {
      const m = RESOURCES[res];
      const whQty = state.resources[res] ?? 0;
      const qty = expCart.buy[res] ?? 0;
      const { buyPrice } = getExpeditionPrice(state, res);
      const isOre = res === 'stone' || res === 'iron_ore' || res === 'gold_ore' || res === 'clay' || res === 'iron_ingot' || res === 'charcoal';
      return `
        <div class="trade-row">
          <div class="trade-row-head">
            <div class="trade-title-part">
              <span>${m.htmlIcon} <strong>${m.name}</strong></span>
              ${isOre ? '<span class="trade-tag discount">⛏️ 礦產原料</span>' : ''}
            </div>
            <div class="trade-info-part">
              <span class="trade-unit-price neg">-${buyPrice}💰</span>
              <span class="stage-badge muted" data-ebuy-wh="${res}">倉庫 ${whQty}</span>
            </div>
          </div>
          <div class="trade-row-ctrl">
            <div class="trade-stepper">
              <button class="trade-step-btn" data-exp-buy="${res}" data-delta="-10">-10</button>
              <button class="trade-step-btn" data-exp-buy="${res}" data-delta="-1">-1</button>
              <span class="trade-step-val" data-exp-buy-val="${res}">${qty}</span>
              <button class="trade-step-btn" data-exp-buy="${res}" data-delta="1">+1</button>
              <button class="trade-step-btn" data-exp-buy="${res}" data-delta="10">+10</button>
              <button class="trade-step-btn max-btn" data-exp-buy-max="${res}">滿</button>
            </div>
            <div class="cart-subtotal neg" data-exp-buy-sub="${res}">${qty > 0 ? `-${qty * buyPrice}💰` : '—'}</div>
          </div>
        </div>
      `;
    }).join('');

    bodyHtml = `
      <div class="staging-top-box">
        <div style="font-size:11px">🧭 <strong>自家遠征商隊：</strong>主動外銷領地商品（售價 1.25×），並從遠方礦區穩定買回石料、鐵礦、金礦與稀缺物資！</div>
        <div style="font-size:10px;color:var(--parchment-dim);margin-top:2px">
          同時可派 <strong>${expStats.activeCount}/${expStats.maxConcurrent}</strong> 隊 · 單程載量 <strong>${expStats.cargoCapacity}</strong> 格${expStats.hasBasketBonus ? '（含🧺編織籃 +25）' : ''} · 往返 <strong>${expStats.tripDays}</strong> 天
        </div>
      </div>
      ${activeHtml}
      <div class="trade-sec-title">💰 派遣外銷貨物 <small>（離鎮時扣貨，凱旋入帳 1.25× 金幣）</small></div>
      <div class="trade-list">${expSellRows}</div>
      <div class="trade-sec-title" style="margin-top:10px">⛏️ 遠方採購補給 <small>（克服後期礦脈枯竭，凱旋直接入庫）</small></div>
      <div class="trade-list">${expBuyRows}</div>
    `;
  } else if (tab === 'auto') {
    if (!stats.autoTradeUnlocked) {
      bodyHtml = `
        <div class="trade-empty-box">
          <div style="font-size:28px;margin-bottom:6px">🔒</div>
          <div><strong>自動貿易委託需驛站 Lv.2 解鎖</strong></div>
          <p style="font-size:11px;color:var(--parchment-dim);margin:6px 0 0">
            目前馬車驛站最高等級為 <strong>Lv.${stats.maxLevel}</strong>。<br/>
            請於地圖選取「🐎 馬車驛站」並升級至 <strong>Lv.2</strong>（開放每日 25 件自動額度 ＋ 2 位商人進駐）或 <strong>Lv.3</strong>（每日 50 件 ＋ 3 位商人）！
          </p>
        </div>
      `;
    } else {
      const trade = state.trade;
      const autoRows = TRADEABLE_RESOURCES.map((r) => {
        const m = RESOURCES[r];
        const cur = state.resources[r] ?? 0;
        const q = getTradeQuote(state, r);
        const rule = trade?.rules?.[r];
        const enabled = rule ? rule.enabled !== false : false;
        const sellStr = rule?.sellAbove !== undefined ? String(rule.sellAbove) : '關';
        const buyStr = rule?.buyBelow !== undefined ? String(rule.buyBelow) : '關';

        return `
          <div class="trade-row ${!enabled && rule ? 'auto-paused' : ''}" data-auto-row="${r}">
            <div class="trade-row-head">
              <div class="trade-title-part">
                <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                <span class="stage-badge muted" data-auto-inv="${r}">倉 ${cur}</span>
                <span style="font-size:10px;color:var(--parchment-dim)" data-auto-quote="${r}">+${q.sellPrice}/-${q.buyPrice}💰</span>
              </div>
              <button class="auto-toggle-btn ${enabled ? 'on' : 'off'}" data-auto-toggle="${r}">
                ${enabled ? '🟢 啟用' : '⏸️ 停用'}
              </button>
            </div>
            <div class="auto-rules-stack">
              <div class="auto-rule-item">
                <span class="auto-lbl">高於保留賣</span>
                <div class="trade-stepper">
                  <button class="trade-step-btn" data-auto-sell="${r}" data-delta="-10">-10</button>
                  <button class="trade-step-btn" data-auto-sell="${r}" data-delta="-1">-1</button>
                  <span class="trade-step-val" data-auto-sell-val="${r}">${sellStr}</span>
                  <button class="trade-step-btn" data-auto-sell="${r}" data-delta="1">+1</button>
                  <button class="trade-step-btn" data-auto-sell="${r}" data-delta="10">+10</button>
                </div>
              </div>
              <div class="auto-rule-item">
                <span class="auto-lbl">低於自動買</span>
                <div class="trade-stepper">
                  <button class="trade-step-btn" data-auto-buy="${r}" data-delta="-10">-10</button>
                  <button class="trade-step-btn" data-auto-buy="${r}" data-delta="-1">-1</button>
                  <span class="trade-step-val" data-auto-buy-val="${r}">${buyStr}</span>
                  <button class="trade-step-btn" data-auto-buy="${r}" data-delta="1">+1</button>
                  <button class="trade-step-btn" data-auto-buy="${r}" data-delta="10">+10</button>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="staging-top-box">
          <div style="font-size:11px">⚙️ <strong>自動貿易委託已解鎖（Lv.${stats.maxLevel}）：</strong>商隊駐留且有人值守時自動結算，每日額度 <strong>${stats.dailyQuota}</strong> 件。</div>
          <div style="font-size:10px;color:var(--parchment-dim);margin-top:2px">可用右側單項開關隨時暫停／恢復各物資委託，保留設定數值不歸零。</div>
        </div>
        <div class="trade-list">${autoRows}</div>
      `;
    }
  } else if (tab === 'wishlist') {
    const reqList = state.trade?.requestedResources ?? [];
    const wishMax = getMaxWishlistCount(state);
    const wishCards = TRADEABLE_RESOURCES.map((r) => {
      const m = RESOURCES[r];
      const active = reqList.includes(r);
      const cur = state.resources[r] ?? 0;
      const buyPrice = Math.max(2, Math.round((m.basePrice ?? 5) * 1.12));
      return `
        <button class="setup-opt ${active ? 'active' : ''}" data-wish-res="${r}" style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;text-align:left">
          <span>${m.htmlIcon} <strong>${m.name}</strong> <small style="opacity:0.75">(倉 ${cur})</small></span>
          <span style="font-size:11px">${active ? '✅ 已請求' : `~${buyPrice}💰`}</span>
        </button>
      `;
    }).join('');
    bodyHtml = `
      <div class="staging-top-box">
        <div style="font-size:11px">📜 <strong>進口許願清單（已選 ${reqList.length} / ${wishMax} 項）：</strong></div>
        <div style="font-size:10px;color:var(--parchment-dim);margin-top:2px">勾選您急需的物資，下次所有來訪商隊都會跨車隊分批優先攜帶（<strong>2.5× 擴大配額</strong>）。增建驛站可將請求格數擴增至 12 項！</div>
      </div>
      <div class="setup-grid setup-grid-2" style="margin-top:6px">${wishCards}</div>
    `;
  }

  const wishCount = state.trade?.requestedResources?.length ?? 0;
  const wishMax = getMaxWishlistCount(state);

  content.classList.add('modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>🐎 馬車驛站與商隊貿易</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div id="trade-merchant-banner" data-merchant-key="${merchantId}">
        ${buildMerchantBannerHtml(state, merchant?.id ?? null)}
      </div>
      <div class="modal-tabs" style="margin-top:6px">
        <button class="modal-tab ${tab === 'market' ? 'active' : ''}" data-trade-tab="market">🛒 外來商隊</button>
        <button class="modal-tab ${tab === 'expedition' ? 'active' : ''}" data-trade-tab="expedition">🧭 自家商隊${expStats.activeCount > 0 ? ` (${expStats.activeCount})` : ''}</button>
        <button class="modal-tab ${tab === 'wishlist' ? 'active' : ''}" data-trade-tab="wishlist">📜 許願 (${wishCount}/${wishMax})</button>
        <button class="modal-tab ${tab === 'auto' ? 'active' : ''}" data-trade-tab="auto">⚙️ 自動${stats.autoTradeUnlocked ? '' : '🔒'}</button>
      </div>
    </div>
    <div class="modal-scroll-body" id="trade-scroll-body">
      ${bodyHtml}
    </div>
    ${tab === 'market' && merchant ? buildCartFooterShell(state, cart, merchant.id) : ''}
    ${tab === 'expedition' ? buildExpeditionFooterShell(state, expCart) : ''}
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelectorAll<HTMLButtonElement>('[data-trade-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setTab(btn.dataset.tradeTab as TradeModalTab);
      renderTradeModal(content, deps);
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-wish-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.wishRes as ResourceType;
      deps.onPlayClick();
      deps.onToggleRequestedResource(res);
      renderTradeModal(content, deps);
    });
  });

  const updateMarketRowInPlace = (res: ResourceType, side: 'sell' | 'buy') => {
    const curState = deps.getState();
    const curM = resolveActiveMerchant(curState, deps.getSelectedMerchantId());
    if (!curM) return;
    const curCart = deps.getCart(curM.id);

    if (side === 'sell') {
      const demand = curM.buying.find((b) => b.resource === res);
      if (!demand) return;
      const avail = getAvailableSellStock(curState, res);
      const qty = Math.max(0, Math.min(curCart.sell[res] ?? 0, avail, demand.quotaRemaining));
      if (qty === 0) delete curCart.sell[res];
      else curCart.sell[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-sell-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-sell-sub="${res}"]`);
      const avEl = content.querySelector<HTMLElement>(`[data-msell-avail="${res}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-msell-quota="${res}"]`);

      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `+${qty * demand.price}💰` : '—';
      if (avEl) {
        avEl.textContent = `可賣 ${avail}`;
        avEl.className = `stage-badge ${avail > 0 ? 'ready' : 'empty'}`;
      }
      if (qEl) {
        qEl.textContent = `額度 ${demand.quotaRemaining}/${demand.quotaMax}`;
        qEl.className = `quota-badge ${demand.quotaRemaining <= 0 ? 'warn' : ''}`;
      }
    } else {
      const offer = curM.selling.find((s) => s.resource === res);
      if (!offer) return;
      const whQty = curState.resources[res] ?? 0;
      const qty = Math.max(0, Math.min(curCart.buy[res] ?? 0, offer.stock));
      if (qty === 0) delete curCart.buy[res];
      else curCart.buy[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-buy-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-buy-sub="${res}"]`);
      const stkEl = content.querySelector<HTMLElement>(`[data-mbuy-stock="${res}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-mbuy-wh="${res}"]`);

      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `-${qty * offer.price}💰` : '—';
      if (stkEl) {
        stkEl.textContent = `庫存 ${offer.stock}/${offer.maxStock}`;
        stkEl.className = `quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}`;
      }
      if (whEl) whEl.textContent = `倉庫 ${whQty}`;
    }
    patchFooterInPlace(content, curState, curCart, curM.id);
  };

  // Market sell steppers
  content.querySelectorAll<HTMLButtonElement>('[data-cart-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const curM = resolveActiveMerchant(curState, deps.getSelectedMerchantId());
      if (!curM) return;
      const curCart = deps.getCart(curM.id);
      const demand = curM.buying.find((b) => b.resource === res);
      if (!demand) return;
      const maxQty = Math.min(getAvailableSellStock(curState, res), demand.quotaRemaining);
      const next = Math.max(0, Math.min(maxQty, (curCart.sell[res] ?? 0) + delta));
      if (next <= 0) delete curCart.sell[res];
      else curCart.sell[res] = next;
      deps.setCart(curM.id, curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'sell');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cart-sell-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartSellMax as ResourceType;
      const curState = deps.getState();
      const curM = resolveActiveMerchant(curState, deps.getSelectedMerchantId());
      if (!curM) return;
      const curCart = deps.getCart(curM.id);
      const demand = curM.buying.find((b) => b.resource === res);
      if (!demand) return;
      const maxQty = Math.min(getAvailableSellStock(curState, res), demand.quotaRemaining);
      if (maxQty <= 0) delete curCart.sell[res];
      else curCart.sell[res] = maxQty;
      deps.setCart(curM.id, curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'sell');
    });
  });

  // Market buy steppers
  content.querySelectorAll<HTMLButtonElement>('[data-cart-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartBuy as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const curM = resolveActiveMerchant(curState, deps.getSelectedMerchantId());
      if (!curM) return;
      const curCart = deps.getCart(curM.id);
      const offer = curM.selling.find((s) => s.resource === res);
      if (!offer) return;
      const whSpace = Math.max(0, getWarehouseCapacity(curState) - getTotalStoredResources(curState));
      const maxQty = Math.min(offer.stock, whSpace);
      const next = Math.max(0, Math.min(maxQty, (curCart.buy[res] ?? 0) + delta));
      if (next <= 0) delete curCart.buy[res];
      else curCart.buy[res] = next;
      deps.setCart(curM.id, curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'buy');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cart-buy-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartBuyMax as ResourceType;
      const curState = deps.getState();
      const curM = resolveActiveMerchant(curState, deps.getSelectedMerchantId());
      if (!curM) return;
      const curCart = deps.getCart(curM.id);
      const offer = curM.selling.find((s) => s.resource === res);
      if (!offer) return;
      const whSpace = Math.max(0, getWarehouseCapacity(curState) - getTotalStoredResources(curState));
      const otherExpense = Object.entries(curCart.buy).reduce((acc, [k, q]) => {
        if (k === res || !q) return acc;
        const o = curM.selling.find((s) => s.resource === k);
        return acc + (o ? o.price * q : 0);
      }, 0);
      const afford = Math.max(0, Math.floor((curState.resources.gold - otherExpense) / offer.price));
      const maxQty = Math.max(0, Math.min(offer.stock, whSpace, afford));
      if (maxQty <= 0) delete curCart.buy[res];
      else curCart.buy[res] = maxQty;
      deps.setCart(curM.id, curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'buy');
    });
  });

  // Cart clear & confirm buttons
  content.querySelector('#trade-cart-clear')?.addEventListener('click', () => {
    const curM = resolveActiveMerchant(deps.getState(), deps.getSelectedMerchantId());
    if (!curM) return;
    deps.onPlayClick();
    const empty: TradeCart = { sell: {}, buy: {} };
    deps.setCart(curM.id, empty);
    refreshTradeModalLive(content, deps.getState(), empty, 'market', curM.id);
  });

  content.querySelector('#trade-cart-confirm')?.addEventListener('click', () => {
    const curM = resolveActiveMerchant(deps.getState(), deps.getSelectedMerchantId());
    if (!curM) return;
    const ok = deps.onExecuteCart(deps.getCart(curM.id), curM.id);
    if (ok) {
      const empty: TradeCart = { sell: {}, buy: {} };
      deps.setCart(curM.id, empty);
      const nextState = deps.getState();
      const stillThere = getVisitingMerchants(nextState).some((m) => m.id === curM.id);
      if (!stillThere) {
        deps.setSelectedMerchantId(null);
        renderTradeModal(content, deps);
      } else {
        refreshTradeModalLive(content, nextState, empty, 'market', curM.id);
      }
    }
  });

  // Expedition steppers & dispatch handlers
  const updateExpRowInPlace = (res: ResourceType, side: 'sell' | 'buy') => {
    const curState = deps.getState();
    const curCart = deps.getCart(EXPEDITION_CART_KEY);
    const { sellPrice, buyPrice } = getExpeditionPrice(curState, res);
    if (side === 'sell') {
      const qty = curCart.sell[res] ?? 0;
      const valEl = content.querySelector<HTMLElement>(`[data-exp-sell-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-exp-sell-sub="${res}"]`);
      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `+${qty * sellPrice}💰` : '—';
    } else {
      const qty = curCart.buy[res] ?? 0;
      const valEl = content.querySelector<HTMLElement>(`[data-exp-buy-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-exp-buy-sub="${res}"]`);
      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `-${qty * buyPrice}💰` : '—';
    }
    patchExpeditionFooterInPlace(content, curState, curCart);
  };

  content.querySelectorAll<HTMLButtonElement>('[data-exp-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.expSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const curCart = deps.getCart(EXPEDITION_CART_KEY);
      const es = getExpeditionStats(curState);
      const avail = getAvailableSellStock(curState, res);
      const otherSell = Object.entries(curCart.sell).reduce(
        (acc, [k, v]) => acc + (k === res ? 0 : Math.floor(v ?? 0)),
        0
      );
      const maxQty = Math.max(0, Math.min(avail, es.cargoCapacity - otherSell));
      const next = Math.max(0, Math.min(maxQty, (curCart.sell[res] ?? 0) + delta));
      if (next <= 0) delete curCart.sell[res];
      else curCart.sell[res] = next;
      deps.setCart(EXPEDITION_CART_KEY, curCart);
      deps.onPlayClick();
      updateExpRowInPlace(res, 'sell');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-exp-sell-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.expSellMax as ResourceType;
      const curState = deps.getState();
      const curCart = deps.getCart(EXPEDITION_CART_KEY);
      const es = getExpeditionStats(curState);
      const avail = getAvailableSellStock(curState, res);
      const otherSell = Object.entries(curCart.sell).reduce(
        (acc, [k, v]) => acc + (k === res ? 0 : Math.floor(v ?? 0)),
        0
      );
      const maxQty = Math.max(0, Math.min(avail, es.cargoCapacity - otherSell));
      if (maxQty <= 0) delete curCart.sell[res];
      else curCart.sell[res] = maxQty;
      deps.setCart(EXPEDITION_CART_KEY, curCart);
      deps.onPlayClick();
      updateExpRowInPlace(res, 'sell');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-exp-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.expBuy as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const curCart = deps.getCart(EXPEDITION_CART_KEY);
      const es = getExpeditionStats(curState);
      const otherBuy = Object.entries(curCart.buy).reduce(
        (acc, [k, v]) => acc + (k === res ? 0 : Math.floor(v ?? 0)),
        0
      );
      const maxByCap = Math.max(0, es.cargoCapacity - otherBuy);
      const next = Math.max(0, Math.min(maxByCap, (curCart.buy[res] ?? 0) + delta));
      if (next <= 0) delete curCart.buy[res];
      else curCart.buy[res] = next;
      deps.setCart(EXPEDITION_CART_KEY, curCart);
      deps.onPlayClick();
      updateExpRowInPlace(res, 'buy');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-exp-buy-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.expBuyMax as ResourceType;
      const curState = deps.getState();
      const curCart = deps.getCart(EXPEDITION_CART_KEY);
      const es = getExpeditionStats(curState);
      const { buyPrice } = getExpeditionPrice(curState, res);
      const otherBuy = Object.entries(curCart.buy).reduce(
        (acc, [k, v]) => acc + (k === res ? 0 : Math.floor(v ?? 0)),
        0
      );
      const maxByCap = Math.max(0, es.cargoCapacity - otherBuy);
      const whSpace = Math.max(0, getWarehouseCapacity(curState) - getTotalStoredResources(curState));
      const sellTotal = Object.values(curCart.sell).reduce((a, b) => a + Math.floor(b ?? 0), 0);
      const maxByWh = Math.max(0, whSpace + sellTotal - otherBuy);
      const otherGold = Object.entries(curCart.buy).reduce((acc, [k, v]) => {
        if (k === res || !v) return acc;
        return acc + getExpeditionPrice(curState, k as ResourceType).buyPrice * v;
      }, 0);
      const afford = Math.max(
        0,
        Math.floor((curState.resources.gold - es.baseEscortFee - otherGold) / (buyPrice + 0.5))
      );
      const maxQty = Math.max(0, Math.min(maxByCap, maxByWh, afford));
      if (maxQty <= 0) delete curCart.buy[res];
      else curCart.buy[res] = maxQty;
      deps.setCart(EXPEDITION_CART_KEY, curCart);
      deps.onPlayClick();
      updateExpRowInPlace(res, 'buy');
    });
  });

  content.querySelector('#exp-cart-clear')?.addEventListener('click', () => {
    deps.onPlayClick();
    const empty: TradeCart = { sell: {}, buy: {} };
    deps.setCart(EXPEDITION_CART_KEY, empty);
    renderTradeModal(content, deps);
  });

  content.querySelector('#exp-cart-confirm')?.addEventListener('click', () => {
    const ok = deps.onDispatchExpedition(deps.getCart(EXPEDITION_CART_KEY));
    if (ok) {
      deps.setCart(EXPEDITION_CART_KEY, { sell: {}, buy: {} });
      renderTradeModal(content, deps);
    }
  });

  // Auto-trade tab handlers (in-place updates only)
  const updateAutoRowInPlace = (res: ResourceType) => {
    const curState = deps.getState();
    const rule = curState.trade?.rules?.[res];
    const enabled = rule ? rule.enabled !== false : false;
    const rowEl = content.querySelector<HTMLElement>(`[data-auto-row="${res}"]`);
    const toggleBtn = content.querySelector<HTMLButtonElement>(`[data-auto-toggle="${res}"]`);
    const sellEl = content.querySelector<HTMLElement>(`[data-auto-sell-val="${res}"]`);
    const buyEl = content.querySelector<HTMLElement>(`[data-auto-buy-val="${res}"]`);
    if (rowEl) rowEl.classList.toggle('auto-paused', Boolean(rule) && !enabled);
    if (toggleBtn) {
      toggleBtn.className = `auto-toggle-btn ${enabled ? 'on' : 'off'}`;
      toggleBtn.textContent = enabled ? '🟢 啟用' : '⏸️ 停用';
    }
    if (sellEl) sellEl.textContent = rule?.sellAbove !== undefined ? String(rule.sellAbove) : '關';
    if (buyEl) buyEl.textContent = rule?.buyBelow !== undefined ? String(rule.buyBelow) : '關';
  };

  content.querySelectorAll<HTMLButtonElement>('[data-auto-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.autoToggle as ResourceType;
      deps.onPlayClick();
      deps.onToggleAutoRuleEnabled(res);
      updateAutoRowInPlace(res);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-auto-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.autoSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const rule = curState.trade?.rules?.[res] ?? {};
      const nextSell = Math.max(0, (rule.sellAbove ?? 0) + delta);
      deps.onPlayClick();
      deps.onSetAutoRule(res, nextSell > 0 ? nextSell : undefined, rule.buyBelow);
      updateAutoRowInPlace(res);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-auto-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.autoBuy as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const rule = curState.trade?.rules?.[res] ?? {};
      const nextBuy = Math.max(0, (rule.buyBelow ?? 0) + delta);
      deps.onPlayClick();
      deps.onSetAutoRule(res, rule.sellAbove, nextBuy > 0 ? nextBuy : undefined);
      updateAutoRowInPlace(res);
    });
  });
}

/**
 * In-place live refresh for open TradeModal: NEVER replaces #trade-scroll-body or resets scrollTop!
 */
export function refreshTradeModalLive(
  content: HTMLElement,
  state: GameState,
  cart: TradeCart,
  tab: TradeModalTab,
  selectedMerchantId: string | null
): void {
  const banner = content.querySelector<HTMLElement>('#trade-merchant-banner');
  const merchant = resolveActiveMerchant(state, selectedMerchantId);
  if (banner) {
    banner.setAttribute('data-merchant-key', merchant?.id ?? 'none');
    banner.innerHTML = buildMerchantBannerHtml(state, merchant?.id ?? null);
  }

  if (tab === 'market' && merchant) {
    for (const demand of merchant.buying) {
      const res = demand.resource;
      const avail = getAvailableSellStock(state, res);
      const qty = Math.max(0, Math.min(cart.sell[res] ?? 0, avail, demand.quotaRemaining));
      if (qty === 0) delete cart.sell[res];
      else cart.sell[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-sell-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-sell-sub="${res}"]`);
      const avEl = content.querySelector<HTMLElement>(`[data-msell-avail="${res}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-msell-quota="${res}"]`);
      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `+${qty * demand.price}💰` : '—';
      if (avEl) {
        avEl.textContent = `可賣 ${avail}`;
        avEl.className = `stage-badge ${avail > 0 ? 'ready' : 'empty'}`;
      }
      if (qEl) {
        qEl.textContent = `額度 ${demand.quotaRemaining}/${demand.quotaMax}`;
        qEl.className = `quota-badge ${demand.quotaRemaining <= 0 ? 'warn' : ''}`;
      }
    }

    for (const offer of merchant.selling) {
      const res = offer.resource;
      const whQty = state.resources[res] ?? 0;
      const qty = Math.max(0, Math.min(cart.buy[res] ?? 0, offer.stock));
      if (qty === 0) delete cart.buy[res];
      else cart.buy[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-buy-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-buy-sub="${res}"]`);
      const stkEl = content.querySelector<HTMLElement>(`[data-mbuy-stock="${res}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-mbuy-wh="${res}"]`);
      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `-${qty * offer.price}💰` : '—';
      if (stkEl) {
        stkEl.textContent = `庫存 ${offer.stock}/${offer.maxStock}`;
        stkEl.className = `quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}`;
      }
      if (whEl) whEl.textContent = `倉庫 ${whQty}`;
    }

    patchFooterInPlace(content, state, cart, merchant.id);
  } else if (tab === 'expedition') {
    for (const r of TRADEABLE_RESOURCES) {
      const avEl = content.querySelector<HTMLElement>(`[data-esell-avail="${r}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-ebuy-wh="${r}"]`);
      if (avEl) avEl.textContent = `可派 ${getAvailableSellStock(state, r)}`;
      if (whEl) whEl.textContent = `倉庫 ${state.resources[r] ?? 0}`;
    }
    patchExpeditionFooterInPlace(content, state, cart);
  } else if (tab === 'auto') {
    for (const r of TRADEABLE_RESOURCES) {
      const invEl = content.querySelector<HTMLElement>(`[data-auto-inv="${r}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-auto-quote="${r}"]`);
      if (invEl) invEl.textContent = `倉 ${state.resources[r] ?? 0}`;
      if (qEl) {
        const q = getTradeQuote(state, r);
        qEl.textContent = `+${q.sellPrice}/-${q.buyPrice}💰`;
      }
    }
  }
}
