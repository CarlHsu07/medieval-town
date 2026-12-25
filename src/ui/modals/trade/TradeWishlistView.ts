import { GameState, ResourceType } from '../../../core/types';
import { RESOURCES } from '../../../simulation/ResourceDef';
import { getMaxWishlistCount } from '../../../simulation/TradeSystem';
import { TRADEABLE_RESOURCES, TradeModalDeps } from './TradeShared';

export function buildWishlistTabHtml(state: GameState): string {
  let bodyHtml = '';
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

  return bodyHtml;
}

export function bindWishlistTabHandlers(content: HTMLElement, deps: TradeModalDeps): void {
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

}
