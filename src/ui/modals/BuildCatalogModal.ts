import {
  BuildingDef,
  BuildingRecipe,
  BuildingType,
  BuildUiCategory,
  GameState,
  NamedBuildingRecipe,
  ResourceType,
} from '../../core/types';
import {
  BUILD_MENU_ORDER,
  BUILD_UI_CATEGORIES,
  BUILDINGS,
  RESOURCES,
} from '../../simulation/ResourceDef';
import { canAfford } from '../../simulation/BuildingSystem';
import { BUILD_CAT_SVGS, SVG_UI_CATALOG, SVG_UI_GOLD } from '../../data/uiIcons';
import { preserveModalScroll } from './modalUtils';
import { escapeHtml } from '../escapeHtml';

export interface BuildCatalogModalDeps {
  getState: () => GameState;
  getCategory: () => BuildUiCategory;
  setCategory: (cat: BuildUiCategory) => void;
  getSearch: () => string;
  setSearch: (q: string) => void;
  isAffordableOnly: () => boolean;
  setAffordableOnly: (v: boolean) => void;
  onSelectBuilding: (type: BuildingType) => void;
  getBuildingThumb?: (type: BuildingType) => string | null;
  onOpenManual: () => void;
  onClose: () => void;
  onPlayClick: () => void;
}

const TAXED_BUILDINGS = new Set<BuildingType>([
  'cottage',
  'townhouse',
  'manor_house',
  'market',
  'tavern',
  'bathhouse',
  'grand_plaza',
  'arena',
]);

function formatCostBadges(state: GameState, def: BuildingDef): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(def.cost)) {
    if (!v) continue;
    if (k === 'gold') {
      const ok = state.resources.gold >= v;
      parts.push(`<span class="cost-badge ${ok ? '' : 'missing'}">${SVG_UI_GOLD}${v}</span>`);
    } else {
      const r = k as ResourceType;
      const ok = (state.resources[r] ?? 0) >= v;
      parts.push(
        `<span class="cost-badge ${ok ? '' : 'missing'}">${RESOURCES[r].htmlIcon}${RESOURCES[r].name}×${v}</span>`
      );
    }
  }
  return parts.join('');
}

function formatRecipeSummary(rec: BuildingRecipe | NamedBuildingRecipe): string {
  const label = 'label' in rec && rec.label ? `<strong>${rec.label}</strong>：` : '';
  const ins: string[] = [];
  if (rec.inputs && rec.inputs.length > 0) {
    rec.inputs.forEach((i, idx) => {
      const alt =
        idx === 0 && rec.altInput
          ? `（或 ${RESOURCES[rec.altInput.resource].htmlIcon}${RESOURCES[rec.altInput.resource].name}×${rec.altInput.amount}）`
          : '';
      ins.push(`${RESOURCES[i.resource].htmlIcon}${RESOURCES[i.resource].name}×${i.amount}${alt}`);
    });
  } else if (rec.input) {
    const alt = rec.altInput
      ? `（或 ${RESOURCES[rec.altInput.resource].htmlIcon}${RESOURCES[rec.altInput.resource].name}×${rec.altInput.amount}）`
      : '';
    ins.push(`${RESOURCES[rec.input.resource].htmlIcon}${RESOURCES[rec.input.resource].name}×${rec.input.amount}${alt}`);
  }

  const outs: string[] = [];
  if (rec.output) {
    outs.push(`${RESOURCES[rec.output.resource].htmlIcon}${RESOURCES[rec.output.resource].name}×${rec.output.amount}`);
  }
  if (rec.extraOutput) {
    outs.push(`${RESOURCES[rec.extraOutput.resource].htmlIcon}${RESOURCES[rec.extraOutput.resource].name}×${rec.extraOutput.amount}`);
  }
  if (rec.goldOutput) {
    outs.push(`${SVG_UI_GOLD}${rec.goldOutput}`);
  }

  const inStr = ins.length > 0 ? ins.join(' ＋ ') : '採集 / 無前置消耗';
  const outStr = outs.length > 0 ? outs.join(' ＋ ') : '提供城鎮服務';
  return `<div>${label}${inStr} ➜ ${outStr} <small style="color:var(--parchment-dim)">(${rec.durationSec}s)</small></div>`;
}

