# 《中世紀小鎮 Medieval Town》完整技術架構與開發指南 (Architecture & Developer Spec)

> 本文件整併原設計文件與 `v1.0–v4.4.0` 完整工程架構、數值規格與更新藍圖，作為專案單一權威開發手冊（Single Source of Truth）。

---

## 1. 專案總覽與技術棧

| 項目 | 說明 |
| :--- | :--- |
| **遊戲類型** | 2D 等角（2:1 Isometric）中世紀城鎮模擬經營與防衛遊戲 |
| **技術架構** | Zero-Framework Vanilla **TypeScript**（`125` 檔全數 `< 900` 行、`0` 循環相依、`0` `any`、`0` 分層越界、嚴格 `noUnusedLocals/Parameters`）+ **HTML5 Canvas 2D** + **Vite 5**（PWA 多 chunk 分包 ＋ **10 大彈窗**動態按需載入與模組快取：`TradeModal` / `DefenseModal` / `SaveModal` / `BuildCatalogModal` / `ManualModal` / `ChartersModal` / `ResourcesModal` / `WorkforceModal` / `AlmanacModal` / `TaxModal`） |
| **核心規模** | **80 種建築＋全自然林木／礦脈／村民／野生動物／兵種 100% 2× HD 超取樣實景繪畫統一畫風（全可升級建築 Lv.1／Lv.2／Lv.3 按需三階視覺進化、23 座核心建築專屬三階幾何重繪與建材寫實初階木造民宅、`96×96` 等級同步 UI 實景縮圖、9 大目錄分類，含 4 座地貌特色建築與 6 種免老化裝飾造景）**、**三階段工地演進／升級木製鷹架／寫實受損裂紋／完整四季樹冠與冬雪屋頂／四類角色朝向翻轉與重貨推車實景**、**兩階段無縫滿版道路與 4 鄰接自然水岸**、**草地網格三段設定開關（`build_only / always / off`）**、**60 FPS 風車／水車／烽火台連續動畫與 45+ 座運作工坊現場工作小人（`IsoBuildingAnim`）**、**動態晝夜微光氛圍（`IsoAtmosphere`，封頂 `alpha <= 0.24`）與向量狀態徽章（`IsoStatusBadges`）**、**47 種全手繪 SVG 物資與零 Emoji 首頁／HUD／Favicon**、**統一精準落點與反縮放大準心一筆畫道路／城牆鋪設**、**平滑縮放與 85ms 慣性鏡頭**、**領主典章（8 項永久解鎖、金條消耗出口）與城鎮政令（3 項互斥切換、2 天冷卻）**、**季節慶典三選一與工匠任職熟練度（⭐熟手 +8% / 👑匠師 +16%）**、**軍事城防系統**、**64–160 格 2× 擴展地形與局部區塊失效／分塊 LRU（`36` 塊上限）3 段 LOD 無濾鏡渲染**、單幀合併 HUD 刷新與小地圖離屏道路快取、電腦版鍵盤快捷鍵與金幣／糧食日淨趨勢、選配極簡效能浮標（FPS / tick ms）、軍事／工坊自取優先物流與雙崗位輪班、自家遠征商隊與河岸碼頭協同、六大民心維度、衛生堆肥與公共澡堂、4 大專屬倉儲池、倍增金庫容量與公職薪俸制度 |
| **部署模式** | 1) PWA 靜態站台（`dist/` + `sw.js` + `version.json`，含 `vendor-firestore` / `vendor-firebase-core` / `game-sprites` ＋ 10 大懶載彈窗分包，主包 `< 500 kB`）<br/>2) 單檔離線版（`dist-single/index.html` via `vite-plugin-singlefile`） |
| **品質把關** | `139` 項無頭模擬整合測試（`44` 測試套件 `node:test`）、嚴格型別檢查（`tsc --noEmit` 含 `noUnusedLocals/Parameters` ＋ `npm run typecheck:tests`）、`0` 循環 / `0` `any` / `0` 分層越界靜態檢核、`390×844` 行動端＋`1440×900` 電腦端雙視口 Playwright E2E 驗證 |

---

## 2. 目錄結構與模組職責

