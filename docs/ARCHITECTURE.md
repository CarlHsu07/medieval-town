# 《中世紀小鎮 Medieval Town》完整技術架構與開發指南 (Architecture & Developer Spec)

> 本文件整併原設計文件與 `v1.0–v2.9.0` 完整工程架構、數值規格與更新藍圖，作為專案單一權威開發手冊（Single Source of Truth）。

---

## 1. 專案總覽與技術棧

| 項目 | 說明 |
| :--- | :--- |
| **遊戲類型** | 2D 等角（2:1 Isometric）中世紀城鎮模擬經營遊戲 |
| **技術架構** | Zero-Framework Vanilla **TypeScript** + **HTML5 Canvas 2D** + **Vite 5** |
| **核心規模** | **65 種建築（7 大目錄分類）**、**47 種物資（含推車／肥皂／有機肥料／編織籃）**、1×1/2×2/3×3 多尺寸民宅、自家遠征商隊與自動派遣、多商隊貿易、六大民心維度、衛生堆肥與公共澡堂、作物地力天候蟲害、4 大專屬倉儲池、倍增金庫容量與公職薪俸制度 |
| **部署模式** | 1) PWA 靜態站台（`dist/` + `sw.js` + `version.json`）<br/>2) 單檔離線版（`dist-single/index.html` via `vite-plugin-singlefile`） |
| **品質把關** | 無頭模擬核心測試（`node:test`）、嚴格型別檢查（`tsc --noEmit`）、390×844 行動端＋1440×900 電腦端雙視口 E2E 驗證 |

---

## 2. 目錄結構與模組職責

```text
medieval-town/
├── index.html                  # HUD 框架、頂部列(#top-bar)、訊息與熱點列(#msg-row)、#right-hud-dock、方案A 底部快捷列與季節橫幅
├── public/
│   ├── manifest.webmanifest    # PWA 設定
│   ├── sw.js                   # Service Worker（Cache-Control / version.json no-store）
│   └── version.json            # 線上版本檢查端點（須與 src/core/version.ts 同步）
├── src/
│   ├── main.ts                 # 進入點：初始化 Engine、Canvas、MiniMap、HUD 與地塊點擊輸入
│   ├── style.css               # 中世紀木質/羊皮紙 UI、寬版建築目錄與百科手冊、雙排物資卡與固定標題捲動視窗
│   ├── core/
│   │   ├── types.ts            # 全域核心型別（34 物資、48 建築、VisitingMerchant/TradeCart、有限礦脈儲量、slotRecipes）
│   │   ├── GameLoop.ts         # 定時步長（dt）模擬循環、倍速控制（0×/1×/2×/3×）與省電模式節流
│   │   ├── EventBus.ts         # 輕量發布訂閱總線（hud:update, terrain:dirty, sound:play, log:message）
│   │   ├── MessageLog.ts       # 歷史日誌佇列與分類篩選（alert/economy/production/info）
│   │   ├── UpdateManager.ts    # /version.json 自動與手動版本比對、SW SKIP_WAITING 與清快取重載
│   │   └── version.ts          # APP_VERSION (2.3.0) 與玩家向更新亮點（APP_RELEASE_HIGHLIGHTS）
│   ├── world/
│   │   ├── IsoMath.ts          # 2:1 等角投影與逆變換（gridCenterToWorld / worldToGrid）
│   │   ├── WorldMap.ts         # 四地形/四尺寸地圖生成、四類礦脈(stone/clay/iron/gold)保底生成與 isNearDeposit 檢驗
│   │   ├── Pathfinder.ts       # Binary Min-Heap A* 尋路、道路加權（土路/石板路）、80×80 動態預算
│   │   ├── IsoSort.ts          # 拓樸深度排序（解決多格建築與小人 Z-order 穿模）
│   │   └── Camera.ts           # 平移/雙指縮放（0.45×–2.5×）與視口邊界裁剪
│   ├── simulation/
│   │   ├── ResourceDef.ts      # 34 種物資與 44 種建築（6 分類）、多配方、燃料與工作疲勞等級定義表
│   │   ├── GameState.ts        # 初始開局設定、家居分工（家眷/勞工）、初始物資與 v3 Schema 初始化
│   │   ├── SeasonSystem.ts     # 春/夏/秋/冬（每 4 天一季）與色票/林木/農田/火災加成係數
│   │   ├── BuildingSystem.ts   # 藍圖擺放與退料、多配方切換、工匠維修計價、工具損耗與熱點掃描(scanBuildingHotspots)
│   │   ├── LogisticsManager.ts # 優先級物流調度（滅火→建料搬運→多配方/燃料供料→取水→清空產物；含市政廳取糧樞紐）
│   │   ├── TownieAI.ts         # 居民狀態機（採集/多配方加工/搬運/工寮或返家休養/休假消遣/醫館看診/草藥鋪購草/防死鎖陷阱狩獵）
│   │   ├── TradeSystem.ts      # 馬車驛站季節商隊報價（每 2 天刷新）、手動買賣與日結算自動貿易配額
│   │   ├── AlmanacSystem.ts    # 王國年鑑爵位評等、6 項里程碑解鎖與季節事件
│   │   ├── WildlifeSystem.ts   # 小鹿與野豬森林漫遊、避水與自然再生
│   │   └── EconomySystem.ts    # 日結算：稅收、工具覆蓋率加乘與磨耗、家具/陶器保鮮減半、動態安全庫存、冬季取暖與染病風險
│   ├── render/
│   │   ├── TerrainCache.ts     # 離屏靜態地表（四季色票、黏土地表、泥土/石板路微像素精繪）
│   │   ├── SpriteBank.ts       # 44 種建築、4 類礦脈岩紋、34 種包裹、鷹架、4 階林木、野生動物與小人貼圖快取
│   │   ├── IsoRenderer.ts      # 視口裁剪主繪圖管線、Lv2/Lv3 星級徽章、生病/休假小人圖示與道路十字瞄準桿
│   │   └── MiniMap.ts          # 等角螢幕對齊投影小地圖與無變形直角白框視口
│   ├── input/
│   │   └── PointerManager.ts   # 觸控/滑鼠手勢（平移、捏合縮放、藍圖拖曳、roadGrabOffsetY 23px 瞄準手把）
│   ├── storage/
│   │   └── SaveManager.ts      # v3 packedTiles RLE 壓縮存檔（向下相容 v1/v2）、多欄位儲存與 JSON 匯出入
│   ├── audio/
│   │   └── SoundSynth.ts       # Web Audio API 程式合成中世紀音效
│   └── ui/
│       ├── HudController.ts    # HUD 頂部列、自由搬運工徽章、6 分頁建造與連建模式、檢查器多配方切換
│       └── modals/             # 8 個獨立固定標題彈窗模組（Resources/Trade/Almanac/Hotspot/Workforce/Tax/Save/Settings）
└── tests/
    └── simulation.test.ts      # 17 suites / 29 項模擬整合測試（npm test）
```