export function buildBuildingDetailHtml(def: BuildingDef): string {
  const recipes: Array<BuildingRecipe | NamedBuildingRecipe> =
    def.recipes && def.recipes.length > 0 ? def.recipes : def.recipe ? [def.recipe] : [];

  const placementRules: string[] = [];
  if (def.type === 'road' || def.type === 'cobble_road') {
    placementRules.push('不可建於水域、礦脈或已有建築地塊');
  } else if (def.type === 'palisade' || def.type === 'stone_wall') {
    placementRules.push('1×1 支援拖曳拉線築牆（石城牆可直接覆蓋木柵升級）；阻擋山賊通行');
  } else if (def.isGate) {
    placementRules.push('1×1 城門：友軍與商隊自由通行，山賊視同封閉城牆阻隔');
  } else {
    placementRules.push(`占地 ${def.width}×${def.height} 格，須建於非水域/礦脈空地`);
  }
  if (def.requiresWaterAdjacent) placementRules.push('須緊鄰水域岸邊');
  if (def.requiresDeposit) {
    const deps = Array.isArray(def.requiresDeposit) ? def.requiresDeposit : [def.requiresDeposit];
    const depNames = deps.map((d) =>
      d === 'stone' ? '岩石礦脈' : d === 'clay' ? '河岸陶土' : d === 'iron' ? '鐵礦脈' : '金礦脈'
    );
    placementRules.push(`須靠近 ${depNames.join(' / ')} 3 格內（有有限蘊藏量）`);
  }
  if (def.isGatherer) placementRules.push('周邊 12 格內有森林即可伐木（樹木隨季節再生）');
  if (def.requiresBorderZone) placementRules.push('須建於地圖外圍邊境地帶（距任一邊界 ≤ 22%）');

  const metaParts: string[] = [];
  if (def.workersNeeded > 0) metaParts.push(`基礎崗位 ${def.workersNeeded} 人（可調降為 1 人）`);
  else if (def.type === 'watchtower') metaParts.push('進駐兵營完訓士兵 (2/3/4 名)');
  else if (def.type === 'border_outpost') metaParts.push('進駐混合守軍 (3/4/5 名 · 近戰出擊)');
  else metaParts.push('免派常駐工人');
  if (def.irrigationRadius) metaParts.push(`灌溉半徑 ${def.irrigationRadius}/13/16 格`);
  if (def.housingCapacity > 0) metaParts.push(`容納 ${def.housingCapacity} 人口`);
  if (def.storageCapacity) metaParts.push(`倉儲 +${def.storageCapacity} 格`);
  if (def.inputMax >= 24) metaParts.push(`軍需專倉 ${def.inputMax} 格`);
  if (def.wallHp) metaParts.push(`城防耐久 ${def.wallHp} HP`);
  if (def.happinessBonus) metaParts.push(`民心 +${def.happinessBonus}`);
  if (def.appealValue) metaParts.push(`造景魅力 +${def.appealValue}（半徑 ${def.appealRadius ?? 3} 格）`);
  if (def.sanitationPower) metaParts.push(`衛生輔助 +${def.sanitationPower}`);
  if (def.isDecor) metaParts.push('免老化・不失火・免修復');
  if (def.fireRisk) metaParts.push(`火險 ×${def.fireRisk}`);
  metaParts.push(TAXED_BUILDINGS.has(def.type) ? '納入稅收/商業收益' : '免徵稅（生產/公共）');

  return `
    <div class="b-detail-box">
      <div><strong>📌 用途：</strong>${def.shortDesc}</div>
      <div><strong>⚙️ 屬性：</strong>${metaParts.join(' · ')}</div>
      <div><strong>🧱 施工：</strong>${def.buildTimeSec > 0 ? `需搬運材料至工地（工時 ${def.buildTimeSec}s）` : '即時鋪設完成'}</div>
      <div><strong>📍 選址：</strong>${placementRules.join('；')}</div>
      ${
        recipes.length > 0
          ? `<div style="margin-top:4px"><strong>🔄 消耗與產出項目：</strong>${recipes.map(formatRecipeSummary).join('')}</div>`
          : ''
      }
    </div>
  `;
}