```text
medieval-town/
├── index.html                  # HUD 框架、精簡頂部列(#top-bar，留 🛡️/🔔/🐎/⚙️)、浮動地圖確認鈕(#map-quick-confirm)、小地圖與選配效能浮標(#perf-hud)、方案A 底部快捷列與開局設定
├── public/
│   ├── manifest.webmanifest    # PWA 設定
│   ├── sw.js                   # Service Worker（Cache-Control / version.json no-store / 非導航離線回傳 503）
│   └── version.json            # 線上版本檢查端點（須與 src/core/version.ts 同步）
├── src/
│   ├── main.ts                 # 進入點：初始化 Engine、Canvas、MiniMap、BuildingThumbnails、HUD、PointerViewportAdapter、KeyboardShortcuts、單幀共享 SimIndex 調度與局部地塊快取失效
│   ├── style.css               # 樣式匯入入口（@import ./styles/{tokens,hud,modals,responsive}.css）
│   ├── styles/                 # 模組化 CSS 樣式（tokens.css / hud.css / modals.css 含 @starting-style 合成層無閃爍動畫 / responsive.css）
│   ├── core/
│   │   ├── types.ts            # 全域核心型別（80 建築、47 物資、BuildingLevel 1|2|3、raider_sapper、tenureDays、FestivalChoiceId、dailyGoldNetDelta、pathRetryTick、MapSize 64..160）
│   │   ├── MinHeap.ts          # 泛型二元最小堆（供 Pathfinder A* 與 IsoSort 拓樸深度排序共用）
│   │   ├── GameLoop.ts         # 定時步長（dt）模擬循環、倍速控制（0×/1×/2×/3×）、省電模式節流與零 GC FPS/tick ms 統計
│   │   ├── EventBus.ts         # 零 any 發布訂閱總線（快照迭代防回呼中途退訂漏發，支援局部 terrain:dirty { gx, gy, minimapOnly }）
│   │   ├── MessageLog.ts       # 歷史日誌佇列與分類篩選（alert/economy/production/info）
│   │   ├── UpdateManager.ts    # /version.json 自動與手動版本比對、SW SKIP_WAITING + controllerchange 同步重載
│   │   └── version.ts          # APP_VERSION (4.4.0) 與玩家向更新亮點（APP_RELEASE_HIGHLIGHTS）
│   ├── data/                   # 模組化靜態定義表（自 ResourceDef.ts 拆出）
│   │   ├── svgIcons.ts         # 全套 47 組內嵌中世紀手繪物資圖示 SVG（零遺留裸 Emoji）
│   │   ├── uiIcons.ts          # 首頁王國盾徽、頂部 HUD、快捷列與 9 大建造分類手繪中世紀 SVG
│   │   ├── resources.ts        # 47 種 RESOURCES 定義與重貨/輕貨/專倉分類集合
│   │   ├── charters.ts         # 8 項領主典章與 3 項城鎮政令規格定義
│   │   ├── festivals.ts        # 換季慶典三選一規格與零循環加成係數查詢函式
│   │   └── buildings/
│   │       ├── civicAndRoad.ts     # 道路、民宅與民生公共設施
│   │       ├── gatherAndIndustry.ts# 農林漁牧、水車灌溉、礦場與重工產線
│   │       ├── craftAndHub.ts      # 工藝加工坊、四大專倉、河岸碼頭與市政樞紐
│   │       ├── military.ts         # 3 兵種規格（SOLDIER_SPECS）、軍糧序與 7 座軍事城防建築
│   │       ├── decor.ts            # 6 座免工人裝飾造景建築（花圃/樹籬/路燈/旗門/噴泉/石像）
│   │       └── catalog.ts          # 統整 80 建築與 9 大 UI 目錄分類（BUILDINGS / BUILD_UI_CATEGORIES）
│   ├── world/
│   │   ├── IsoMath.ts          # 2:1 等角投影、逆變換與唯一權威 resolvePlacementAnchor()
│   │   ├── WorldMap.ts         # 五地形（含 borderlands）、64–160 格多階 fBm 生成、城門友敵差異化通行（isTileWalkableForRaider）與上限 48 野生動物
│   │   ├── Pathfinder.ts       # Zero-GC Epoch 複用式 A* 尋路（共用 MinHeap）、planRoadPath 與 planWallPath 連續築牆規劃
│   │   ├── IsoSort.ts          # u-區間掃描裁剪 ＋ 共用 MinHeap 拓樸深度排序 O(N log N + E)
│   │   └── Camera2D.ts         # 平移/雙指縮放（0.20×–2.5×）與視口邊界裁剪
│   ├── simulation/
│   │   ├── ResourceDef.ts      # 向下相容 Barrel 匯出（轉接 src/data/*）
│   │   ├── SimIndex.ts         # 每 tick 輕量 O(1) 查詢索引（buildingsById、towniesById、freeCarriers，單幀供 TownieAI 與 DefenseSystem 共享）
│   │   ├── GameState.ts        # 4 棟初始民宅（12 人：8 勞工+4 家眷）、擴增開局資源與 createDefaultDefenseState
│   │   ├── SeasonSystem.ts     # 春/夏/秋/冬（每 4 天一季）與色票/林木/農田/火災加成係數
│   │   ├── CharterSystem.ts    # 領主典章解鎖判定、政令切換冷卻與各式全局係數掛勾
│   │   ├── BuildingSystem.ts   # 輕量 Re-export Barrel（轉接 building/*）
│   │   ├── building/
│   │   │   ├── BuildingRecipesAndStorage.ts # 配方切換、四大專倉、金庫上限與費用扣返
│   │   │   ├── BuildingPlacement.ts         # 藍圖檢查（含臨水/礦脈/邊境帶）、建置、築牆/道路批次（局部區塊失效）、拆除與查詢
│   │   │   ├── BuildingUpgradeAndGrowth.ts  # 升級、人力調整、森林地塊快取成長推進與單項庫容
│   │   │   ├── BuildingHazards.ts           # 消防望樓、火災延燒、建築老化與工匠修繕（豁免 decor）
│   │   │   └── BuildingHotspots.ts          # 建築異常熱點掃描與季節慶典輪替（豁免 decor）
│   │   ├── LogisticsManager.ts # 輕量 Re-export Barrel（轉接 logistics/*）
│   │   ├── logistics/
│   │   │   ├── LogisticsCarry.ts     # 緩衝區工具、編織籃／推車批量上限、最近倉庫與糧食樞紐
│   │   │   ├── LogisticsReconcile.ts # 工人輪班重分配（換崗重置 tenureDays）、保留量自動對帳、任務釋放與工地選擇
│   │   │   └── LogisticsHaul.ts      # 軍需自取、自家工坊自取、工地備料、驛站暫存與全域搬運規劃
│   │   ├── TownieAI.ts         # 輕量調度門面（Re-export Barrel，接受共享 SimIndex 並委派 townie/*）
│   │   ├── townie/
│   │   │   ├── TownieCommon.ts          # 工匠熟練度階級、任務取消、路徑推進、疲勞消耗、礦脈枯竭釋出與作物／水車／慶典加成（含養蜂場）
│   │   │   ├── TownieTasks.ts           # assignNextTask 優先級調度與來源失敗回退搬運（共用 FOOD_EAT_ORDER）
│   │   │   ├── TownieLifeHandlers.ts    # 休息、娛樂、醫療、草藥、進食與避難狀態處理
│   │   │   ├── TownieWorkHandlers.ts    # 營建、伐木、狩獵、生產（含熟練度與慶典工速）、搬運、滅火與修繕處理
│   │   │   ├── TownieLabels.ts          # 居民狀態顯示標籤
│   │   │   └── TownieShiftsAndDefense.ts # 錯班休假檢定、保護最後搬運工的替補防呆（pickReliefCoverBuilding）與警報疏散
│   │   ├── DefenseSystem.ts    # 輕量 Re-export Barrel（轉接 defense/*）
│   │   ├── defense/
│   │   │   ├── DefenseState.ts    # 防衛狀態初始化、外交買路退敵、和平模式取消標記、容積／設定、烽火台威懾、批次修牆與摘要
│   │   │   ├── DefenseGarrison.ts # 兵營三兵種訓練、孤兒兵重配與箭塔／邊境哨站駐防調度
│   │   │   ├── DefenseCombat.ts   # 士兵路徑推進（尋路失敗退避冷卻）、遠近戰開火、哨站出擊、醫館/兵營/野戰療傷回退與巡邏集結 AI
│   │   │   └── DefenseRaid.ts     # 山賊生成（第 2 波起含 raider_sapper 2.6× 破城）、破牆同步移除 SimIndex、和平撤退不計戰績與每 tick 入口
│   │   ├── TradeSystem.ts      # tickTradeDaily 與 trade/* Re-export 門面
│   │   ├── trade/
│   │   │   ├── TradeDockHelpers.ts # 河岸碼頭水運協同計算（商隊上限、載量、護衛折扣與航程縮短）
│   │   │   ├── TradeCaravanCore.ts # 外來商隊、許願清單、暫存與預覽成交（含慶典加成）
│   │   │   ├── TradeAutoRules.ts   # 驛站到貨結算、手動交易包裝與自動貿易規則設定
│   │   │   └── TradeExpeditions.ts # 自家遠征、價格/護衛費與自動派遣策略
│   │   ├── AlmanacSystem.ts    # 王國年鑑爵位評等、里程碑、換季慶典三選一（chooseSeasonalFestival）與成就解鎖
│   │   └── EconomySystem.ts    # tickEconomy（10-tick 民心節流、每日 tenureDays 累計、金幣與物資日淨變化與慶典加成）、稅率設定與 economy/* Re-export 門面（零循環）
│   │       └── economy/
│   │           ├── EconomyWeatherAndTax.ts # FOOD_EAT_ORDER、糧食安全量、天候、工具效率與純狀態稅率計算
│   │           ├── EconomyMorale.ts        # 道路快取、單趟居民統計、服務容量、衛生評分、造景魅力、慶典民心、六大民心與住宅期待
│   │           └── EconomyTreasury.ts      # 度支署通膨、公職/軍餉薪俸與金條重鑄
│   ├── render/
│   │   ├── TerrainCache.ts     # 16×16 分塊離屏地表快取（整數鍵、局部 markDirty(gx, gy)、36 塊 LRU 上限；<=96 保留 2.8s 季節漸層，>=128 關閉雙畫布防 OOM）
│   │   ├── sprites/
│   │   │   ├── SpritePrimitives.ts       # 2× HD makeHdCanvas / drawBakedSprite 與 13 種中世紀材質色票（已清除舊 1× 像素掃描死碼）
│   │   │   ├── ArchitecturalForms.ts     # Barrel：匯出 ArchitecturalCore / ArchitecturalStructures / ArchitecturalProps（2× HD 造型與道具原語）
│   │   │   ├── HousingSprites.ts         # 民宅群（茅屋/民宅/莊園宅邸）與三尺寸施工工地 2× HD 重繪
│   │   │   ├── GatherSprites.ts          # 16 座採集、鑿山礦坑、露天採石／陶土坑、棧橋與牧場 2× HD 重繪
│   │   │   ├── IndustrySprites.ts        # Barrel：轉接 FoodWorkshopSprites / CraftWorkshopSprites / ForgeKilnSprites（23 座工坊 2× HD 重繪）
│   │   │   ├── CivicSprites.ts           # Barrel：轉接 StorageAndTradeSprites / CivicLandmarkSprites（21 座倉儲商貿與市政地標 2× HD 重繪）
│   │   │   ├── DecorSprites.ts           # 花圃/樹籬/曲頸路燈/旗門/雙幀大理石噴泉/騎士石像 2× HD 重繪
│   │   │   ├── TerrainBuildingSprites.ts # 河岸碼頭/水車灌溉站/烽火台/邊境哨站 2× HD 重繪
│   │   │   ├── EntitySprites.ts          # 冬夏林木、居民、切面礦脈、鹿／野豬、47 種貨物包與火勢 2× HD 重繪
│   │   │   └── MilitarySprites.ts        # 4-bit 自動連通木柵/石牆、城門/兵營/箭塔、3 兵種士兵與 4 種山賊（含攻城工兵）2× HD 重繪
│   │   ├── BuildingThumbnails.ts         # 80 座建築 96×96 Retina 實景縮圖離屏裁切快取
│   │   ├── SpriteBank.ts       # 80 種建築、16×2 城牆連通變體、47 種包裹與士兵／山賊貼圖快取門面
│   │   ├── IsoParticles.ts     # 炊煙、季節氣候粒子、弓箭投射物與浮動回饋文字生命週期管理
│   │   ├── IsoOverlays.ts      # 建築幽靈預覽（支援 drawBakedSprite 2× HD 縮繪）、道路/牆線規劃疊層與反縮放大準心
│   │   ├── IsoRenderer.ts      # 3 段縮放 LOD 場景組裝（全建築與全實體 100% 2× HD drawBakedSprite、去 ctx.filter、預烘焙暖光、快取 wallTileSet 與 hitTest）
│   │   └── MiniMap.ts          # 等角螢幕對齊小地圖（道路併入離屏地表快取、靜止 12 FPS 節流、含軍防藍點與敵襲脈衝紅點）
│   ├── input/
│   │   ├── PointerManager.ts   # 觸控/滑鼠手勢（透過 PointerViewportAdapter 介面注入，零跨層依賴 render/world）
│   │   └── KeyboardShortcuts.ts# 電腦版鍵盤快捷鍵與 WASD/方向鍵移鏡（純輸入層，零跨層依賴 render/world）
│   ├── storage/
│   │   ├── CloudAuthErrors.ts  # Firebase 登入錯誤碼中文引導轉譯純函式（零執行期依賴）
│   │   ├── CloudSync.ts        # Google 帳號綁定、背景同步與雲端存檔讀寫
│   │   └── SaveManager.ts      # v3 packedTiles 無損礦脈 4 元組壓縮存檔、全槽位鎖定、15s 雲端快取與異常清洗
│   ├── audio/
│   │   └── SoundSynth.ts       # Web Audio API 程式合成中世紀音效
│   └── ui/
│       ├── escapeHtml.ts          # HTML 跳脫與頭像 URL 白名單防護（防 XSS）
│       ├── BuildBannerHelper.ts   # 建造／道路／城牆預覽提示條狀態計算輔助
│       ├── DialogManager.ts       # 無閃爍合成層彈窗／對話框進出動畫、視窗切換防閃與確認/輸入/說明/丟棄對話框
│       ├── InspectorPanel.ts      # 建築／村民（含熟練度徽章）／地塊／造景魅力／水車灌溉／邊境哨站檢視面板與事件綁定
│       ├── HomeScreenController.ts# 首頁開局設定、Google 雲端狀態列與競態防護「繼續城鎮」按鈕
│       ├── ModalRouter.ts         # 13 座視窗路由、6 大重型彈窗動態懶載＋模組快取（消除二次重繪閃爍）與即時刷新
│       ├── HudController.ts       # 精簡 HUD 頂部列（單幀 rAF 合併刷新、快取快捷列節點、日淨趨勢提示、選配效能浮標）與子控制器協調門面
│       └── modals/                # 固定高度可捲動視窗模組（TradeModal 下轄 trade/ 5 個子視圖模組；WorkforceModal 支援工匠徽章與一鍵喚醒）
└── tests/
    ├── simulation.test.ts               # 主整合測試入口（42 個測試套件 / 132 項測試）
    ├── v3_defense_and_shifts.test.ts    # v3.0.0 軍防循環、雙人輪班、背景升級、160×160 地圖與舊檔和平遷移
    ├── v31_logistics_upgrade_sync.test.ts # v3.1.0 保留量對帳、軍事自取、IsoSort 與雲端同步
    ├── v32_fixes_and_refactor.test.ts   # v3.2.0 礦脈往返、併發序列化、異常清洗、XSS、敵襲戰果與 SimIndex
    ├── v34_decor_and_walls.test.ts      # v3.4.0 造景魅力、防失火老化、石像榮耀與城牆/造景存檔相容
    ├── v35_military_ux_and_fixes.test.ts# v3.5.0 軍務集結令、駐防模式、一鍵修牆與 16 項修復回歸
    ├── v36_charters_and_fixes.test.ts   # v3.6.0 8 典章、3 政令與 12 項經濟／貿易／衛生修復
    ├── v361_arch_and_perf.test.ts       # v3.6.1 MinHeap、EventBus、快取失效、存檔鎖、XSS 與 TerrainCache LRU
    ├── v362_phase_c_modular.test.ts     # v3.6.2 Phase C Barrel 完整度、IsoParticles 與 PointerViewportAdapter
    ├── v37_terrain_buildings.test.ts    # v3.7.0 河岸碼頭、水車灌溉、烽火台、邊境哨站與地貌成就測試
    ├── v38_endgame_and_polish.test.ts   # v3.8.0 攻城工兵、外交買路、工匠熟練度、換季慶典三選一、存檔清洗與錯誤轉譯測試
    ├── v39_perf_and_fixes.test.ts       # v3.9.0 和平撤退不計戰績、破牆同步 SimIndex、養蜂場慶典、傷兵退避回復與局部髒化／日淨趨勢測試
    ├── v40_art_and_controls.test.ts     # v4.0.0 唯一落點錨點、平滑縮放與慣性、47 物資與 9 分類 SVG 驗證
    ├── v41_building_art.test.ts         # v4.1.0 2× HD 烘焙與等比縮繪、新材質色票與 60 座重繪建築 Barrel 完整性測試
    └── v42_full_hd_world.test.ts        # v4.2.0 全民宅、城防、地貌、造景與自然實體 100% 2× HD scale===2 完整性測試
```

