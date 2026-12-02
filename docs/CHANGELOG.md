# 開發端更新紀錄 (CHANGELOG)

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