export function renderBuildCatalogModal(
  content: HTMLElement,
  deps: BuildCatalogModalDeps
): void {
  const state = deps.getState();
  const activeCat = deps.getCategory();
  const query = deps.getSearch().trim().toLowerCase();
  const affordableOnly = deps.isAffordableOnly();

  const expandedSet = new Set<string>(
    Array.from(content.querySelectorAll<HTMLElement>('.b-detail-wrap.open')).map(
      (el) => el.dataset.detailWrap ?? ''
    )
  );

  const countByType = new Map<BuildingType, number>();
  for (const b of state.buildings) {
    countByType.set(b.type, (countByType.get(b.type) ?? 0) + 1);
  }

  const tabsHtml = BUILD_UI_CATEGORIES.map(
    (c) =>
      `<button class="tab-btn ${!query && c.id === activeCat ? 'active' : ''}" data-cat-tab="${c.id}" title="${c.desc}">${BUILD_CAT_SVGS[c.id]} ${c.label}</button>`
  ).join('');

  const filtered = BUILD_MENU_ORDER.filter((type) => {
    const def = BUILDINGS[type];
    if (affordableOnly && !canAfford(state, def.cost)) return false;
    if (query) {
      const hay = [
        def.name,
        def.shortDesc,
        def.type,
        ...(def.recipes?.map((r) => r.label) ?? []),
        def.recipe?.output ? RESOURCES[def.recipe.output.resource].name : '',
        ...(def.recipes?.map((r) => (r.output ? RESOURCES[r.output.resource].name : '')) ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    }
    return def.uiCategory === activeCat;
  });

  const activeCatMeta = BUILD_UI_CATEGORIES.find((c) => c.id === activeCat);

  const cardsHtml =
    filtered.length > 0
      ? filtered
          .map((type) => {
            const def = BUILDINGS[type];
            const ok = canAfford(state, def.cost);
            const builtCnt = countByType.get(type) ?? 0;
            const isOpen = expandedSet.has(type);
            const thumb = deps.getBuildingThumb?.(type) ?? null;
            const iconHtml = thumb
              ? `<span class="catalog-thumb-frame"><img class="catalog-thumb" src="${thumb}" alt="${escapeHtml(def.name)}" width="44" height="44" /></span>`
              : `<span class="catalog-icon">${def.icon}</span>`;
            return `
              <div class="catalog-card ${ok ? '' : 'unaffordable'}">
                <div class="catalog-card-top">
                  <div class="catalog-title-wrap">
                    ${iconHtml}
                    <div>
                      <div class="catalog-name">${def.name}</div>
                      <div class="catalog-meta">${def.width}×${def.height}${builtCnt > 0 ? ` · 已建 ${builtCnt}` : ''} · ${def.workersNeeded > 0 ? `崗位 ${def.workersNeeded}` : '自動'}</div>
                    </div>
                  </div>
                  <button class="cat-help-btn ${isOpen ? 'active' : ''}" data-help-btn="${type}" title="展開詳細用途、耗用與產出說明">？</button>
                </div>
                <div class="catalog-short">${def.shortDesc}</div>
                <div class="catalog-costs">${formatCostBadges(state, def)}</div>
                <div class="b-detail-wrap ${isOpen ? 'open' : ''}" data-detail-wrap="${type}">
                  ${isOpen ? buildBuildingDetailHtml(def) : ''}
                </div>
                <div class="catalog-card-actions">
                  <button class="btn-small btn-primary catalog-pick-btn" data-pick-building="${type}">
                    選擇建造
                  </button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div style="padding:18px;text-align:center;color:var(--parchment-dim);font-size:12px">找不到符合條件的建築（可清除搜尋或關閉「僅顯示可負擔」篩選）</div>`;

  content.classList.add('modal-wide');
  content.innerHTML = `
    <div class="modal-header">
      <h3 style="display:flex;align-items:center;gap:6px">${SVG_UI_CATALOG} 城鎮建築目錄（共 ${BUILD_MENU_ORDER.length} 種建築）</h3>
      <div style="display:flex;gap:6px;align-items:center">
        <button class="btn-small" id="cat-open-manual-btn" title="開啟完整遊戲百科手冊">📘 遊戲手冊</button>
        <button class="insp-close" id="modal-close-btn">✕</button>
      </div>
    </div>
    <div class="modal-sticky-top">
      <div class="catalog-toolbar">
        <input id="cat-search-input" class="catalog-search" type="search" placeholder="搜尋建築、產品、功能（例如：香腸 / 鐵礦 / 醫療）" value="${escapeHtml(deps.getSearch())}" />
        <button id="cat-afford-toggle" class="btn-small ${affordableOnly ? 'btn-primary' : ''}">${SVG_UI_GOLD} 僅可負擔</button>
      </div>
      <div class="modal-tabs catalog-cat-tabs">${tabsHtml}</div>
      ${
        !query && activeCatMeta
          ? `<div style="font-size:11px;color:var(--parchment-dim);margin-bottom:6px;display:flex;align-items:center;gap:5px">${BUILD_CAT_SVGS[activeCatMeta.id]} <strong>${activeCatMeta.label}</strong>：${activeCatMeta.desc}</div>`
          : ''
      }
    </div>
    <div class="modal-scroll-body">
      <div class="catalog-grid">${cardsHtml}</div>
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelector('#cat-open-manual-btn')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.onOpenManual();
  });

  const searchInput = content.querySelector<HTMLInputElement>('#cat-search-input');
  searchInput?.addEventListener('input', () => {
    deps.setSearch(searchInput.value);
    renderBuildCatalogModal(content, deps);
    const reInput = content.querySelector<HTMLInputElement>('#cat-search-input');
    if (reInput) {
      reInput.focus();
      reInput.setSelectionRange(reInput.value.length, reInput.value.length);
    }
  });

  content.querySelector('#cat-afford-toggle')?.addEventListener('click', () => {
    deps.onPlayClick();
    deps.setAffordableOnly(!deps.isAffordableOnly());
    preserveModalScroll(content, () => renderBuildCatalogModal(content, deps));
  });

  content.querySelectorAll<HTMLButtonElement>('[data-cat-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setSearch('');
      deps.setCategory(btn.dataset.catTab as BuildUiCategory);
      renderBuildCatalogModal(content, deps);
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-help-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const bType = btn.dataset.helpBtn as BuildingType;
      const wrap = content.querySelector<HTMLElement>(`[data-detail-wrap="${bType}"]`);
      if (!wrap) return;
      const nextOpen = !wrap.classList.contains('open');
      wrap.classList.toggle('open', nextOpen);
      btn.classList.toggle('active', nextOpen);
      wrap.innerHTML = nextOpen ? buildBuildingDetailHtml(BUILDINGS[bType]) : '';
    });
  });

  content.querySelectorAll<HTMLButtonElement>('[data-pick-building]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      const bType = btn.dataset.pickBuilding as BuildingType;
      deps.onSelectBuilding(bType);
      deps.onClose();
    });
  });
}