---

## 3. 核心模擬系統與規則（v2.0–v3.9.0 規格）

### 3.1 真實平衡派與經濟財政系統
1. **工具覆蓋率、消耗與維護（`getToolsEfficiencyInfo` / `getArtisanRepairCost`）**：工具依運作中產線比例提升效率（`1.00× / 1.07× / 1.15×`）；工匠保養／大修依據受損與年齡扣取木板、石材與金幣，可修復一般建築、戰損建築與受損城牆（同步補滿 `wallHp`）。
2. **生鮮保鮮、四大專屬倉儲池與金庫重鑄**：
   - `granary`（`grain` 池 `0.45×` 防腐）、`cellar`（`cellar` 池 `0.35×` 保存酒飲乳酪）、`treasury_vault`（`metal` 池＋金幣倍增庫容 `6,000 / 12,000 / 24,000`）、`town_hall`（倍增庫容 `2,000 / 4,000 / 8,000`）。
   - `exchequer`（度支財政署）減半通膨物價衝擊並解鎖手動／單次超額／自動水位重鑄金條。
3. **雙重搬運裝備、自家遠征、工匠熟練度、季節慶典與日淨趨勢**：`🧺 編織籃` 賦予輕貨 `2×`、`🛞 推車` 賦予重貨 `3×` 運力與 `+12%` 步行速度（輕重疊加 `3×`）；工匠於同一崗位每日累積 `tenureDays`（`0–3` 天見習 `1.00×`、`4–9` 天 `⭐熟手 +8%`、`10+` 天 `👑匠師 +16%`，換崗或拆建築歸零）；每次換季可於 `AlmanacModal` 擇一頒行 3 天慶典（`harvest_blessing` 農園與養蜂場產速 +20%／糧損 -25%、`guild_expo` 售出 +15%／商收 +25%、`people_revelry` 民心 +8／工速 +10%）；換日同步追蹤全物資與金幣近 1 日淨增減；民心細分為 **飲食飲品、安居衛生（含駐防治安最高 `+6` 及造景魅力光環最高 `+8`）、日用器物（`dailyMax = 20`，百分比嚴格對齊除以 `20`）、奢華雅賞、信仰庇佑、市井娛樂** 六大維度。

