# 開發端更新紀錄 (CHANGELOG)

## v4.4.0 (全建築三階升級視覺進化、建材寫實民宅與四季／工地／受損細節全面打磨)
- **Material-True 3-Tier Housing Evolution (`HousingSprites.ts` / `types.ts`)**:
  - 匯出 `BuildingLevel = 1 | 2 | 3` 與 `clampBuildingLevel()`，徹底解決過往初階民宅與建造成本不符（僅需木板卻蓋出豪華雙層石砌都鐸大宅）以及升級後外觀零變化的視覺斷層。
  - `townhouse`（民宅）：Lv.1 重繪為單層木板牆＋茅草／暖褐木瓦斜頂與柴堆的樸素拓荒木屋；Lv.2 升級為石基都鐸雙層陶瓦宅與窗台花箱；Lv.3 進化為紅磚都鐸商紳大宅（閣樓老虎窗、雙壁爐煙囪、條紋店棚、壁掛暖燈與石板庭院）。
  - `cottage`（巷弄小屋）與 `manor_house`（莊園宅邸）同步實裝三階幾何進化（小屋由木棚茅屋→石基木屋→紅瓦小樓；莊園宅邸 Lv.3 增建圓錐尖頂石角塔、金旗與庭院噴泉）。
- **23 Dedicated 3-Tier Core Structures + Universal Lazy Tier Evolution (`SpriteBank.ts` / `BuildingTierEvolution.ts` / `StorageAndTradeSprites.ts` / `FoodWorkshopSprites.ts` / `ForgeKilnSprites.ts` / `GatherSprites.ts` / `CivicLandmarkSprites.ts` / `MilitarySprites.ts`)**:
  - 為 `warehouse`、`market`、`trading_post`、`tavern`、`bakery`、`windmill`、`blacksmith`、`woodcutter`、`sawmill`、`farm`、`quarry`、`fisherman`、`hunter_lodge`、`town_hall`、`church`、`well`、`stone_wall`（16 連通變體）、`gatehouse`、`barracks`、`watchtower` 連同 3 座民宅共 **23 座核心建築** 打造專屬 Lv.1／Lv.2／Lv.3 幾何外觀；匯出 `getWindmillTowerHeight(level)`（`42 / 52 / 58`）使 `IsoBuildingAnim.ts` 60 FPS 旋轉風車帆葉精準對齊三階塔高。
  - 新增 `BuildingTierEvolution.ts`（`applyBuildingTierEvolution`），其餘 ~51 座可升級建築於 `SpriteBank` 採**按需懶載烘焙快取**（啟動僅預烤 Lv.1，零開局記憶體負擔），Lv.2 賦予石緣庭院、鐵藝暖燈、額外貨桶與屋脊尖飾，Lv.3 升級為石板廣場邊框、雙暖燈、花圃飾邊、鍍金銅頂與分類行會旗幟；非升級建築（道路／木柵／造景）安全維持原貌。
  - 升級 `BuildingThumbnails.ts`、`HudController.ts`、`InspectorPanel.ts` 與 `main.ts` 支援可選 `level` 參數：建造目錄與快捷列維持真實 Lv.1 外觀，點選已升級建築時檢視面板縮圖即時呈現 Lv.2 / Lv.3 實景。
- **P1 World Polish: 3-Stage Construction, Scaffolding, Realistic Damage, 4-Season Trees, Winter Snow, Facing & Handcarts (`EntitySprites.ts` / `IsoRenderer.ts` / `BuildingTierEvolution.ts`)**:
  - `bakeConstructionSite(w, h, stage: 0 | 1 | 2)` 依進度（`<35% / 35–75% / >75%`）呈現「地基木樁→直立木骨架→半成封頂屋架」三階段演進；`b.isUpgrading` 背景升級建築疊加木製鷹架（`drawUpgradeScaffoldingOverlay`）。
  - 受損／嚴重老化建築移除半透明幽靈 `globalAlpha`，改繪焦黑煙燻、結構裂紋與釘補木板（`drawBuildingDamageOverlay`）。
  - `bakeTree()` 升級為完整四季樹冠（春粉白櫻花點綴橡樹／夏濃翠／秋金黃橙紅楓橡／冬厚雪松橡，向下相容舊布林參數），冬季並於非失火建築屋頂覆蓋柔和積雪（`drawWinterRoofSnowOverlay`，省電模式自動關閉）。
  - 居民、野生動物、士兵與山賊依 `facing` 水平鏡像翻轉面向行進方向；當城鎮備有推車（`carts > 0`）且搬運工扛運重貨（`amount >= 3`）時，近景自動繪製雙輪木推車（`drawCarrierHandcart`）。
- **Tests**: 新增 `tests/v44_building_level_evolution.test.ts`（全套達 `139` 項測試 / `44` 套件）。

