import { GameState, ResourceType, TradeCart, VisitingMerchant } from '../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../simulation/BuildingSystem';
import {
  EXPEDITION_IMPORT_POOL,
  getAutoExpeditionConfig,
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
import { preserveModalScroll } from './modalUtils';
import { escapeHtml } from '../escapeHtml';

export type TradeModalTab = 'market' | 'expedition' | 'auto' | 'wishlist';
export type TradeMarketSubTab = 'sell' | 'buy';
export type TradeExpeditionSubTab = 'sell' | 'buy' | 'auto';

const EXPEDITION_CART_KEY = '__expedition__';

export interface TradeModalDeps {
  getState: () => GameState;
  getTab: () => TradeModalTab;
  setTab: (t: TradeModalTab) => void;
  getMarketSubTab: () => TradeMarketSubTab;
  setMarketSubTab: (st: TradeMarketSubTab) => void;
  getExpeditionSubTab: () => TradeExpeditionSubTab;
  setExpeditionSubTab: (st: TradeExpeditionSubTab) => void;
  getHelpOpen: () => boolean;
  setHelpOpen: (open: boolean) => void;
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
  onSetAutoExpeditionEnabled: (enabled: boolean) => void;
  onSetAutoExpeditionReserveGold: (gold: number) => void;
  onSetAutoExpeditionRule: (
    mode: 'sell' | 'buy',
    res: ResourceType,
    threshold: number | undefined
  ) => void;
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

function buildPendingDetailHtml(state: GameState): string {
  const deliveries = (state.trade?.pendingDeliveries ?? []).filter((d) => d.qtyRemaining > 0);
  if (deliveries.length === 0) return '';
  const items = deliveries
    .map((d) => `${RESOURCES[d.resource].icon}${RESOURCES[d.resource].name}×${d.qtyRemaining}`)
    .join('、');
  return `<div>🚚 <strong>待運交貨</strong>（關窗後自動搬往驛站撥款）：${items}</div>`;
}

function buildHelpDrawerHtml(
  state: GameState,
  selectedId: string | null,
  helpOpen: boolean
): string {
  const stats = getTradingPostStats(state);
  const expStats = getExpeditionStats(state);
  const merchant = resolveActiveMerchant(state, selectedId);
  const pendingHtml = buildPendingDetailHtml(state);

  const merchantNote = merchant
    ? `<div>🐎 <strong>${merchant.title}「${merchant.name}」：</strong>${merchant.desc}</div>`
    : `<div>🛤️ <strong>外來商隊動向：</strong>商隊每次停留 2 天，關窗後時間恢復推進；無商隊時仍可使用「🧭 自家商隊」主動派隊出征。</div>`;

  const capFormula =
    stats.builtCount > 0
      ? `<div>🧭 <strong>自家商隊運力公式：</strong>基礎 60 + 驛站等級 +${Math.max(0, stats.maxLevel - 1) * 35} + 駐守人力 +${Math.max(0, stats.mannedCount - 1) * 30} + 🧺編織籃 ${expStats.hasBasketBonus ? '+25 ✅' : '+0 (缺籃)'} + 🛞推車 ${expStats.hasCartBonus ? '+50 ✅' : '+0 (缺推車)'} ＝ <strong>${expStats.cargoCapacity}</strong> 格</div>`
      : `<div>🐎 <strong>尚未建置馬車驛站：</strong>興建並指派人員後，可接待最多 4 隊外來商隊與派出自家遠征車隊（Lv.2 解鎖每日自動貿易委託）。</div>`;

  return `
    <div class="trade-help-drawer ${helpOpen ? '' : 'hidden'}" id="trade-help-drawer">
      ${merchantNote}
      ${pendingHtml}
      ${capFormula}
      <div>📜 <strong>許願與自動系統：</strong>許願清單最多 ${getMaxWishlistCount(state)} 項，可提升來訪商隊 2.5× 攜帶配額；「🧭 自家商隊 → 🤖 自動派遣」支援設定每日自動外銷與礦產採購條件並保留緊急金幣。</div>
    </div>
  `;
}

function buildMerchantBannerHtml(
  state: GameState,
  selectedId: string | null,
  helpOpen: boolean
): string {
  const trade = state.trade;
  const stats = getTradingPostStats(state);
  const merchants = getVisitingMerchants(state);
  const merchant = resolveActiveMerchant(state, selectedId);
  const helpBtn = `<button class="trade-help-btn ${helpOpen ? 'active' : ''}" id="btn-trade-help" title="貿易詳細說明與待運清單">?</button>`;

  if (stats.builtCount <= 0) {
    return `
      <div class="merchant-banner compact away">
        <div class="trade-banner-top">
          <strong>🐎 尚未興建馬車驛站</strong>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="quota-badge warn">⏸️ 交易暫停計時中</span>
            ${helpBtn}
          </div>
        </div>
        <div class="trade-banner-sub">
          <span>請先興建「🐎 馬車驛站」並指派人力</span>
          <span>🏛️ 倉庫 ${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</span>
          <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
        </div>
      </div>
    `;
  }

  if (merchant) {
    const daysLeft = Math.max(0, merchant.departureDay - state.day);
    const leaveText = merchant.awaitingDeparture
      ? `⏳ 待交貨啟程`
      : `第 ${merchant.departureDay} 天啟程 (剩${daysLeft}天)`;
    const staffedBadge =
      stats.mannedCount > 0
        ? `<span class="quota-badge ok">⏸️ 暫停 · Lv.${stats.maxLevel}</span>`
        : `<span class="quota-badge warn">⚠️ 缺驛站人力</span>`;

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
      <div class="merchant-banner compact visiting">
        <div class="trade-banner-top">
          <span><strong>${merchant.title}「${merchant.name}」</strong></span>
          <div style="display:flex;align-items:center;gap:6px">
            ${staffedBadge}
            ${helpBtn}
          </div>
        </div>
        <div class="trade-banner-sub">
          <span>${leaveText}</span>
          <span>📦 待運 ${getPendingDeliveryQty(state)}/${stats.stagingCapacity}</span>
          <span>🏛️ 倉庫 ${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</span>
          <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
        </div>
        ${switcherHtml}
      </div>
    `;
  }

  const nextDay = trade?.nextArrivalDay ?? state.day + 1;
  const eta = Math.max(1, nextDay - state.day);
  return `
    <div class="merchant-banner compact away">
      <div class="trade-banner-top">
        <strong>🛤️ 目前無外來商隊駐留</strong>
        <div style="display:flex;align-items:center;gap:6px">
          <span class="quota-badge">⏸️ 預計第 ${nextDay} 天抵達 (剩${eta}天)</span>
          ${helpBtn}
        </div>
      </div>
      <div class="trade-banner-sub">
        <span>🐎 驛站 Lv.${stats.maxLevel}（上限 ${stats.maxMerchants} 商 / 容 ${stats.stagingCapacity}）</span>
        <span>🏛️ 倉庫 ${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</span>
        <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
      </div>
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
      statusEl.innerHTML = `<span class="cf-hint warn">⚠️ ${escapeHtml(pv.blockReason ?? '無法成交')}</span>`;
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
      statusEl.innerHTML = `<span class="cf-hint warn">⚠️ ${escapeHtml(pv.blockReason ?? '無法派遣')}</span>`;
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

const tradeModalDepsMap = new WeakMap<HTMLElement, TradeModalDeps>();
const tradeModalDelegatedBound = new WeakSet<HTMLElement>();

export function renderTradeModal(content: HTMLElement, deps: TradeModalDeps): void {
  tradeModalDepsMap.set(content, deps);
  if (!tradeModalDelegatedBound.has(content)) {
    tradeModalDelegatedBound.add(content);
    content.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const curDeps = tradeModalDepsMap.get(content);
      if (!curDeps) return;

      const helpBtn = target?.closest<HTMLButtonElement>('#btn-trade-help');
      if (helpBtn) {
        curDeps.onPlayClick();
        const nextOpen = !curDeps.getHelpOpen();
        curDeps.setHelpOpen(nextOpen);
        helpBtn.classList.toggle('active', nextOpen);
        content.querySelector('#trade-help-drawer')?.classList.toggle('hidden', !nextOpen);
        return;
      }

      const pickBtn = target?.closest<HTMLButtonElement>('[data-pick-merchant]');
      if (pickBtn) {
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
  const marketSub = deps.getMarketSubTab();
  const expSub = deps.getExpeditionSubTab();
  const helpOpen = deps.getHelpOpen();
  const stats = getTradingPostStats(state);
  const expStats = getExpeditionStats(state);
  const merchant = resolveActiveMerchant(state, deps.getSelectedMerchantId());
  if (merchant && deps.getSelectedMerchantId() !== merchant.id) {
    deps.setSelectedMerchantId(merchant.id);
  }
  const merchantId = merchant?.id ?? 'none';
  const cart = merchant ? deps.getCart(merchant.id) : { sell: {}, buy: {} };
  const expCart = deps.getCart(EXPEDITION_CART_KEY);

  let stickySubHtml = '';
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
      const sellCount = Object.values(cart.sell).filter((v) => (v ?? 0) > 0).length;
      const buyCount = Object.values(cart.buy).filter((v) => (v ?? 0) > 0).length;
      stickySubHtml = `
        <div class="trade-subtabs">
          <button class="trade-subtab ${marketSub === 'sell' ? 'active' : ''}" data-market-sub="sell">
            💰 賣出給商隊${sellCount > 0 ? ` (${sellCount})` : ''}
          </button>
          <button class="trade-subtab ${marketSub === 'buy' ? 'active' : ''}" data-market-sub="buy">
            🛒 向商隊採購${buyCount > 0 ? ` (${buyCount})` : ''}
          </button>
        </div>
      `;

      if (marketSub === 'sell') {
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
        bodyHtml = `<div class="trade-list">${sellRows}</div>`;
      } else {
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
        bodyHtml = `<div class="trade-list">${buyRows}</div>`;
      }
    }
  } else if (tab === 'expedition') {
    const autoExpCfg = getAutoExpeditionConfig(state);
    const expSellCount = Object.values(expCart.sell).filter((v) => (v ?? 0) > 0).length;
    const expBuyCount = Object.values(expCart.buy).filter((v) => (v ?? 0) > 0).length;
    stickySubHtml = `
      <div class="trade-subtabs">
        <button class="trade-subtab ${expSub === 'sell' ? 'active' : ''}" data-exp-sub="sell">
          💰 派遣外銷${expSellCount > 0 ? ` (${expSellCount})` : ''}
        </button>
        <button class="trade-subtab ${expSub === 'buy' ? 'active' : ''}" data-exp-sub="buy">
          ⛏️ 遠方採購${expBuyCount > 0 ? ` (${expBuyCount})` : ''}
        </button>
        <button class="trade-subtab ${expSub === 'auto' ? 'active' : ''}" data-exp-sub="auto">
          🤖 自動派遣${autoExpCfg.enabled ? ' 🟢' : ''}
        </button>
      </div>
    `;

    const activeExps = state.trade?.activeExpeditions ?? [];
    const activeHtml =
      activeExps.length > 0
        ? `<div class="staging-top-box" style="margin-bottom:6px;border-color:rgba(250,204,21,0.5)">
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
                return `<div style="font-size:10.5px;margin-top:2px">• 「${ex.leaderName || `第 ${i + 1}`}隊」（剩 ${daysLeft} 天 / 第 ${ex.returnDay} 天凱旋）：${[sellTxt, buyTxt].filter(Boolean).join(' · ')}</div>`;
              })
              .join('')}
          </div>`
        : '';

    const bonusTags = [
      expStats.hasBasketBonus ? '🧺+25' : '',
      expStats.hasCartBonus ? '🛞+50' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const compactStatsHtml = `
      <div class="trade-exp-compact-bar">
        <span>🧭 同時可派 <strong>${expStats.activeCount}/${expStats.maxConcurrent}</strong> 隊</span>
        <span>📦 單程載量 <strong>${expStats.cargoCapacity}</strong> 格${bonusTags ? `（含 ${bonusTags}）` : ''}</span>
        <span>⏱️ 往返 <strong>${expStats.tripDays}</strong> 天</span>
      </div>
    `;

    if (expSub === 'sell') {
      const expSellCandidates = TRADEABLE_RESOURCES.filter(
        (r) => getAvailableSellStock(state, r) > 0 || (expCart.sell[r] ?? 0) > 0
      );
      const expSellRows =
        expSellCandidates.length === 0
          ? `<div class="setting-sub trade-span-all" style="padding:10px 2px">目前倉庫尚無可外銷的存貨（可切換至「⛏️ 遠方採購」買回稀缺礦產）。</div>`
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

      bodyHtml = `
        ${compactStatsHtml}
        ${activeHtml}
        <div class="trade-list">${expSellRows}</div>
      `;
    } else if (expSub === 'buy') {
      const expBuyRows = EXPEDITION_BUY_ORDER.map((res) => {
        const m = RESOURCES[res];
        const whQty = state.resources[res] ?? 0;
        const qty = expCart.buy[res] ?? 0;
        const { buyPrice } = getExpeditionPrice(state, res);
        const isOre =
          res === 'stone' ||
          res === 'iron_ore' ||
          res === 'gold_ore' ||
          res === 'clay' ||
          res === 'iron_ingot' ||
          res === 'charcoal';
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
        ${compactStatsHtml}
        ${activeHtml}
        <div class="trade-list">${expBuyRows}</div>
      `;
    } else {
      // Auto Expedition Sub-tab
      const cfg = getAutoExpeditionConfig(state);
      const sellRuleRows = TRADEABLE_RESOURCES.map((res) => {
        const m = RESOURCES[res];
        const cur = getAvailableSellStock(state, res);
        const val = cfg.sellAbove[res];
        const valStr = val !== undefined ? String(val) : '關';
        const { sellPrice } = getExpeditionPrice(state, res);
        return `
          <div class="trade-row">
            <div class="trade-row-head">
              <div class="trade-title-part">
                <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                <span class="stage-badge muted">可派 ${cur}</span>
                <span style="font-size:10px;color:var(--parchment-dim)">+${sellPrice}💰</span>
              </div>
            </div>
            <div class="auto-rule-item" style="margin-top:4px">
              <span class="auto-lbl">高於自動外銷</span>
              <div class="trade-stepper">
                <button class="trade-step-btn" data-aexp-sell="${res}" data-delta="-10">-10</button>
                <button class="trade-step-btn" data-aexp-sell="${res}" data-delta="-1">-1</button>
                <span class="trade-step-val" data-aexp-sell-val="${res}">${valStr}</span>
                <button class="trade-step-btn" data-aexp-sell="${res}" data-delta="1">+1</button>
                <button class="trade-step-btn" data-aexp-sell="${res}" data-delta="10">+10</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      const buyRuleRows = EXPEDITION_BUY_ORDER.map((res) => {
        const m = RESOURCES[res];
        const wh = state.resources[res] ?? 0;
        const val = cfg.buyBelow[res];
        const valStr = val !== undefined ? String(val) : '關';
        const { buyPrice } = getExpeditionPrice(state, res);
        return `
          <div class="trade-row">
            <div class="trade-row-head">
              <div class="trade-title-part">
                <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                <span class="stage-badge muted">倉 ${wh}</span>
                <span style="font-size:10px;color:var(--parchment-dim)">-${buyPrice}💰</span>
              </div>
            </div>
            <div class="auto-rule-item" style="margin-top:4px">
              <span class="auto-lbl">低於自動採購</span>
              <div class="trade-stepper">
                <button class="trade-step-btn" data-aexp-buy="${res}" data-delta="-10">-10</button>
                <button class="trade-step-btn" data-aexp-buy="${res}" data-delta="-1">-1</button>
                <span class="trade-step-val" data-aexp-buy-val="${res}">${valStr}</span>
                <button class="trade-step-btn" data-aexp-buy="${res}" data-delta="1">+1</button>
                <button class="trade-step-btn" data-aexp-buy="${res}" data-delta="10">+10</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        ${compactStatsHtml}
        <div class="staging-top-box" style="margin-bottom:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div>
              <div style="font-size:11.5px;font-weight:700">🤖 每日自動派出自家商隊</div>
              <div style="font-size:10px;color:var(--parchment-dim)">每日結算時若驛站有空餘商隊名額，依下方條件自動出征並守住保留金幣。</div>
            </div>
            <button class="auto-toggle-btn ${cfg.enabled ? 'on' : 'off'}" id="btn-auto-exp-toggle">
              ${cfg.enabled ? '🟢 已啟用自動派遣' : '⏸️ 尚未啟用'}
            </button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px dashed rgba(180,138,86,0.3)">
            <span style="font-size:11px">💰 鎮庫最低保留金幣（低於不代購／不扣護衛費）</span>
            <div class="trade-stepper">
              <button class="trade-step-btn" data-aexp-reserve="-50">-50</button>
              <button class="trade-step-btn" data-aexp-reserve="-10">-10</button>
              <span class="trade-step-val" id="aexp-reserve-val">${cfg.minReserveGold}💰</span>
              <button class="trade-step-btn" data-aexp-reserve="10">+10</button>
              <button class="trade-step-btn" data-aexp-reserve="50">+50</button>
            </div>
          </div>
        </div>
        <div class="trade-sec-title">💰 自動外銷條件 <small>（可賣庫存超過此門檻時順路外銷）</small></div>
        <div class="trade-list">${sellRuleRows}</div>
        <div class="trade-sec-title" style="margin-top:10px">⛏️ 自動採購條件 <small>（倉庫低於此目標時自動購回補足）</small></div>
        <div class="trade-list">${buyRuleRows}</div>
      `;
    }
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
        <div class="staging-top-box" style="margin-bottom:6px">
          <div style="font-size:11px">⚙️ <strong>外來商隊自動委託（Lv.${stats.maxLevel}）：</strong>每日額度 <strong>${stats.dailyQuota}</strong> 件；調整即生效不跳頂。</div>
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
          <span style="font-size:11px" data-wish-status="${r}">${active ? '✅ 已請求' : `~${buyPrice}💰`}</span>
        </button>
      `;
    }).join('');
    bodyHtml = `
      <div class="staging-top-box">
        <div style="font-size:11px">📜 <strong>進口許願清單（<span id="trade-wish-header-count">已選 ${reqList.length} / ${wishMax} 項</span>）：</strong></div>
        <div style="font-size:10px;color:var(--parchment-dim);margin-top:2px">勾選急需物資後，所有來訪商隊都會跨車隊分批優先攜帶（<strong>2.5× 擴大配額</strong>）。點擊即切換且維持目前捲動位置。</div>
      </div>
      <div class="setup-grid setup-grid-2" style="margin-top:6px">${wishCards}</div>
    `;
  }

  const wishCount = state.trade?.requestedResources?.length ?? 0;
  const wishMax = getMaxWishlistCount(state);

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>🐎 馬車驛站與商隊貿易</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div id="trade-merchant-banner" data-merchant-key="${merchantId}">
        ${buildMerchantBannerHtml(state, merchant?.id ?? null, helpOpen)}
      </div>
      ${buildHelpDrawerHtml(state, merchant?.id ?? null, helpOpen)}
      <div class="modal-tabs" style="margin-top:4px">
        <button class="modal-tab ${tab === 'market' ? 'active' : ''}" data-trade-tab="market">🛒 外來商隊</button>
        <button class="modal-tab ${tab === 'expedition' ? 'active' : ''}" data-trade-tab="expedition">🧭 自家商隊${expStats.activeCount > 0 ? ` (${expStats.activeCount})` : ''}</button>
        <button class="modal-tab ${tab === 'wishlist' ? 'active' : ''}" data-trade-tab="wishlist">📜 許願 (<span id="trade-wish-tab-count">${wishCount}/${wishMax}</span>)</button>
        <button class="modal-tab ${tab === 'auto' ? 'active' : ''}" data-trade-tab="auto">⚙️ 自動${stats.autoTradeUnlocked ? '' : '🔒'}</button>
      </div>
      ${stickySubHtml}
    </div>
    <div class="modal-scroll-body" id="trade-scroll-body">
      ${bodyHtml}
    </div>
    ${tab === 'market' && merchant ? buildCartFooterShell(state, cart, merchant.id) : ''}
    ${tab === 'expedition' && expSub !== 'auto' ? buildExpeditionFooterShell(state, expCart) : ''}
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

  content.querySelectorAll<HTMLButtonElement>('[data-market-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setMarketSubTab(btn.dataset.marketSub as TradeMarketSubTab);
      renderTradeModal(content, deps);
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-exp-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setExpeditionSubTab(btn.dataset.expSub as TradeExpeditionSubTab);
      renderTradeModal(content, deps);
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  // In-place Wishlist toggling: ZERO full re-render, ZERO scroll-jump!
  content.querySelectorAll<HTMLButtonElement>('[data-wish-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.wishRes as ResourceType;
      deps.onPlayClick();
      deps.onToggleRequestedResource(res);
      const nextState = deps.getState();
      const nextList = nextState.trade?.requestedResources ?? [];
      const maxC = getMaxWishlistCount(nextState);
      const tabCnt = content.querySelector('#trade-wish-tab-count');
      const hdrCnt = content.querySelector('#trade-wish-header-count');
      if (tabCnt) tabCnt.textContent = `${nextList.length}/${maxC}`;
      if (hdrCnt) hdrCnt.textContent = `已選 ${nextList.length} / ${maxC} 項`;
      content.querySelectorAll<HTMLButtonElement>('[data-wish-res]').forEach((wBtn) => {
        const wr = wBtn.dataset.wishRes as ResourceType;
        const isActive = nextList.includes(wr);
        wBtn.classList.toggle('active', isActive);
        const statusEl = wBtn.querySelector<HTMLElement>(`[data-wish-status="${wr}"]`);
        if (statusEl) {
          const buyPrice = Math.max(2, Math.round((RESOURCES[wr].basePrice ?? 5) * 1.12));
          statusEl.textContent = isActive ? '✅ 已請求' : `~${buyPrice}💰`;
        }
      });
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
    refreshTradeModalLive(content, deps.getState(), empty, 'market', curM.id, deps.getHelpOpen());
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
        preserveModalScroll(content, () => renderTradeModal(content, deps));
      } else {
        refreshTradeModalLive(content, nextState, empty, 'market', curM.id, deps.getHelpOpen());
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
    preserveModalScroll(content, () => renderTradeModal(content, deps));
  });

  content.querySelector('#exp-cart-confirm')?.addEventListener('click', () => {
    const ok = deps.onDispatchExpedition(deps.getCart(EXPEDITION_CART_KEY));
    if (ok) {
      deps.setCart(EXPEDITION_CART_KEY, { sell: {}, buy: {} });
      preserveModalScroll(content, () => renderTradeModal(content, deps));
    }
  });

  // Auto-Expedition in-place handlers (ZERO scroll jump!)
  content.querySelector('#btn-auto-exp-toggle')?.addEventListener('click', () => {
    deps.onPlayClick();
    const curCfg = getAutoExpeditionConfig(deps.getState());
    const next = !curCfg.enabled;
    deps.onSetAutoExpeditionEnabled(next);
    const toggleBtn = content.querySelector<HTMLButtonElement>('#btn-auto-exp-toggle');
    if (toggleBtn) {
      toggleBtn.className = `auto-toggle-btn ${next ? 'on' : 'off'}`;
      toggleBtn.textContent = next ? '🟢 已啟用自動派遣' : '⏸️ 尚未啟用';
    }
    const subBtn = content.querySelector<HTMLButtonElement>('[data-exp-sub="auto"]');
    if (subBtn) subBtn.textContent = `🤖 自動派遣${next ? ' 🟢' : ''}`;
  });

  content.querySelectorAll<HTMLButtonElement>('[data-aexp-reserve]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const delta = Number(btn.dataset.aexpReserve);
      const cur = getAutoExpeditionConfig(deps.getState()).minReserveGold;
      const next = Math.max(0, cur + delta);
      deps.onSetAutoExpeditionReserveGold(next);
      const valEl = content.querySelector('#aexp-reserve-val');
      if (valEl) valEl.textContent = `${next}💰`;
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-aexp-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.aexpSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const cfg = getAutoExpeditionConfig(deps.getState());
      const next = Math.max(0, (cfg.sellAbove[res] ?? 0) + delta);
      deps.onPlayClick();
      deps.onSetAutoExpeditionRule('sell', res, next > 0 ? next : undefined);
      const valEl = content.querySelector(`[data-aexp-sell-val="${res}"]`);
      if (valEl) valEl.textContent = next > 0 ? String(next) : '關';
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-aexp-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.aexpBuy as ResourceType;
      const delta = Number(btn.dataset.delta);
      const cfg = getAutoExpeditionConfig(deps.getState());
      const next = Math.max(0, (cfg.buyBelow[res] ?? 0) + delta);
      deps.onPlayClick();
      deps.onSetAutoExpeditionRule('buy', res, next > 0 ? next : undefined);
      const valEl = content.querySelector(`[data-aexp-buy-val="${res}"]`);
      if (valEl) valEl.textContent = next > 0 ? String(next) : '關';
    });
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
  selectedMerchantId: string | null,
  helpOpen = false
): void {
  const banner = content.querySelector<HTMLElement>('#trade-merchant-banner');
  const merchant = resolveActiveMerchant(state, selectedMerchantId);
  if (banner) {
    banner.setAttribute('data-merchant-key', merchant?.id ?? 'none');
    banner.innerHTML = buildMerchantBannerHtml(state, merchant?.id ?? null, helpOpen);
  }
  const drawer = content.querySelector<HTMLElement>('#trade-help-drawer');
  if (drawer) {
    const tmp = document.createElement('div');
    tmp.innerHTML = buildHelpDrawerHtml(state, merchant?.id ?? null, helpOpen).trim();
    const freshDrawer = tmp.firstElementChild;
    if (freshDrawer) {
      drawer.innerHTML = freshDrawer.innerHTML;
      drawer.classList.toggle('hidden', !helpOpen);
    }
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