### 3.2 軍事城防與敵襲系統（`DefenseSystem.ts` · v3.0–v3.9.0）
1. **七座城防建築（`defense` 分類）**：
   - `palisade`（`🪵 木柵牆` 1×1，120 HP）、`stone_wall`（`🧱 石城牆` 1×1，320 HP，支援連線鋪設與直接強化既有木柵；皆採 4-bit `N=1/E=2/S=4/W=8` 四向自動連通貼圖並可銜接城門）、`gatehouse`（`⛩️ 城門` 1×1，260 HP；友軍/商隊可走，山賊視為阻隔牆）。
   - `barracks`（`⚔️ 兵營` 3×3，40 格大儲倉，2 教官輪班，上限 `6/10/14` 兵）：依 `soldierTargets` 消耗金幣、軍糧與對應武備，訓練 `🏹 長弓射手`、`⚔️ 劍盾步兵` 與 `🛡️ 重甲衛士`。
   - `watchtower`（`🗼 箭塔哨所` 2×2，24 格儲倉，進駐 `2/3/4` 兵，射程 `11/13/15` 格）、`mountain_beacon`（`🔥 烽火台` 2×2，敵襲預警提前至 2 天、高地石脈雙倍威懾與戰時行軍 +10%）、`border_outpost`（`🚩 邊境哨站` 3×3 邊帶駐軍 `3/4/5` 兵，弓手遠射且近戰主動出擊攔截）。