## v4.3.0 (無縫滿版道路、草地網格開關、60 FPS 建築動畫與現場工作小人、晝夜氛圍與零 Emoji 收官)
- **Seamless Full-Width Roads & Natural Terrain (`TerrainCache.ts` / `IsoOverlays.ts` / `SettingsModal.ts`)**:
  - 道路重構為三階段全區塊無縫融合繪製（Pass 1 路緣滾邊 → Pass 2 滿寬路面無縫填滿 → Pass 3 路脊與交錯石板／車轍），將路寬自窄帶擴充至近滿格並為 2×2 連續路網自動填滿中世紀石板廣場，徹底消除相鄰路磚間的黑線外框。
  - 新增並匯出 [`canRoadConnectNeighbor()`](file:///home/antigravity/CarlHsu07/medieval-town/src/render/TerrainCache.ts)，嚴格限定道路僅與相鄰道路／橋樑與 `gatehouse`（城門）連通，徹底去除以往伸向普通民宅與倉庫的突兀短樁。
  - 平時瀏覽移除強制格線改採自然無縫草地，建造模式於游標周圍 5 格自動顯示柔和漸隱對齊格線（`drawBuildAlignmentGrid`）；於 `⚙️ 設定` 新增「📐 草地網格顯示」三段開關（`僅建造時` / `恆常顯示` / `關閉`，寫入 `localStorage`）。
  - 升級 4 鄰接自然水域海岸線（淺水青藍灘＋泥沙河岸＋白色浪花線）與細膩木橋／石橋外觀，並在近景 `full` LOD 加入柔和動態水波反光（`drawWaterSparkles`）。
- **Continuous 60 FPS Building Animations & On-Site Working Artisans (`IsoBuildingAnim.ts` / `SpriteBank.ts` / `FoodWorkshopSprites.ts` / `TerrainBuildingSprites.ts`)**:
  - 為 `windmill`、`wind_pump` 與 `mountain_beacon` 分離烘焙無動態構件之 2× HD 靜態建築本體（`getBuildingLive`），並於畫布上以 60 FPS 連續繪製旋轉風車帆葉、旋轉水車輪與飛濺水花、跳動烽火台火焰與飄升火星，搭配鋸木廠／熔爐即時閃光。
  - 新增 `drawWorkingArtisan()` 涵蓋 **45+ 座農園、採集、飲食、工藝、鍛冶與市政工坊**，建築運作中（`b.isWorking === true`）現場顯示揮斧敲打、耕作照料、鍛造工藝小人與火花／木屑／蒸氣特效。
- **Diurnal Atmosphere, Vector Canvas Badges & Zero-Emoji Home UI (`IsoAtmosphere.ts` / `IsoStatusBadges.ts` / `IsoRenderer.ts` / `uiIcons.ts` / `HudIconMount.ts` / `index.html` / `HomeScreenController.ts`)**:
  - 新增 `computeDaylightAtmosphere()` 隨 `dayProgress` 柔和切換晨光、清朗白晝、黃昏琥珀與月夜淡藍微光（嚴格封頂 `tintAlpha <= 0.24` 確保夜間清晰易讀），並於黃昏／夜間點亮民宅、酒館、鍛坊與市政廳暖黃窗火；設定新增「🌅 動態晝夜微光氛圍」獨立開關（省電模式自動關閉）。
  - 新增 `IsoStatusBadges.ts` 以清晰中世紀向量圓角徽章與圖示取代畫布內所有模糊 `fillText` Emoji（施工待料、失火、受損待修、升級、星級 Lv、老化、停工、村民生病紅十字與酒館金杯），`IsoRenderer.ts` 同步瘦身至 `< 790` 行。
  - 將 `index.html` 分頁 Favicon 改為向量中世紀盾徽城堡 SVG，補齊 17 組首頁手繪中世紀 SVG 全面取代首頁設定與雲端列最後殘留 Emoji。
- **Bundle & Modal Slimming (`ModalRouter.ts` / `main.ts`)**:
  - 將 `ResourcesModal`、`WorkforceModal`、`AlmanacModal` 與 `TaxModal`（含日誌）升級為快取動態 `import()` 懶載（共 10 大懶載彈窗），PWA 主包 `dist/assets/index-*.js` 維持 `~475 kB < 500 kB`；整理 `main.ts` 偏好讀寫輔助函式使全專案 `124` 支 TS 檔全數充裕 `< 900` 行。
- **Tests**: 新增 `tests/v43_roads_anim_and_atmosphere.test.ts`（全套達 `135` 項測試 / `43` 套件）。

## v4.2.0 (全遊戲世界 100% 2× HD 繪畫畫風統一收官與舊像素死碼清除)
- **Complete 80 / 80 Building 2× HD Consistency**:
  - **民宅與工地 (`HousingSprites.ts`)**：全面重繪 `cottage`（茅屋）、`townhouse`（雙層石基都鐸民宅與花箱）、`manor_house`（雙翼莊園宅邸與庭院藍水池）及 1×1 / 2×2 / 3×3 施工工地為 2× HD，徹底消除主城畫面中民宅與倉庫畫風落差。
  - **城防建築與軍事單位 (`MilitarySprites.ts`)**：重繪木柵牆（16 連通變體尖木樁）、石城牆（16 連通變體石砌雉堞）、城門鐵閘、3×3 兵營練兵場（雙靶場與假人樁）、箭塔哨所，並同步將 3 種守軍士兵與 4 種敵軍山賊（含火花炸藥桶攻城工兵）升級至 2× HD。
  - **地貌特色與造景建築 (`TerrainBuildingSprites.ts` / `DecorSprites.ts`)**：重繪 `river_dock`（臨水木棧橋、旋轉吊臂與停泊商船）、`wind_pump`（石砌水輪與高架引水渠）、`mountain_beacon`（階梯高塔與熊熊烈焰）、`border_outpost`（四角塔樓邊境堡壘）以及全 6 座裝飾造景（花圃、修剪樹籬、曲頸鑄鐵路燈、雙旗凱旋門、雙幀大理石噴泉、騎士英雄石像）。
- **2× HD Natural World & Renderer Unification (`EntitySprites.ts` / `IsoRenderer.ts` / `SpritePrimitives.ts`)**:
  - 全面升級 `EntitySprites.ts`：重繪冬夏針葉松與多層次橡樹冠層、年輪木樁與幼苗、多切面立體石／鐵／金結晶礦脈與河岸陶土層、圓潤陰影村民、森林鹿群、野豬、47 種貨物包與火勢動畫至 2× HD。
  - `IsoRenderer.ts` 全數場景實體（林木、礦脈、火勢、居民、貨物包、野生動物、士兵、山賊）全面切換為 `drawBakedSprite()` 統一等比縮繪（檔案進一步瘦身至 `< 880` 行）。
  - 清除 `SpritePrimitives.ts` 中全部不再使用的舊版 1× 像素掃描線函式（縮減逾 350 行死碼，進一步壓低 `game-sprites` 與單檔離線版體積）。
- **Tests**: 新增 `tests/v42_full_hd_world.test.ts`（全套達 `132` 項測試 / `42` 套件）。

## v4.1.0 (全 60 座核心建築 2× HD 實景外觀全面重繪)
- **2× HD Oversampled Sprite Pipeline (`SpritePrimitives.ts` / `IsoRenderer.ts` / `IsoOverlays.ts` / `BuildingThumbnails.ts`)**:
  - 擴充 `BakedSprite.scale?: number`、新增 `makeHdCanvas(w1x, h1x, ax1x, ay1x)` 與 `drawBakedSprite()`，以及 4 種中世紀建築材質貼圖（`brick` 紅磚、`plaster_white` 灰泥、`slate_dark` 暗板岩、`copper_roof` 銅綠屋頂）。
  - 場景渲染器與建造幽靈預覽全面切換為 `drawBakedSprite()` 以精準 `0.5×` 世界比例繪製 2× 超取樣精靈；同步將 `BuildingThumbnails` 實景縮圖由 `48×48` 升級為 `96×96` Retina 高清採樣。
- **Medieval Architectural Forms Library (`ArchitecturalCore.ts` / `ArchitecturalStructures.ts` / `ArchitecturalProps.ts` / `ArchitecturalForms.ts`)**:
  - 建置可複用之 2× HD 中世紀等角建築幾何與道具庫（皆控制在 `< 700` 行零循環）：漸層材質牆面與屋瓦、荷蘭階梯山牆、圓錐石塔、穹頂磚窯、開放斜頂棚架、條紋布棚、吊臂滑輪、草坡地窖土丘、鑿山礦坑隧道與載礦鐵軌車、木欄柵、黑白乳牛／綿羊／粉豬／草編蜂箱、木桶、糧袋、貨箱、晾曬架、箭靶、輻條車輪與行會掛牌。
- **Full Redesign of All 60 Core Buildings (0 bytes added to main chunk via `game-sprites` chunk)**:
  - **採集、礦坑與牧場（16 座，`GatherSprites.ts`）**：鐵礦／金礦改為鑿山岩壁礦坑隧道＋礦車、採石場／陶土坑為階梯露天坑＋吊臂／晾坯架、漁夫小屋改為臨水棧橋＋漁船、乳牛／綿羊／養豬／養蜂／藥草園／葡萄園／伐木／鋸木／獵人／農田／堆肥場全面呈現寫實特色地貌與動物。
  - **飲食、工藝與鍛冶窯爐（23 座，`FoodWorkshopSprites.ts` / `CraftWorkshopSprites.ts` / `ForgeKilnSprites.ts` ＋ `IndustrySprites.ts` Barrel）**：風車高石塔四帆葉、麵包坊穹頂磚爐、釀酒銅鍋／葡萄壓榨機、起司坊起司輪架、肉鋪／裁縫／鞋匠條紋雨棚、燻肉高塔、鞣革浸池與撐皮架、製車坊大車輪、蠟燭坊浸蠟輪、肥皂坊起泡大鍋、鐵匠開放熔爐鐵砧、熔煉高爐、炭窯／陶窯穹頂窯爐、金匠階梯山牆、箭矢坊靶場、軍械庫全身板甲架。
  - **倉儲、商貿與市政地標（21 座，`StorageAndTradeSprites.ts` / `CivicLandmarkSprites.ts` ＋ `CivicSprites.ts` Barrel）**：倉庫吊臂、穀倉圓筒石塔、地窖草坡土丘、金庫鐵閘雙火盆、度支署荷蘭階梯山牆與天平、市集三彩棚、驛站白色蓬布馬車、酒館 L 形都鐸啤酒花園、市政廳鐘樓、教堂與大教堂雙塔玫瑰窗、公共澡堂銅綠圓頂熱泉池、醫館紅十字、藥草鋪、消防塔銅鐘、勞工營帳篷營火、石井、節慶花柱、大廣場方尖碑與馬上比武競技場。
- **Tests**: 新增 `tests/v41_building_art.test.ts`（全套達 `131` 項測試 / `41` 套件）。

## v4.0.0 (美術大改版、UI 全面去 Emoji 化與地圖／道路建造手感徹底重構)
- **Art Shader & Isometric Sprite Overhaul (`SpritePrimitives.ts` / `HousingSprites.ts` / `CivicSprites.ts`)**:
  - 升級底層等角像素繪畫原語，80 座建築自動享有**地面斜投軟陰影**、**屋簷遮蔽陰影（AO）與接地陰影**、**1px 受光立體轉角高光**、**屋脊至屋簷冷暖瓦片漸層**、**斜撐都鐸交叉木樑（X-bracing）**、**屋頂雕飾木山牆邊條**、**帶門檻與鐵鉸鏈的拱頂木門**、**暖光花格窗與石帽煙囪**。
  - 為民宅群（茅屋／鎮民宅／莊園宅邸）與後期市政建築（公共澡堂／穀倉／地窖／金庫／度支署）補齊窗台花箱、庭院水池、木桶與皇家紋章旗幟細節。
- **Zero-Emoji UI Overhaul & Real Building Thumbnails (`BuildingThumbnails.ts` / `svgIcons.ts` / `uiIcons.ts` / `HudIconMount.ts` / `BuildCatalogModal.ts` / `InspectorPanel.ts` / `HudController.ts`)**:
  - 新增 [`BuildingThumbnails`](file:///home/antigravity/CarlHsu07/medieval-town/src/render/BuildingThumbnails.ts)，延遲裁切並快取全 80 座建築（含土路與石板路專屬菱形地磚、連通城牆段）之 `48×48` 實景等角縮圖，直接展示於 **建造目錄 80 張卡片**、**底部快捷列** 與 **建築檢視面板**（由 `main.ts` 透過 `HudCallbacks.getBuildingThumb` 注入，維持零跨層循環）。
  - 補齊其餘 30 種物資之手繪中世紀 SVG，達成 **47 / 47 全物資 100% 手繪 SVG**；新增 [uiIcons.ts](file:///home/antigravity/CarlHsu07/medieval-town/src/data/uiIcons.ts) 繪製首頁王國盾徽、頂部資源列、四大行動鈕、9 大建造分類分頁與工具列圖示，徹底告別系統 Emoji。
- **Precision Placement, Smooth Camera & Road/Wall Building Redesign (`IsoMath.ts` / `Camera2D.ts` / `PointerManager.ts` / `IsoOverlays.ts` / `IsoRenderer.ts` / `BuildBannerHelper.ts` / `main.ts`)**:
  - 抽出唯一權威 [`resolvePlacementAnchor()`](file:///home/antigravity/CarlHsu07/medieval-town/src/world/IsoMath.ts)，讓 Hover 預覽、點擊選址與拖曳預覽共用同一公式，根治 2×2 建築跳偏 1 格與隱藏 `roadGrabOffsetY = 23` 偏移；新增 `0.3s` 金色菱形點擊回饋波紋（`drawTapRipple`）。
  - 徹底廢除 `36×13` 迷你 `✥ 瞄準` 膠囊，改將道路預覽拆為地表層（繪製半透明土路／石板／木橋／石橋／城牆實體預覽＋方向中脊線）與前景層（畫在建築與樹冠之上，含反縮放高對比大尺寸菱形準心、3 格等角對齊軸、尖端精準插在格心的大木牌起終點旗標與浮動費用標籤）。
  - 桌機支援左鍵一筆畫直接拖曳拉路、右鍵／中鍵拖曳隨時移動地圖；手機保留流暢單指滑圖與 32px 螢幕空間熱區拖曳起終點旗標，並於工具列新增「`✏️ 拉線:開 / ✋ 移圖模式`」切換與終點旁浮動快速確認鈕（`#map-quick-confirm`）。
  - 重構 `PointerManager` 導入 85ms 滑動視窗慣性採樣、停頓超過 65ms 歸零速度（根治甩尾暴衝）、4px/6px 低死區平滑接軌、120ms 雙指縮放結束防誤甩冷卻、按 `deltaY` 等比例平滑滾輪縮放與觸控板雙指平移；升級 `Camera2D` 指數平滑縮放插值（`zoomAtSmooth`）與菱形投影動態地圖邊界。
- **Tests**: 新增 `tests/v40_art_and_controls.test.ts`（全套達 `128` 項測試 / `40` 套件）。

## v3.9.0 (大圖效能引擎重構、4 項缺陷修復、架構瘦身與營運便利升級)
- **5 Core Performance Engine Optimizations**:
  - **P1 — Coalesced HUD Refreshes (`HudController.ts`)**: `hud:update` 改以 [`scheduleRefresh()`](file:///home/antigravity/CarlHsu07/medieval-town/src/ui/HudController.ts) 透過 `requestAnimationFrame` 單幀合併刷新（消除 3× 速同幀數十次同步 DOM/熱點重算）；快取 `#build-dock` 按鈕節點取代每輪兩次 `document.querySelectorAll()`。
  - **P2 — Zero-Scan MiniMap (`MiniMap.ts`)**: 將道路繪製併入離屏 `terrainCanvas`（僅於 `invalidate()`／換季／地圖尺寸變動時重繪），徹底移除 60 FPS 下每幀掃描 25,600 格 `state.tiles` 的熱迴圈；鏡頭靜止時動態標記節流至 ~12 FPS（鏡頭拖曳／縮放仍維持即時更新）。
  - **P3 — Localized Terrain Cache Invalidation (`EventBus.ts` / `BuildingPlacement.ts` / `TownieWorkHandlers.ts` / `DefenseRaid.ts` / `IsoRenderer.ts` / `main.ts`)**: 擴充 `terrain:dirty` 支援可選 `{ gx, gy, minimapOnly }`，單格／批次鋪路築牆、建築建拆、礦脈枯竭與城牆破口改為局部髒化對應區塊（並以 chunk 去重），避免動輒重繪全圖 36 塊地表快取。
  - **P4 — Filter-Free & Zero-GC Renderer (`IsoRenderer.ts`)**: 預烘焙單張 80×80 暖光貼圖改以 `globalAlpha` 繪製（零每幀 `createRadialGradient` 與字串配置）；以輕量透明度取代每幀高耗時 `ctx.filter`（消除行動端／Safari 軟體濾鏡管線停頓）；快取 `wallTileSet` 僅於建築變動時更新。
  - **P5 — Combat Pathfinding Backoff (`DefenseCombat.ts` / `types.ts`)**: 為 `SoldierUnit` 新增可選 `pathRetryTick`，避免傷兵、哨站出擊兵與攔截兵面對被圍牆／水域隔開的不可達目標時每 tick 狂跑全圖 A*。
- **4 Verified Bug Fixes & 2 Near-Limit File Splits**:
  - **B1 (`DefenseState.ts` / `DefenseRaid.ts`)**: 新增 `raidCancelledByPeace`，戰時切換和平模式改以和平撤退結束，不再錯誤累加 `raidsDefended`、解鎖成就或歸零 `tributeCount`。
  - **B2 (`DefenseRaid.ts`)**: `destroyBreachedWall()` 同步將被毀城牆自共享 `SimIndex.buildingsById` 移除並發出局部 `terrain:dirty`，杜絕同 tick 後續山賊攻擊幽靈牆體。
  - **B3 (`TownieCommon.ts`)**: `getCropSiteModifiers()` 非土壤農作分支（`apiary` 養蜂場）補齊套用 `getFestivalCropMult(state)`（豐收祈福 `+20%`）。
  - **B4 (`DefenseCombat.ts`)**: 傷兵無法抵達醫館時自動嘗試回退兵營，若皆不可達則啟動原地緩慢野戰救治（`2.5 HP/s`）永不卡死。
  - **File Splits**: 自 `TradeCaravanCore.ts` 抽出 `src/simulation/trade/TradeAutoRules.ts`（`891 → ~790` 行，完整 Barrel 保留）；自 `main.ts` 抽出 `src/ui/BuildBannerHelper.ts`（`891 → ~775` 行），同時修復 `demolishAt` 拆除工坊時同步歸零工人 `tenureDays`。
- **Module C — Operational UX Upgrades**:
  - **Desktop Keyboard Shortcuts (`src/input/KeyboardShortcuts.ts` / `main.ts` / `HudController.ts` / `SettingsModal.ts`)**: 新增零跨層依賴鍵盤控制器，支援 `Space` 暫停/恢復、`0–3` 調速、`WASD`/方向鍵平滑移鏡、`B` 開關建造目錄、`M` 收合小地圖、`H` 置中、`Esc` 依序關閉對話框／彈窗／建造模式／選取（輸入框聚焦自動停用）。
  - **Daily Gold & Food Net Trends (`EconomySystem.ts` / `HudController.ts` / `ResourcesModal.ts`)**: 換日同步計算 `economy.dailyGoldNetDelta` 與 `getTotalFoodDailyDelta(state)`，顯示於頂部金幣／糧食提示與倉庫金幣上限膠囊。
  - **Workforce Mastery & Batch Wake (`WorkforceModal.ts`)**: 於工坊列表、多工位選單與居民名冊顯示 `⭐熟手` / `👑匠師` 徽章，並新增「`⚡ 喚醒全部停工工坊`」一鍵復工鈕。
- **Tests**: 新增 `tests/v39_perf_and_fixes.test.ts`（全套達 `125` 項測試 / `39` 套件）。

## v3.8.0 (城防深化、中後期收官、介面動畫全面去閃與雲端錯誤引導)
- **Modal, Dialog & Inspector Animation Overhaul (`modals.css` / `DialogManager.ts` / `ModalRouter.ts` / `InspectorPanel.ts`)**:
  - 根治 4 項造成彈窗與檢視面板「開啟閃一下／卡頓」之根因：
    1. `#modal-backdrop` / `#dialog-backdrop` 改以 `opacity: 0` 基礎狀態配合純合成層 `opacity`/`transform` transition、`@starting-style` 進場與 `.is-closing` 離場，消除舊版移除 `is-open` 造成 2 幀不透明閃現的問題；補齊 `prefers-reduced-motion: reduce` 支援。
    2. `ModalRouter.ts` 快取 6 大動態懶載模組（`BuildCatalogModal` / `ManualModal` / `SaveModal` / `DefenseModal` / `TradeModal` / `ChartersModal`），二次開啟同步渲染零閃爍，首次載入則延遲 80ms 才顯示佔位文字，並於 `open()` 先渲染內容再開啟遮罩避免寬高跳動。
    3. 彈窗已開啟狀態下切換另一視窗時不再重閃背景遮罩，改以柔和 `.modal-swap-anim` 內容切換；`DialogManager.ts` 改為先寫入 `box.innerHTML` 再展開遮罩避免閃現舊對話框內容。
    4. 修復 `InspectorPanel.ts` `revealInspector()` 原先在 2 幀後移除 `.insp-entering` 截斷 160ms 滑入動畫的缺陷。
- **Siege Enemy & Diplomatic Tribute (`DefenseRaid.ts` / `DefenseState.ts` / `MilitarySprites.ts` / `DefenseModal.ts`)**:
  - 新增第 2 波起混編登場的攻城敵種 `raider_sapper`（`🧨 攻城工兵`，HP `115` / DMG `18` / Speed `1.8`，專屬火藥桶＋火星引信像素貼圖），優先鎖定城牆並造成 `2.6×` 破城傷害。
  - 新增 `getRaidTributeCost()` 與 `payRaidTribute()`：敵襲預警期間可於 `DefenseModal` 支付 `min(450, round(max(60, gold*0.12 + wave*25) * (1 + tributeCount*0.25)))` 金幣納貢休戰，立刻取消來襲、威脅降至 `<=25` 並獲得 3 天停戰期；成功擊退敵襲時自動將 `tributeCount` 歸零。
- **Artisan Tenure Mastery & Seasonal Festival 3-Way Choice (`festivals.ts` / `AlmanacSystem.ts` / `TownieCommon.ts` / `TownieWorkHandlers.ts` / `EconomySystem.ts` / `TradeCaravanCore.ts` / `TradeExpeditions.ts`)**:
  - 工匠同崗位每日累計 `tenureDays`（換崗或離職透過 `LogisticsReconcile.ts` 自動歸零）：`0–3` 天見習 `1.00×`、`4–9` 天 `⭐熟手 (+8%)`、`10+` 天 `👑匠師 (+16%)`，同步顯示於 `InspectorPanel.ts` 居民與工坊檢視。
  - 新增零循環純模組 `src/data/festivals.ts` 與 `chooseSeasonalFestival()`：每次換季設 `almanac.pendingFestivalChoice = true`（頂部日期膠囊顯示 `🎪!`），玩家可於 `AlmanacModal` 擇一頒行 3 天慶典（`harvest_blessing` 農速 +20%／糧損 -25%、`guild_expo` 售出價 +15%／商收 +25%、`people_revelry` 民心 +8／工速 +10%）。
- **Optional Performance HUD & Cloud Auth Error Guidance (`GameLoop.ts` / `HudController.ts` / `SettingsModal.ts` / `CloudAuthErrors.ts` / `SaveModal.ts` / `HomeScreenController.ts`)**:
  - `GameLoop.ts` 新增零 GC 滑動平均 `getPerfStats()`；`SettingsModal.ts` 新增「`📊 極簡效能浮標（FPS / tick ms）`」開關（預設關閉，存於 `localStorage`），開啟後顯示於 `#right-hud-dock` 小地圖下方。
  - 抽出零執行期依賴的 `src/storage/CloudAuthErrors.ts`，將 `auth/unauthorized-domain`（含 Vercel 快照網址提醒）、`auth/popup-blocked` 等常見 Firebase Auth 錯誤碼轉譯為明確中文指引，並將 `SaveModal.ts` 登入失敗改以確認對話框呈現。
- **Save Compatibility & Tests (`SaveManager.ts` / `tests/v38_endgame_and_polish.test.ts`)**:
  - `SaveManager.ts` `sanitizeLoadedState()` 補齊 `border_outpost` `assignedSoldierIds` 與清洗 `tenureDays` / `tributeCount` / `pendingFestivalChoice` / `activeFestivalChoice`。
  - 新增 `tests/v38_endgame_and_polish.test.ts` 並固定 `simulation.test.ts` 獵人燻肉測試野生動物初始位置根除偶發抖動（全套達 `120` 項測試 / `38` 套件）。

## v3.7.0 (地貌特色建築與大圖作戰／灌溉支援 · 76 → 80 建築)
- **4 New Terrain-Aware Buildings (`types.ts` / `gatherAndIndustry.ts` / `craftAndHub.ts` / `military.ts` / `catalog.ts` / `BuildingPlacement.ts`)**:
  - `river_dock`（`⚓ 河岸碼頭`，`2×2` 臨水建造、`commerce_fest` 分類、2 船務員輪值）：新增獨立純模組 `src/simulation/trade/TradeDockHelpers.ts`（零循環、維持 `TradeCaravanCore.ts < 900` 行），與 `trading_post` 協同提供同時駐留商隊上限 `+1`（至多 `5`）、待運容積 `+40/70/100`、自家遠征單程載量 `+40`（升級與多座疊加至 `+80`）、護衛費 `-20%` 與往返天數 `-1`（下限 `1` 天）。
  - `wind_pump`（`🎡 水車灌溉站`，`2×2` 臨水建造、`gather` 分類、免工人）：升級擴大灌溉半徑（`10 / 13 / 16` 格），透過 `hasWindPumpIrrigation()` 與 `getCropSiteModifiers()` 賦予覆蓋範圍內農田／葡萄園／藥草園旱災免疫（`1.0×`）、產速 `+15%` 與收成地力耗損 `-35%`。
  - `mountain_beacon`（`🔥 烽火台`，`2×2` 陸地可建、`defense` 分類、免人力、`emitsWarmGlow: true`）：敵襲預警由 `1` 天提前至 `2` 天、提供全圖威懾（一般 `+4`，鄰近 3 格內有石礦脈享高地視野 `+8`，總上限 `+16`），並於敵襲或集結時提升守軍行軍速度 `+10%`。
  - `border_outpost`（`🚩 邊境哨站`，`3×3` `requiresBorderZone: true`、`defense` 分類、大儲倉 `28` 格）：限定建於地圖外圍邊境地帶（`distToEdge <= max(10, floor(mapSize * 0.22))`）；透過 `isGarrisonStationType()` 支援 `3/4/5` 名駐防（預設 `balanced` 均衡模式）與軍需補貨，弓手遠程射擊且近戰守軍於山賊接近 `defenseRadius + 4` 格時主動出擊攔截，每座駐軍哨站提供 `+5` 威懾。
- **Sprites, Overlays, UI & Achievements**:
  - 新增 `src/render/sprites/TerrainBuildingSprites.ts` 繪製 4 座等角像素建築貼圖並註冊至 `SpriteBank.ts`；`IsoOverlays.ts` 與 `IsoRenderer.ts` 補齊水車灌溉半徑圈與邊境哨站防禦圈；`MiniMap.ts` 標記 4 座新建築。
  - `InspectorPanel.ts` 顯示農園水車灌溉徽章、水車覆蓋農園數、河岸碼頭水運協同、烽火台高地視野威懾與邊境哨站駐防策略鈕；`DefenseModal.ts` 納入邊境哨站駐防管理與烽火台計數；`TradeExpeditionView.ts` 顯示河岸碼頭護衛折扣徽章；`BuildCatalogModal.ts` 補齊邊境地帶擺放說明。
  - `AlmanacSystem.ts` 新增 `frontier_warden`（`🚩 邊境守望`）與 `river_baron`（`⚓ 河谷商王`）兩項成就。
- **Tests**: 新增 `tests/v37_terrain_buildings.test.ts` 並校準既有計數不變式至 `80` 建築（全套 `114` 項測試 / `37` 套件）。

## v3.6.2 (Phase C — 大型單檔全面模組化、樣式分檔與零分層越界)
- **Simulation Domain Splits (Zero-Cycle DAGs + Full Backward-Compatible Barrels)**:
  - `DefenseSystem.ts`（`1,465` 行 → `5` 行 barrel）：拆為 `src/simulation/defense/` 4 層無環子模組 — `DefenseState.ts`（狀態、容量、批次修牆與摘要）、`DefenseGarrison.ts`（訓練、孤兒兵重配與駐防調度）、`DefenseCombat.ts`（士兵尋路、開火、療傷與集結）、`DefenseRaid.ts`（山賊生成、圍城劫掠、日結威脅與每 tick 總控）。
  - `LogisticsManager.ts`（`1,021` 行 → `5` 行 barrel）：拆為 `src/simulation/logistics/` 3 層無環子模組 — `LogisticsCarry.ts`（緩衝區與搬運上限）、`LogisticsReconcile.ts`（輪班重分配、保留量對帳與工地指派）、`LogisticsHaul.ts`（軍需／工坊自取、工地備料、驛站暫存與全域搬運規劃）。
- **Rendering, UI & CSS Modularization**:
  - `IsoRenderer.ts`（`1,304` 行 → `827` 行）：抽出 `src/render/IsoParticles.ts`（炊煙／季節粒子／弓箭彈道／浮動回饋文字）與 `src/render/IsoOverlays.ts`（幽靈預覽／道路牆線規劃／保護半徑圈／地塊框）。
  - `TradeModal.ts`（`1,414` 行 → `256` 行）：拆為 `src/ui/modals/trade/` 5 個子模組（`TradeShared.ts`、`TradeMarketView.ts`、`TradeExpeditionView.ts`、`TradeAutoView.ts`、`TradeWishlistView.ts`），維持單一動態懶載分包。
  - `HudController.ts`（`1,328` 行 → `717` 行）：抽出 `src/ui/HomeScreenController.ts`（首頁設定、雲端狀態列、繼續城鎮）與 `src/ui/ModalRouter.ts`（13 視窗路由與 6 大懶載分包調度）。
  - `style.css`（`2,778` 行 → `4` 行 `@import` 入口）：拆為 `src/styles/{tokens.css, hud.css, modals.css, responsive.css}`，完整維持級聯順序與雙端響應式樣式。
- **Zero Layer Violations & Tests**:
  - `PointerManager.ts` 導入 `PointerViewportAdapter` 介面並由 `main.ts` 注入轉接，徹底消除 `src/input/` 對 `src/render/Camera2D` 與 `src/world/IsoMath` 的直接跨層依賴（全專案達成 `0` 循環 / `0` `any` / `0` 分層越界，且 `102` 支 TS 檔全數 `< 900` 行）。
  - 新增 `tests/v362_phase_c_modular.test.ts` 驗證 Barrel 完整性、`IsoParticles` 與無頭 `PointerManager` 適配器（全套達 `109` 項測試 / `36` 套件）。

## v3.6.1 (全專案架構健檢、大圖效能躍升、併發/資安加固與 PWA 主包瘦身)
- **Phase A — 資安、型別、併發與架構整併**:
  - **XSS 修復與防禦縱深**：`SettingsModal.ts` 補上 `escapeHtml(cloudUser.displayName)`；`InspectorPanel.ts`、`WorkforceModal.ts`、`HotspotModal.ts` 對 `statusText`、居民名稱與熱點字串統一補齊 `escapeHtml()`。
  - **零循環相依與零 `any`**：打破全專案唯一循環相依 `EconomyMorale.ts ⇄ EconomyWeatherAndTax.ts`（純狀態函式 `applyTaxRatePct`/`applyTaxLevel` 留駐子模組，含民心重算與事件廣播之 `setTaxRatePct`/`setTaxLevel` 上提至 `EconomySystem.ts`）；消除 `EventBus.ts` 最後一處 `<any>`（改 `Listener<unknown>` 並改為快照陣列 `[...set]` 迭代防回呼途中退訂漏發）。
  - **消除重複實作**：抽出泛型 `src/core/MinHeap.ts` 供 `Pathfinder.ts`（3 組實例）與 `IsoSort.ts` 共用；刪除 `LogisticsManager.ts` 重複之 `absorbSelfUpgradeMaterials`（統一 re-export 自 `BuildingUpgradeAndGrowth.ts` 並於歸零時 `delete` 鍵值）；`TownieTasks.ts` 與 `TownieLifeHandlers.ts` 統一共用 `FOOD_EAT_ORDER`。
  - **存檔／雲端／PWA 更新併發與競態修復**：`LocalStore.ts` 於 IDB 開啟失敗時重置 `dbPromise`、寫入成功（`tx.oncomplete`）後才更新 `memoryStore`，並以 `migrationPromise` 防止併發遷移競態；`SaveManager.ts` 讓 `clearAllSaves()` 透過 `runWithSlotLock` 序列化全 6 槽位，並新增 `15s` TTL `cloudMetasCache`（於所有異動與登入狀態切換時自動失效）；`CloudSync.ts` 改為非阻塞登入回呼並掛接 `getRedirectResult()` 錯誤記錄；`UpdateManager.ts` 等待 SW `controllerchange`（1500ms 保底）再 `location.reload()`；`SaveModal.ts` 加入 `saveModalRenderSeq` / `isConnected` 防護並將存檔／同步後的 6 次併發 `listAllSlotMeta()` 改為單次批次列更新；`HudController.ts` 新增 `continueReqSeq`、`modalRenderSeq` 與 `dispose()` 生命週期清理。
- **Phase B — `160×160` 大圖效能、記憶體防護與 PWA 懶載分包**:
  - **模擬熱點優化**：`EconomyMorale.ts` 新增 `WeakMap` 道路快取與單趟居民／病患統計；`BuildingUpgradeAndGrowth.ts` 新增 `WeakMap` 森林地塊索引快取（消除每 tick 掃描 25,600 格）；`EconomySystem.ts` 將 `tickEconomy` 內 `recalculateTargetHappiness` 節流至每 10 tick 一次（換日與調稅仍即時重算）；`main.ts` 單幀建構一次 `SimIndex` 供 `tickTownies` 與 `tickDefense` 共享並合併重複之 `terrain:dirty` 監聽。
  - **渲染與記憶體上限**：`TerrainCache.ts` 改用整數鍵 `cy * 64 + cx`、實作 `MAX_CACHED_CHUNKS = 36` LRU 釋放上限（淘汰時歸零 canvas 寬高），並對 `mapSize >= 128` 停用 2.8 秒雙畫布跨季漸層避免大圖 OOM；`IsoRenderer.ts` 於建造預覽改用 `Map` 查詢並快取 `hitTest()` 排序陣列。
  - **PWA 主包深度瘦身**：`HudController.ts` 將 `TradeModal`、`DefenseModal`、`SaveModal` 與 `BuildCatalogModal` 升級為動態 `import()` 懶載分包（連同既有的 `ManualModal` 與 `ChartersModal` 共 6 大懶載視窗），主包自磁碟 `521.5 kB`（Vite `484.7 kB`）降至 `452.9 kB`（Vite `422.2 kB`），單檔離線版 `dist-single/index.html` 維持完整相容。
  - **測試穩定化與擴充**：固定 `tests/simulation.test.ts` 獵人陷阱測試野生動物位置根除偶發抖動，新增 `tests/v361_arch_and_perf.test.ts`（全套達 `106` 項測試 / `35` 套件）。

## v3.6.0 (領主典章、城鎮政令與 12 項深層系統問題修復)
- **Royal Charters & Decrees (`src/data/charters.ts` / `src/simulation/CharterSystem.ts` / `src/ui/modals/ChartersModal.ts`)**:
  - 維持 `76` 建築 / `9` 分類 / `47` 物資；`GameState` 新增可選 `charters?: CharterState`（`unlockedIds`、`activeDecreeId`、`decreeCooldownDays`、`reliefSuspended`），`SaveManager.sanitizeLoadedState()` 自動補預設並清洗無效 ID。
  - **8 項永久領主典章**（耗費金幣＋重鑄金條＋門檻）：`stone_masonry`（牆門 HP 上限 `+25%` 並同步既有城牆／修繕 `-20%`）、`crop_rotation`（地力耗損 `-30%`）、`guild_charter`（非農工藝產速 `+12%`）、`royal_passport`（商隊載量 `+25`／往返 `1` 天）、`sanitation_act`（染病率 `-25%`／澡堂潔淨 `+20%`）、`standing_militia`（軍餉 `-15%`／每逢 `day % 7 === 0` 全軍免耗軍糧）、`double_courier`（許願清單突破 `12 → 14`／商隊收購價 `+5%`）、`master_builders`（升級工期 `-20%`）。
  - **3 項互斥城鎮政令**（2 天切換冷卻）：`relief_edict`（民心 `+6` / 日支 `12💰`，不足停效不變負數）、`corvee_drive`（建造／升級／產速 `+15%` / 民心 `-6`）、`martial_austerity`（守軍傷害與城牆減傷 `+15%` / 稅收 `-10%`）。
  - `ChartersModal.ts` 採動態 `import()` 懶載分包並同時掛載於 `⚙️ 設定` 政務捷徑與 `🏆 王國年鑑` 頂部（`#top-bar` 維持精簡 4 按鈕）；新增成就 `charter_patron`（典章名城）與 `veteran_commander`（百戰不殆）。
- **12 Verified Codebase Bug Fixes**:
  - `EconomySystem.ts`：寒冬缺暖與污穢染病實際乘上 `san.sickRateMult * getCharterSanitationSickMult(state)`；新增 `EconomyState.lastWinterUnheated` 並將欠薪 (`-6`) 與寒冬 (`-8`) 移入 `computeDetailedMorale()` 避免每幀平滑抵消；抽出共用 `estimateDailyTaxRevenue()` 並以 `Map` 統計住宅人口；陶器保鮮改為節省 `>= 2` 單位才消耗 `1` 件。
  - `TradeCaravanCore.ts` / `TradeExpeditions.ts` / `TradeSystem.ts` / `BuildingRecipesAndStorage.ts`：新增 `canBatchFitStoragePools()` 正確驗證專倉與通用倉溢流規則（阻擋通用貨物借用專倉空間）；復用 `EconomyTreasury.hasActiveExchequer()` 消除重複邏輯；抽出 `calcExpeditionEscortFee()` 排除傷兵並同步用於自動遠征；遠征 ID 改用 `allocateId(state, 'exp')` 並於返程超容時發出警報提示。
  - `TownieLifeHandlers.ts`：`BUYING_HERBS` 改用 `addGoldCapped(state, bus, 3)`；`EATING` 非預扣備援改迭代全部 11 種 `FOOD_RESOURCE_KEYS`。
  - `EconomyWeatherAndTax.ts`：`getToolsEfficiencyInfo()` 排除 `town_hall`、`church`、`herbary`、`barracks`、`watchtower`。
  - `TaxModal.ts` / `ResourcesModal.ts` / `AlmanacModal.ts` / `WorkforceModal.ts` / `EconomyMorale.ts`：`renderLogModal` 補 `escapeHtml()`、對齊自動鑄條提示 `50%～95%`、補 `carts` 增益徽章、年鑑摘要卡補「擊退敵襲」與「造景數」、`WorkforceModal` 改用 `Map` 查詢、`faithPct` 統一為 `score / maxScore`。

## v3.5.0 (軍務操作體驗升級與 16 項深度健檢缺陷全清)
- **Military UX Upgrades (`DefenseModal.ts` / `DefenseSystem.ts` / `InspectorPanel.ts` / `types.ts`)**:
  - `DefenseState` 新增可選 `rallyDir`（`north/south/east/west/null`），`BuildingInstance` 新增可選 `garrisonMode`（`archer_first/balanced/paused`）。
  - `DefenseModal` 新增兵營內聯兵種 `−/＋` 目標微調與四類軍需儲備（含軍糧總數）、箭塔駐防模式切換、四向巡邏集結令（標記預警方位）與「一鍵修補受損城牆」（`getWallRepairEstimate` / `repairDamagedWallsBatch`）。
  - `InspectorPanel` 補齊兵營與箭塔軍糧總數、箭塔駐防模式快捷鈕、城牆升級 HP 預覽、移除造景誤顯「✨ 已滿級」並統一 `data-barrack-cls` 預設值。
- **16 Verified Codebase Bug Fixes (B1–B16)**:
  - **B1**: `getEdgeExitPoint()` 沿邊界避水搜尋；撤退與圍城改尋可達相鄰格破牆，杜絕穿牆跨水瞬移。
  - **B2**: `BuildingHazards` 新增 `isWallNeedingRepair()` / `needsBuildingRepair()` 修復牆體僅扣 HP 無法修繕問題，並提供輕量修牆費用與還原城牆/城門狀態文字；`BuildingHotspots` 新增 `<75%` 受損城牆熱點。
  - **B3**: `completeBuildingUpgrade()` 正確放大城牆／城門 `wallMaxHp`（`+50%/級`）並補滿 `wallHp`。
  - **B4 & B6**: 新增 `reassignOrphanedSoldiers()`；受損／起火／暫停駐防箭塔立即釋放含傷兵在內的駐守歸屬。
  - **B5**: `fireShot()` 近戰耐久耗損令 `heavy_guard` 優先耗用 `armor`（次選 `sword`）。
  - **B7**: `tickBarracksTraining()` 導入 `SimIndex` 並統一複用 `isWorkerActiveOnDuty()`；`LogisticsManager.rebalanceWorkers()` 同步複用避免提早解除替補。
  - **B8**: 傷兵改為前往距離最近的正常 `infirmary`。
  - **B9**: 依設計調整將 `flower_bed`/`hedge`/`street_lamp`（`2s`）與 `banner_arch`（`3s`）改為需工人運料施工，並與目錄說明一致。
  - **B10**: `tryCreateMilitarySupplyForBuilding()` 依等級與 `soldierTargets` 動態調整軍需目標與容量上限（`+8/級`）。
  - **B12–B14**: `IsoRenderer` 預覽補齊造景魅力圈、城門覆蓋道路／木柵合法綠格、`WALK_TO_SHELTER` 走路幀與 `Set<number>` 整數牆體查詢；`MiniMap` 跳過 1×1 小造景並以柔綠呈現大型地標。
  - **B15–B16**: `BuildCatalogModal`、`DefenseModal`、`TradeModal` 補齊 `escapeHtml()`；移除未使用死碼 `getMilitaryCategoryDescription()`。
- **Achievements (`AlmanacSystem.ts`)**: 新增 `garden_lord`（`⛲ 園林領主`：≥8 座竣工造景）。

## v3.4.0 (裝飾造景系統、4-bit 城牆自動連通、暖光街景與 5 項細節修正)
- **Decor System (`decor`, 76 buildings / 9 UI categories / 47 resources)**:
  - `src/core/types.ts` 新增 `BuildingCategory` / `BuildUiCategory` 的 `'decor'`、`isDecorBuildingType()` 與 `BuildingDef` 的 `isDecor` / `appealValue` / `appealRadius` / `emitsWarmGlow`。
  - 新增 `src/data/buildings/decor.ts`（`flower_bed`、`hedge`、`street_lamp`、`banner_arch`、`stone_fountain`、`statue`）並註冊至 `src/data/buildings/catalog.ts`。
  - 新增 `src/render/sprites/DecorSprites.ts`（含雙幀動畫 `stone_fountain_0`/`_1`）與 `SpriteBank` 烘焙；`IsoRenderer` 於 `full` LOD 且非省電模式為 `emitsWarmGlow` 繪製柔和暖光，於 `overview` LOD 跳過 1×1 小造景，選取造景時顯示魅力半徑圈。
  - `EconomyMorale.ts` 新增 `computeAppealBonus()`（鄰近民宅半徑加總、每戶上限 `8`、全鎮平均上限 `+8`、`statue` 依 `raidsDefended` 獲得最高 `+3` 榮耀魅力），併入既有 `safety`（安居衛生）支柱；`stone_fountain` 提供上限 `+8` 之衛生潔淨輔助。
  - `BuildingHazards.ts`、`BuildingHotspots.ts`、`DefenseSystem.ts`、`InspectorPanel.ts` 完整豁免 `def.isDecor` 的失火、老化、異常熱點、山賊掠奪目標與手動修繕／升級按鈕，並於 `InspectorPanel` 與 `BuildCatalogModal` 呈現魅力與覆蓋民宅數。
- **4-bit Cardinal Wall Auto-Tiling (`MilitarySprites.ts` / `SpriteBank.ts` / `IsoRenderer.ts`)**:
  - `bakePalisade(mask)` 與 `bakeStoneWall(mask)` 依四向鄰格（`N=1, E=2, S=4, W=8`，相容 `palisade`/`stone_wall`/`gatehouse`）烘焙各 `16` 款連通貼圖並透過 `SpriteBank.getWall()` 繪製。
- **5 Known Micro-Fixes**:
  - `DefenseModal.ts:189` 戰報標題補齊 `失守 ${sum.raidsLost} 次`。
  - `SettingsModal.ts` 更新硬編碼歷史卡片（改為 `v3.2–v3.3` 與 `v3.0–v3.1`）。
  - `ManualModal.ts` 藍圖章節更新為已上線 `v3.4.0` 與 `v3.5–v3.7` 規劃。
  - `public/sw.js` 離線失敗僅於 `event.request.mode === 'navigate'` 回傳 `./index.html`，其餘回傳 `503 Offline`。
  - 同步校準 `tests/simulation.test.ts` 與 `tests/v3_defense_and_shifts.test.ts` 計數斷言至 `76` 建築 / `9` 分類，並新增 `tests/v34_decor_and_walls.test.ts`。

## v3.3.0 (零 `any` 型別安全、Phase 3B 模擬層全模組拆解與 Phase 4 PWA 分包＋動態載入)
- **Zero-`any` Type Safety & Error Escaping**:
  - 清除全專案（`src/` + `tests/`）剩餘 9 處 `any`：`SoundSynth.ts`（typed `webkitAudioContext`）、`FirebaseConfig.ts`（typed `ImportMeta`）、`LocalStore.ts`（`LegacySaveState`）、`CloudSync.ts` 與 `SaveModal.ts`（`catch (err: unknown)`）、`HudController.ts`（`unknown` ＋ `escapeHtml`）、`BuildingSystem.ts`（`keyof ResourceCost`）、`WorldMap.ts`（`readonly DepositType[]`）與 `TownieTasks.ts`/`TownieWorkHandlers.ts`（移除 `mineDeps as any`）。
- **`SimIndex` Full Forwarding (`TownieTasks.ts`)**:
  - 補齊 `tryDispatchHaulWithFallback` 全 5 處呼叫點、`releaseDepletedMineWorkers` 與 `freeCarrierCount` 對 `SimIndex` 的 O(1) 查詢使用。
- **Phase 3B — Simulation Domain Decomposition (Re-export Barrels)**:
  - `BuildingSystem.ts`（`1,903 → 6` 行 Barrel）拆分為 `src/simulation/building/{BuildingRecipesAndStorage,BuildingPlacement,BuildingUpgradeAndGrowth,BuildingHazards,BuildingHotspots}.ts`。
  - `TradeSystem.ts`（`1,434 → 147` 行門面）拆分為 `src/simulation/trade/{TradeCaravanCore,TradeExpeditions}.ts`。
  - `EconomySystem.ts`（`1,301 → 410` 行門面）拆分為 `src/simulation/economy/{EconomyWeatherAndTax,EconomyMorale,EconomyTreasury}.ts`。
- **Phase 4 — PWA Code Splitting & Lazy Loading (`vite.config.ts` / `HudController.ts`)**:
  - 在非 `SINGLEFILE` 建置中將 `firebase/firestore`、`firebase` Core 與 `src/render/sprites/` 拆分為獨立快取 chunks，並將 `ManualModal` 改為開啟時動態 `import()`（保留 `dist-single/index.html` 完整單檔離線版）。

## v3.2.0 (存檔礦脈無損修復、併發鎖與資安防線、敵襲戰果修正、SimIndex O(1) 索引與三大核心模組拆解)
- **Critical Save/Load Mineral Vein Fix, Slot Lock & Sanitization (`SaveManager.ts`)**:
  - 修復 `grass` 與 `forest` 地塊地下礦脈（`stone`/`iron`/`gold`/`clay`）經 `exportStateJson` / `saveToSlot` 壓縮往返後遺失的嚴重 Bug：`packStateForSave()` 一律輸出完整 4 元組 `[idx, amt, maxAmt, depositType]`，`encodeTileChar()` 對非森林礦脈維持舊碼相容。
  - 新增 `runWithSlotLock()` 同槽位非同步序列化佇列（涵蓋 `saveToSlot`、`pushLocalSlotToCloud`、`syncAllPendingSlots`、`deleteSlot`），防止多事件併發時舊快照覆寫雲端新進度；`pickPreferredContinueMeta()` 於 `1500ms` 時鐘偏移窗內加入 `day → population → updatedAt` tie-breaker。
  - 強化 `sanitizeLoadedState()`：移除重複資源補零迴圈、鉗制 `resources.gold` 與所有資源/緩衝/預約量非負有限數值、過濾未知 `b.type` 並清除懸空 `buildingId`，以型別守衛移除 `as any`。
- **XSS Hardening (`src/ui/escapeHtml.ts` / `HudController.ts` / `SaveModal.ts` / `AlmanacModal.ts` / `DefenseModal.ts` / `DialogManager.ts`)**:
  - 新增 `escapeHtml()` 與 `sanitizeImageUrl()`，跳脫 Google `displayName`、`email`、`townName`、戰報與大事記文字並阻擋非 `http(s)` 頭像連結。
- **Defense Raid Outcomes, Loot Recovery & Economy Alignment (`DefenseSystem.ts` / `types.ts` / `EconomySystem.ts`)**:
  - `RaiderUnit` 新增可選 `lootGoodsMap`，`DefenseState` 新增可選 `raidPlunderCount` / `raidEscapedWithLootCount`；有山賊攜贓逃離邊境計 `raidsLost += 1`，全數攔截擊退計 `raidsDefended += 1`；擊殺山賊改經 `addGoldCapped()` 回收 `60%` 失金並按 `lootGoodsMap` 回收 `60%` 被掠物資。
  - 修正 `spawnRaidWave()` 水岸避水為雙向＋內縮搜尋；巡邏半徑改採 `hashStringId(s.id)` 決定性計算；清除逗號副作用運算式與死變數 `terrainBonus`。
  - 對齊 `EconomySystem` 日用器物 `dailyPct` 分母與 `dailyMax`（`20`）。
- **TypeScript Strict Hygiene (`tsconfig.json` / `tsconfig.test.json` / `TradeModal.ts` / `main.ts`)**:
  - `tsconfig.json` 啟用 `noUnusedLocals: true` 與 `noUnusedParameters: true` 並清零全 repo 未使用符號；新增 `tsconfig.test.json` 與 `npm run typecheck:tests`；`TradeModal` 改用 `WeakMap`/`WeakSet` 取代 DOM expando 屬性；`main.ts` 補齊 `BuildingType` 型別。
- **Phase 2 & 3A: `SimIndex` O(1) Lookups & Facade Module Decomposition**:
  - 新增 `src/simulation/SimIndex.ts`，於 `tickTownies` 與 `tickDefense` 每 tick 建構一次並下傳至 `TownieCommon` / `TownieTasks` / `TownieLifeHandlers` / `TownieWorkHandlers` / `TownieShiftsAndDefense` / `LogisticsManager` / `BuildingSystem.getBuildingById`。
  - `SpriteBank.ts`（`2,963 → 303` 行）：移除重複圖元並補入 `drawPixelWindow`/`drawPixelChimney` 至 `SpritePrimitives.ts`，拆分為 `HousingSprites`、`GatherSprites`、`IndustrySprites`、`CivicSprites`、`EntitySprites`。
  - `TownieAI.ts`（`2,156 → 63` 行門面）：拆分為 `src/simulation/townie/{TownieCommon,TownieTasks,TownieLifeHandlers,TownieWorkHandlers,TownieLabels}.ts`。
  - `HudController.ts`（`1,971 → 1,225` 行）：抽離 `src/ui/DialogManager.ts` 與 `src/ui/InspectorPanel.ts`。
  - 新增 `tests/v32_fixes_and_refactor.test.ts`（全套共 `80` 項測試 / `31` 套件通過）。

## v3.1.0 (背景升級根治、軍事／工坊自取優先物流、縮放 LOD ＋ O(N log N) 等角排序、頂部列精簡與雲端即時同步)
- **Background Upgrade Deadlock Fix & Reservation Reconciliation (`LogisticsManager.ts` / `TownieAI.ts` / `TownieShiftsAndDefense.ts` / `BuildingSystem.ts`)**:
  - 新增 `reconcileLogisticsReservations()` 每 25 ticks 自動對帳場上實際 `haul` 任務並清除外洩的 `reservedIn` / `reservedOut`；`upgradeBuilding()` 立即執行自產吸收並喚醒閒置駐員，且在 `tryDispatchHaulWithFallback()` 遇遠端來源不可達時自動改向倉庫領貨。
  - 修正 `pickReliefCoverBuilding()` 在有待運建材工地且自由搬運工 `<= 1` 時不搶人代班；當全鎮 `freeCarriers === 0` 且無編制建築等待升級材料時，允許非關鍵崗位就近支援搬運；`tryCreateSupplyJob()` 改為優先向倉庫取整批貨而非遠處零星 1 件。
- **Staff-First & Military Quartermaster Hauling (`LogisticsManager.ts` / `TownieAI.ts`)**:
  - 新增 `findMilitarySupplyJob()` 與 `hasAvailableMilitaryQuartermaster()`：兵營教官優先專職替兵營與哨塔搬運軍糧、箭矢、刀劍與鎧甲（不跨區搬運民間物資），僅當無可用軍務人員或兵營停工／未建時才由自由搬運工候補。
  - 新增 `findOwnBuildingSupplyJob()`：一般生產／服務工坊缺乏配方原料時，由駐廠工人優先自取自家原料。
- **Zoom-Out LOD Rendering & $O(N \log N)$ Isometric Sort (`IsoSort.ts` / `IsoRenderer.ts`)**:
  - 重寫 `sortIsometricItems()`：導入螢幕橫軸 `u = minX - maxY .. maxX - minY` 掃描線裁剪 ＋ 二元最小堆取代 $O(N^2)$ 全兩兩比對與 `.splice()`，在 `4,000` 物件下壓至 `< 150ms`。
  - 新增 `IsoRenderer` 三段縮放 LOD（`full >= 0.52` / `medium >= 0.32` / `overview < 0.32`）：縮遠時逐步隱藏動物、地面微礦貼圖、小人貨物包、一般小人、炊煙與文字標籤（保留建築、城牆與軍隊戰鬥單位），並快取背景漸層、跳過昂貴 CPU `ctx.filter`。
- **Top-Bar UI Decluttering & Immediate Bidirectional Cloud Sync (`index.html` / `SettingsModal.ts` / `SaveModal.ts` / `SaveManager.ts` / `HudController.ts`)**:
  - 將頂部控制列 `#top-bar` 行動按鈕由 8 顆減半至 4 顆（`🛡️`/`🔔`/`🐎`/`⚙️`＋條件性 `🆕`），把 `⚖️ 稅率財政`、`🏆 王國年鑑`、`💾 存檔管理` 整合進 `⚙️` 設定捷徑面板。
  - 新增 `saveAndSyncNow()` 與 `pickPreferredContinueMeta()`：手動存檔、點擊「返回首頁」與分頁切入背景時即時推送並補齊待上傳雲端槽位；首頁 `▶ 繼續` 依雲端最新時間戳偵測 `cloudIsNewer` 並主動彈窗載入最新跨裝置進度，切回首頁分頁自動重刷雲端狀態。

## v3.0.0 (軍事城防與敵襲系統、2× 擴展地圖與分塊渲染、雙崗位輪班與替補、背景升級修復 & 程式碼模組化重構)
- **Military Fortifications, Training & Non-Lethal Threat Loop (`DefenseSystem.ts` / `DefenseModal.ts` / `military.ts` / `MilitarySprites.ts` / `EconomySystem.ts` / `TradeSystem.ts` / `AlmanacSystem.ts`)**:
  - 新增第 8 分類 `defense`（`⚔️ 城防`）與 5 座軍事建築（全目錄共 **70 建築 / 47 物資**）：`palisade`（`🪵 木柵牆` 120 HP）、`stone_wall`（`🧱 石城牆` 320 HP，支援兩點連線拖曳與就地覆蓋木柵升級）、`gatehouse`（`⛩️ 城門` 260 HP，友軍與商隊可通過但阻擋山賊）、`barracks`（`⚔️ 兵營` 3×3，40 格大儲倉，2 教官輪班訓練 `archer` / `swordsman` / `heavy_guard`）與 `watchtower`（`🗼 箭塔哨所` 2×2，24 格大儲倉，進駐完訓士兵遠程守禦並消耗軍糧、軍餉與箭矢）。
  - 實作動態邊境威脅演進（`6` 天新手保護期，威脅達 `85%` 提前 1 天發布進攻方位預警）、山賊尋路掠奪／破牆、彈道投射物（`projectile:spawn`）、治安民心加乘（最高 `+6`）、巡邏士兵減免自家商隊護衛費（最高 `-65%`）與非致命傷兵返回 `infirmary` 康復循環；新增 `🛡️ 軍防總覽` 彈窗與頂部 `🔔 警報鐘` 全鎮疏散（`WALK_TO_SHELTER` / `SHELTERING`），並支援開局與局內切換 `⚔️ 開啟敵襲 / 🕊️ 和平建城`。
  - 向後相容遷移（`SaveManager.ts`）：`v2.9.0` 及以前之舊存檔載入後預設為 `peaceMode: true`（無敵人）。
- **2× Map Scaling (64–160), Borderlands, Chunked TerrainCache & Zero-GC Pathfinder (`types.ts` / `WorldMap.ts` / `Pathfinder.ts` / `TerrainCache.ts` / `IsoRenderer.ts` / `Camera2D.ts`)**:
  - 地圖規模預設改為 `96×96`（可選 `64 / 96 / 128 / 160`），保留舊版 `32 / 48 / 80` 存檔向下相容；導入多倍頻 `fbm2D` 湖泊溪流生成與第 5 地形 `borderlands`（雙邊境河谷＋高礦脈），並限制野生動物上限至 `48`。
  - 重構 `TerrainCache.ts` 為 `16×16` 地塊分塊離屏快取（徹底避開 `160×160` 行動端 Canvas 尺寸上限並支援視口外不重建不繪製）、`IsoRenderer` 導入 `O(visible)` 視口網格裁剪、`Pathfinder.ts` 改以 epoch-stamped `PathScratch` 實作零 GC 尋路並新增 `planWallPath()`。
- **Staffing Audit, 2-Worker Shift Rotation, Relief Cover & Background Upgrade Fix (`LogisticsManager.ts` / `TownieAI.ts` / `TownieShiftsAndDefense.ts` / `BuildingSystem.ts` / `GameState.ts`)**:
  - 補齊 `church`、`herbary`、`market` 人力編制，全數有崗位建築預設設為 `workersNeeded: 2`（仍保留手動調降為 `1` 人）；開局規模調整為 `4` 棟民宅（12 人：8 勞工 + 4 家眷）與擴增初始補給。
  - 導入 `canTakeRoutineBreak()` 錯班輪休（2 人以上單位禁止同時日常休息／休假，並可於緊急情況由自由搬運工 `coverBuildingId` 暫代關鍵建築）；修復 `herbary` 待機虛耗藥草問題。
  - 根治背景升級卡頓：修正 `findBuildingToConstruct()` 讓 `0` 工人建築嚴格優先於已有工人的工地、升級中建築自身駐守工人優先協助領料與施工、並於 `BuildingSystem.tickEnvironmentRegrowth()` 在備料就緒後提供基礎背景工程推進。
- **Modular Refactor & Dual-Mode Tests (`src/data/*` / `src/render/sprites/*` / `tests/v3_defense_and_shifts.test.ts`)**:
  - 拆分巨型模組 `ResourceDef.ts` → `src/data/`、`SpriteBank.ts` 原語／軍事精繪 → `src/render/sprites/`、輪班防衛邏輯 → `src/simulation/townie/`，並擴充整合測試至 **64 項測試 / 29 個測試套件**全數通過。

## v2.9.0 (貿易介面精簡與買賣獨立分頁、自家商隊自動派遣、推車重貨運輸體系、全視窗捲動跳頂根治 & 電腦版寬螢幕自適應彈窗)
- **Compact Trade Modal, Collapsible Help Drawer, Sub-Tabs & Auto-Expedition (`types.ts` / `TradeSystem.ts` / `TradeModal.ts` / `HudController.ts` / `main.ts`)**:
  - 精簡 `#trade-merchant-banner` 為雙列緊湊排版並於右上加入「？」抽屜按鈕（`#btn-trade-help` / `#trade-help-drawer`），預設摺疊收納得天數/公式/待運明細以放大清單可視區。
  - 「🛒 外來商隊」拆分為 `💰 賣出給商隊` / `🛒 向商隊採購` 兩組獨立子分頁；「🧭 自家商隊」拆分為 `💰 派遣外銷` / `⛏️ 遠方採購` / `🤖 自動派遣` 三組子分頁。
  - 新增 `AutoExpeditionConfig`（`enabled`、`sellAbove`、`buyBelow`、`minReserveGold` 預設 `150`）與 `tryDispatchAutoExpeditions()`，每日結算自動打包順路外銷品與遠方補礦清單，嚴格守住保留金幣與倉庫空間上限。
- **Handcart Production & Heavy Logistics (`types.ts` / `ResourceDef.ts` / `SpriteBank.ts` / `LogisticsManager.ts` / `TownieAI.ts` / `EconomySystem.ts` / `ResourcesModal.ts`)**:
  - 新增建築 `wheelwright`（`🛞 製車坊`，`2×2`、雙配方 `cart_wood` 與 `cart_iron`）與物資 `carts`（`🛞 推車`，`basePrice: 22`）及重貨集合 `HEAVY_CART_RESOURCES`（涵蓋原木、板材、石材、陶土、木炭、礦石、鐵金錠、鐵器、工具、陶器、家具、生豬、酒飲、武器與推車）。
  - 倉庫擁有 `carts > 0` 時：重貨單趟搬運上限提升至 **3×**（輕貨搭編織籃同享 **3×**、單持推車為 **2×**），搬運負重時步行速度 **+12%**，自家商隊遠征單程載貨上限 **+50 格**（`hasCartBonus`），並依實際搬運趟次按日折舊 `cartWearAccum`（`0.11/人·日`）。
- **Zero Scroll-Jump Across All Modals & Desktop Responsive Layouts (`modalUtils.ts` / `style.css` / `TradeModal.ts` / `TaxModal.ts` / `WorkforceModal.ts` / `SettingsModal.ts` / `SaveModal.ts` / `BuildCatalogModal.ts` / `AlmanacModal.ts`)**:
  - 修復 `TradeModal` 許願按鈕 `[data-wish-res]` 與 `TaxModal` 自動鑄條水位滑桿 `#auto-recast-slider` 操作後重建 DOM 導致跳回最上方的問題，全面改用原位 DOM 更新；並將共用 `preserveModalScroll` / `preserveModalScrollAsync` 套用至所有調整按鈕、下拉選單與存檔管理操作。
  - 新增 `>= 768px` 與 `>= 1120px` 電腦版寬螢幕斷點：預設彈窗擴寬為 `min(640px, 90vw)`、`.modal-wide` 擴寬為 `min(780px, 92vw)`～`min(940px, 90vw)`、固定高度放大至 `min(740px, 86vh)`，且 `.trade-list`、`.res-grid-list`、`.morale-pillar-list`、`.wf-list` 與 `.setup-grid-2` 在桌面自動轉為 2–3 欄排版，同時維持 `390×844` 手機單欄零橫向溢出。

## v2.8.0 (固定分頁視窗高度與動畫、返回首頁資源釋放、修復製鞋鋪無法抵達與多商隊切換、自家遠征商隊、1×1/3×3 多尺寸民宅、倍增金庫／單次批量重鑄 & 公職薪俸)
- **Fixed Modal Height, Tab Transitions & Return-to-Home Lifecycle (`style.css` / `main.ts` / `GameLoop` / `IsoRenderer.ts` / `TerrainCache.ts` / `PointerManager.ts` / `HudController.ts`)**:
  - `.modal-fixed-height` 與 `.tab-pane-anim` 套用至 `SettingsModal`、`TradeModal`、`TaxModal`、`ManualModal`、`ResourcesModal` 與 `SaveModal`，固定分頁視窗高度防止上下置中跳動，並加入切換淡入滑動轉場。
  - 返回首頁（`showHome` / `onExitToHome`）立即停止 `GameLoop`、重置指標狀態（`resetPointers`）、清空 `#game-canvas` 並釋放 `TerrainCache` 離屏快取與粒子，同時延後 `loop.start()` 至實際進入遊戲（`onEnterGame`），徹底避免首頁畫布殘留凍結。
- **Pathfinding Recovery & Eliminated False Unreachable Locks (`Pathfinder.ts` / `WorldMap.ts` / `TownieAI.ts` / `BuildingSystem.ts`)**:
  - 修正 A* 啟發式乘數為可接受下界 `0.5`（對應石板路代價 `0.5`）、擴大搜尋預算為 `max(2500, size*size*2)`，並新增 `findNearestWalkableTile()` 讓起點位於不可走格的居民自動脫困。
  - 導入 `isBuildingIsolated()` 判定：僅在建築無存取格或樞紐無法連通時才標記 `unreachableCooldown`，避免單一卡點居民連累整個工坊（如 `cobbler` 製鞋鋪）；冷卻歸零時同步清除過期 `無法抵達` 狀態文字。
- **Multi-Merchant Switching Fix, Self-Dispatched Expeditions & Expanded Wishlist (`TradeSystem.ts` / `TradeModal.ts` / `HudController.ts`)**:
  - 以根層 `#modal-content` 事件委派處理 `[data-pick-merchant]` 並於 `refreshTradeModalLive` 同步維護 `data-merchant-key`，修復即時重繪覆蓋橫幅導致多商隊切換按鈕無效的問題。
  - 許願清單上限提升至 `min(12, 6 + builtCount * 2)`（最多 12 項），來訪商隊以 `2.5×`／`2.0×` 跨車隊優先供貨。
  - 新增「🧭 自家商隊」第 4 分頁（`dispatchExpedition` / `previewExpedition` / `tickTradeDaily`）：支援玩家主動外銷領地商品（`1.25×`）並從遠方礦區穩定買回石料、鐵礦、金礦與稀缺物資（往返 2 天），解決後期礦脈枯竭導致產線停擺的問題。
- **Diverse Housing Sizes (`types.ts` / `ResourceDef.ts` / `SpriteBank.ts` / `EconomySystem.ts` / `AlmanacSystem.ts` / `BuildCatalogModal.ts`)**:
  - 新增 `cottage`（`🏡 巷弄小屋`，`1×1`、容納 2 人）與 `manor_house`（`🏰 莊園宅邸`，`3×3`、容納 8 人、`+2` 民心 / 上限 4），並以 `isHousingBuildingType()` 整合所有住宅稅收、取暖、升級人口成長與春募檢定。
- **Doubling Gold Vaults, Batch/One-Shot Recasting & Admin Salaries (`ResourceDef.ts` / `BuildingSystem.ts` / `EconomySystem.ts` / `TaxModal.ts` / `SaveManager.ts`)**:
  - `getGoldCapacity()` 調整為初始 `1,000` ＋ `town_hall`（`2,000 / 4,000 / 8,000`）＋ `treasury_vault`（`6,000 / 12,000 / 24,000`）隨升級倍增；新增單批重鑄數量可調（1–20 根）、自動重鑄水位滑桿與一鍵 `recastExcessGoldOneShot()` 超額回收。
  - `town_hall`（2 人 × `4💰`）、`exchequer`（2 人 × `5💰`）、`trading_post`（1 人 × `3💰`）、`fire_tower`（2 人 × `2💰`）與 `infirmary`（1 人 × `4💰`）導入駐守支薪制（每升 1 級 `+1💰`/日），欠薪時暫停市政廳 `+25%` 徵稅與度支財政署效能並扣 `6` 民心；舊存檔於載入時自動為市政廳補設預設編制。

## v2.7.0 (葡萄園砍樹 Bug 修復、六大維度民心與住宅期望、衛生堆肥×澡堂×肥皂與農業地力天候蟲害、0-180% 連續稅率、編織籃／四大專倉／金庫通膨重鑄與視窗轉場動畫)
- **Vineyard / Apiary / Dairy Bugfix (`ResourceDef.ts` / `TownieAI.ts`)**:
  - 移除 `vineyard`、`apiary`、`dairy_farm` 上誤植的 `isGatherer: true` 標記，並在 `TownieAI.ts` 嚴格限定僅 `wb.type === 'woodcutter'` 可執行 `WALK_TO_CHOP` 伐木採集，徹底解決葡萄園與養蜂／乳牛場工人誤去砍樹的問題。
- **Non-Destructive In-Place SaveModal Spinner & Smooth UI Transitions (`SaveModal.ts` / `HudController.ts` / `style.css`)**:
  - `[data-save-slot]`、`[data-upload-slot]` 與 `#btn-cloud-sync-all` 執行時顯示原位 CSS `.btn-spinner` 轉圈並於完成後僅更新對應 `data-slot-row` 狀態列及顯示 `✓` 成功提示，不再重整整個視窗或重設捲動位置。
  - `#modal-backdrop`、`#dialog-backdrop` 與 `#inspector-panel` 新增 `.is-open`／`.is-closing`／`.insp-entering` 柔和轉場動畫（省電模式自動跳過）。
- **Six-Pillar Morale, Anti-Spam Caps, Housing Expectations & Tax Slider (`EconomySystem.ts` / `TaxModal.ts` / `HudController.ts`)**:
  - `computeDetailedMorale()` 將民心細分為 **🍽️ 飲食飲品、🏠 安居衛生、🧺 日用器物、💎 奢華雅賞、⛪ 信仰庇佑、🎭 市井娛樂** 六大維度；公共建築套用 `sumDiminishingBuildingBonus()` 邊際遞減與 `happinessCap` 上限（如 `fire_tower` 封頂 `+3`）；民宅平均等級提高會施加住宅期待調整值 `(avgHouseLevel - 1) × 8`。
  - 頂部 `#btn-happy-pill` 與 `btn-tax` 皆可開啟雙分頁 `TaxModal`（📊 民心民生明細 / ⚖️ 稅率與財政）；稅率改為 `0%–180%`（步進 5%）連續滑桿，開放 `0% 免稅`（`+24` 民心）並即時預覽預估日稅收與民心影響。
- **Sanitation, Compost Yard, Bathhouse, Soap & Farm Soil / Weather / Pests (`ResourceDef.ts` / `BuildingSystem.ts` / `LogisticsManager.ts` / `EconomySystem.ts` / `TownieAI.ts`)**:
  - 新增 `compost_yard`（`♻️ 堆肥場`，收集排泄物並生產 `fertilizer`）、`soap_works`（`🧼 製皂坊`，生產 `soap`）與 `bathhouse`（`🛁 公共澡堂`，提供 26 人次服務容量與香皂浴潔淨/降病率加乘）。
  - `farm`、`vineyard`、`herb_garden` 引入 `soilFertility`（施肥補充 +28）、每日天候 `weather`（`clear`/`rain`/`drought`，6 格內水井可抗旱）與 `pestDaysLeft` 病蟲害（養蜂場減半發生機率，檢視面板支援 `🌿 藥草驅蟲 (-1🌿)`）。
- **Containers, 4 Storage Pools, Vault Gold Cap & Exchequer Inflation Control (`ResourceDef.ts` / `BuildingSystem.ts` / `LogisticsManager.ts` / `EconomySystem.ts` / `TradeSystem.ts` / `ResourcesModal.ts`)**:
  - 新增 `basket_shop` 生產 `baskets`（`BASKET_CARRYABLE_RESOURCES` 白名單輕便物資單趟搬運量翻倍，排除金屬錠與桶裝酒水等重液物）。
  - 新增 `granary`（`grain` 專倉，生鮮損耗 `0.45×`）、`cellar`（`cellar` 專倉，酒飲起司損耗 `0.35×`）、`treasury_vault`（`metal` 礦冶專倉＋`+2500/5000/8000` 金幣庫容）與 `exchequer`（`度支財政署`）。
  - 全鎮金幣上限改為初始 `1,000` + `town_hall` `2,000`（Lv.2 `3,250`/Lv.3 `4,500`）+ `treasury_vault`（`addGoldCapped`）；金幣過多觸發 `inflationPct` 通貨膨脹，指派官員駐守度支財政署＋皇家金庫可將物價衝擊減半，並支援手動/自動 `80💰 → 1 金條` 重鑄抑制通膨（`-6%`）。

## v2.6.1 (修復檢視面板 DOM 重建導致拆除／操作按鈕難以點擊問題)
- **Non-Destructive Inspector Refresh (`HudController.ts`)**:
  - 新增 `applyInspectorHtml()` 與 `#inspector-panel` `pointerdown`/`pointerup` 鎖定機制，僅在 HTML 內容實際變動且非按壓狀態時才更新 DOM，並保留 `panel.scrollTop`。
  - 徹底解決遊戲運行期間（`1×–3×`）因 `hud:update` 高頻重建 `#inspector-panel` DOM，導致金礦場、鐵礦場、採石場、採陶場等較長檢視面板底部的 `🔨 拆除` 與操作按鈕於觸控點擊期間失效或捲動跳頂的問題。

## v2.6.0 (首頁 Google 雲端存檔與全域設定、葡萄／養蜂／乳業生產鏈、貿易許願清單與多驛站協同、地下不擋路礦脈與服務容量)
- **Home Cloud Sync, Global Settings & Save Management Separation (`index.html` / `SaveManager.ts` / `CloudSync.ts` / `SaveModal.ts` / `SettingsModal.ts` / `HudController.ts`)**:
  - 首頁新增 `#home-cloud-bar` 支援 Google 登入與自動上傳本機存檔（`syncAllPendingSlots`），並為舊版無名存檔自動以固定雜湊分配中世紀城鎮名稱（`pickFallbackTownName`）。
  - 首頁新增「⚙️ 全域設定」入口（可直達「💾 存檔管理」）；遊戲中開啟存檔視窗隱藏刪除／清空按鈕（`allowDelete: isOnHome()`），統一於首頁設定中的存檔管理進行刪除，且所有存檔列顯示地圖大小（如 `48×48`）與難度標籤。
- **Grape / Apiary / Dairy Production Chains (`types.ts` / `ResourceDef.ts` / `SpriteBank.ts` / `EconomySystem.ts` / `TownieAI.ts`)**:
  - 新增 8 種物資（`grapes`, `grape_juice`, `wine`, `honey`, `beeswax`, `candles`, `milk`, `cheese`）與 6 種建築（`vineyard`, `winery`, `apiary`, `chandler`, `dairy_farm`, `cheese_dairy`），總計達 **54 建築 / 43 物資**。
  - 酒館（`tavern`）新增 `tavern_wine`、`tavern_wine_cheese`、`tavern_juice` 配方；蠟燭可額外提供教堂與大教堂民心加成。
- **Trade Wishlist & Multi-Trading-Post Synergy (`TradeSystem.ts` / `TradeModal.ts`)**:
  - 新增 `requestedResources` 許願清單（最多 4 項），商隊生成時保證優先攜帶並提供 `+50%` 庫存；基礎驛站待運容量提升為 `80 / 160 / 280`。
  - 多座 `trading_post` 協同運作：疊加總待運容量、增加同時駐留商人上限（最多 `4` 位）並縮短商隊來訪間隔（`getCaravanWaitDays`）。
- **Underground Non-Blocking Mineral Veins (`WorldMap.ts` / `Pathfinder.ts` / `BuildingSystem.ts` / `IsoRenderer.ts` / `SaveManager.ts`)**:
  - 礦脈改為地下資源（不再設為 `terrain = 'stone' | 'clay'` 或阻擋道路與建築放置），隨機散佈於全圖並具備儲量分級（`0.65×` 貧瘠、`1.0×` 普通、`2.2×` 富礦、`4.0×` 特大富礦）。
  - 採礦建築可直接建於礦脈上方或半徑 3 格內採掘，點擊地塊／森林即可查看地下礦種與儲量；`SaveManager` 透過 `dSparse` 編碼同時保存森林地塊下的礦脈。
- **Civic Service Capacity Mechanism (`ResourceDef.ts` / `EconomySystem.ts` / `TaxModal.ts`)**:
  - `tavern` (18)、`church` (24)、`festival_pillar` (20)、`grand_plaza` (40)、`arena` (45)、`cathedral` (70) 依建築等級提供 `1 + (level-1)×0.6` 倍服務容量；`computeCivicHappinessBonus` 依服務覆蓋率縮放民心加成，當覆蓋率 `< 50%` 時施加最高 `-12` 的擁擠扣分，並於 `TaxModal.ts` 顯示服務容量明細。

## v2.5.0 (遇水域自動造橋、城鎮命名與存讀檔辨識、頂端總糧食顯示與取糧預扣)
- **Auto-Bridging Over Water (`WorldMap.ts` / `Pathfinder.ts` / `BuildingSystem.ts` / `TerrainCache.ts` / `IsoRenderer.ts` / `main.ts`)**:
  - 鋪設 `road`（土路）與 `cobble_road`（石板路）跨越 `water` 地塊時自動規劃並建置對應 **木橋**（`3 金幣 + 2 原木/格`）與 **石橋**（`5 金幣 + 3 石材/格`），預覽橫幅即時顯示含橋樑數量與總耗材，並支援以石板路升級木橋為石橋。
  - `WorldMap.ts` 新增 `isTileBridge()` 並於 `isTileWalkable()` 放行已建橋水域；`TerrainCache.ts` 新增 `drawPixelBridgeTile()` 繪製等角木樁／石拱橋墩與橋面甲板；`demolishAt()` 拆除橋樑後還原為不可通行水域；`SaveManager.ts` 以既有 `PackedTilesV3`（`t='w'` + `r='1'|'2'`）完整向下相容。
- **Custom & Random Town Naming (`types.ts` / `GameState.ts` / `SaveManager.ts` / `SaveModal.ts` / `AlmanacModal.ts` / `HudController.ts`)**:
  - 首頁開新局新增 `#setup-town-name` 城鎮名稱輸入欄與 `🎲` 隨機中世紀名稱按鈕（`generateRandomTownName`），並寫入 `GameState.townName` 與王國年鑑首條事件。
  - `SaveSlotMeta` 記錄 `townName`，於首頁「繼續上次城鎮」按鈕、存檔管理欄位與年鑑標題明確顯示，且自動為舊版無名存檔補上 `'橡木谷鎮'`。
- **Top Bar Total Food Consistency & Pre-Deduction (`index.html` / `EconomySystem.ts` / `HudController.ts` / `TownieAI.ts`)**:
  - 頂端列糧食圖示由 `🥖` 改為 `🌾`（總糧食）並改為可點擊按鈕（`#btn-food-pill`），點擊直接開啟物資總覽「食物」分類；抽離共用 `getTotalFoodCount(state)` 確保 HUD 與經濟結算口徑一致。
  - 居民進入 `WALK_TO_EAT` 即預扣 `1` 份食物（`TownieJob.preDeducted = true`），`EATING` 完成不重複扣減，中途取消工作（`cancelTownieJob`）則退還食物。

## v2.4.0 (貿易簡化與升級制度、糧食燃料優先、煙燻魚乾、礦場自動釋人與民宅暖爐儲備)
- **Simplified Trade Flow & Auto-Pause (`HudController.ts` / `TradeSystem.ts` / `TradeModal.ts`)**:
  - 開啟貿易彈窗自動暫停時間（`preTradeSpeed`），關閉後自動恢復原本倍速。
  - 取消 `📦 驛站備貨` 手動提前備貨分頁；買入立即入庫，賣出於確認成交後排程 `pendingDeliveries`，關窗後由搬運工與驛站駐員自動運送並即時撥款。
  - 同一商隊可多次交易；僅於「商隊販售品全被買光」或「停留期滿」且待運單送達後啟程，並設有 `1` 天寬限期逾時強制解鎖與拆站保護防卡死。
- **Trading Post Upgrade Progression & Per-Item Auto-Trade Toggle (`TradeSystem.ts` / `TradeModal.ts` / `style.css`)**:
  - `Lv.1 / Lv.2 / Lv.3` 依序提供 `50 / 110 / 200` 格待運容量與 `1 / 2 / 3` 位同時進駐行商，且需 **`Lv.2+` 方解鎖 `⚙️ 自動貿易`**（`25 / 50` 每日額度）。
  - 自動貿易新增單項 `[🟢 啟用 / ⏸️ 停用]` 開關（`AutoTradeRule.enabled`），停用時保留上下限設定；貨物卡片瘦身為 2 行並採用 `36×34px` 圓角方形大按鈕。
- **Food Fuel Priority, Larger Workshop Storage & `smoked_fish` (`ResourceDef.ts` / `LogisticsManager.ts` / `EconomySystem.ts` / `TownieAI.ts`)**:
  - 新增第 35 種物資 **🐠 煙燻魚乾 (`smoked_fish`)**（不過期、基礎價值 `8💰`）；`燻肉坊 (smokehouse)` 改為雙配方，支援燻製 `燻醃肉` 與 `煙燻魚乾`。
  - `麵包坊 / 燻肉坊 / 釀酒廠` 優先取得倉庫原木（原木 `<= 12` 時保留給糧食建築），並全面加大糧食與主要工坊 `inputMax / outputMax`。
- **Auto-Release Depleted Mine Workers & Household Heating Storage (`TownieAI.ts` / `EconomySystem.ts` / `HudController.ts`)**:
  - 礦脈採盡時（`quarry / clay_pit / iron_mine / gold_mine`）自動將 `targetWorkers` 歸零並釋出工人。
  - 民宅（`townhouse`）新增實體暖爐燃料槽（`4 + (Lv-1)*2` 格），由居家照料家眷自行至倉庫搬運木炭／原木（不佔用全域搬運工），並於民宅檢視窗顯示存量。

## v2.3.0 (馬車驛站貿易重構：零跳動購物車試算、實體備貨上架、定期五大行商與有限配額)
- **Zero-Scroll-Jump Trade UI (`TradeModal.ts` / `HudController.ts` / `style.css`)**:
  - 徹底解決點擊加減／自動貿易按鈕時 `innerHTML` 重繪導致清單捲回頂部的問題：將購物車加減、`📦 +5 補貨`、備貨目標調整、自動貿易上下限與背景定時刷新全數改為 **就地 DOM 修補 (`patchFooterInPlace` / `refreshTradeModalLive`)**，保持 `.modal-scroll-body.scrollTop` 零位移。
- **Multi-Item Trade Cart, Preview Footer & Confirm Button (`TradeSystem.ts` / `TradeModal.ts`)**:
  - 新增 `TradeCart`（`{ sell, buy }`）、`previewTradeCart()` 與 `executeTradeCart()`，每項支援 `-10 / -1 / +1 / +10 / 全` 步進選量並於底部黏貼結算列 `.trade-cart-footer` 即時預覽 `售出進帳`、`採購支出`、`淨收支`、`成交後金幣`、`倉庫變化` 與阻擋原因，按下 `✅ 確認成交` 方原子交割。
- **Physical Trading Post Staging (`LogisticsManager.ts` / `TownieAI.ts` / `BuildingSystem.ts`)**:
  - 賣出嚴格消耗「驛站實體現貨（`trading_post.inputBuffer`）」而非憑空扣除鎮庫倉庫；玩家可於 `📦 驛站備貨` 分頁或使用商隊列快捷按鈕 `[📦 +5 補貨]` 設定上架目標，由空閒搬運工與驛站駐員實際從倉庫／工坊搬貨上架（目標下調時亦會將超額貨物退回倉庫）；買入則直接入庫。
- **Periodic Caravan Visits, 5 Archetypes & Finite Quotas (`TradeSystem.ts` / `GameState.ts` / `SaveManager.ts`)**:
  - 商隊改為非每日造訪（進駐停留 `2` 天，離開後空窗 `1–2` 天），並由 5 位專屬行商輪替（北境矮人礦商 `miner`、河谷農酒大盤商 `agri`、王都織品家具商 `artisan`、自由領軍需補給官 `quartermaster`、遠行異域雜貨商 `peddler`），各自提供限量 `selling[].stock` 與收購配額 `buying[].quotaRemaining`。
  - 自動貿易（`auto`）僅於有商隊駐留且驛站有人值守時結算，出售受「驛站現貨 + 商人買取額度」約束，採購受「商人可售庫存 + 倉庫剩餘格數」約束。

## v2.2.0 (建造目錄與百科手冊重構、動態多工位排程、三層醫療保障、有限自然資源與四季柔和轉場)
- **Build Menu Refactoring (`BuildCatalogModal.ts` / `ResourceDef.ts` / `HudController.ts`)**:
  - 擴編為 **7 大 UI 分類（`BUILD_UI_CATEGORIES`）**：`road_infra`、`living`、`gather`、`mining`、`food_drink`、`craft_war`、`commerce_fest`，納入全部 48 種建築。
  - 新增大型寬版 **`BuildCatalogModal`**：支援關鍵字搜尋、`💰 僅可負擔` 篩選與每張建築卡右上角 `？` 詳細說明展開（用途、屬性/免稅、原料消耗、產出配方與選址限制）。
  - 底部 HUD 改用 **方案 A 精簡快捷列**（`🏗️ 建造目錄` + `🛤️ 鋪路` + `🏠 民宅` + `最近使用` + `🔨 拆除`），並於 `#mode-banner` 完整保留 `📌 連建` 與微調按鈕手感。
- **Dynamic Multi-Slot Production Assignment (`BuildingSystem.ts` / `LogisticsManager.ts` / `TownieAI.ts` / `WorkforceModal.ts`)**:
  - 新增 `BuildingInstance.slotRecipes?: string[]` 與 `getRecipeForSlot()`、`setBuildingSlotRecipe()`、`getBuildingRequiredInputs()`。多工人多配方工坊可於 **建築檢視窗** 或 **人力配置彈窗** 分別指定各工位生產項目，並由 `assignedWorkerIds` 動態領班、物流自動併集補料與收貨。
- **3-Layer Healthcare & Herb Anti-Deadlock (`LogisticsManager.ts` / `TownieAI.ts` / `EconomySystem.ts`)**:
  - `LogisticsManager` Priority 1 強制 `infirmary` 優先獲得 `herbs` 運輸（醫館存藥 `< 4` 或有病患且全域 `< 8` 時暫停向花柱／草藥鋪供藥）。
  - 無運作中醫館或缺藥時，生病居民可赴有貨的 `herbary` 購草（`+3g`、`herbShieldDays = 2` 且有 **45% 機率當場治癒**）。
  - 導入漸進自然康復：`RESTING` 完整休養結束有 `15%`（有家眷在旁 `25%`）康復；每日換日依據養護有 `20% / 32% / 55%` 機率康復，且 **`sickDays >= 4` 100% 保證自然康復**。
- **Finite Natural Resources & Resource Tile Inspector (`WorldMap.ts` / `SaveManager.ts` / `TownieAI.ts` / `IsoRenderer.ts`)**:
  - 岩石（`95–125`）、陶土（`80–110`）、鐵礦（`70–94`）、金礦（`48–69`）具有限 `depositAmount / depositMax`，採完轉回草地並觸發 `terrain:dirty` 與熱點警告；`SaveManager` PackedTiles v3 稀疏保存 `d` 礦脈儲量陣列。
  - 點擊地圖任意 **森林** 或 **礦脈地塊** 可直接開啟自然資源檢視器（樹木健康與估計可採原木、單格剩餘礦藏與相連礦脈群總量）；建築預覽同步高亮對應礦脈與岸邊地塊。
- **Interactive Encyclopedia Manual & Smooth Seasonal Cross-Fade (`ManualModal.ts` / `TerrainCache.ts` / `IsoRenderer.ts` / `SettingsModal.ts`)**:
  - 新增 6 章節動態領主百科手冊 **`ManualModal`**（新手入門、48 建築百科、34 物資百科、人力醫療、季節財政與未來藍圖 — 明確註記 **軍事防衛 `v2.3+`** 先於裝飾建築）。
  - `TerrainCache` 實作雙畫布 2.8 秒 `smoothstep` 四季柔和轉場，搭配 `IsoRenderer` 預告／當季氣候粒子、`#season-banner` 羊皮紙橫幅與設定開關。

## v2.1.0 (4 座 3×3 季節輪替節慶地標、全物資消耗閉環、升級自給優先與真實平衡大調校)
- **Four 3×3 Grand Civic Landmarks & Seasonal Rotation (`ResourceDef.ts` / `BuildingSystem.ts` / `TownieAI.ts` / `SpriteBank.ts`)**:
  - 擴充至 **48 種建築**：新增 4 座 **`3×3`** 建築（含 `SpriteBank` `construction_3x3` 與 `212×184/196px` 防裁切離屏精靈圖）：**🎋 節慶柱 (`festival_pillar`)**、**🏟️ 大廣場 (`grand_plaza`)**、**⚔️ 競技場 (`arena`)**、**🕍 大教堂 (`cathedral`，獨立高投資長期地標：`buildTimeSec: 28`、`45 石 + 30 木板 + 14 陶土 + 8 陶器 + 4 金塊 + 8 工具 + 6 鐵製品 + 450 金幣`)**。
  - 新增 `syncSeasonalFestivalRotation()` 依春（節慶柱花神舞會 `1.4×`）／夏（競技場比武 `1.35×`）／秋（大廣場豐收饗宴 `1.25×`）／冬（大教堂抗寒祝聖＋歲末華服盛典）自動切換主題與可用配方。
- **Terminal Sinks & Tavern Meat Pairings**:
  - 完整補齊 7 項終端／低消耗物資閉環：競技場消耗 `sword`、`armor`、`arrows`；大廣場／大教堂／節慶柱消耗 `jewelry`、`clothes`、`pottery`、`clay`、`fabric`、`herbs`、`bread`、`sausage`、`ale`。
  - **🍺 酒館 (`tavern`)** 擴充為多配方營業：支援 `ale + sausage`（+18 金）與 `ale + cured_meat`（+15 金），缺下酒菜時自動降級純供 `ale`/`wheat`（+6 金）。
  - 修正 `<4` 棟民宅時 `furniture` 每日零損耗漏洞（`Math.ceil(houses / 4)`）、新增冬季成衣常態磨耗與繁榮期金飾偶發消耗。
- **Upgrade Self-Supply & Gameplay Balance (`LogisticsManager.ts` / `GameState.ts` / `EconomySystem.ts`)**:
  - `LogisticsManager` Priority 0.5 於 `dst.isUpgrading` 時優先原地吸收自身 `outputBuffer` 轉入 `constructionDelivered`，Priority 2 禁止搬走自產升級建材，徹底解決升級廠房素材被抽空繞路問題。
  - 建築老化速度 `baseWear` 調慢 ~3×（`0.025 / 0.04 / 0.055` per sec）；大幅提升 `easy / normal / hard` 開局物資與初期木炭；`woodcutter` 提升至每次 `2 log`，`hunter_lodge` 提升至 `4 raw_meat + 1 hide`（無箭陷阱 `2 raw_meat + 1 hide`）；居民 `hungerRate` 調緩為 `1.9 / 1.6 / 1.35`（~0.75 餐／日）並平滑民心扣減上限。
  - **稅收邊界**：明確維護僅對 `townhouse`（居家）與 `market` / `tavern` / `grand_plaza` / `arena`（特定商業娛樂場所）計稅，所有生產與採集建築完全免稅。
- **Future Roadmap Note**: 預留「裝飾建築系統（`decor`）」至 `v2.2+`。

## v2.0.0 (四礦分類熔煉與軍工家具鏈、農畜醫衛與家居分工、商隊驛站貿易與雙排不跳動介面)
- **Mineral Deposits, Smelting Intermediates & Multi-Recipe Industrial/Military/Furniture Chain**:
  - `WorldMap.ts` 擴充石材（`stone`）、陶土（`clay`，河岸優先）、鐵（`iron`）、金（`gold`）四類獨立礦脈生成與地圖切換保底，並強化鄰近判定 `isNearDeposit`。
  - 新增 `14` 種建築（共 `44` 種）與 `14` 種物資（共 `34` 種）：採礦與熔煉鏈新增 **黏土坑 (`clay_pit`)**、**金礦坑 (`gold_mine`)**、**熔煉爐 (`smelter`)**（產出 `iron_ingot` 鐵錠與 `gold_bar` 金塊中間物），且鐵礦/金礦場皆可於檢查器切換兼採石材。
  - 擴充中後段工藝與軍備：**陶器窯 (`pottery_kiln`)** 燒製 `pottery`（倉庫有陶器時生鮮每日腐敗減半）；**鍛造坊 (`blacksmith`)** 改用 `iron_ingot + charcoal` 並可切換工具 `tools` 或鐵製五金 `iron_goods`；新增 **家具坊 (`furniture_shop`)**（`plank + iron_goods → furniture`，提升休息恢復 `+25%` 與民心 `+5`）、**金工坊 (`goldsmith`)**（`jewelry` 金飾 `+4` 民心 或 鑄幣 `+30g`）、**製箭坊 (`fletcher`)**（鐵礦或木材+石材製箭）、**軍械坊 (`armory`)**（`sword`、`armor` 軍備預備鏈）。
  - 燃燒建築新增燃料消耗：麵包坊、燻肉坊、陶器窯、釀酒廠需消耗 `log`；熔煉爐、鍛造坊、軍械坊、金工坊需消耗 `charcoal`。
  - `hunter_lodge` 優先消耗箭矢 `arrows` 射獵 `2 raw_meat + 1 hide`；無箭時自動啟用防死鎖陷阱模式（`1.6×` 工時產 `1 raw_meat`）。
- **Real Economic Balance & Artisan Costs (`EconomySystem.ts` / `TownieAI.ts` / `BuildingSystem.ts`)**:
  - 移除「1 支工具即全鎮永久 +15%」機制，改依活躍工坊覆蓋率分級加速（`0 → 1.0×`、半覆蓋 `→ 1.07×`、滿覆蓋 `→ 1.15×`），並隨每日運作場數累積損耗工具（`activeSites × 0.18/日`）。
  - **修繕工坊 (`repair_workshop`)** 工匠巡檢修繕改為實際扣除城鎮物資與金幣（一般保養 `1 木板+2 金幣`、大修/火損 `2 木板+1 石材+5 金幣`），原料或資金不足時顯示缺料停修提示。
  - 水井（`well`）累積民心上限下修至 `+8`；每日腐敗安全庫存改採人口動態門檻 `Math.max(12, Math.ceil(pop * 0.6))`；`getNearestFoodHub` 納入社政廳（`town_hall`）作為就近取糧樞紐。
- **Livestock, Herbs, Health, Household Split & Fatigue Tiers**:
  - 新增 **藥草園 (`herb_garden`)**、**養豬場 (`pig_farm`)**（`wheat + water → pig`）、**肉舖 (`butcher`)**（可切換殺豬 `3 raw_meat + 1 hide` 或加工 `sausage` 香腸），以及 **藥劑醫館 (`infirmary`)** 由駐守醫師消耗藥草治療生病居民（`WALK_TO_HEAL` / `HEALING`）。保留 **草藥鋪 (`herbary`)** 供民眾自主購草（+3 金幣、獲 `herbShieldDays` 養生抗病盾）。
  - 實作 **居家分工（`roleType: 'homemaker'`）**：每戶每第 3 名成員為留家照料家眷（不列入工人/搬運池，居家休息回復 `+20%`），並於頂部人口膠囊旁顯示即時 `#res-carriers`（`📦N` 自由搬運工數）。
  - 依工作類型區分體力消耗級距（`heavy: 3.0/s`、`medium: 2.0/s`、`light: 1.2/s`），新增 **工寮 (`labor_camp`)** 供遠距礦林區勞工就近快速回血，並新增 `leisureNeed` 與休假消遣狀態機（`WALK_TO_LEISURE` / `LEISURING`）。
- **Trading Post, Almanac, Hotspot Patrol & Mobile UX**:
  - 新增 `2×2` 全地形通用 **馬車驛站 (`trading_post`)** 與獨立模組 `TradeSystem.ts`（每 2 天更新季節商隊特惠、手動買賣與自動貿易上下限規則）。
  - 新增 `AlmanacSystem.ts` 城鎮年鑑（爵位稱號、6 項王國里程碑與季節動態事件）與 `scanBuildingHotspots()` 建築熱點快跳膠囊 `#btn-hotspots`。
  - 拆解模態視窗為 `src/ui/modals/` 8 個獨立模組並全面升級為固定 `.modal-header` + `.modal-scroll-body` 結構；`ResourcesModal.ts` 改用 **雙排不跳動卡片 + `[🤖 自動 / ✋ 手動]` 記憶按鈕 + `±100` 步進 + 原位文字更新**，徹底消除捲動或點擊時按鈕跳動；建造列擴為 6 分類與連續建造切換 `#btn-continuous-build`；`SaveManager.ts` 升級 v3 `packedTiles` RLE 壓縮存檔並向下相容 v1/v2 舊檔。

## v1.9.0 (藍圖備料工地、升級工時、建築老化與修繕工坊、人力休息與行動端介面精修)
- **Blueprint & Site Logistics (`BuildingSystem.ts` / `LogisticsManager.ts`)**: `placeBuilding` 改為僅預扣金幣並生成藍圖（`constructionCost` + `constructionDelivered`），`LogisticsManager` Priority 0.5 由搬運工搬齊現場建材後才開放 `BUILDING` 施工；未開工藍圖於 `demolishAt` 取消可 **100% 全額退還金幣與已搬運建材**。
- **Timed Upgrades**: `upgradeBuilding` 改為非同步施工模式（`isUpgrading` / `upgradeProgress`），高階升級成本（`getUpgradeCost`）導入額外石材與 Lv.3 工具需求，工時依等級延長（`getUpgradeDurationSec`）並支援 `cancelBuildingUpgrade` 全額退料。
- **Structural Aging & Repair Workshop**: `tickFires` 加入建物隨日數漸進老化（`condition` `100 → 0`），`getAgeStageInfo` 依健康度降低民宅/市集/酒館稅收（最低 `0.5×`）、扣除民心（最高 `-5`）並拉高起火風險（最高 `3.0×`）；新增 30 號建築 **`repair_workshop`（🧰 修繕工坊）**（含 `SpriteBank.bakeRepairWorkshop` 離屏貼圖）自動巡檢翻新老舊與受損建築，且所有建築皆支援 `repairDamagedBuilding` 手動即時修復。
- **Workforce Roster & Staggered Rest (`TownieAI.ts` / `HudController.ts`)**: `TownieInstance` 新增錯峰體力值 `energy`，體力低下時執行 `WALK_TO_REST` / `RESTING` 返家休養回滿後復工；頂部人口膠囊 `#btn-workforce` 開啟全鎮人力總覽視窗，檢視自由搬運工與各廠房編制並就地調整人數。
- **Storage Expansion (`ResourceDef.ts` / `BuildingSystem.ts`)**: `warehouse` 基礎容量由 `180` 調高至 **`320`**（升級 `+160`），`town_hall` 新增 **`140`**（升級 `+80`）儲倉容量並整合進 `getNearestWarehouse` 全球搬運節點。
- **Isometric Minimap, Road Aiming Handle & Inventory Stepper UI**:
  - `MiniMap.ts` 改用 45° 等角螢幕對齊投影與無變形直角白框 `strokeRect`；`index.html` / `style.css` 新增 `#right-hud-dock` 徹底解決 390×844 手機版小地圖與縮放鈕重疊問題。
  - `PointerManager.ts` 與 `IsoRenderer.ts` 於鋪路模式加入等角十字對齊線與下方偏移 `23px` 的「`✥ 瞄準`」手把，徹底消除手指遮擋；`TerrainCache.ts` 重繪升級泥土路與切角石板路。
  - `HudController.ts` 物資面板將說明文字收納至 `？` 彈窗，獨立停產上限與單一「`🗑️ 丟棄`」開窗皆改用 `-10 / -1 / +1 / +10` 步進按鈕。
- **Docs Consolidation**: 將原分散於 `DEV_SPEC.md` 與 `ROADMAP.md` 之內容整併為單一完整開發技術手冊 [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md)。

## v1.8.0 (底層效能優化、四季流轉、消防望樓火災事件、互動小地圖與物資分析)
- **Pathfinding & Render Perf**: `Pathfinder.ts` (`findPathToAny`、`planRoadPath`) 全面改採 `O(log N)` Binary Min-Heap，並隨 `mapSize` 動態放大迭代預算（`80×80` 支援最高 `2880` 步）；`IsoRenderer.ts` 新增視口世界邊界裁切（Viewport Culling）於深度排序前剔除螢幕外樹木、岩脈、居民與野生動物。
- **Minimap & HUD Inventory**: 新增 `src/render/MiniMap.ts` 可收合小地圖（地形快取、建築/起火閃爍標記、等角視角框與點擊/拖曳鏡頭跳轉）；`📦 物資` 視窗新增 `ResourceCategory` 分類分頁（全部/建材/糧飲/工藝）、`dailyNetDelta` 昨日淨漲跌顯示，以及每項物資獨立停產上限 `state.resourceCaps`。
- **Four Seasons (`SeasonSystem.ts`)**: 新增春/夏/秋/冬四季（每季 4 天、16 天為一年），控制樹木再生速率（春 +40%、冬停滯）、農田產速（冬休耕）與火災風險（夏 +45%）；`TerrainCache.ts` 與 `SpriteBank.ts` 支援四季地表色票與冬季雪樹切換；`EconomySystem.ts` 新增冬季取暖燃料消耗（優先木炭、其次原木，短缺則民心 `-8`）與冬季衣物保暖加成。
- **Fire Watchtower & Damage Repair**: 新增 `fire_tower`（消防望樓，自帶被動蓄水池 `outputMax: 4` 不依賴外部水井），駐守消防員降低防護半徑（`11 + (level-1)*2`）內 75% 起火率，火災發生時（`isOnFire`）消防員提水以高達 `×2.8` 效率撲救；火勢未及撲滅時建築轉為「受損停工（`isDamaged`）」並停產停稅，居民會自動前往免費搶修（`WALK_TO_REPAIR`/`REPAIRING`），亦可於建築面板支付 2 木板 8 金幣即時急修。

## v1.7.0 (野生動物狩獵鏈、水井按需取水、倉庫丟棄、存檔刪除與難易度/特大地圖)
- **Hunting & Leather/Footwear Chain**: 新增 `WildlifeAnimal`（微像素小鹿/野豬漫遊與再生）與 4 棟新建築：`hunter_lodge`（獵人小屋，雙產出 `raw_meat` + `hide`）、`smokehouse`（燻肉坊：`raw_meat + log → cured_meat` 不過期）、`tannery`（製革廠：`hide + water → leather`）、`cobbler`（鞋匠鋪：`leather → boots`，有庫存時全鎮移速 `+15%`）。居民進食優先消化快過期的 `raw_meat → fish → bread → cured_meat`。
- **On-Demand Water**: `water` 標記 `nonWarehouse: true`，水井產水不再被搬進倉庫佔格，僅於 `brewery` / `tannery` 需要時由水井直接搬入少量原料槽；倉庫 Lv.1 基礎容量擴充至 `180`（升級 +100）。
- **Warehouse Discard & Save Deletion**: 新增 `discardResource()` 與 `📦 物資` 欄位 `-1 / -5 / 清空` 按鈕；存檔面板全面開放刪除所有欄位（含自動存檔與異常舊檔）並新增 `clearAllSaves()`。
- **Maps & Difficulty**: 地圖規格放大為 `32×32`、`48×48`（預設）、`64×64`、`80×80`（特大）；首頁新增 `easy` / `normal` / `hard` 難度選項調整初期金幣與基礎物資。

## v1.6.0 (真實產業鏈、工地施工、森林砍伐再生、倉庫容量上限與過期機制)
- **Icons & Visuals**: `ResourceDef` 新增 `htmlIcon`（為木板、麵粉、羊毛、布料提供像素風內嵌 SVG）；`SpriteBank` 新增工地鷹架（`construction_1x1` / `construction_2x2`）、4 階段樹木（樹樁 `0` → 樹苗 → 幼樹 → 成樹）與裁縫鋪，並重繪鋸木廠、麵包坊、木炭窯、釀酒廠、織布坊、鍛造坊以強化建築辨識度。
- **Industry**: 實作三段紡織鏈（牧羊場 `wool` → 織布坊 `fabric` → 新增 2×2 裁縫鋪 `clothes` → 市集販售）；水井改為被動產出 `water`，釀酒廠改為多原料合成（`2 wheat + 1 water → 2 ale`）。
- **Construction**: `BuildingInstance` 新增 `isConstructed` / `constructionProgress`，新建建築先進入工地狀態並由居民（`WALK_TO_BUILD` / `BUILDING`）施工完成後才啟用與入住。
- **Ecology & Storage**: 伐木改為消耗樹木生命至 `0`（樹樁）並隨時間再生；新增倉庫總容量（Lv.1=140，升級+80）與單項上限（滿倉自動暫停生產）；生鮮物資（`flour`、`bread`、`fish`）超過安全庫存（12 份）於每日結算過期損耗。

## v1.5.0 (建築升級、人力暫停、倉庫物資明細與道路引導準星)
- **Simulation**: `BuildingInstance` 新增 `level`（1～3）與 `targetWorkers`（支援設為 `0` 立即釋放工人並暫停生產），並新增 `upgradeBuilding` 與 `setBuildingTargetWorkers`；麵包坊配方上調為 `1 麵粉 → 4 麵包 (5s)` / `2 小麥 → 3 麵包 (7s)`。
- **HUD/Warehouse**: 頂部資源列精簡為核心指標＋`📦 物資` 總覽彈窗，倉庫與總覽視窗完整顯示 13 種物資的圖示、中文名稱、庫存與用途說明。
- **Road UX**: 道路建造新增可拖曳/微調的 `roadCursor` 引導準星與 `📍 設為起點` 兩段式確認流程。

## v1.4.0 (首頁、地圖地形選擇、版本更新機制與順手建造)
- **Home/Map**: 新增遊戲首頁（`#home-screen`），支援選擇地圖大小（`24×24`、`32×32`、`48×48`）與四種地形（`valley`、`plains`、`archipelago`、`highlands`），並將存檔、設定、檢查更新與說明書按鈕整合於首頁。
- **Updates**: 新增 `src/core/UpdateManager.ts`、`src/core/version.ts` 與 `public/version.json`，支援自動與手動檢查更新、Service Worker `SKIP_WAITING` 與一鍵清快取重載。
- **Build UX**: 選取建築立即於視口中央生成預覽，新增 `PointerManager` 預覽框內直接拖曳移動位置功能，並將確認/微調列移至底部拇指區。
- **Dialogs**: 新增自訂中世紀確認與輸入視窗（`#dialog-backdrop`），全面取代原生 `window.confirm` / `window.prompt`。

## v1.3.0 (Phase 2.5 — 完整中世紀產業鏈與城鎮地標)
- **Content**: 擴充至 23 種建築與 13 種物資，新增牧羊場、織布坊、鐵礦場、木炭窯、鍛造坊、釀酒廠、草藥鋪與市政廳。
- **Engine**: `LogisticsManager` 與 `TownieAI` 支援多原料合成配方（`inputs` 陣列：鐵礦 + 木炭 → 工具），並實作工具全鎮效率 +15%、草藥鋪減緩飢餓、市政廳民宅稅收 +25% 與市集衣物貿易。
- **Render/HUD**: `SpriteBank` 離屏烘焙 8 棟新建築與 6 種新搬運包裹；頂部資源列改為單行水平滑動，維持 `390×844` 行動端緊湊佈局。

## v1.2.0 (Phase 2 — 建築大擴充、微像素烘焙與精準定位)
- **Visual/Perf**: 新增 `src/render/SpriteBank.ts` 離屏 Hi-Bit 微像素貼圖庫，所有建築、岩脈、森林與小人全面改採 `drawImage` 整數像素對齊繪製並移除舊向量渲染檔。
- **Content**: 擴充至 15 種建設與 7 種資源，新增石板路（+90% 移速）、採石場（天然岩脈）、漁夫小屋（水邊捕魚）、風車磨坊（小麥→麵粉→麵包加速鏈）、水井、酒館、市集與教堂。
- **UX**: 建築放置改為中心點對齊點擊座標，加入四方向一格微調鍵（`↖ ↗ ↙ ↘`）與底部五大分類建造分頁。
- **Save**: `SaveManager` 加入向下相容遷移，舊版存檔自動補齊新資源與道路層級。

## v1.1.0 (Phase 1.5 — 行動端 UX 與工程化強化)
- **Architecture**: 新增 `src/core/MessageLog.ts`、`src/audio/SoundSynth.ts`、`tests/simulation.test.ts`。
- **UX**: 移除浮動 Toast，改採固定單行訊息列 `#msg-bar` + 歷史日誌彈窗（支援分類與座標跳轉）；次要選項統一收納於 `⚙️` 設定彈窗。
- **Performance**: `GameLoop` 與 `IsoRenderer` 新增省電模式（`1× DPR`、`30fps` 節流、停用粒子）；常態支援最高 `3× DPR`。
- **Safety**: `EconomySystem` 觸發 `alert:critical` 時自動將倍速降回 `1×`。
- **Deploy/PWA**: 加入 `public/manifest.webmanifest`、`public/sw.js`、`vercel.json` 與 `build:single` 雙模式建置。

## v1.0.0 (Phase 1 — MVP 初版)
- 建立 `Vite + TypeScript + Canvas 2D` 等角城鎮經營核心與雙閉環物流產線。
- 實作多欄位 `localStorage` 存檔與 JSON 匯出/匯入。
