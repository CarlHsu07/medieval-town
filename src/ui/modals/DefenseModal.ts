import { GameState, RaidDirection, SoldierClass } from '../../core/types';
import { MILITARY_RATION_PRIORITY, SOLDIER_SPECS } from '../../data/buildings/military';
import {
  getBarracksSoldierCapacity,
  getDefenseSummary,
  getRaidTributeCost,
  getWallRepairEstimate,
  getWatchtowerGarrisonCapacity,
  getWatchtowerRange,
} from '../../simulation/DefenseSystem';
import { preserveModalScroll } from './modalUtils';
import { escapeHtml } from '../escapeHtml';

export interface DefenseModalDeps {
  getState: () => GameState;
  onTogglePeaceMode: (peace: boolean) => void;
  onToggleAlarm: () => void;
  onSetBarracksSoldierTarget: (barracksId: string, cls: SoldierClass, target: number) => void;
  onSetDefenseRallyDir: (dir: RaidDirection | null) => void;
  onSetWatchtowerGarrisonMode: (
    towerId: string,
    mode: 'archer_first' | 'balanced' | 'paused'
  ) => void;
  onRepairAllWalls: () => void;
  onPayRaidTribute?: () => { ok: boolean; cost: number; reason?: string };
  onSelectBuilding: (buildingId: string, gx: number, gy: number) => void;
  onClose: () => void;
  onPlayClick: () => void;
}

const SOLDIER_CLASSES: SoldierClass[] = ['archer', 'swordsman', 'heavy_guard'];
const DEFAULT_SOLDIER_TARGETS: Record<SoldierClass, number> = {
  archer: 2,
  swordsman: 2,
  heavy_guard: 1,
};

function sumRations(buf: Partial<Record<string, number>>): number {
  let total = 0;
  for (const r of MILITARY_RATION_PRIORITY) total += buf[r] ?? 0;
  return total;
}

function formatRepairEst(est: ReturnType<typeof getWallRepairEstimate>): string {
  const parts: string[] = [];
  if (est.log > 0) parts.push(`🪵${est.log}`);
  if (est.plank > 0) parts.push(`🟫${est.plank}`);
  if (est.stone > 0) parts.push(`🪨${est.stone}`);
  if (est.gold > 0) parts.push(`💰${est.gold}`);
  return parts.length > 0 ? parts.join(' ') : '免耗材';
}