2. **威脅演進、預警買路、攻城敵種與非致命戰損**：
   - 依繁榮與軍事威懾累積 `threatLevel`（新局 `6` 天保護期），達 `85%` 時提前 `1` 天（有烽火台為 `2` 天）發布敵襲方位警訊；預警期可透過 `payRaidTribute()` 支付金幣外交買路換取 3 天停戰期（`tributeCount` 每次漲價 `+25%`，上限 `450💰`，擊退敵襲後歸零）。
   - 第 2 波起混編 `🧨 攻城工兵`（`raider_sapper`，HP 115 / DMG 18 / Speed 1.8），優先鎖定附近城牆並造成 `2.6×` 破城傷害；城牆遭擊破時同步自 `SimIndex` 移除並局部髒化地表。
   - **非致命設計**：我軍士兵血量降至 `<=18%` 時進入 `WOUNDED` 撤往 `🩺 藥劑醫館`（不可達時自動回退兵營或緩慢野戰救治，配合 `pathRetryTick` 退避冷卻杜絕尋路風暴）；擊殺山賊透過 `addGoldCapped()` 回收 `60%` 失金與依 `lootGoodsMap` 回收 `60%` 被掠物資；全數攔截計 `raidsDefended += 1` 並歸零 `tributeCount`（戰時切換和平模式取消襲擾不計戰績）。
   - 開局與局內（`DefenseModal` / `SettingsModal`）可隨時切換「⚔️ 開啟敵襲 / 🕊️ 和平建城」；任何 `v2.9.0` 及更早舊存檔匯入時自動設定 `peaceMode: true`。