---

## 3. 核心模擬系統與規則（v2.0.0 規格）

### 3.1 真實平衡派改動與資源經濟
1. **工具覆蓋率加乘與每日磨耗（`getToolsEfficiencyInfo`）**：
   - 不再有 1 支工具即全鎮永久 +15% 效率。工具效率依活躍產線工坊數量計算覆蓋率：`0 支 → 1.00×`、部分覆蓋 `→ 1.07×`、全額覆蓋 `→ 1.15×`。
   - 每日結算按運作工坊數累積磨耗 `activeSites × 0.18`，每滿 1 單位扣除 1 支工具。
2. **修繕工坊耗材計費（`getArtisanRepairCost`）**：
   - 一般保養（`condition < 75`）：消耗 `1 木板 + 2 金幣`；受損或破敗危樓大修（`isDamaged || condition < 20`）：消耗 `2 木板 + 1 石材 + 5 金幣`。資源或金幣不足時於建築狀態顯示缺料並暫停搶修。
3. **生鮮保鮮、動態安全庫存與取糧樞紐**：
   - 每日過期安全庫存為 `getSafePantryBuffer(pop) = Math.max(12, Math.ceil(pop * 0.6))`；若倉庫庫存 `pottery > 0`（陶器），超額損耗率減半並消耗 1 陶器。
   - 水井民心加成上限降至 `+8`。
   - `getNearestFoodHub` 納入社政廳（`town_hall`）、市集（`market`）與倉庫（`warehouse`）。

### 3.2 四類礦脈與多配方製造鏈
- **四類礦脈（`WorldMap.ts`）**：`stone`（石材）、`clay`（黏土，優先河岸旁）、`iron`（鐵礦）、`gold`（金礦）。全四種地形與 `32/48/64/80` 地圖尺寸均保證各自至少生成 1 處可採礦群。
- **多配方切換（`setBuildingRecipe`）**：`iron_mine` 與 `gold_mine` 可兼採石材；`smelter` 可切換冶煉 `iron_ingot`（鐵錠）或 `gold_bar`（金塊）；`blacksmith` 切換 `tools` / `iron_goods`；`goldsmith` 切換 `jewelry` / 鑄幣（`+30g`）；`fletcher` 切換鐵鏃箭（多箭）或木石獵箭；`armory` 切換 `sword` / `armor`；`butcher` 切換屠宰豬隻（`raw_meat + hide`）或香腸（`raw_meat + herbs → sausage`）。
- **燃燒燃料與防死鎖狩獵**：
  - 木柴組（`bakery` / `smokehouse` / `pottery_kiln` / `brewery`）消耗 `log`；焦炭高溫組（`smelter` / `blacksmith` / `armory` / `goldsmith`）消耗 `charcoal`。
  - `hunter_lodge` 優先消耗 `arrows` 射獵產出 `2 生肉 + 1 獸皮`；當 `arrows === 0` 時自動切換陷阱保底模式（耗時 `1.6×` 產 `1 生肉`），徹底防死鎖。

