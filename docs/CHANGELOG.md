# 開發端更新紀錄 (CHANGELOG)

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
