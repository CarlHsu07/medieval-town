import { GameState, ResourceType, TradeCart } from '../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../simulation/BuildingSystem';
import {
  getTradeQuote,
  getTradingPostPendingIn,
  getTradingPostStagedAmount,
  getTradingPostStats,
  previewTradeCart,
} from '../../simulation/TradeSystem';

export type TradeModalTab = 'market' | 'staging' | 'auto';

export interface TradeModalDeps {
  getState: () => GameState;
  getTab: () => TradeModalTab;
  setTab: (t: TradeModalTab) => void;
  getCart: () => TradeCart;
  setCart: (next: TradeCart) => void;
  onClose: () => void;
  onPlayClick: () => void;
  onExecuteCart: (cart: TradeCart) => boolean;
  onSetStageTarget: (res: ResourceType, nextTarget: number) => void;
  onSetAutoStageExcess: (enabled: boolean) => void;
  onSetAutoRule: (res: ResourceType, sellAbove?: number, buyBelow?: number) => void;
}

const TRADEABLE_RESOURCES: ResourceType[] = RESOURCE_LIST.filter(
  (r) => !RESOURCES[r].nonWarehouse
);

function buildMerchantBannerHtml(state: GameState): string {
  const trade = state.trade;
  const stats = getTradingPostStats(state);
  const merchant = trade?.activeMerchant ?? null;

  if (stats.builtCount <= 0) {
    return `
      <div class="merchant-banner away">
        <div class="mb-top">
          <strong>🐎 尚未興建馬車驛站</strong>
          <span class="quota-badge warn">需先建驛站並指派人員</span>
        </div>
        <div class="mb-desc">興建「🐎 馬車驛站」並派員值守後，即可開放備貨上架與商隊貿易。</div>
      </div>
    `;
  }

  if (merchant) {
    const daysLeft = Math.max(0, merchant.departureDay - state.day);
    const leaveText =
      daysLeft <= 1
        ? `今天（第 ${merchant.departureDay} 天收攤啟程）`
        : `第 ${merchant.departureDay} 天啟程（剩 ${daysLeft} 天）`;
    const staffedBadge =
      stats.mannedCount > 0
        ? `<span class="quota-badge ok">✅ 值守 ${stats.mannedCount} 座 · 溢價 ×${stats.sellBonusMult.toFixed(2)}</span>`
        : `<span class="quota-badge warn">⚠️ 請先指派驛站人力</span>`;

    return `
      <div class="merchant-banner visiting">
        <div class="mb-top">
          <span><strong>${merchant.title}「${merchant.name}」</strong></span>
          ${staffedBadge}
        </div>
        <div class="mb-desc">${merchant.desc}</div>
        <div class="mb-meta">
          <span>⏳ ${leaveText}</span>
          <span>📦 驛站現貨 <strong>${stats.stagedTotal}/${stats.stagingCapacity}</strong></span>
          <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
        </div>
      </div>
    `;
  }

  const nextDay = trade?.nextArrivalDay ?? state.day + 1;
  const eta = Math.max(1, nextDay - state.day);
  return `
    <div class="merchant-banner away">
      <div class="mb-top">
        <strong>🛤️ 目前無商隊駐留</strong>
        <span class="quota-badge">預計第 ${nextDay} 天抵達（還有 ${eta} 天）</span>
      </div>
      <div class="mb-desc">商隊在各地巡迴趕集，空檔期間可先於「📦 驛站備貨」搬運貨物上架待售。</div>
      <div class="mb-meta">
        <span>📦 驛站現貨 <strong>${stats.stagedTotal}/${stats.stagingCapacity}</strong></span>
        <span>🏛️ 倉庫 <strong>${getTotalStoredResources(state)}/${getWarehouseCapacity(state)}</strong></span>
        <span>💰 鎮庫 <strong>${Math.floor(state.resources.gold)}</strong></span>
      </div>
    </div>
  `;
}

