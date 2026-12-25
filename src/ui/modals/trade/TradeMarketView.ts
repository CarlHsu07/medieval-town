import { GameState, ResourceType, TradeCart, VisitingMerchant } from '../../../core/types';
import { RESOURCES } from '../../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../../simulation/BuildingSystem';
import {
  getAvailableSellStock,
  getVisitingMerchants,
} from '../../../simulation/TradeSystem';
import { preserveModalScroll } from '../modalUtils';
import {
  TradeMarketSubTab,
  TradeModalDeps,
  patchFooterInPlace,
  resolveActiveMerchant,
} from './TradeShared';

export function buildMarketTabHtml(
  state: GameState,
  merchant: VisitingMerchant | null,
  marketSub: TradeMarketSubTab,
  cart: TradeCart
): { stickySubHtml: string; bodyHtml: string } {
  let stickySubHtml = '';
  let bodyHtml = '';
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

  return { stickySubHtml, bodyHtml };
}

export function bindMarketTabHandlers(
  content: HTMLElement,
  deps: TradeModalDeps,
  rerender: () => void,
  refreshLive: (state: GameState, cart: TradeCart, merchantId: string) => void
): void {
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
    refreshLive(deps.getState(), empty, curM.id);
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
        preserveModalScroll(content, rerender);
      } else {
        refreshLive(nextState, empty, curM.id);
      }
    }
  });

}