### 3.3 家居分工、工作疲勞、休假與醫衛
1. **居家家眷分工（`TownieRoleType`）**：每戶每第 3 位入住居民為 `homemaker`（留家照料家務，不加入廠房或物流搬運池，並為同戶工人返家休息提供 `+20%` 回血加速）；頂部人口膠囊旁顯示即時自由搬運工 `#res-carriers`（`📦N`）。
2. **三級工作疲勞與工寮**：廠房設定 `fatigueTier`（`heavy: 3.0/s`、`medium: 2.0/s`、`light: 1.2/s`）；體力偏低時勞工優先前往鄰近「⛺ 工寮 (`labor_camp`)」快速回復體力，節省長途通勤。
3. **休假與醫療雙軌**：累積 `leisureNeed` 後前往酒館/教堂/市集（或回家）休假放鬆；飢餓（Day 2+）、寒冬缺柴或重度過勞可能染病（`isSick`），降低移動與工作效率，可至「🩺 藥劑醫館 (`infirmary`)」耗費藥草治癒；同時保留「🌿 草藥鋪 (`herbary`)」讓健康居民自願購草取得 `herbShieldDays` 抗病與耐餓保護。

### 3.4 貿易驛站、王國年鑑與行動端 UI 規範
- **馬車驛站（`trading_post` / `TradeSystem.ts` / `TradeModal.ts`）**：2×2 通用地形建築（`v2.3.0` 重構）：
  - **定期巡迴與五大行商**：商隊每次進駐停留 `2` 天並依 Lv 間隔 `1–2` 天抵達；`miner / agri / artisan / quartermaster / peddler` 五類行商各具不同販售庫存（`selling[].stock`）與買取額度（`buying[].quotaRemaining`）。
  - **實體備貨上架**：賣貨嚴格消耗驛站 `inputBuffer`，由 `findTradingPostStagingJob()` 指派自由搬運工與驛站駐員上架（下調目標亦退回倉庫）；買入物資直接進倉庫。
  - **零跳動購物車預覽介面**：購物車步進與補貨皆就地修補 DOM 並鎖定 `.trade-cart-footer` 即時試算淨收支與餘額，確認後方原子交易。
- **王國年鑑（`AlmanacSystem.ts`）**：累計建城日數、峰值人口、撲滅火災與修繕次數，晉升爵位稱號並觸發季節事件。
- **固定標題彈窗與雙排不跳動倉庫（`ResourcesModal.ts`）**：
  - 全 8 個彈窗均採 `.modal-header` 固定鎖頂 + `.modal-scroll-body` 獨立捲動。
  - 物資面板每項採用雙排卡片：第一排顯示名稱/圖示/屬性標籤/`？` 與原位更新的 `qty/effCap`；第二排顯示 `[🤖 自動 / ✋ 手動]` 記憶按鈕（切換回自動時保留 `resourceManualCaps` 上次手動值）與 `-100 / -10 / -1 / [數值] / +1 / +10 / +100` 步進列，點擊或模擬定時刷新時絕不重整捲軸或跳動按鈕。

---

## 4. 48 種建築一覽表（`BUILDINGS` · 6 分類）

