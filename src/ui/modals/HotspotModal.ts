import { GameState } from '../../core/types';
import { scanBuildingHotspots } from '../../simulation/BuildingSystem';
import { escapeHtml } from '../escapeHtml';

export interface HotspotModalDeps {
  getState: () => GameState;
  onClose: () => void;
  onJumpToBuilding: (buildingId: string, gx: number, gy: number) => void;
  onOpenWorkforce: () => void;
}

export function renderHotspotModal(content: HTMLElement, deps: HotspotModalDeps): void {
  const state = deps.getState();
  const hotspots = scanBuildingHotspots(state);
  const hasBlocked = hotspots.some((h) => h.kind === 'blocked_carrier');

  const listHtml =
    hotspots.length === 0
      ? '<div class="almanac-card done">✨ 太棒了！全鎮所有建築目前皆運作正常、無火災、無嚴重老化或卡料狀況。</div>'
      : hotspots
          .map(
            (h) => `
            <div class="hotspot-row">
              <div>
                <strong>${h.icon} ${escapeHtml(h.name)}</strong>
                <div style="font-size:11px;color:var(--parchment-dim)">${escapeHtml(h.detail)}</div>
              </div>
              <button class="btn-small btn-primary" data-jump-id="${h.buildingId}" data-gx="${h.gx}" data-gy="${h.gy}">📍 定位</button>
            </div>
          `
          )
          .join('');

  content.innerHTML = `
    <div class="modal-header">
      <h3>⚠️ 城鎮建築熱點巡檢 (${hotspots.length})</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    ${
      hasBlocked
        ? `<div class="modal-sticky-top" style="margin-bottom:8px">
             <div class="insp-fire-box" style="margin:0;display:flex;justify-content:space-between;align-items:center;gap:8px">
               <span>📦 目前自由搬運工為 0，藍圖建材無法運送！</span>
               <button class="btn-small btn-primary" id="btn-hs-workforce">調派人力</button>
             </div>
           </div>`
        : ''
    }
    <div class="modal-scroll-body">
      <div class="res-grid-list">${listHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelector('#btn-hs-workforce')?.addEventListener('click', deps.onOpenWorkforce);
  content.querySelectorAll<HTMLButtonElement>('[data-jump-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.jumpId!;
      const gx = Number(btn.dataset.gx);
      const gy = Number(btn.dataset.gy);
      deps.onJumpToBuilding(id, gx, gy);
    });
  });
}