### 3.3 雙崗位輪班、替補與背景升級修正（v3.0–v3.1.0）
1. **基礎編制 `2` 人與可調降機制**：補齊 `church`、`herbary`、`market` 等無編制設施後，所有有崗位建築均設為 `workersNeeded: 2`（仍可手動點擊 `−` 調降至 `1` 或 `0` 停工）；開局規模相應擴增為 `4` 棟民宅（`12` 人：`8` 勞工 + `4` 家眷）。
2. **錯開輪休與自由工替補**：同一建築滿 2 人以上時，強制至少保留 1 人執勤（除非另一方達到緊急極限值 `energy <= 6` 或 `leisureNeed >= 98`）；若全員仍同時暫離，閒置自由搬運工會以 `coverBuildingId` 暫代關鍵職位直到原班歸來。
3. **背景升級完成保證**：修正在無人點擊檢查視窗或無自由搬運工時的升級停滯：`LogisticsManager.findBuildingToConstruct` 嚴格優先分派尚無工人前往的就緒工地、預約升級中的工坊自身駐守工人優先搬運與吸收自產材料並主動轉入 `WALK_TO_BUILD`，且備齊材料後即使建築人手暫忙亦由 `BuildingSystem.tickEnvironmentRegrowth` 以穩健基礎工速推進完成。

