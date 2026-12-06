import { GameState, isHousingBuildingType } from '../../core/types';
import { EventBus } from '../../core/EventBus';
import { LogCategory, MessageLog } from '../../core/MessageLog';
import { getGoldCapacity } from '../../simulation/BuildingSystem';
import { preserveModalScroll } from './modalUtils';
import {
  COIN_RECAST_COST,
  computeDailySalariesSummary,
  computeDetailedMorale,
  computeSanitationSummary,
  getEffectiveInflationMult,
  getEffectiveTaxRatePct,
  getGoldBarAvailableSpace,
  getServiceCapacitySummary,
  getTaxHappinessDelta,
  getTaxRateLabel,
  getToolsEfficiencyInfo,
  getTownHallTaxMult,
  hasActiveExchequer,
  hasActiveTreasuryVault,
  recastExcessGoldOneShot,
  recastGoldToBar,
  setRecastBatchCount,
  setTaxRatePct,
} from '../../simulation/EconomySystem';

export interface TaxModalOptions {
  tab?: 'morale' | 'fiscal';
  onSetTab?: (tab: 'morale' | 'fiscal') => void;
}

function estimateDailyTaxRevenue(state: GameState, taxRatePct: number): number {
  const rate = taxRatePct / 100;
  const hallMult = getTownHallTaxMult(state);
  let est = 0;
  for (const b of state.buildings) {
    if (!b.isConstructed || b.isDamaged || b.isOnFire) continue;
    const lvl = b.level ?? 1;
    if (isHousingBuildingType(b.type)) {
      if (rate <= 0) continue;
      const residents = state.townies.filter((t) => t.homeBuildingId === b.id).length;
      est += residents * 3 * rate * hallMult;
    } else if (b.type === 'market') {
      est += 8 * lvl;
    } else if (b.type === 'tavern') {
      est += 9 * lvl;
    } else if (b.type === 'bathhouse') {
      est += 6 * lvl;
    } else if (b.type === 'grand_plaza') {
      est += 12 * lvl;
    } else if (b.type === 'arena') {
      est += 14 * lvl;
    }
  }
  return Math.round(est);
}