| 分類 | 建築清單（ID 與名稱） |
| :--- | :--- |
| **道路 (`road`)** | `road` 土路、`cobble_road` 石板路 |
| **民生 (`civic`)** | `townhouse` 民宅、`labor_camp` 工寮、`well` 水井、`fire_tower` 消防望樓、`repair_workshop` 修繕工坊、`herbary` 草藥鋪、`infirmary` 藥劑醫館、`tavern` 酒館（麥酒/香腸/燻肉套餐）、`church` 教堂、`festival_pillar` 節慶柱（3×3）、`grand_plaza` 大廣場（3×3）、`arena` 競技場（3×3）、`cathedral` 大教堂（3×3 獨立重資源地標） |
| **採集 (`gather`)** | `woodcutter` 伐木小屋、`hunter_lodge` 獵人小屋、`farm` 農田、`herb_garden` 藥草園、`sheep_farm` 牧羊場、`pig_farm` 養豬場、`fisherman` 漁夫小屋、`quarry` 採石場、`clay_pit` 黏土坑、`iron_mine` 鐵礦場（可切換採石）、`gold_mine` 金礦坑（可切換採石） |
| **礦冶軍工 (`industry`)** | `sawmill` 鋸木廠、`charcoal_kiln` 木炭窯、`smelter` 熔煉爐（鐵錠/金塊）、`pottery_kiln` 陶器窯、`blacksmith` 鍛造坊（工具/鐵製品）、`furniture_shop` 家具坊、`goldsmith` 金工坊（金飾/鑄幣）、`fletcher` 製箭坊（鐵鏃/木石箭）、`armory` 軍械坊（刀劍/鎧甲） |
| **民生加工 (`craft`)** | `windmill` 風車磨坊、`bakery` 麵包坊、`butcher` 肉舖（屠宰/香腸）、`smokehouse` 燻肉坊、`brewery` 釀酒廠、`weaver` 織布坊、`tailor` 裁縫鋪、`tannery` 製革廠、`cobbler` 鞋匠鋪 |
| **樞紐 (`hub`)** | `warehouse` 倉庫（`320` 格起）、`market` 市集、`trading_post` 馬車驛站、`town_hall` 市政廳（`140` 格起、就近取糧與民宅稅收 `+25%`） |

### 4.1 v2.1.0–v2.2.0 經濟閉環、建造目錄、多工位排程與未來藍圖
- **四季輪替、稅制與升級自用**：`festival_pillar`、`grand_plaza`、`arena`、`cathedral` 隨四季自動輪替，嚴格僅對 `townhouse`、`market`、`tavern`、`grand_plaza`、`arena` 課稅（生產廠房全免）；`LogisticsManager` 於升級優先耗用自身 `outputBuffer`。
- **建造重構與百科手冊（v2.2.0）**：`BUILD_UI_CATEGORIES`（7 大分類）搭配 `BuildCatalogModal`（搜尋、僅可負擔、每卡 `？` 詳細配方與屬性）與方案 A 底部快捷列（保留 `📌 連建`）；`ManualModal` 提供 6 大章節動態百科圖鑑。
- **多工位、三層醫療與有限礦脈（v2.2.0）**：`slotRecipes[]` 依在職勞工動態領班並行生產；`LogisticsManager` 確保 `infirmary` 優先獲得 `herbs`，不足時病患可至 `herbary` 購草急救（45% 痊癒）加上休養與第 4 天 100% 保證自然康復；礦脈擁有 `depositAmount/depositMax`，採盡轉為草地且點擊森林/礦脈地塊可檢視資源藏量。
- **四季柔和轉場（v2.2.0）**：`TerrainCache` 以雙離屏畫布進行 2.8 秒 smoothstep 漸層混合，並搭配換季預告／當季氣候粒子與羊皮紙橫幅。
- **後期預留藍圖優先序**：
  1. **⚔️ 第一優先 — 軍事與城鎮防衛系統（`v2.3+`）**：讓 `arrows`、`sword`、`armor` 進入實戰防衛循環（哨塔、城牆、民兵駐防與山賊襲擾）。
  2. **⛲ 後續更新 — 裝飾與造景建築系統（`decor`）**：花圃、噴泉、石像、路燈與環境魅力光環等美化設施。

---

## 5. 存檔壓縮與驗證發布流程

- **Save Schema v3（`SaveManager.ts`）**：地圖地塊陣列採用 `packedTiles`（含稀疏 `d` 礦脈儲量陣列 `[idx, amount, max]`）大幅降低 `localStorage` 體積，並維持 `v1`、`v2`、`v3` 舊存檔自動遷移與向下相容。

```bash
# 1. 執行模擬引擎整合測試
npm test

# 2. TypeScript 嚴格檢查 + 雙模式生產建置 (dist/ 與 dist-single/)
npm run build && npm run build:single

# 3. 本機啟動預覽伺服器驗證 390×844 行動端實機佈局與全彈窗
npx vite preview --host 127.0.0.1 --port 4173 --strictPort
```

每次更新發布時，請同步確認：
1. `src/core/version.ts`、`public/version.json`、`public/sw.js`（`CACHE_NAME`）與 `package.json` 四處版本號完全一致。
2. Git push 至 `origin main` 並部署 Vercel 生產環境（`vercel --prod --yes`，確認線上 `/version.json`）。
3. 同步更新 Google Drive 專案資料夾內的來源碼壓縮包、單檔離線 HTML 與技術文件。
