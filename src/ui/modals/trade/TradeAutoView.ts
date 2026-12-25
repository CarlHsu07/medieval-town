import { GameState, ResourceType } from '../../../core/types';
import { RESOURCES } from '../../../simulation/ResourceDef';
import { getTradeQuote, getTradingPostStats } from '../../../simulation/TradeSystem';
import { TRADEABLE_RESOURCES, TradeModalDeps } from './TradeShared';

export function buildAutoTabHtml(
  state: GameState,
  stats: ReturnType<typeof getTradingPostStats>
): string {
  let bodyHtml = '';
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

  return bodyHtml;
}

export function bindAutoTabHandlers(content: HTMLElement, deps: TradeModalDeps): void {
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
