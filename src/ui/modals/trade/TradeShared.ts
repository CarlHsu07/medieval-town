import { GameState, ResourceType, TradeCart, VisitingMerchant } from '../../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../../simulation/ResourceDef';
import { getTotalStoredResources, getWarehouseCapacity } from '../../../simulation/BuildingSystem';
import {
  EXPEDITION_IMPORT_POOL,
  getExpeditionStats,
  getMaxWishlistCount,
  getPendingDeliveryQty,
  getTradingPostStats,
  getVisitingMerchants,
  previewExpedition,
  previewTradeCart,
} from '../../../simulation/TradeSystem';
import { escapeHtml } from '../../escapeHtml';

export type TradeModalTab = 'market' | 'expedition' | 'auto' | 'wishlist';
export type TradeMarketSubTab = 'sell' | 'buy';
export type TradeExpeditionSubTab = 'sell' | 'buy' | 'auto';

export const EXPEDITION_CART_KEY = '__expedition__';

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

export const TRADEABLE_RESOURCES: ResourceType[] = RESOURCE_LIST.filter(
  (r) => !RESOURCES[r].nonWarehouse
);

export const EXPEDITION_BUY_ORDER: ResourceType[] = [
  ...EXPEDITION_IMPORT_POOL,
  ...TRADEABLE_RESOURCES.filter((r) => !EXPEDITION_IMPORT_POOL.includes(r)),
];

export function resolveActiveMerchant(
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

export function buildPendingDetailHtml(state: GameState): string {
  const deliveries = (state.trade?.pendingDeliveries ?? []).filter((d) => d.qtyRemaining > 0);
  if (deliveries.length === 0) return '';
  const items = deliveries
    .map((d) => `${RESOURCES[d.resource].icon}${RESOURCES[d.resource].name}×${d.qtyRemaining}`)
    .join('、');
  return `<div>🚚 <strong>待運交貨</strong>（關窗後自動搬往驛站撥款）：${items}</div>`;
}

export function buildHelpDrawerHtml(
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

export function buildMerchantBannerHtml(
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

export function patchFooterInPlace(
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

export function buildCartFooterShell(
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

export function patchExpeditionFooterInPlace(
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

export function buildExpeditionFooterShell(state: GameState, cart: TradeCart): string {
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