### 3.4 裝飾造景與城鎮美化系統（`decor` · v3.4.0）
1. **免工人與結構豁免**：6 座造景（`flower_bed`、`hedge`、`street_lamp`、`banner_arch`、`stone_fountain`、`statue`）皆為 `workersNeeded: 0`、`isDecor: true`；自動豁免失火、老化損耗、老化異常熱點、山賊掠奪目標與手動修繕／升級按鈕。
2. **空間魅力光環與渲染細節**：`computeAppealBonus()` 以各已建民宅為中心累加半徑內造景魅力（每戶上限 `8`），取全鎮平均並四捨五入（上限 `+8`），併入既有 `safety`（安居衛生）支柱；`statue` 另依 `raidsDefended` 獲得最高 `+3` 榮耀魅力，`stone_fountain` 提供微幅衛生輔助（總上限 `+8`）；高畫質（`full` LOD 且非省電模式）下路燈與旗門使用預烘焙暖光貼圖零 GC 渲染，遠景（`overview` LOD）自動隱藏 1×1 小造景維持流暢。

---

## 4. 80 種建築一覽表（`BUILDINGS` · 9 大 UI 分類）

| 分類 | 建築清單（ID 與名稱） |
| :--- | :--- |
| **道路 (`road`)** | `road` 土路、`cobble_road` 石板路 |
| **民生 (`civic`)** | `cottage` 巷弄小屋、`townhouse` 民宅、`manor_house` 莊園宅邸、`labor_camp` 工寮、`well` 水井、`fire_tower` 消防望樓、`repair_workshop` 修繕工坊、`compost_yard` 堆肥場、`bathhouse` 公共澡堂、`herbary` 草藥鋪、`infirmary` 藥劑醫館、`tavern` 酒館、`church` 教堂、`festival_pillar` 節慶柱、`grand_plaza` 大廣場、`arena` 競技場、`cathedral` 大教堂 |
| **採集 (`gather`)** | `woodcutter` 伐木小屋、`hunter_lodge` 獵人小屋、`farm` 農田、`vineyard` 葡萄園、`herb_garden` 藥草園、`wind_pump` 水車灌溉站、`sheep_farm` 牧羊場、`pig_farm` 養豬場、`apiary` 養蜂場、`dairy_farm` 乳牛牧場、`fisherman` 漁夫小屋、`quarry` 採石場、`clay_pit` 黏土坑、`iron_mine` 鐵礦場、`gold_mine` 金礦坑 |
| **礦冶軍工 (`industry`)** | `sawmill` 鋸木廠、`charcoal_kiln` 木炭窯、`smelter` 熔煉爐、`pottery_kiln` 陶器窯、`blacksmith` 鍛造坊、`furniture_shop` 家具坊、`goldsmith` 金工坊、`fletcher` 製箭坊、`armory` 軍械坊 |
| **民生加工 (`craft`)** | `windmill` 風車磨坊、`bakery` 麵包坊、`butcher` 肉舖、`smokehouse` 燻肉坊、`brewery` 釀酒廠、`winery` 釀酒坊、`chandler` 製蠟坊、`soap_works` 製皂坊、`basket_shop` 編織籃工坊、`wheelwright` 製車坊、`cheese_dairy` 乳酪坊、`weaver` 織布坊、`tailor` 裁縫鋪、`tannery` 製革廠、`cobbler` 鞋匠鋪 |
| **樞紐 (`hub`)** | `warehouse` 倉庫、`granary` 穀倉、`cellar` 地窖、`treasury_vault` 皇家金庫、`market` 市集、`trading_post` 馬車驛站、`river_dock` 河岸碼頭、`exchequer` 度支財政署、`town_hall` 市政廳 |
| **城防 (`defense`)** | `palisade` 木柵牆、`stone_wall` 石城牆、`gatehouse` 城門、`barracks` 兵營、`watchtower` 箭塔哨所、`mountain_beacon` 烽火台、`border_outpost` 邊境哨站 |
| **造景 (`decor`)** | `flower_bed` 花圃、`hedge` 修剪樹籬、`street_lamp` 鐵藝路燈、`banner_arch` 慶典旗門、`stone_fountain` 石雕噴泉、`statue` 英雄石像 |

