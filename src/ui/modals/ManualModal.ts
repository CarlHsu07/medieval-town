import { ResourceCategory, ResourceType } from '../../core/types';
import {
  BUILD_MENU_ORDER,
  BUILD_UI_CATEGORIES,
  BUILDINGS,
  RESOURCE_LIST,
  RESOURCES,
} from '../../simulation/ResourceDef';
import { SEASONS } from '../../simulation/SeasonSystem';
import { buildBuildingDetailHtml } from './BuildCatalogModal';

export type ManualChapter =
  | 'intro'
  | 'buildings'
  | 'resources'
  | 'systems'
  | 'economy'
  | 'roadmap';

export interface ManualModalDeps {
  getChapter: () => ManualChapter;
  setChapter: (ch: ManualChapter) => void;
  getSearch: () => string;
  setSearch: (q: string) => void;
  onClose: () => void;
  onPlayClick: () => void;
}

const CHAPTERS: { id: ManualChapter; label: string; icon: string }[] = [
  { id: 'intro', label: '新手入門', icon: '🏛️' },
  { id: 'buildings', label: '建築百科', icon: '🏗️' },
  { id: 'resources', label: '物資百科', icon: '📦' },
  { id: 'systems', label: '人力醫療', icon: '👥' },
  { id: 'economy', label: '季節財政', icon: '🌾' },
  { id: 'roadmap', label: '未來藍圖', icon: '🗺️' },
];

const RES_CAT_LABELS: Record<ResourceCategory, string> = {
  build: '🪵 建材／礦冶',
  food: '🍞 糧食／飲食',
  craft: '🏺 民生／工藝／藥草',
  military: '⚔️ 軍需戰備',
};

function findProducersAndConsumers(res: ResourceType): {
  producers: string[];
  consumers: string[];
} {
  const producers: string[] = [];
  const consumers: string[] = [];

  for (const type of BUILD_MENU_ORDER) {
    const def = BUILDINGS[type];
    const recs = def.recipes && def.recipes.length > 0 ? def.recipes : def.recipe ? [def.recipe] : [];
    let prod = false;
    let cons = false;
    for (const r of recs) {
      if (r.output?.resource === res || r.extraOutput?.resource === res) prod = true;
      if (r.input?.resource === res || r.altInput?.resource === res) cons = true;
      if (r.inputs?.some((i) => i.resource === res)) cons = true;
    }
    if (prod) producers.push(`${def.icon}${def.name}`);
    if (cons) consumers.push(`${def.icon}${def.name}`);
  }

  return { producers, consumers };
}

