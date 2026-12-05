import { GameState, TAX_LEVELS, TaxLevelId } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { LogCategory, MessageLog } from '../../core/MessageLog';
import { getServiceCapacitySummary, getToolsEfficiencyInfo, setTaxLevel } from '../../simulation/EconomySystem';

export function renderTaxModal(
  content: HTMLElement,
  state: GameState,
  bus: EventBus,
  onClose: () => void,
  onPlayClick: () => void
): void {
  const curTax = state.economy.taxLevel;
  const optionsHtml = TAX_LEVELS.map(
    (lvl) => `
    <button class="tax-opt ${lvl.id === curTax ? 'active' : ''}" data-tax="${lvl.id}">
      <span>${lvl.label}</span>
      <span>滿意度 ${lvl.happinessDelta >= 0 ? '+' : ''}${lvl.happinessDelta}</span>
    </button>
  `
  ).join('');

  const h = Math.round(state.economy.happiness);
  const bonusText =
    h >= 80 ? '高昂（全鎮效率 +15%）' : h < 30 ? '不滿（全鎮怠工 -35%）' : '平穩（標準效率）';
  const toolInfo = getToolsEfficiencyInfo(state);
  const svc = getServiceCapacitySummary(state);
  const fmtSvc = (label: string, s: { cap: number; ratio: number; crowded: boolean }) =>
    s.cap === 0
      ? `${label}未建`
      : `${label} ${s.cap}/${svc.pop} (${Math.round(s.ratio * 100)}%${s.crowded ? '⚠️擁擠' : ''})`;

  content.innerHTML = `
    <div class="modal-header">
      <h3>⚖️ 稅率與民心管理</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-scroll-body">
      <div class="modal-stats">
        <div>目前滿意度：<strong>${h}%</strong>（目標 ${state.economy.targetHappiness}%）</div>
        <div>公共設施加成：<strong>${state.economy.civicBonus >= 0 ? '+' : ''}${state.economy.civicBonus}</strong>${svc.penalty > 0 ? ` <span style="color:#f87171">(擁擠扣 ${svc.penalty})</span>` : ''}</div>
        <div style="font-size:11px;color:var(--parchment-dim)">服務容量：${fmtSvc('🍺酒館', svc.tavern)} · ${fmtSvc('⛪信仰', svc.faith)} · ${fmtSvc('🎪慶典', svc.festive)}</div>
        <div>居民士氣：<strong>${bonusText}</strong></div>
        <div>工具配給效率：<strong>${toolInfo.label}</strong>（庫存 ${toolInfo.stock} / 需求 ${toolInfo.activeSites}）</div>
        <div>昨日總稅收與商業入帳：<strong>+${state.economy.lastDayTaxIncome} 💰</strong></div>
      </div>
      <div class="tax-list">${optionsHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', onClose);
  content.querySelectorAll<HTMLButtonElement>('.tax-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      onPlayClick();
      const id = btn.dataset.tax as TaxLevelId;
      setTaxLevel(state, bus, id);
      renderTaxModal(content, state, bus, onClose, onPlayClick);
    });
  });
}

export function renderLogModal(
  content: HTMLElement,
  messageLog: MessageLog,
  filter: LogCategory | 'all',
  setFilter: (f: LogCategory | 'all') => void,
  onClose: () => void,
  onPanToGrid: (gx: number, gy: number) => void
): void {
  const entries = messageLog.getAll(filter);
  const tabs: { id: LogCategory | 'all'; label: string }[] = [
    { id: 'all', label: '全部' },
    { id: 'alert', label: '🚨 警報' },
    { id: 'economy', label: '💰 經濟' },
    { id: 'production', label: '⚒️ 產線' },
  ];

  const tabsHtml = tabs
    .map(
      (t) =>
        `<button class="tab-btn ${filter === t.id ? 'active' : ''}" data-log-filter="${t.id}">${t.label}</button>`
    )
    .join('');

  const listHtml =
    entries.length === 0
      ? '<div class="setting-sub">目前尚無此類別的城鎮紀錄。</div>'
      : entries
          .map((e) => {
            const hasCoord = e.gx !== undefined && e.gy !== undefined;
            return `
              <button class="log-item log-${e.category} ${hasCoord ? 'clickable' : ''}" data-gx="${e.gx ?? ''}" data-gy="${e.gy ?? ''}">
                <span>${e.icon}</span>
                <span class="log-day">第 ${e.day} 天</span>
                <span>${e.message}${hasCoord ? ' 📍' : ''}</span>
              </button>
            `;
          })
          .join('');

  content.innerHTML = `
    <div class="modal-header">
      <h3>📜 城鎮歷史日誌</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-tabs">${tabsHtml}</div>
    <div class="modal-scroll-body">
      <div class="log-list">${listHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-log-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.logFilter as LogCategory | 'all';
      setFilter(next);
      renderLogModal(content, messageLog, next, setFilter, onClose, onPanToGrid);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('.log-item.clickable').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gx = Number(btn.dataset.gx);
      const gy = Number(btn.dataset.gy);
      if (!Number.isNaN(gx) && !Number.isNaN(gy)) {
        onPanToGrid(gx, gy);
        onClose();
      }
    });
  });
}
