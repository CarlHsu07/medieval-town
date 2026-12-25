import { GameState, ResourceType, TradeCart } from '../../../core/types';
import { RESOURCES } from '../../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../../simulation/BuildingSystem';
import {
  getAutoExpeditionConfig,
  getAvailableSellStock,
  getExpeditionPrice,
  getExpeditionStats,
} from '../../../simulation/TradeSystem';
import { preserveModalScroll } from '../modalUtils';
import {
  EXPEDITION_BUY_ORDER,
  EXPEDITION_CART_KEY,
  TRADEABLE_RESOURCES,
  TradeExpeditionSubTab,
  TradeModalDeps,
  patchExpeditionFooterInPlace,
} from './TradeShared';

export function buildExpeditionTabHtml(
  state: GameState,
  expSub: TradeExpeditionSubTab,
  expCart: TradeCart
): { stickySubHtml: string; bodyHtml: string } {
  const expStats = getExpeditionStats(state);
  let stickySubHtml = '';
  let bodyHtml = '';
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
      expStats.hasRiverDockBonus ? '⚓河運-20%護衛' : '',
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

  return { stickySubHtml, bodyHtml };
}

export function bindExpeditionTabHandlers(
  content: HTMLElement,
  deps: TradeModalDeps,
  rerender: () => void
): void {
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
    preserveModalScroll(content, rerender);
  });

  content.querySelector('#exp-cart-confirm')?.addEventListener('click', () => {
    const ok = deps.onDispatchExpedition(deps.getCart(EXPEDITION_CART_KEY));
    if (ok) {
      deps.setCart(EXPEDITION_CART_KEY, { sell: {}, buy: {} });
      preserveModalScroll(content, rerender);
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

}