function renderCartFooterHtml(state: GameState, cart: TradeCart): string {
  const pv = previewTradeCart(state, cart);
  const netStr = pv.netGold >= 0 ? `+${pv.netGold}` : `${pv.netGold}`;
  const netCls = pv.netGold > 0 ? 'pos' : pv.netGold < 0 ? 'neg' : '';
  const whDeltaStr = pv.netWarehouseDelta > 0 ? `+${pv.netWarehouseDelta}` : `${pv.netWarehouseDelta}`;
  const statusHtml =
    pv.unitsMoved === 0
      ? `<span class="cf-hint">選擇賣出／買入數量，下方將即時試算金額後再一鍵成交</span>`
      : pv.canConfirm
        ? `<span class="cf-hint ok">✅ 已選 ${pv.sellLines.length} 項賣出 / ${pv.buyLines.length} 項買入（共 ${pv.unitsMoved} 件）</span>`
        : `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法成交'}</span>`;

  return `
    <div class="cf-numbers">
      <div class="cf-stat"><span>售出進帳</span><strong class="pos">+${pv.goldIncome} 💰</strong></div>
      <div class="cf-stat"><span>採購支出</span><strong class="neg">-${pv.goldExpense} 💰</strong></div>
      <div class="cf-stat"><span>淨收支</span><strong class="${netCls}">${netStr} 💰</strong></div>
      <div class="cf-stat"><span>成交後金幣</span><strong>${Math.floor(pv.goldAfter)} 💰</strong></div>
      <div class="cf-stat"><span>倉庫變化</span><strong>${whDeltaStr} 格</strong></div>
    </div>
    <div class="cf-status">${statusHtml}</div>
    <div class="cf-actions">
      <button class="btn-small" id="trade-cart-clear" ${pv.unitsMoved === 0 ? 'disabled' : ''}>🔄 清空清單</button>
      <button class="btn-small btn-primary cf-confirm" id="trade-cart-confirm" ${pv.canConfirm ? '' : 'disabled'}>✅ 確認成交</button>
    </div>
  `;
}

function patchFooterInPlace(content: HTMLElement, state: GameState, cart: TradeCart): void {
  const footer = content.querySelector<HTMLElement>('#trade-cart-footer');
  if (!footer) return;
  const pv = previewTradeCart(state, cart);
  const netStr = pv.netGold >= 0 ? `+${pv.netGold}` : `${pv.netGold}`;
  const netCls = pv.netGold > 0 ? 'pos' : pv.netGold < 0 ? 'neg' : '';
  const whDeltaStr = pv.netWarehouseDelta > 0 ? `+${pv.netWarehouseDelta}` : `${pv.netWarehouseDelta}`;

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
      statusEl.innerHTML = `<span class="cf-hint">選擇賣出／買入數量，下方將即時試算金額後再一鍵成交</span>`;
    } else if (pv.canConfirm) {
      statusEl.innerHTML = `<span class="cf-hint ok">✅ 已選 ${pv.sellLines.length} 項賣出 / ${pv.buyLines.length} 項買入（共 ${pv.unitsMoved} 件）</span>`;
    } else {
      statusEl.innerHTML = `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法成交'}</span>`;
    }
  }
  if (clearBtn) clearBtn.disabled = pv.unitsMoved === 0;
  if (confirmBtn) confirmBtn.disabled = !pv.canConfirm;
}

function buildCartFooterShell(state: GameState, cart: TradeCart): string {
  const pv = previewTradeCart(state, cart);
  const netStr = pv.netGold >= 0 ? `+${pv.netGold}` : `${pv.netGold}`;
  const netCls = pv.netGold > 0 ? 'pos' : pv.netGold < 0 ? 'neg' : '';
  const whDeltaStr = pv.netWarehouseDelta > 0 ? `+${pv.netWarehouseDelta}` : `${pv.netWarehouseDelta}`;
  const statusHtml =
    pv.unitsMoved === 0
      ? `<span class="cf-hint">選擇賣出／買入數量，下方將即時試算金額後再一鍵成交</span>`
      : pv.canConfirm
        ? `<span class="cf-hint ok">✅ 已選 ${pv.sellLines.length} 項賣出 / ${pv.buyLines.length} 項買入（共 ${pv.unitsMoved} 件）</span>`
        : `<span class="cf-hint warn">⚠️ ${pv.blockReason ?? '無法成交'}</span>`;

  return `
    <div class="trade-cart-footer" id="trade-cart-footer">
      <div class="cf-numbers">
        <div class="cf-stat"><span>售出進帳</span><strong class="pos" data-cf="income">+${pv.goldIncome} 💰</strong></div>
        <div class="cf-stat"><span>採購支出</span><strong class="neg" data-cf="expense">-${pv.goldExpense} 💰</strong></div>
        <div class="cf-stat"><span>淨收支</span><strong class="${netCls}" data-cf="net">${netStr} 💰</strong></div>
        <div class="cf-stat"><span>成交後金幣</span><strong data-cf="after">${Math.floor(pv.goldAfter)} 💰</strong></div>
        <div class="cf-stat"><span>倉庫變化</span><strong data-cf="wh">${whDeltaStr} 格</strong></div>
      </div>
      <div class="cf-status" id="trade-cf-status">${statusHtml}</div>
      <div class="cf-actions">
        <button class="btn-small" id="trade-cart-clear" ${pv.unitsMoved === 0 ? 'disabled' : ''}>🔄 清空清單</button>
        <button class="btn-small btn-primary cf-confirm" id="trade-cart-confirm" ${pv.canConfirm ? '' : 'disabled'}>✅ 確認成交</button>
      </div>
    </div>
  `;
}