export function renderDefenseModal(
  content: HTMLElement,
  deps: DefenseModalDeps
): void {
  const state = deps.getState();
  const sum = getDefenseSummary(state);
  const repairEst = getWallRepairEstimate(state);

  const dirMap: Record<RaidDirection, string> = {
    north: '北方',
    south: '南方',
    east: '東方',
    west: '西方',
  };

  let threatBanner = '';
  if (sum.peaceMode) {
    threatBanner = `
      <div class="guide-card" style="border-color:rgba(134,239,172,0.4);background:rgba(20,83,45,0.22)">
        <strong>🕊️ 和平建城模式進行中</strong><br/>
        山賊與外敵已休兵，您可專注建設城鎮或興建城防部隊；如需挑戰防禦戰，隨時可於下方或設定開啟敵襲。
      </div>
    `;
  } else if (sum.raidActive) {
    threatBanner = `
      <div class="guide-card" style="border-color:rgba(248,113,113,0.7);background:rgba(127,29,29,0.4)">
        <strong>⚔️ 邊境敵襲交戰中！（現場山賊 ${sum.raiderCount} 名）</strong><br/>
        我軍戰力：守備巡邏 ${sum.totalSoldiers} 名（哨塔駐軍 ${sum.garrisonCount} 名 · 傷兵 ${sum.woundedCount} 名）。第 2 波起含 💣攻城工兵（對牆 2.6× 傷害），建議以哨塔／哨站優先狙殺！
      </div>
    `;
  } else if (sum.raidWarningDays > 0) {
    const dirLabel = sum.raidWarningDir ? dirMap[sum.raidWarningDir] ?? '邊境' : '邊境';
    const tributeCost = getRaidTributeCost(state);
    const canAffordTribute = (state.resources.gold ?? 0) >= tributeCost;
    const tribCount = state.defense?.tributeCount ?? 0;
    threatBanner = `
      <div class="guide-card" style="border-color:rgba(251,191,36,0.65);background:rgba(120,53,15,0.35)">
        <strong>⚠️ 哨探急報：山賊預計 ${sum.raidWarningDays} 天後從【${dirLabel}】來襲！</strong><br/>
        建議立即一鍵集結巡邏隊前往【${dirLabel}】防線，或支付納貢金幣買路退敵（停戰 3 天${tribCount > 0 ? ` · 連續納貢 ${tribCount} 次` : ''}）。
        ${
          deps.onPayRaidTribute
            ? `<div style="margin-top:6px"><button id="btn-def-pay-tribute" class="btn-small btn-primary" ${canAffordTribute ? '' : 'disabled style="opacity:0.5"'}>🤝 外交買路退敵（-${tributeCost}💰）</button></div>`
            : ''
        }
      </div>
    `;
  } else {
    const graceText =
      sum.graceDaysLeft > 0
        ? `（新手保護期剩 ${sum.graceDaysLeft} 天）`
        : '威脅隨小鎮繁榮度逐步累積，85% 將提前 1 天發出邊境警訊';
    threatBanner = `
      <div class="guide-card">
        <strong>🛡️ 邊境威脅度：${sum.threatLevel}%</strong> ${graceText}
        <div class="insp-progress" style="margin-top:5px">
          <div class="insp-progress-fill" style="width:${sum.threatLevel}%;background:${sum.threatLevel >= 65 ? '#f59e0b' : '#60a5fa'}"></div>
        </div>
      </div>
    `;
  }

  const rallyOptions: Array<{ id: RaidDirection | null; label: string }> = [
    { id: null, label: '營區巡邏' },
    { id: 'north', label: '北' },
    { id: 'south', label: '南' },
    { id: 'west', label: '西' },
    { id: 'east', label: '東' },
  ];
  const rallyBtnsHtml = rallyOptions
    .map((opt) => {
      const isActive = sum.rallyDir === opt.id;
      const isWarned = opt.id !== null && sum.raidWarningDays > 0 && sum.raidWarningDir === opt.id;
      return `<button class="btn-small ${isActive ? 'btn-primary' : ''}" data-rally-dir="${opt.id ?? 'home'}">${isWarned ? '⚠️ ' : ''}${opt.label}</button>`;
    })
    .join('');

  const barracksList = state.buildings.filter((b) => b.type === 'barracks' && b.isConstructed);
  const towersList = state.buildings.filter(
    (b) => (b.type === 'watchtower' || b.type === 'border_outpost') && b.isConstructed
  );

  const barracksHtml =
    barracksList.length === 0
      ? '<div class="setting-sub">尚未興建「⚔️ 兵營」。請於建造目錄 →「🛡️ 城防軍事」建造兵營開始招募士兵。</div>'
      : barracksList
          .map((b, idx) => {
            const cap = getBarracksSoldierCapacity(b);
            const curSoldiers = (state.defense?.soldiers ?? []).filter((s) => s.barracksId === b.id);
            const targets = b.soldierTargets ?? DEFAULT_SOLDIER_TARGETS;
            const rations = sumRations(b.inputBuffer);
            const inlineTargets = SOLDIER_CLASSES.map((cls) => {
              const sp = SOLDIER_SPECS[cls];
              const activeCnt = curSoldiers.filter((s) => s.soldierClass === cls).length;
              const tgt = targets[cls] ?? DEFAULT_SOLDIER_TARGETS[cls];
              return `
                <div style="display:flex;align-items:center;gap:4px;font-size:11px">
                  <span>${sp.icon}${activeCnt}/${tgt}</span>
                  <button class="worker-btn" data-dm-bk="${b.id}" data-dm-cls="${cls}" data-dm-delta="-1">−</button>
                  <button class="worker-btn" data-dm-bk="${b.id}" data-dm-cls="${cls}" data-dm-delta="1">＋</button>
                </div>
              `;
            }).join('');
            return `
              <div class="setting-row" style="flex-direction:column;align-items:stretch;gap:6px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div>
                    <div class="setting-title">⚔️ 第 ${idx + 1} 兵營 (Lv.${b.level}) · 駐訓 ${curSoldiers.length}/${cap}</div>
                    <div class="setting-sub">${escapeHtml(b.statusText)} · 教官 ${b.assignedWorkerIds.length}/${b.targetWorkers ?? 2}</div>
                    <div class="setting-sub">儲備：🍞${rations} · 🏹${b.inputBuffer.arrows ?? 0} · ⚔️${b.inputBuffer.sword ?? 0} · 🛡️${b.inputBuffer.armor ?? 0}</div>
                  </div>
                  <button class="btn-small" data-jump-bld="${b.id}" data-jx="${b.x + 1.5}" data-jy="${b.y + 1.5}">🎯 定位</button>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:10px;padding-top:4px;border-top:1px dashed rgba(214,178,122,0.2)">
                  ${inlineTargets}
                </div>
              </div>
            `;
          })
          .join('');

  const towersHtml =
    towersList.length === 0
      ? '<div class="setting-sub">尚未興建「🗼 箭塔哨所」或「🚩 邊境哨站」。完訓士兵會自動分派進駐守禦來犯山賊。</div>'
      : towersList
          .map((b, idx) => {
            const isOutpost = b.type === 'border_outpost';
            const cap = getWatchtowerGarrisonCapacity(b);
            const cur = b.assignedSoldierIds?.length ?? 0;
            const range = getWatchtowerRange(b);
            const rations = sumRations(b.inputBuffer);
            const mode = b.garrisonMode ?? (isOutpost ? 'balanced' : 'archer_first');
            const titleLabel = isOutpost ? `🚩 第 ${idx + 1} 邊境哨站` : `🗼 第 ${idx + 1} 箭塔`;
            const jOff = b.width * 0.5;
            return `
              <div class="setting-row" style="flex-direction:column;align-items:stretch;gap:5px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div>
                    <div class="setting-title">${titleLabel} (Lv.${b.level}) · 駐軍 ${cur}/${cap}</div>
                    <div class="setting-sub">射程 ${range} 格${isOutpost ? '（近戰主動出擊）' : ''} · 🍞${rations} · 🏹${b.inputBuffer.arrows ?? 0} · ⚔️${b.inputBuffer.sword ?? 0} · 🛡️${b.inputBuffer.armor ?? 0}</div>
                    <div class="setting-sub">${escapeHtml(b.statusText)}</div>
                  </div>
                  <button class="btn-small" data-jump-bld="${b.id}" data-jx="${b.x + jOff}" data-jy="${b.y + jOff}">定位</button>
                </div>
                <div style="display:flex;gap:4px;flex-wrap:wrap">
                  <button class="btn-small ${mode === 'archer_first' ? 'btn-primary' : ''}" data-tw-id="${b.id}" data-tw-mode="archer_first">🏹 弓手優先</button>
                  <button class="btn-small ${mode === 'balanced' ? 'btn-primary' : ''}" data-tw-id="${b.id}" data-tw-mode="balanced">⚖️ 均衡駐防</button>
                  <button class="btn-small ${mode === 'paused' ? 'btn-danger' : ''}" data-tw-id="${b.id}" data-tw-mode="paused">⏸ 暫停駐防</button>
                </div>
              </div>
            `;
          })
          .join('');

  const specsHtml = SOLDIER_CLASSES.map((cls) => {
    const sp = SOLDIER_SPECS[cls];
    const count = sum.soldierCounts[cls] ?? 0;
    const gearText = Object.entries(sp.gearCost)
      .map(([k, v]) => `${k === 'arrows' ? '🏹箭矢' : k === 'sword' ? '⚔️刀劍' : '🛡️防具'}×${v}`)
      .join(' ');
    return `
      <div class="setting-row">
        <div>
          <div class="setting-title">${sp.icon} ${sp.name}（現役 ${count} 名）</div>
          <div class="setting-sub">生命 ${sp.maxHp} · 攻擊 ${sp.attackDamage} · 射程 ${sp.attackRange} · 威懾 +${sp.threatDeterrence}</div>
          <div class="setting-sub">募兵：💰${sp.trainGold} ＋ 軍糧×${sp.trainFood} ＋ ${gearText} ｜ 日維護：💰${sp.dailySalary}/日</div>
        </div>
      </div>
    `;
  }).join('');

  const reportsHtml =
    (state.defense?.recentReports ?? []).length === 0
      ? '<div class="setting-sub">尚無邊境戰報紀錄。</div>'
      : (state.defense?.recentReports ?? [])
          .map((r) => `<div class="setting-sub" style="padding:3px 0;border-bottom:1px dashed rgba(214,178,122,0.16)">• ${escapeHtml(r)}</div>`)
          .join('');

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>🛡️ 城防軍備與邊境軍情</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-scroll-body">
      <div class="tax-kpi-row" style="margin-bottom:8px">
        <div class="tax-kpi"><span>現役總兵力</span><strong>${sum.totalSoldiers} 名</strong></div>
        <div class="tax-kpi"><span>哨塔／哨站駐軍</span><strong>${sum.mannedTowerCount + sum.mannedOutpostCount}/${sum.watchtowerCount + sum.outpostCount} 座</strong></div>
        <div class="tax-kpi"><span>城牆／烽火台</span><strong>${sum.wallCount} 段 / 🔥${sum.beaconCount}</strong></div>
        <div class="tax-kpi"><span>治安民心加成</span><strong>+${sum.securityMoraleBonus} 😊</strong></div>
      </div>

      ${threatBanner}

      <div class="settings-list" style="margin:8px 0">
        <div class="setting-row">
          <div>
            <div class="setting-title">⚔️ 邊境敵襲開關（目前：${sum.peaceMode ? '🕊️ 和平建城' : '⚔️ 敵襲開啟'}）</div>
            <div class="setting-sub">可隨時切換是否遭遇山賊襲擾（既有建築與部隊保留不受影響）</div>
          </div>
          <button id="btn-def-peace-toggle" class="btn-small ${sum.peaceMode ? '' : 'btn-primary'}">
            ${sum.peaceMode ? '開啟敵襲' : '切回和平'}
          </button>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">🔔 城鎮警報鐘（目前：${sum.alarmActive ? '🚨 警報避險中' : '🟢 解除'}）</div>
            <div class="setting-sub">拉響警報後，非戰鬥居民會暫停戶外採伐搬運並就近躲入市政廳、兵營或民宅避險</div>
          </div>
          <button id="btn-def-alarm-toggle" class="btn-small ${sum.alarmActive ? 'btn-danger' : 'btn-primary'}">
            ${sum.alarmActive ? '解除警報' : '拉響警報'}
          </button>
        </div>

        <div class="setting-row" style="flex-direction:column;align-items:stretch;gap:6px">
          <div>
            <div class="setting-title">🚩 巡邏部隊集結點（目前：${sum.rallyDir ? dirMap[sum.rallyDir] + '邊境' : '兵營周邊'}）</div>
            <div class="setting-sub">預警期間可提前命令非哨塔巡邏隊移防對應邊境方向迎擊山賊</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:4px">${rallyBtnsHtml}</div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">🧱 城牆與城門整備（待修 ${repairEst.count} 段）</div>
            <div class="setting-sub">${repairEst.count > 0 ? `預估耗材：${formatRepairEst(repairEst)}` : '所有城牆與城門皆處於完好狀態（可於建築檢視視窗升級增加 HP 上限）'}</div>
          </div>
          <button id="btn-def-repair-walls" class="btn-small btn-primary" ${repairEst.count > 0 ? '' : 'disabled style="opacity:0.45"'}>
            🛠️ 一鍵修補
          </button>
        </div>
      </div>

      <h4 class="modal-sec-title">⚔️ 兵營訓練中心（直接微調各兵種目標人數）</h4>
      <div class="settings-list" style="margin-bottom:8px">${barracksHtml}</div>

      <h4 class="modal-sec-title">🗼 箭塔哨所駐防狀況（可切換駐防優先策略）</h4>
      <div class="settings-list" style="margin-bottom:8px">${towersHtml}</div>

      <h4 class="modal-sec-title">📋 兵種編制說明（含駐軍維持費 · 於兵營訓練）</h4>
      <div class="settings-list" style="margin-bottom:8px">${specsHtml}</div>

      <h4 class="modal-sec-title">📜 近期邊境戰報（累計擊退 ${sum.raidsDefended} 次 · 失守 ${sum.raidsLost} 次 · 牆體受損 ${sum.damagedWalls} 段）</h4>
      <div class="guide-card">${reportsHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelector('#btn-def-peace-toggle')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.onTogglePeaceMode(!sum.peaceMode);
    preserveModalScroll(content, () => renderDefenseModal(content, deps));
  });
  content.querySelector('#btn-def-alarm-toggle')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.onToggleAlarm();
    preserveModalScroll(content, () => renderDefenseModal(content, deps));
  });
  content.querySelector('#btn-def-repair-walls')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.onRepairAllWalls();
    preserveModalScroll(content, () => renderDefenseModal(content, deps));
  });
  content.querySelector('#btn-def-pay-tribute')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.onPayRaidTribute?.();
    preserveModalScroll(content, () => renderDefenseModal(content, deps));
  });
  content.querySelectorAll<HTMLButtonElement>('[data-rally-dir]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const raw = btn.dataset.rallyDir;
      const next: RaidDirection | null = raw === 'home' ? null : (raw as RaidDirection);
      deps.onSetDefenseRallyDir(next);
      preserveModalScroll(content, () => renderDefenseModal(content, deps));
    });
  });
  content.querySelectorAll<HTMLButtonElement>('[data-dm-bk]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bkId = btn.dataset.dmBk!;
      const cls = btn.dataset.dmCls as SoldierClass;
      const delta = Number(btn.dataset.dmDelta ?? 0);
      const bk = state.buildings.find((x) => x.id === bkId);
      const curTgt = bk?.soldierTargets?.[cls] ?? DEFAULT_SOLDIER_TARGETS[cls];
      deps.onSetBarracksSoldierTarget(bkId, cls, curTgt + delta);
      preserveModalScroll(content, () => renderDefenseModal(content, deps));
    });
  });
  content.querySelectorAll<HTMLButtonElement>('[data-tw-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const twId = btn.dataset.twId!;
      const mode = btn.dataset.twMode as 'archer_first' | 'balanced' | 'paused';
      deps.onSetWatchtowerGarrisonMode(twId, mode);
      preserveModalScroll(content, () => renderDefenseModal(content, deps));
    });
  });
  content.querySelectorAll<HTMLButtonElement>('[data-jump-bld]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const id = btn.dataset.jumpBld!;
      const gx = Number(btn.dataset.jx ?? 0);
      const gy = Number(btn.dataset.jy ?? 0);
      deps.onClose();
      deps.onSelectBuilding(id, gx, gy);
    });
  });
}