export function renderTaxModal(
  content: HTMLElement,
  state: GameState,
  bus: EventBus,
  onClose: () => void,
  onPlayClick: () => void,
  options: TaxModalOptions = {}
): void {
  const tab = options.tab ?? 'fiscal';
  const curPct = getEffectiveTaxRatePct(state);
  const taxDelta = getTaxHappinessDelta(curPct);
  const morale = computeDetailedMorale(state);
  const san = computeSanitationSummary(state);
  const svc = getServiceCapacitySummary(state);
  const toolInfo = getToolsEfficiencyInfo(state);
  const salarySummary = computeDailySalariesSummary(state);
  const h = Math.round(state.economy.happiness);
  const bonusText =
    h >= 80 ? '高昂（全鎮效率 +15%）' : h < 30 ? '不滿（全鎮怠工 -35%）' : '平穩（標準效率）';

  const goldCap = getGoldCapacity(state);
  const goldCur = Math.floor(state.resources.gold);
  const inflationPct = Math.round((state.economy.inflationPct ?? 0) * 10) / 10;
  const priceMultPct = Math.round(getEffectiveInflationMult(state) * 100);
  const exchOk = hasActiveExchequer(state);
  const vaultOk = hasActiveTreasuryVault(state);
  const autoThreshold = state.economy.autoRecastThresholdPct ?? 0;
  const batchCount = Math.max(1, Math.min(20, Math.floor(state.economy.recastBatchCount ?? 1)));
  const excessTargetKeep = Math.floor(goldCap * 0.7);
  const excessBarsAvail = Math.min(
    Math.floor(Math.max(0, goldCur - excessTargetKeep) / COIN_RECAST_COST),
    getGoldBarAvailableSpace(state)
  );
  const unpaidDays = state.economy.unpaidSalaryDays ?? 0;

  let bodyHtml = '';

  if (tab === 'morale') {
    const pillarsHtml = morale.pillars
      .map((p) => {
        const sign = p.score >= 0 ? '+' : '';
        return `
          <div class="morale-pillar-card">
            <div class="morale-pillar-head">
              <span>${p.icon} ${p.label}</span>
              <span><strong>${sign}${p.score}</strong> <small style="opacity:0.65">/ ${p.maxScore} (${p.coveragePct}%)</small></span>
            </div>
            <div class="morale-bar-bg">
              <div class="morale-bar-fill" style="width:${Math.max(4, Math.min(100, p.coveragePct))}%"></div>
            </div>
            <div class="morale-pillar-sub">${p.summary}</div>
            ${p.hint ? `<div class="morale-pillar-hint">💡 ${p.hint}</div>` : ''}
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="morale-overview-box">
        <div>目前民心：<strong>${h}%</strong>（目標 <strong>${morale.netTarget}%</strong>） · 居民士氣：<strong>${bonusText}</strong></div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">
          基礎 50 ｜ 住宅期望(Lv.${morale.avgHouseLevel.toFixed(1)}) ${morale.housingExpectationPenalty > 0 ? `-${morale.housingExpectationPenalty}` : '±0'} ｜ 稅率 ${morale.taxDelta >= 0 ? '+' : ''}${morale.taxDelta}
          ${morale.crowdingPenalty > 0 ? ` ｜ <span style="color:#f87171">擁擠 -${morale.crowdingPenalty}</span>` : ''}
          ${morale.inflationPenalty > 0 ? ` ｜ <span style="color:#fbbf24">通膨 -${morale.inflationPenalty}</span>` : ''}
        </div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">
          🧼 衛生潔淨度：<strong>${san.sanitationPct}%</strong>（清潔力 ${san.cleaningCapacity} / 負荷 ${san.pollutionLoad} · 染病率 ×${san.sickRateMult} · ${san.hasSoapBath ? '✨香皂浴啟用' : san.bathhouseCount > 0 ? '建議配給香皂' : '未建澡堂'}）
        </div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">
          🔨 工具配給：<strong>${toolInfo.label}</strong>（庫存 ${toolInfo.stock} / 需求 ${toolInfo.activeSites}）
        </div>
      </div>
      <div class="morale-pillar-list">${pillarsHtml}</div>
    `;
  } else {
    const estDaily = estimateDailyTaxRevenue(state, curPct);
    const fmtSvc = (label: string, s: { cap: number; ratio: number; crowded: boolean }) =>
      s.cap === 0
        ? `${label}未建`
        : `${label} ${s.cap}/${svc.pop}(${Math.round(s.ratio * 100)}%${s.crowded ? '⚠️' : ''})`;
    const salaryLinesHtml =
      salarySummary.lines.length === 0
        ? `<div style="font-size:11px;color:var(--parchment-dim)">目前無支薪駐守人員（行政與公職機構無人駐守時不支薪亦無效應）。</div>`
        : salarySummary.lines
            .map(
              (l) =>
                `<span style="display:inline-block;margin:2px 6px 2px 0;font-size:10.5px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,0.28);border:1px solid rgba(180,138,86,0.3)">${l.icon} ${l.name}×${l.staffedWorkers}：<strong>-${l.subtotal}💰</strong></span>`
            )
            .join('');

    bodyHtml = `
      <div class="tax-slider-card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px">
          <strong>⚖️ 稅率調整：<span id="tax-slider-label">${getTaxRateLabel(curPct)}</span></strong>
          <span id="tax-slider-delta" style="font-size:12px;color:${taxDelta >= 0 ? '#86efac' : '#fca5a5'}">
            民心 ${taxDelta >= 0 ? '+' : ''}${taxDelta}
          </span>
        </div>
        <input
          id="tax-rate-slider"
          class="tax-slider-input"
          type="range"
          min="0"
          max="180"
          step="5"
          value="${curPct}"
        />
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--parchment-dim)">
          <span>預估日稅收：<strong id="tax-slider-est">+${estDaily} 💰</strong>（含商業）</span>
          <span>昨日實收：<strong>+${state.economy.lastDayTaxIncome} 💰</strong></span>
        </div>
        <div class="tax-quick-row">
          <button class="btn-small ${curPct === 0 ? 'btn-primary' : ''}" data-tax-preset="0">0% 免稅 (+24)</button>
          <button class="btn-small ${curPct === 60 ? 'btn-primary' : ''}" data-tax-preset="60">60% 輕稅</button>
          <button class="btn-small ${curPct === 100 ? 'btn-primary' : ''}" data-tax-preset="100">100% 標準</button>
          <button class="btn-small ${curPct === 140 ? 'btn-primary' : ''}" data-tax-preset="140">140% 重稅</button>
          <button class="btn-small ${curPct === 180 ? 'btn-primary' : ''}" data-tax-preset="180">180% 苛稅</button>
        </div>
      </div>

      <div class="morale-overview-box">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>📜 行政與公職薪俸明細</strong>
          <span style="color:${unpaidDays > 0 ? '#fca5a5' : '#fde68a'};font-weight:700">
            -${salarySummary.totalDailySalary} 💰/日（${salarySummary.staffedCount} 人）
          </span>
        </div>
        <div style="margin-top:4px">${salaryLinesHtml}</div>
        ${
          unpaidDays > 0
            ? `<div style="font-size:10.5px;color:#fca5a5;margin-top:3px">⚠️ 昨日欠薪！市政廳 +25% 徵稅與度支財政署效能暫停中（請補足國庫金幣）。</div>`
            : `<div style="font-size:10.5px;color:var(--parchment-dim);margin-top:3px">昨日實付薪俸：-${state.economy.lastDaySalaries ?? 0} 💰 · 每日收稅後自動扣薪，不足則暫停行政加成。</div>`
        }
      </div>

      <div class="morale-overview-box">
        <div><strong>🏦 皇家國庫與金幣重鑄調節</strong></div>
        <div style="font-size:11.5px;margin-top:3px">
          金幣庫存：<strong>${goldCur} / ${goldCap} 💰</strong>（${Math.min(100, Math.round((goldCur / Math.max(1, goldCap)) * 100))}%）
        </div>
        <div style="font-size:11.5px;color:${inflationPct >= 15 ? '#fbbf24' : 'var(--parchment-dim)'}">
          通貨膨脹率：<strong>${inflationPct}%</strong>（商人進貨價 ×${priceMultPct}%${exchOk ? '，度支署已減半物價衝擊' : ''}）
        </div>
        <div style="font-size:11px;color:var(--parchment-dim);margin-top:2px">
          服務容量：${fmtSvc('🍺酒館/澡堂', svc.tavern)} · ${fmtSvc('⛪信仰', svc.faith)} · ${fmtSvc('🎪慶典', svc.festive)}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px">
          <span style="font-size:11px;color:var(--parchment-dim)">單批重鑄量：</span>
          <button class="btn-small" id="btn-recast-batch-minus">－</button>
          <strong id="recast-batch-val">${batchCount} 根 (${batchCount * COIN_RECAST_COST}💰)</strong>
          <button class="btn-small" id="btn-recast-batch-plus">＋</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px">
          <button class="btn-small btn-primary" id="btn-recast-gold" ${!exchOk || !vaultOk || goldCur < COIN_RECAST_COST * batchCount ? 'disabled style="opacity:0.55"' : ''}>
            🔥 重鑄 ${batchCount} 🟨金條 (-${batchCount * COIN_RECAST_COST}💰 / -${batchCount * 6}%通膨)
          </button>
          <button class="btn-small" id="btn-recast-oneshot" ${!exchOk || !vaultOk || excessBarsAvail <= 0 ? 'disabled style="opacity:0.55"' : ''}>
            ⚡ 單次回收超額金幣 (${excessBarsAvail > 0 ? `可鑄 ${excessBarsAvail} 條` : '未超70%水位'})
          </button>
        </div>
        <div style="margin-top:8px">
          <div style="display:flex;justify-content:space-between;font-size:11px">
            <span>⚙️ 自動鑄條水位：<strong id="auto-recast-label">${autoThreshold > 0 ? `超過 ${autoThreshold}% (${Math.floor(goldCap * (autoThreshold / 100))}💰)` : '已關閉'}</strong></span>
          </div>
          <input
            id="auto-recast-slider"
            class="tax-slider-input"
            type="range"
            min="0"
            max="95"
            step="5"
            value="${autoThreshold}"
            ${!exchOk || !vaultOk ? 'disabled' : ''}
          />
          <div id="auto-recast-hint" style="font-size:10px;color:var(--parchment-dim)">0%=關閉；設為 60%～95% 時每日滿線將自動回收並重鑄 ${batchCount} 根金條</div>
        </div>
        ${
          !exchOk || !vaultOk
            ? `<div style="font-size:10.5px;color:#fcd34d;margin-top:5px">💡 須同時擁有已竣工並指派官員的「🏛️ 度支財政署」與「🏦 皇家金庫」，方可進行金幣回收鑄條與穩價控管。</div>`
            : ''
        }
      </div>
    `;
  }

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>${tab === 'morale' ? '😊 城鎮民心與衛生明細' : '⚖️ 稅率與王國財政管理'}</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-tabs">
      <button class="tab-btn ${tab === 'morale' ? 'active' : ''}" data-tm-tab="morale">📊 民心民生明細</button>
      <button class="tab-btn ${tab === 'fiscal' ? 'active' : ''}" data-tm-tab="fiscal">⚖️ 稅率與財政</button>
    </div>
    <div class="modal-scroll-body">${bodyHtml}</div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-tm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onPlayClick();
      const nextTab = (btn.dataset.tmTab as 'morale' | 'fiscal') ?? 'fiscal';
      options.onSetTab?.(nextTab);
      renderTaxModal(content, state, bus, onClose, onPlayClick, { ...options, tab: nextTab });
      content.querySelector('.modal-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  const slider = content.querySelector<HTMLInputElement>('#tax-rate-slider');
  const lblEl = content.querySelector<HTMLElement>('#tax-slider-label');
  const deltaEl = content.querySelector<HTMLElement>('#tax-slider-delta');
  const estEl = content.querySelector<HTMLElement>('#tax-slider-est');

  const updateSliderPreview = (pct: number) => {
    setTaxRatePct(state, bus, pct);
    const d = getTaxHappinessDelta(pct);
    if (lblEl) lblEl.textContent = getTaxRateLabel(pct);
    if (deltaEl) {
      deltaEl.textContent = `民心 ${d >= 0 ? '+' : ''}${d}`;
      deltaEl.style.color = d >= 0 ? '#86efac' : '#fca5a5';
    }
    if (estEl) {
      estEl.textContent = `+${estimateDailyTaxRevenue(state, pct)} 💰`;
    }
    content.querySelectorAll<HTMLButtonElement>('[data-tax-preset]').forEach((pb) => {
      pb.classList.toggle('btn-primary', Number(pb.dataset.taxPreset) === pct);
    });
  };

  slider?.addEventListener('input', () => {
    updateSliderPreview(Number(slider.value));
  });

  content.querySelectorAll<HTMLButtonElement>('[data-tax-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onPlayClick();
      const pct = Number(btn.dataset.taxPreset);
      if (slider) slider.value = String(pct);
      updateSliderPreview(pct);
    });
  });

  content.querySelector('#btn-recast-batch-minus')?.addEventListener('click', () => {
    onPlayClick();
    setRecastBatchCount(state, bus, batchCount - 1);
    preserveModalScroll(content, () =>
      renderTaxModal(content, state, bus, onClose, onPlayClick, options)
    );
  });

  content.querySelector('#btn-recast-batch-plus')?.addEventListener('click', () => {
    onPlayClick();
    setRecastBatchCount(state, bus, batchCount + 1);
    preserveModalScroll(content, () =>
      renderTaxModal(content, state, bus, onClose, onPlayClick, options)
    );
  });

  content.querySelector('#btn-recast-gold')?.addEventListener('click', () => {
    onPlayClick();
    recastGoldToBar(state, bus, batchCount);
    preserveModalScroll(content, () =>
      renderTaxModal(content, state, bus, onClose, onPlayClick, options)
    );
  });

  content.querySelector('#btn-recast-oneshot')?.addEventListener('click', () => {
    onPlayClick();
    recastExcessGoldOneShot(state, bus, 0.7);
    preserveModalScroll(content, () =>
      renderTaxModal(content, state, bus, onClose, onPlayClick, options)
    );
  });

  const autoSlider = content.querySelector<HTMLInputElement>('#auto-recast-slider');
  const autoLabelEl = content.querySelector<HTMLElement>('#auto-recast-label');
  const syncAutoRecastDom = (val: number) => {
    const nextVal = val > 0 && val < 50 ? 50 : val;
    state.economy.autoRecastThresholdPct = nextVal;
    if (autoSlider && Number(autoSlider.value) !== nextVal) {
      autoSlider.value = String(nextVal);
    }
    if (autoLabelEl) {
      autoLabelEl.textContent =
        nextVal > 0
          ? `超過 ${nextVal}% (${Math.floor(goldCap * (nextVal / 100))}💰)`
          : '已關閉';
    }
    return nextVal;
  };
  autoSlider?.addEventListener('input', () => {
    syncAutoRecastDom(Number(autoSlider.value));
  });
  autoSlider?.addEventListener('change', () => {
    const nextVal = syncAutoRecastDom(Number(autoSlider.value));
    bus.emit('log:message', {
      message:
        nextVal > 0
          ? `⚙️ 已設定自動鑄條水位 ${nextVal}%（每次重鑄 ${state.economy.recastBatchCount ?? 1} 根金條）`
          : '⚙️ 已關閉度支署自動鑄條',
      category: 'economy',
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

  content.classList.add('modal-wide', 'modal-fixed-height');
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
      content.querySelector('.modal-scroll-body')?.classList.add('tab-pane-anim');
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
