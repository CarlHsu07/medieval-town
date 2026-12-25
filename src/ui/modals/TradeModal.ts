import { GameState, TradeCart } from '../../core/types';
import {
  getAvailableSellStock,
  getExpeditionStats,
  getMaxWishlistCount,
  getTradeQuote,
  getTradingPostStats,
} from '../../simulation/TradeSystem';
import {
  EXPEDITION_CART_KEY,
  TRADEABLE_RESOURCES,
  TradeExpeditionSubTab,
  TradeMarketSubTab,
  TradeModalDeps,
  TradeModalTab,
  buildCartFooterShell,
  buildExpeditionFooterShell,
  buildHelpDrawerHtml,
  buildMerchantBannerHtml,
  patchExpeditionFooterInPlace,
  patchFooterInPlace,
  resolveActiveMerchant,
} from './trade/TradeShared';
import { bindMarketTabHandlers, buildMarketTabHtml } from './trade/TradeMarketView';
import { bindExpeditionTabHandlers, buildExpeditionTabHtml } from './trade/TradeExpeditionView';
import { bindAutoTabHandlers, buildAutoTabHtml } from './trade/TradeAutoView';
import { bindWishlistTabHandlers, buildWishlistTabHtml } from './trade/TradeWishlistView';

export type { TradeExpeditionSubTab, TradeMarketSubTab, TradeModalDeps, TradeModalTab };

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
    const view = buildMarketTabHtml(state, merchant, marketSub, cart);
    stickySubHtml = view.stickySubHtml;
    bodyHtml = view.bodyHtml;
  } else if (tab === 'expedition') {
    const view = buildExpeditionTabHtml(state, expSub, expCart);
    stickySubHtml = view.stickySubHtml;
    bodyHtml = view.bodyHtml;
  } else if (tab === 'auto') {
    bodyHtml = buildAutoTabHtml(state, stats);
  } else if (tab === 'wishlist') {
    bodyHtml = buildWishlistTabHtml(state);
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

  const rerender = () => renderTradeModal(content, deps);

  content.querySelectorAll<HTMLButtonElement>('[data-trade-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setTab(btn.dataset.tradeTab as TradeModalTab);
      rerender();
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-market-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setMarketSubTab(btn.dataset.marketSub as TradeMarketSubTab);
      rerender();
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-exp-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setExpeditionSubTab(btn.dataset.expSub as TradeExpeditionSubTab);
      rerender();
      content.querySelector('#trade-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  bindWishlistTabHandlers(content, deps);
  bindMarketTabHandlers(content, deps, rerender, (nextState, nextCart, mId) => {
    refreshTradeModalLive(content, nextState, nextCart, 'market', mId, deps.getHelpOpen());
  });
  bindExpeditionTabHandlers(content, deps, rerender);
  bindAutoTabHandlers(content, deps);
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
