import { GameState, ResourceType } from '../../core/types';
import { RESOURCES, RESOURCE_LIST } from '../../simulation/ResourceDef';
import {
  getTradeQuote,
  getTradingPostStats,
} from '../../simulation/TradeSystem';

export interface TradeModalDeps {
  getState: () => GameState;
  getTab: () => 'market' | 'auto';
  setTab: (tab: 'market' | 'auto') => void;
  onClose: () => void;
  onPlayClick: () => void;
  onManualTrade: (res: ResourceType, side: 'buy' | 'sell', amount: number) => void;
  onSetAutoRule: (res: ResourceType, sellAbove?: number, buyBelow?: number) => void;
}

export function renderTradeModal(content: HTMLElement, deps: TradeModalDeps): void {
  const state = deps.getState();
  const tab = deps.getTab();
  const stats = getTradingPostStats(state);
  const used = state.trade?.dailyUnitsUsed ?? 0;
  const nextRefresh = Math.max(0, 2 - (state.day - (state.trade?.lastRefreshDay ?? state.day)));

  const statusHtml =
    stats.builtCount <= 0
      ? `<div class="insp-damaged-box" style="margin:0 0 8px">⚠️ 尚未興建「🐎 馬車驛站」，可於建造列「🏛️ 樞紐」放置藍圖後開放商隊貿易。</div>`
      : stats.mannedCount <= 0
        ? `<div class="insp-damaged-box" style="margin:0 0 8px">⚠️ 馬車驛站尚未指派商站人員，請至人力總覽指派後交易。</div>`
        : `<div class="wh-cap-box" style="margin-bottom:8px">
             <div class="wh-cap-top">
               <span>🐎 商站 Lv.${stats.maxLevel}（賣價 ×${Math.round(stats.sellBonusMult * 100)}%）</span>
               <span>金幣 <strong>💰 ${Math.floor(state.resources.gold)}</strong></span>
             </div>
             <div style="font-size:11px;color:var(--parchment-dim)">今日自動貿易配額：${used} / ${stats.dailyQuota} 份 · 商隊將於 ${nextRefresh} 天後換檔</div>
           </div>`;

  const tradeables = RESOURCE_LIST.filter((r) => !RESOURCES[r].nonWarehouse);

  let listHtml = '';
  if (tab === 'market') {
    const sorted = [...tradeables].sort((a, b) => {
      const qa = getTradeQuote(state, a).tag ? 0 : 1;
      const qb = getTradeQuote(state, b).tag ? 0 : 1;
      return qa - qb;
    });
    listHtml = sorted
      .map((r) => {
        const meta = RESOURCES[r];
        const qty = state.resources[r] ?? 0;
        const q = getTradeQuote(state, r);
        const tagHtml =
          q.tag === 'hot'
            ? `<span class="trade-tag hot">🔥 季節高價收購</span>`
            : q.tag === 'discount'
              ? `<span class="trade-tag discount">🏷️ 商隊特惠</span>`
              : '';
        return `
          <div class="trade-row">
            <div class="res-row-top">
              <div class="res-card-name">${meta.htmlIcon} ${meta.name} ${tagHtml}</div>
              <div style="font-size:11px;color:var(--gold);font-variant-numeric:tabular-nums">庫存 <strong>${qty}</strong></div>
            </div>
            <div class="res-row-cap">
              <div style="display:flex;gap:4px;align-items:center">
                <span style="font-size:10px;color:#86efac">賣 +${q.sellPrice}💰</span>
                <button class="res-step-btn" data-tr-sell="${r}" data-tr-amt="1" ${qty < 1 || stats.mannedCount <= 0 ? 'disabled style="opacity:0.45"' : ''}>賣1</button>
                <button class="res-step-btn" data-tr-sell="${r}" data-tr-amt="10" ${qty < 1 || stats.mannedCount <= 0 ? 'disabled style="opacity:0.45"' : ''}>賣10</button>
              </div>
              <div style="display:flex;gap:4px;align-items:center">
                <span style="font-size:10px;color:#fca5a5">買 -${q.buyPrice}💰</span>
                <button class="res-step-btn" data-tr-buy="${r}" data-tr-amt="1" ${state.resources.gold < q.buyPrice || stats.mannedCount <= 0 ? 'disabled style="opacity:0.45"' : ''}>買1</button>
                <button class="res-step-btn" data-tr-buy="${r}" data-tr-amt="10" ${state.resources.gold < q.buyPrice || stats.mannedCount <= 0 ? 'disabled style="opacity:0.45"' : ''}>買10</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  } else {
    listHtml = tradeables
      .map((r) => {
        const meta = RESOURCES[r];
        const qty = state.resources[r] ?? 0;
        const rule = state.trade?.rules[r] ?? {};
        const sellVal = rule.sellAbove ?? 0;
        const buyVal = rule.buyBelow ?? 0;
        return `
          <div class="trade-row">
            <div class="res-row-top">
              <div class="res-card-name">${meta.htmlIcon} ${meta.name}</div>
              <div style="font-size:11px;color:var(--parchment-dim)">現存 ${qty}</div>
            </div>
            <div class="res-row-cap">
              <span style="font-size:10px;color:#86efac">高於自動賣</span>
              <div class="res-stepper">
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="-10">-10</button>
                <span class="res-step-val">${sellVal > 0 ? sellVal : '關閉'}</span>
                <button class="res-step-btn" data-auto-sell="${r}" data-delta="10">+10</button>
              </div>
              <span style="font-size:10px;color:#93c5fd">低於自動買</span>
              <div class="res-stepper">
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="-10">-10</button>
                <span class="res-step-val">${buyVal > 0 ? buyVal : '關閉'}</span>
                <button class="res-step-btn" data-auto-buy="${r}" data-delta="10">+10</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  content.innerHTML = `
    <div class="modal-header">
      <h3>🐎 馬車驛站貿易市集</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      ${statusHtml}
      <div class="modal-tabs">
        <button class="tab-btn ${tab === 'market' ? 'active' : ''}" data-tr-tab="market">💰 即時商隊買賣</button>
        <button class="tab-btn ${tab === 'auto' ? 'active' : ''}" data-tr-tab="auto">⚙️ 自動貿易委託</button>
      </div>
    </div>
    <div class="modal-scroll-body">
      <div class="res-grid-list">${listHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-tr-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setTab(btn.dataset.trTab as 'market' | 'auto');
      renderTradeModal(content, deps);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-tr-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.trSell as ResourceType;
      const amt = Number(btn.dataset.trAmt);
      deps.onManualTrade(res, 'sell', amt);
      renderTradeModal(content, deps);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-tr-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = btn.dataset.trBuy as ResourceType;
      const amt = Number(btn.dataset.trAmt);
      deps.onManualTrade(res, 'buy', amt);
      renderTradeModal(content, deps);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-auto-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const res = btn.dataset.autoSell as ResourceType;
      const delta = Number(btn.dataset.delta);
      const cur = deps.getState().trade?.rules[res] ?? {};
      const nextSell = Math.max(0, (cur.sellAbove ?? 0) + delta);
      deps.onSetAutoRule(res, nextSell || undefined, cur.buyBelow);
      renderTradeModal(content, deps);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-auto-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const res = btn.dataset.autoBuy as ResourceType;
      const delta = Number(btn.dataset.delta);
      const cur = deps.getState().trade?.rules[res] ?? {};
      const nextBuy = Math.max(0, (cur.buyBelow ?? 0) + delta);
      deps.onSetAutoRule(res, cur.sellAbove, nextBuy || undefined);
      renderTradeModal(content, deps);
    });
  });
}