export function renderManualModal(
  content: HTMLElement,
  deps: ManualModalDeps
): void {
  const chapter = deps.getChapter();
  const query = deps.getSearch().trim().toLowerCase();

  let bodyHtml = '';

  if (chapter === 'intro') {
    bodyHtml = `
      <div class="manual-section">
        <div class="manual-card">
          <h4>🏰 快速開局五步驟</h4>
          <ol class="manual-ol">
            <li><strong>先築路與倉儲：</strong>用 <code>🛤️ 道路</code>（起訖點自動尋路鋪設）串聯民宅與工坊；預留至少 <strong>1–2 位自由搬運工</strong> 負責領料與送貨。</li>
            <li><strong>伐木與基本民生：</strong>建造 <code>🪓 伐木屋</code>、<code>🪚 鋸木廠</code> 與 <code>🥖 麵包坊 / 🎣 漁夫小屋 / 🏹 獵人小屋</code> 確保初期木板與糧食不斷鏈。</li>
            <li><strong>善用快捷建造與目錄：</strong>點擊底部 <code>🏗️ 建造目錄</code> 可瀏覽全部 <strong>${BUILD_MENU_ORDER.length} 種建築</strong>，每張卡片右上角皆有 <code>？</code> 詳細配方說明；施工預覽欄支援 <strong>📌 連建模式</strong> 與方向微調。</li>
            <li><strong>點地塊看自然資源：</strong>點擊地圖上的<strong>森林、岩石、陶土、鐵礦、金礦</strong>可查看蘊藏量與估計可採原木，妥善規劃採礦佈局。</li>
            <li><strong>留意警訊徽章：</strong>訊息列右側 <code>⚠️ 熱點</code> 可一鍵跳轉至失火、年久失修、缺料或礦脈枯竭的建築。</li>
          </ol>
        </div>
        <div class="manual-card">
          <h4>🕹️ 操作與視角指引</h4>
          <ul class="manual-ul">
            <li><strong>移動與縮放：</strong>單指/滑鼠拖曳平移地圖；雙指捏合、滾輪或右側 <code>＋ / －</code> 縮放；小地圖可直接拖曳跳轉。</li>
            <li><strong>多崗位配置：</strong>多工人建築（如鐵匠鋪、金匠坊、肉鋪等）可在 <strong>建築檢視窗</strong> 或 <strong>🧑 人力總覽</strong> 中為每個工位分別指派不同配方！</li>
            <li><strong>拆除與取消：</strong>拆除已完工建築退還 <strong>50%</strong> 基礎建造成本；取消尚未施工藍圖則 <strong>100% 全額退還</strong>。</li>
          </ul>
        </div>
      </div>
    `;
  } else if (chapter === 'buildings') {
    const matched = BUILD_MENU_ORDER.filter((type) => {
      const def = BUILDINGS[type];
      if (!query) return true;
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
    });

    const catSections = BUILD_UI_CATEGORIES.map((cat) => {
      const list = matched.filter((t) => BUILDINGS[t].uiCategory === cat.id);
      if (list.length === 0) return '';
      return `
        <div class="manual-group-title">${cat.icon} ${cat.label}（${list.length}）— <small style="font-weight:400;color:var(--parchment-dim)">${cat.desc}</small></div>
        <div class="manual-enc-grid">
          ${list
            .map((t) => {
              const def = BUILDINGS[t];
              return `
                <div class="manual-card">
                  <div class="manual-card-head">
                    <span>${def.icon} <strong>${def.name}</strong></span>
                    <span class="ver-badge">${def.width}×${def.height}</span>
                  </div>
                  ${buildBuildingDetailHtml(def)}
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }).join('');

    bodyHtml = `
      <div class="manual-search-bar">
        <input id="manual-search-input" class="catalog-search" type="search" placeholder="🔍 搜尋建築名稱、產出物資或功能（共有 ${BUILD_MENU_ORDER.length} 座）" value="${deps.getSearch().replace(/"/g, '&quot;')}" />
      </div>
      ${catSections || '<div class="manual-card">找不到符合關鍵字的建築。</div>'}
    `;
  } else if (chapter === 'resources') {
    const matched = RESOURCE_LIST.filter((r) => {
      const meta = RESOURCES[r];
      if (!query) return true;
      return (
        meta.name.toLowerCase().includes(query) ||
        meta.desc.toLowerCase().includes(query) ||
        meta.type.toLowerCase().includes(query)
      );
    });

    const cats: ResourceCategory[] = ['build', 'food', 'craft', 'military'];
    const sections = cats
      .map((cat) => {
        const list = matched.filter((r) => RESOURCES[r].category === cat);
        if (list.length === 0) return '';
        return `
          <div class="manual-group-title">${RES_CAT_LABELS[cat]}（${list.length}）</div>
          <div class="manual-enc-grid">
            ${list
              .map((r) => {
                const m = RESOURCES[r];
                const { producers, consumers } = findProducersAndConsumers(r);
                return `
                  <div class="manual-card">
                    <div class="manual-card-head">
                      <span>${m.htmlIcon} <strong>${m.name}</strong></span>
                      <span class="ver-badge">💰${m.basePrice}</span>
                    </div>
                    <div style="font-size:11px;color:var(--parchment);margin:4px 0">${m.desc}</div>
                    <div style="font-size:10px;color:var(--parchment-dim);line-height:1.45">
                      <div>🏭 <strong>主要產出：</strong>${producers.length > 0 ? producers.join('、') : '自然／被動產生'}</div>
                      <div>⚙️ <strong>主要消耗：</strong>${consumers.length > 0 ? consumers.join('、') : '民生／取暖／防寒／貿易消耗'}</div>
                      ${m.perishable ? `<div style="color:#fcd34d">⏳ 生鮮耗損：每日過期比例 ${(m.spoilRate ?? 0.25) * 100}%（陶器庫存減半）</div>` : ''}
                      ${m.nonWarehouse ? `<div style="color:#93c5fd">💧 現場儲備：儲存在水井與消防水池，不佔倉庫空間</div>` : ''}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="manual-search-bar">
        <input id="manual-search-input" class="catalog-search" type="search" placeholder="🔍 搜尋物資名稱或用途（共 ${RESOURCE_LIST.length} 種）" value="${deps.getSearch().replace(/"/g, '&quot;')}" />
      </div>
      ${sections || '<div class="manual-card">找不到符合關鍵字的物資。</div>'}
    `;
  } else if (chapter === 'systems') {
    bodyHtml = `
      <div class="manual-section">
        <div class="manual-card">
          <h4>👷 人力分工與多崗位生產</h4>
          <ul class="manual-ul">
            <li><strong>在職勞工 vs 自由搬運工：</strong>每戶民宅約有 2/3 為可勞動者，1/3 為居家家眷（照料家務使休息回復 +20%）。未被固定指派到工坊的勞工皆為<strong>自由搬運工</strong>，負責工地建材、工坊送貨、倉庫回收與市集補貨。</li>
            <li><strong>動態多崗位配置（Slot Recipes）：</strong>擁有 2 種以上配方且員額 ≥ 2 的建築（含 Lv.2–3 升級解鎖崗位）可指派「崗位 1 / 崗位 2 / 崗位 3」同時生產不同產品，並由在職勞工名單動態領班執行。</li>
            <li><strong>體力、鞋子與工具效率：</strong>皮靴加速通行、鐵製工具提升全員生產力；家具提升民宅休息恢復率。</li>
          </ul>
        </div>
        <div class="manual-card">
          <h4>🩺 三層醫療防線與抗病死鎖保護</h4>
          <ol class="manual-ol">
            <li><strong>優先物流供藥：</strong>一旦城鎮建有運作中的 <code>🏥 藥劑醫館</code> 且存藥 &lt; 4（或尚有病患在世），物流系統將暫停把藥草送到花柱或草藥鋪，優先確保醫館不停診。</li>
            <li><strong>草藥鋪救急購藥：</strong>若尚未建醫館或醫館無人員/存藥，病患會自行前往有貨的 <code>🌿 草藥鋪</code> 購買藥草（+3 金幣、獲得 2 天藥草防護，且有 <strong>45% 機率立即痊癒</strong>）。</li>
            <li><strong>休養與每日自然痊癒機制：</strong>無藥時不會永久卡死——完整休息（體力 ≥ 95）有 <strong>15%</strong>（居家照護在旁時 <strong>25%</strong>）痊癒；每日換日有 <strong>20%–55%</strong> 自然康復機率，若連續生病滿 <strong>4 天</strong>更會 <strong>100% 保證自然康復</strong>！</li>
          </ol>
        </div>
        <div class="manual-card">
          <h4>⚔️ 城鎮軍防與雙班輪替系統（v3.0）</h4>
          <ul class="manual-ul">
            <li><strong>雙崗位輪班與替補：</strong>全職建築基礎編制均為 <strong>2 人輪班</strong>（可於檢視窗手動調降為 1 人），休假／休息時優先錯開換班；萬一全員暫離，閒置搬運工將自動臨時頂替關鍵職位，確保教堂、藥草鋪、市集、消防與兵營不斷線。</li>
            <li><strong>兵營訓練與箭塔駐守：</strong><code>⚔️ 兵營</code> 由教官消耗糧食、金幣與箭矢／刀劍／防禦用具訓練長弓手、劍盾步兵與重甲衛士；完訓士兵會自動進駐 <code>🗼 箭塔哨所</code> 進行遠程防禦，或巡邏城鎮攔截山賊。</li>
            <li><strong>城牆防禦、警報與傷兵：</strong><code>🪵 木柵牆 / 🧱 石城牆 / ⛩️ 城門</code> 可連線拖曳建造，阻斷山賊路線並吸收傷害；負傷士兵自動撤回 <code>🩺 藥劑醫館</code> 康復，並可於 <code>🛡️ 軍防總覽</code> 或 <code>⚙️ 設定</code> 隨時切換和平／敵襲模式。</li>
          </ul>
        </div>
        <div class="manual-card">
          <h4>🔥 消防警戒與建築壽命修繕</h4>
          <ul class="manual-ul">
            <li><strong>消防望樓與水井：</strong>夏季火險提升至 1.45×，望樓防護圈可降火險 75%，消防員取水滅火。</li>
            <li><strong>耐久度與修繕：</strong>建築老化會降低耐久，<code>🛠️ 工匠修繕鋪</code> 可主動派出工匠修補老化、火損與戰損建築（含城牆）。大教堂還會讓全鎮民宅與設施減半老化扣心。</li>
          </ul>
        </div>
      </div>
    `;
  } else if (chapter === 'economy') {
    const seasonCards = (['spring', 'summer', 'autumn', 'winter'] as const)
      .map((s) => {
        const sm = SEASONS[s];
        return `
          <div class="manual-row-box">
            <strong>${sm.icon} ${sm.name}</strong>：${sm.desc}
            <div style="font-size:10px;color:var(--parchment-dim)">農作產率 ×${sm.cropRateMult} · 林木再生 ×${sm.treeRegrowMult} · 火險 ×${sm.fireRiskMult}${sm.winterHeating ? ' · 須冬季取暖燃料' : ''}</div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="manual-section">
        <div class="manual-card">
          <h4>🌾 四季流轉與季節節慶輪替</h4>
          <p style="font-size:11px;color:var(--parchment-dim);margin:0 0 6px">每 4 天進入下一個季節（末日預告氣候粒子與地面 2.8 秒柔和漸層轉場）。</p>
          ${seasonCards}
          <div style="font-size:11px;margin-top:6px;color:var(--parchment)">
            <strong>🎉 慶典與商業加乘：</strong><code>🎋 節慶柱</code>（春季舞會 1.4×）、<code>🏟️ 大廣場</code>（秋冬慶典 1.25×）、<code>⚔️ 競技場</code>（夏季比武 1.35×）與 <code>🍺 酒館</code> 會依季節與庫存自動輪替舉辦主題活動；<code>🕍 大教堂</code> 則是獨立 3×3 地標，提供宗教庇護。
          </div>
        </div>
        <div class="manual-card">
          <h4>⛰️ 有限自然資源與採礦規劃</h4>
          <ul class="manual-ul">
            <li><strong>有限礦脈：</strong>岩石（95–125）、陶土（80–110）、鐵礦（70–94）、金礦（48–69）每個地塊都有實際蘊藏量，開採殆盡後礦脈地塊會轉回草地，礦場也會跳出枯竭熱點提示。</li>
            <li><strong>森林再生：</strong>樹林砍伐後可於春/夏/秋自然生長恢復；點擊地圖上的森林或礦脈地塊即可查看詳細存量。</li>
          </ul>
        </div>
        <div class="manual-card">
          <h4>⚖️ 稅制與貿易財政</h4>
          <ul class="manual-ul">
            <li><strong>免稅與課稅範圍：</strong>僅針對<strong>民宅居民稅</strong>與指定營業場所（<strong>市集、酒館、大廣場、競技場</strong>）課稅／收費；<strong>所有農林漁牧、礦場與手工工坊一律免稅</strong>！</li>
            <li><strong>升級背景與自用：</strong>建築預約升級後，自身駐守工人會主動協助領料與施工；若自身產出包含所需建材亦會現場優先吸收。</li>
            <li><strong>商隊貿易與驛站升級：</strong>開啟 <code>🐎 馬車驛站</code> 貿易視窗會自動暫停時間，關窗後恢復並自動派員運送已賣出物資（送達即撥款）。派遣巡邏衛兵還可減免自家商隊護衛費（最高減免 65%）！</li>
          </ul>
        </div>
      </div>
    `;
  } else if (chapter === 'roadmap') {
    bodyHtml = `
      <div class="manual-section">
        <div class="manual-card" style="border-color:rgba(134,239,172,0.5)">
          <h4>✅ 已上線（v3.6.0）：領主典章、城鎮政令與 12 項系統修復</h4>
          <ul class="manual-ul">
            <li>新增 <strong>8 項領主典章</strong>（耗費金幣與重鑄金條永久解鎖：石砌工法、輪耕農政、行會特許、遠洋護照、清潔法令、常備軍制、雙馬驛政、御用營造）與 <strong>3 項互斥政令</strong>（賑濟安民／趕工徵調／節儉整軍，2 天冷卻）。入口位於 <code>⚙️ 設定</code> 與 <code>🏆 王國年鑑</code>。</li>
            <li>修復衛生染病倍率、欠薪與寒冬扣分回彈、稅收預估脫鉤、貿易專倉跨池超容、藥草鋪金庫上限、自動遠征折扣、工具耗損誤計機構、進食備援與日誌跳脫等 12 項問題。</li>
          </ul>
        </div>
        <div class="manual-card" style="border-color:rgba(147,197,253,0.45)">
          <h4>✅ 已上線（v3.0–v3.5）：城防軍事、造景連通城牆、軍務深化與架構重構</h4>
          <ul class="manual-ul">
            <li>實裝 76 建築／9 分類（含 6 種需施工但免維護造景與 4-bit 自動連通城牆）、64–160 格 LOD 地圖、兵營微調／箭塔駐防／集結令／一鍵修牆、雙崗位輪班與零 <code>any</code> 分包。</li>
          </ul>
        </div>
        <div class="manual-card" style="border-color:rgba(192,132,252,0.5)">
          <h4>🧭 後續藍圖（v3.7–v3.8）</h4>
          <ul class="manual-ul">
            <li><strong>v3.7.0：</strong>地貌特色建築（河岸碼頭／水車灌溉／烽火台／邊境哨站）。</li>
            <li><strong>v3.8.0：</strong>城防敵種深化（攻城工兵）、外交買路、工匠熟練度與慶典互動。</li>
          </ul>
        </div>
      </div>
    `;
  }

  const tabsHtml = CHAPTERS.map(
    (c) =>
      `<button class="tab-btn ${c.id === chapter ? 'active' : ''}" data-manual-ch="${c.id}">${c.icon} ${c.label}</button>`
  ).join('');

  content.classList.add('modal-wide', 'modal-fixed-height');
  content.innerHTML = `
    <div class="modal-header">
      <h3>📘 中世紀小鎮 — 完整領主百科手冊</h3>
      <button class="insp-close" id="modal-close-btn">✕</button>
    </div>
    <div class="modal-sticky-top">
      <div class="modal-tabs manual-tabs">${tabsHtml}</div>
    </div>
    <div class="modal-scroll-body">
      ${bodyHtml}
    </div>
  `;

  content.querySelector('#modal-close-btn')?.addEventListener('click', deps.onClose);
  content.querySelectorAll<HTMLButtonElement>('[data-manual-ch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deps.onPlayClick();
      deps.setChapter(btn.dataset.manualCh as ManualChapter);
      deps.setSearch('');
      renderManualModal(content, deps);
      content.querySelector('.modal-scroll-body')?.classList.add('tab-pane-anim');
    });
  });

  const searchInput = content.querySelector<HTMLInputElement>('#manual-search-input');
  searchInput?.addEventListener('input', () => {
    deps.setSearch(searchInput.value);
    renderManualModal(content, deps);
    const reInput = content.querySelector<HTMLInputElement>('#manual-search-input');
    if (reInput) {
      reInput.focus();
      reInput.setSelectionRange(reInput.value.length, reInput.value.length);
    }
  });
}