// Keep unused warning clean if renderCartFooterHtml is superseded by shell+patch
void renderCartFooterHtml;

export function renderTradeModal(content: HTMLElement, deps: TradeModalDeps): void {
  const state = deps.getState();
  const tab = deps.getTab();
  const cart = deps.getCart();
  const trade = state.trade;
  const stats = getTradingPostStats(state);
  const merchant = trade?.activeMerchant ?? null;
  const merchantKey = merchant ? merchant.id : 'none';

  let bodyHtml = '';

  if (tab === 'market') {
    if (!merchant) {
      bodyHtml = `
        <div class="trade-empty-box">
          <div style="font-size:28px;margin-bottom:6px">🐪</div>
          <div><strong>商隊目前正在趕集路上</strong></div>
          <p style="font-size:11px;color:var(--parchment-dim);margin:6px 0 10px">
            商人每次造訪停留 2 天，並有獨特的收購清單、收購配額與販售庫存。<br/>
            趁商隊抵達前，可先將多餘貨物搬運至馬車驛站上架！
          </p>
          <button class="btn-small btn-primary" id="trade-goto-staging">📦 前往設定驛站備貨</button>
        </div>
      `;
    } else {
      const sellRows = merchant.buying
        .map((demand) => {
          const res = demand.resource;
          const m = RESOURCES[res];
          const staged = getTradingPostStagedAmount(state, res);
          const pendingIn = getTradingPostPendingIn(state, res);
          const whQty = state.resources[res] ?? 0;
          const qty = Math.min(cart.sell[res] ?? 0, Math.min(staged, demand.quotaRemaining));
          const sub = qty * demand.price;
          const tag = demand.hot ? `<span class="trade-tag hot">🔥 高價收購</span>` : '';
          return `
            <div class="trade-row" data-trade-sell-row="${res}">
              <div class="trade-res-col">
                <div class="trade-name-line">
                  <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                  ${tag}
                  <span class="trade-unit-price pos">+${demand.price} 💰/個</span>
                </div>
                <div class="trade-badge-line">
                  <span class="stage-badge ${staged > 0 ? 'ready' : 'empty'}" data-msell-staged="${res}">驛站現貨 ${staged}${pendingIn > 0 ? ` (+在途${pendingIn})` : ''}</span>
                  <span class="stage-badge muted" data-msell-wh="${res}">倉庫 ${whQty}</span>
                  <span class="quota-badge ${demand.quotaRemaining <= 0 ? 'warn' : ''}" data-msell-quota="${res}">收購額度 ${demand.quotaRemaining}/${demand.quotaMax}</span>
                  <button class="btn-tiny" data-quick-stage="${res}" title="將此項備貨目標 +5（搬運工將從倉庫／工坊搬入驛站）">📦 +5 補貨</button>
                </div>
              </div>
              <div class="trade-cart-ctrl">
                <div class="cart-stepper">
                  <button class="res-step-btn" data-cart-sell="${res}" data-delta="-10">-10</button>
                  <button class="res-step-btn" data-cart-sell="${res}" data-delta="-1">-1</button>
                  <span class="res-step-val" data-cart-sell-val="${res}">${qty}</span>
                  <button class="res-step-btn" data-cart-sell="${res}" data-delta="1">+1</button>
                  <button class="res-step-btn" data-cart-sell="${res}" data-delta="10">+10</button>
                  <button class="res-step-btn max-btn" data-cart-sell-max="${res}">全</button>
                </div>
                <div class="cart-subtotal pos" data-cart-sell-sub="${res}">${qty > 0 ? `+${sub} 💰` : '—'}</div>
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
          const tag = offer.discount ? `<span class="trade-tag discount">🏷️ 商隊特惠</span>` : '';
          return `
            <div class="trade-row" data-trade-buy-row="${res}">
              <div class="trade-res-col">
                <div class="trade-name-line">
                  <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                  ${tag}
                  <span class="trade-unit-price neg">-${offer.price} 💰/個</span>
                </div>
                <div class="trade-badge-line">
                  <span class="quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}" data-mbuy-stock="${res}">商人庫存 ${offer.stock}/${offer.maxStock}</span>
                  <span class="stage-badge muted" data-mbuy-wh="${res}">倉庫現有 ${whQty}</span>
                </div>
              </div>
              <div class="trade-cart-ctrl">
                <div class="cart-stepper">
                  <button class="res-step-btn" data-cart-buy="${res}" data-delta="-10">-10</button>
                  <button class="res-step-btn" data-cart-buy="${res}" data-delta="-1">-1</button>
                  <span class="res-step-val" data-cart-buy-val="${res}">${qty}</span>
                  <button class="res-step-btn" data-cart-buy="${res}" data-delta="1">+1</button>
                  <button class="res-step-btn" data-cart-buy="${res}" data-delta="10">+10</button>
                  <button class="res-step-btn max-btn" data-cart-buy-max="${res}">全</button>
                </div>
                <div class="cart-subtotal neg" data-cart-buy-sub="${res}">${qty > 0 ? `-${sub} 💰` : '—'}</div>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="trade-sec-title">💰 賣出給商隊 <small>（只扣「驛站現貨」，缺貨可按 📦 +5 補貨）</small></div>
        <div class="trade-list">${sellRows}</div>
        <div class="trade-sec-title" style="margin-top:10px">🛒 向商隊採購 <small>（成交後直接進入鎮庫倉庫）</small></div>
        <div class="trade-list">${buyRows}</div>
      `;
    }
  } else if (tab === 'staging') {
    const targets = trade?.stagedTargets ?? {};
    const cap = Math.max(40, stats.stagingCapacity);
    const totalTarget = Object.values(targets).reduce((acc, v) => acc + (v ?? 0), 0);
    const autoStage = trade?.autoStageExcess ?? true;

    const buyingSet = new Set(merchant?.buying.map((b) => b.resource) ?? []);
    const sortedRes = [...TRADEABLE_RESOURCES].sort((a, b) => {
      const aHot = buyingSet.has(a) ? 0 : 1;
      const bHot = buyingSet.has(b) ? 0 : 1;
      return aHot - bHot;
    });

    const stgRows = sortedRes
      .map((r) => {
        const m = RESOURCES[r];
        const staged = getTradingPostStagedAmount(state, r);
        const pendingIn = getTradingPostPendingIn(state, r);
        const whQty = state.resources[r] ?? 0;
        const target = targets[r] ?? 0;
        const wantBadge = buyingSet.has(r) ? `<span class="trade-tag hot">🔥 商人正收購</span>` : '';

        return `
          <div class="trade-row" data-stg-row="${r}">
            <div class="trade-res-col">
              <div class="trade-name-line">
                <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                ${wantBadge}
              </div>
              <div class="trade-badge-line">
                <span class="stage-badge ${staged > 0 ? 'ready' : 'empty'}" data-stg-cur="${r}">驛站現貨 ${staged}</span>
                <span class="stage-badge muted" data-stg-in="${r}">在途 +${pendingIn}</span>
                <span class="stage-badge muted" data-stg-wh="${r}">倉庫 ${whQty}</span>
              </div>
            </div>
            <div class="trade-cart-ctrl">
              <div class="cart-stepper">
                <button class="res-step-btn" data-stg-zero="${r}">歸零</button>
                <button class="res-step-btn" data-stg-res="${r}" data-delta="-5">-5</button>
                <button class="res-step-btn" data-stg-res="${r}" data-delta="-1">-1</button>
                <span class="res-step-val" data-stg-val="${r}">${target}</span>
                <button class="res-step-btn" data-stg-res="${r}" data-delta="1">+1</button>
                <button class="res-step-btn" data-stg-res="${r}" data-delta="5">+5</button>
                <button class="res-step-btn" data-stg-res="${r}" data-delta="10">+10</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="staging-top-box">
        <div class="stg-cap-row">
          <span id="stg-cap-summary">📦 貨架目標分配：<strong>${totalTarget} / ${cap}</strong> 格（實體現貨 ${stats.stagedTotal}）</span>
          <button class="btn-tiny" id="stg-auto-excess-btn">${autoStage ? '🤖 自動上架超額品：開' : '⏸️ 自動上架超額品：關'}</button>
        </div>
        <div style="font-size:10px;color:var(--parchment-dim)">設定目標數量後，驛站駐員與空閒搬運工會從倉庫／工坊將貨物搬上驛站貨架（或將多餘貨運回倉庫）。</div>
      </div>
      <div class="trade-list">${stgRows}</div>
    `;
  } else {
    const autoRows = TRADEABLE_RESOURCES.map((r) => {
      const m = RESOURCES[r];
      const cur = state.resources[r] ?? 0;
      const staged = getTradingPostStagedAmount(state, r);
      const q = getTradeQuote(state, r);
      const rule = trade?.rules?.[r] ?? {};
      const sellStr = rule.sellAbove !== undefined ? String(rule.sellAbove) : '關';
      const buyStr = rule.buyBelow !== undefined ? String(rule.buyBelow) : '關';

      return `
        <div class="trade-row" data-auto-row="${r}">
          <div class="trade-res-col">
            <div class="trade-name-line">
              <span>${m.htmlIcon} <strong>${m.name}</strong></span>
              <span class="stage-badge muted" data-auto-inv="${r}">倉${cur} · 驛${staged}</span>
            </div>
            <div style="font-size:10px;color:var(--parchment-dim)" data-auto-quote="${r}">
              參考價：賣 +${q.sellPrice} / 買 -${q.buyPrice}
            </div>
          </div>
          <div class="auto-rules-col">
            <div class="auto-rule-item">
              <span class="auto-lbl">高於賣(保留):</span>
              <div class="cart-stepper">
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="-10">-10</button>
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="-1">-1</button>
                <span class="res-step-val" data-auto-sell-val="${r}">${sellStr}</span>
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="1">+1</button>
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="10">+10</button>
              </div>
            </div>
            <div class="auto-rule-item">
              <span class="auto-lbl">低於自動買:</span>
              <div class="cart-stepper">
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="-10">-10</button>
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="-1">-1</button>
                <span class="res-step-val" data-auto-buy-val="${r}">${buyStr}</span>
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="1">+1</button>
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="10">+10</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    bodyHtml = `
      <div class="staging-top-box">
        <div style="font-size:11px">⚙️ <strong>自動貿易說明：</strong>僅當有商隊駐留且驛站有人值守時自動結算，每座驛站每日總結算額度 <strong>${stats.dailyQuota}</strong> 件。</div>
        <div style="font-size:10px;color:var(--parchment-dim);margin-top:3px">「高於賣」會保留倉庫指定底線，並賣出已上架至驛站且符合商人收購配額的貨物；「低於自動買」會向商人購入並直接入庫。</div>
      </div>
      <div class="trade-list">${autoRows}</div>
    `;
  }

  content.innerHTML = `
    <div class="modal-header">
      <h3>🐎 馬車驛站與商隊貿易</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div id="trade-merchant-banner" data-merchant-key="${merchantKey}">
        ${buildMerchantBannerHtml(state)}
      </div>
      <div class="modal-tabs" style="margin-top:6px">
        <button class="modal-tab ${tab === 'market' ? 'active' : ''}" data-trade-tab="market">🛒 商隊交易</button>
        <button class="modal-tab ${tab === 'staging' ? 'active' : ''}" data-trade-tab="staging">📦 驛站備貨</button>
        <button class="modal-tab ${tab === 'auto' ? 'active' : ''}" data-trade-tab="auto">⚙️ 自動貿易</button>
      </div>
    </div>
    <div class="modal-scroll-body" id="trade-scroll-body">
      ${bodyHtml}
    </div>
    ${tab === 'market' && merchant ? buildCartFooterShell(state, cart) : ''}
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);

  content.querySelectorAll<HTMLButtonElement>('[data-trade-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setTab(btn.dataset.tradeTab as TradeModalTab);
      renderTradeModal(content, deps);
    });
  });

  content.querySelector('#trade-goto-staging')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.setTab('staging');
    renderTradeModal(content, deps);
  });

  const updateMarketRowInPlace = (res: ResourceType, side: 'sell' | 'buy') => {
    const curState = deps.getState();
    const curCart = deps.getCart();
    const curM = curState.trade?.activeMerchant;
    if (!curM) return;

    if (side === 'sell') {
      const demand = curM.buying.find((b) => b.resource === res);
      if (!demand) return;
      const staged = getTradingPostStagedAmount(curState, res);
      const pendingIn = getTradingPostPendingIn(curState, res);
      const whQty = curState.resources[res] ?? 0;
      const qty = Math.max(0, Math.min(curCart.sell[res] ?? 0, staged, demand.quotaRemaining));
      if (qty === 0) delete curCart.sell[res];
      else curCart.sell[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-sell-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-sell-sub="${res}"]`);
      const stgEl = content.querySelector<HTMLElement>(`[data-msell-staged="${res}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-msell-wh="${res}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-msell-quota="${res}"]`);

      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `+${qty * demand.price} 💰` : '—';
      if (stgEl) {
        stgEl.textContent = `驛站現貨 ${staged}${pendingIn > 0 ? ` (+在途${pendingIn})` : ''}`;
        stgEl.className = `stage-badge ${staged > 0 ? 'ready' : 'empty'}`;
      }
      if (whEl) whEl.textContent = `倉庫 ${whQty}`;
      if (qEl) {
        qEl.textContent = `收購額度 ${demand.quotaRemaining}/${demand.quotaMax}`;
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
      if (subEl) subEl.textContent = qty > 0 ? `-${qty * offer.price} 💰` : '—';
      if (stkEl) {
        stkEl.textContent = `商人庫存 ${offer.stock}/${offer.maxStock}`;
        stkEl.className = `quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}`;
      }
      if (whEl) whEl.textContent = `倉庫現有 ${whQty}`;
    }
    patchFooterInPlace(content, curState, curCart);
  };

  // Market sell steppers
  content.querySelectorAll<HTMLButtonElement>('[data-cart-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curState = deps.getState();
      const curCart = deps.getCart();
      const demand = curState.trade?.activeMerchant?.buying.find((b) => b.resource === res);
      if (!demand) return;
      const maxQty = Math.min(getTradingPostStagedAmount(curState, res), demand.quotaRemaining);
      const curQty = curCart.sell[res] ?? 0;
      const next = Math.max(0, Math.min(maxQty, curQty + delta));
      if (next <= 0) delete curCart.sell[res];
      else curCart.sell[res] = next;
      deps.setCart(curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'sell');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cart-sell-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartSellMax as ResourceType;
      const curState = deps.getState();
      const curCart = deps.getCart();
      const demand = curState.trade?.activeMerchant?.buying.find((b) => b.resource === res);
      if (!demand) return;
      const maxQty = Math.min(getTradingPostStagedAmount(curState, res), demand.quotaRemaining);
      if (maxQty <= 0) delete curCart.sell[res];
      else curCart.sell[res] = maxQty;
      deps.setCart(curCart);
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
      const curCart = deps.getCart();
      const offer = curState.trade?.activeMerchant?.selling.find((s) => s.resource === res);
      if (!offer) return;
      const whSpace = Math.max(0, getWarehouseCapacity(curState) - getTotalStoredResources(curState));
      const maxQty = Math.min(offer.stock, whSpace);
      const curQty = curCart.buy[res] ?? 0;
      const next = Math.max(0, Math.min(maxQty, curQty + delta));
      if (next <= 0) delete curCart.buy[res];
      else curCart.buy[res] = next;
      deps.setCart(curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'buy');
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cart-buy-max]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.cartBuyMax as ResourceType;
      const curState = deps.getState();
      const curCart = deps.getCart();
      const offer = curState.trade?.activeMerchant?.selling.find((s) => s.resource === res);
      if (!offer) return;
      const whSpace = Math.max(0, getWarehouseCapacity(curState) - getTotalStoredResources(curState));
      const pv = previewTradeCart(curState, { sell: curCart.sell, buy: { ...curCart.buy, [res]: 0 } });
      const afford = Math.max(0, Math.floor(pv.goldAfter / offer.price));
      const maxQty = Math.max(0, Math.min(offer.stock, whSpace, afford));
      if (maxQty <= 0) delete curCart.buy[res];
      else curCart.buy[res] = maxQty;
      deps.setCart(curCart);
      deps.onPlayClick();
      updateMarketRowInPlace(res, 'buy');
    });
  });

  // Quick "+5 補貨" in market tab
  content.querySelectorAll<HTMLButtonElement>('[data-quick-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.quickStage as ResourceType;
      const curState = deps.getState();
      const curTarget = curState.trade?.stagedTargets?.[res] ?? getTradingPostStagedAmount(curState, res);
      deps.onPlayClick();
      deps.onSetStageTarget(res, curTarget + 5);
      updateMarketRowInPlace(res, 'sell');
    });
  });

  // Cart clear & confirm buttons
  content.querySelector('#trade-cart-clear')?.addEventListener('click', () => {
    deps.onPlayClick();
    const empty: TradeCart = { sell: {}, buy: {} };
    deps.setCart(empty);
    refreshTradeModalLive(content, deps.getState(), empty, 'market');
  });

  content.querySelector('#trade-cart-confirm')?.addEventListener('click', () => {
    const ok = deps.onExecuteCart(deps.getCart());
    if (ok) {
      const empty: TradeCart = { sell: {}, buy: {} };
      deps.setCart(empty);
      refreshTradeModalLive(content, deps.getState(), empty, 'market');
    }
  });

  // Staging tab handlers (in-place updates only)
  const updateStagingHeaderAndRow = (res: ResourceType) => {
    const curState = deps.getState();
    const curStats = getTradingPostStats(curState);
    const curTrade = curState.trade;
    const cap = Math.max(40, curStats.stagingCapacity);
    const targets = curTrade?.stagedTargets ?? {};
    const totalTarget = Object.values(targets).reduce((acc, v) => acc + (v ?? 0), 0);
    const sumEl = content.querySelector('#stg-cap-summary');
    if (sumEl) {
      sumEl.innerHTML = `📦 貨架目標分配：<strong>${totalTarget} / ${cap}</strong> 格（實體現貨 ${curStats.stagedTotal}）`;
    }
    const valEl = content.querySelector<HTMLElement>(`[data-stg-val="${res}"]`);
    if (valEl) valEl.textContent = String(targets[res] ?? 0);
  };

  content.querySelector('#stg-auto-excess-btn')?.addEventListener('click', () => {
    const curState = deps.getState();
    const next = !(curState.trade?.autoStageExcess ?? true);
    deps.onPlayClick();
    deps.onSetAutoStageExcess(next);
    const btn = content.querySelector<HTMLButtonElement>('#stg-auto-excess-btn');
    if (btn) btn.textContent = next ? '🤖 自動上架超額品：開' : '⏸️ 自動上架超額品：關';
  });

  content.querySelectorAll<HTMLButtonElement>('[data-stg-zero]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.stgZero as ResourceType;
      deps.onPlayClick();
      deps.onSetStageTarget(res, 0);
      updateStagingHeaderAndRow(res);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-stg-res]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.stgRes as ResourceType;
      const delta = Number(btn.dataset.delta);
      const curTarget = deps.getState().trade?.stagedTargets?.[res] ?? 0;
      deps.onPlayClick();
      deps.onSetStageTarget(res, Math.max(0, curTarget + delta));
      updateStagingHeaderAndRow(res);
    });
  });

  // Auto-trade tab handlers (in-place updates only)
  const updateAutoRowInPlace = (res: ResourceType) => {
    const curState = deps.getState();
    const rule = curState.trade?.rules?.[res] ?? {};
    const sellEl = content.querySelector<HTMLElement>(`[data-auto-sell-val="${res}"]`);
    const buyEl = content.querySelector<HTMLElement>(`[data-auto-buy-val="${res}"]`);
    if (sellEl) sellEl.textContent = rule.sellAbove !== undefined ? String(rule.sellAbove) : '關';
    if (buyEl) buyEl.textContent = rule.buyBelow !== undefined ? String(rule.buyBelow) : '關';
  };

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
  tab: TradeModalTab
): void {
  const banner = content.querySelector<HTMLElement>('#trade-merchant-banner');
  const merchant = state.trade?.activeMerchant ?? null;
  if (banner) {
    banner.innerHTML = buildMerchantBannerHtml(state);
  }

  if (tab === 'market' && merchant) {
    for (const demand of merchant.buying) {
      const res = demand.resource;
      const staged = getTradingPostStagedAmount(state, res);
      const pendingIn = getTradingPostPendingIn(state, res);
      const whQty = state.resources[res] ?? 0;
      const qty = Math.max(0, Math.min(cart.sell[res] ?? 0, staged, demand.quotaRemaining));
      if (qty === 0) delete cart.sell[res];
      else cart.sell[res] = qty;

      const valEl = content.querySelector<HTMLElement>(`[data-cart-sell-val="${res}"]`);
      const subEl = content.querySelector<HTMLElement>(`[data-cart-sell-sub="${res}"]`);
      const stgEl = content.querySelector<HTMLElement>(`[data-msell-staged="${res}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-msell-wh="${res}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-msell-quota="${res}"]`);
      if (valEl) valEl.textContent = String(qty);
      if (subEl) subEl.textContent = qty > 0 ? `+${qty * demand.price} 💰` : '—';
      if (stgEl) {
        stgEl.textContent = `驛站現貨 ${staged}${pendingIn > 0 ? ` (+在途${pendingIn})` : ''}`;
        stgEl.className = `stage-badge ${staged > 0 ? 'ready' : 'empty'}`;
      }
      if (whEl) whEl.textContent = `倉庫 ${whQty}`;
      if (qEl) {
        qEl.textContent = `收購額度 ${demand.quotaRemaining}/${demand.quotaMax}`;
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
      if (subEl) subEl.textContent = qty > 0 ? `-${qty * offer.price} 💰` : '—';
      if (stkEl) {
        stkEl.textContent = `商人庫存 ${offer.stock}/${offer.maxStock}`;
        stkEl.className = `quota-badge ${offer.stock <= 0 ? 'warn' : 'ok'}`;
      }
      if (whEl) whEl.textContent = `倉庫現有 ${whQty}`;
    }

    patchFooterInPlace(content, state, cart);
  } else if (tab === 'staging') {
    const curStats = getTradingPostStats(state);
    const targets = state.trade?.stagedTargets ?? {};
    const cap = Math.max(40, curStats.stagingCapacity);
    const totalTarget = Object.values(targets).reduce((acc, v) => acc + (v ?? 0), 0);
    const sumEl = content.querySelector('#stg-cap-summary');
    if (sumEl) {
      sumEl.innerHTML = `📦 貨架目標分配：<strong>${totalTarget} / ${cap}</strong> 格（實體現貨 ${curStats.stagedTotal}）`;
    }
    for (const r of TRADEABLE_RESOURCES) {
      const curEl = content.querySelector<HTMLElement>(`[data-stg-cur="${r}"]`);
      const inEl = content.querySelector<HTMLElement>(`[data-stg-in="${r}"]`);
      const whEl = content.querySelector<HTMLElement>(`[data-stg-wh="${r}"]`);
      const valEl = content.querySelector<HTMLElement>(`[data-stg-val="${r}"]`);
      const staged = getTradingPostStagedAmount(state, r);
      const pendingIn = getTradingPostPendingIn(state, r);
      if (curEl) {
        curEl.textContent = `驛站現貨 ${staged}`;
        curEl.className = `stage-badge ${staged > 0 ? 'ready' : 'empty'}`;
      }
      if (inEl) inEl.textContent = `在途 +${pendingIn}`;
      if (whEl) whEl.textContent = `倉庫 ${state.resources[r] ?? 0}`;
      if (valEl) valEl.textContent = String(targets[r] ?? 0);
    }
  } else if (tab === 'auto') {
    for (const r of TRADEABLE_RESOURCES) {
      const invEl = content.querySelector<HTMLElement>(`[data-auto-inv="${r}"]`);
      const qEl = content.querySelector<HTMLElement>(`[data-auto-quote="${r}"]`);
      if (invEl) invEl.textContent = `倉${state.resources[r] ?? 0} · 驛${getTradingPostStagedAmount(state, r)}`;
      if (qEl) {
        const q = getTradeQuote(state, r);
        qEl.textContent = `參考價：賣 +${q.sellPrice} / 買 -${q.buyPrice}`;
      }
    }
  }
}