### v3.x 達成狀態與 v4.0 候選藍圖
- `v3.0–v3.9.0` 全面達成：80 建築、47 物資、城防深化與攻城工兵、外交買路、領主典章與政令、工匠熟練度、換季慶典三選一、現代合成層無閃爍彈窗動畫、5 大大圖效能引擎重構、電腦版鍵盤快捷鍵、金幣／糧食日淨趨勢與 `125` 項整合測試。
- `v4.0+` 候選方向：動態晝夜微光氛圍（選配）、王國挑戰劇本與種子分享、建築藍圖搬遷／批次升級提示。

---

## 5. 存檔壓縮、安全邊界與驗證發布流程

- **Save Schema v3（`SaveManager.ts`）**：`packedTiles` 對**所有地形**的地下礦脈（含 `grass` 與 `forest`）一律輸出完整 4 元組 `[idx, amt, maxAmt, depositType]`，搭配 `runWithSlotLock` 同槽位非同步序列化寫入、`CLOCK_SKEW_TOLERANCE_MS` tie-breaking 及異常數值／未知建築過濾清洗；`v2.9.0` 及以前無 `defense` 存檔自動補齊並預設為 `peaceMode: true`；`v3.5–v3.9` 所有新增可選欄位全數向下相容、零破壞性變更。
- **雲端安全備註（`FirebaseConfig.ts`）**：前端公開 Web SDK 設定屬於正常客戶端架構，Firestore Security Rules 必須強制限制 `request.auth != null && request.auth.uid == uid`，確保使用者僅能讀寫自身存檔；`CloudAuthErrors.ts` 將常見認證錯誤碼（含未授權網域）轉譯為中文操作引導。

```bash
# 1. 執行模擬引擎整合測試 (125 tests / 39 suites) 與測試型別檢查
npm run typecheck:tests && npm test

# 2. TypeScript 嚴格檢查 + 雙模式生產建置 (dist/ 與 dist-single/)
npm run build && npm run build:single

# 3. 本機啟動預覽伺服器驗證 390×844 行動端 ＋ 1440×900 電腦端佈局與全彈窗
npx vite preview --host 127.0.0.1 --port 4173 --strictPort
```

每次更新發布時，請同步確認：
1. `src/core/version.ts`、`public/version.json`、`public/sw.js`（`CACHE_NAME`）、`package.json` 與 `index.html` 版本號完全一致。
2. Git push 至 `origin main` 並部署 Vercel 生產環境（`vercel --prod --yes`，確認線上 `/version.json`）。
3. 同步更新 Google Drive 專案資料夾內的來源碼壓縮包、單檔離線 HTML 與技術文件。

