# 《中世紀小鎮 Medieval Town》完整技術架構與開發指南 (Architecture & Developer Spec)

> 本文件整併原 `DEV_SPEC.md`、`ROADMAP.md` 與 `v1.0–v1.9.0` 完整工程設計與開發進度，作為專案單一權威開發手冊（Single Source of Truth）。

---

## 1. 專案總覽與技術棧

| 項目 | 說明 |
| :--- | :--- |
| **遊戲類型** | 2D 等角（2:1 Isometric）中世紀城鎮模擬經營遊戲 |
| **技術架構** | Zero-Framework Vanilla **TypeScript** + **HTML5 Canvas 2D** + **Vite 5** |
| **核心規模** | **30 種建築**、**20 種物資**、四季系統、動態災害/老化、雙閉環物流與居民 AI |
| **部署模式** | 1) PWA 靜態站台（`dist/` + `sw.js` + `version.json`）<br/>2) 單檔離線版（`dist-single/index.html` via `vite-plugin-singlefile`） |
| **品質把關** | 14 組 24 項無頭模擬測試（`node:test`）、嚴格型別檢查（`tsc --noEmit`）、390×844 行動端實機 E2E 驗證 |

---

## 2. 目錄結構與模組職責

```text
townsmen-game/
├── index.html                  # HUD 框架、頂部列、右側 #right-hud-dock、底部建造列與彈窗容器
├── public/
│   ├── manifest.webmanifest    # PWA 設定
│   ├── sw.js                   # Service Worker（Cache-Control / version.json no-store）
│   └── version.json            # 線上版本檢查端點（須與 src/core/version.ts 同步）
├── src/
│   ├── main.ts                 # 進入點：初始化 Engine、Canvas、MiniMap、HUD 與事件綁定
│   ├── style.css               # 中世紀木質/羊皮紙 UI、響應式 390×844 佈局、#right-hud-dock
│   ├── core/
│   │   ├── types.ts            # 全域核心型別定義（Tile/Building/Townie/Wildlife/GameState）
│   │   ├── GameLoop.ts         # 定時步長（dt）模擬循環、倍速控制（0×/1×/2×/3×）與省電模式節流
│   │   ├── EventBus.ts         # 輕量發布訂閱總線（hud:update, terrain:dirty, sound:play, log:message）
│   │   ├── MessageLog.ts       # 歷史日誌佇列與分類篩選（alert/economy/production/info）
│   │   ├── UpdateManager.ts    # /version.json 自動與手動版本比對、SW SKIP_WAITING 與清快取重載
│   │   └── version.ts          # APP_VERSION 與玩家向更新亮點（APP_RELEASE_HIGHLIGHTS）
│   ├── world/
│   │   ├── IsoMath.ts          # 2:1 等角投影與逆變換（gridCenterToWorld / worldToGrid）
│   │   ├── Pathfinder.ts       # Binary Min-Heap A* 尋路、道路加權（土路/石板路）、80×80 動態預算
│   │   ├── IsoSort.ts          # 拓樸深度排序（解決多格建築與小人 Z-order 穿模）
│   │   └── Camera.ts           # 平移/雙指縮放（0.45×–2.5×）與視口邊界裁剪
│   ├── simulation/
│   │   ├── ResourceDef.ts      # 20 種物資與 30 種建築的靜態設定表（配方、成本、容量、風險、分類）
│   │   ├── GameState.ts        # 四種尺寸（32/48/64/80）與四種地形生成、難度係數、錯峰初始精力
│   │   ├── SeasonSystem.ts     # 春/夏/秋/冬（每 4 天一季）與色票/林木/農田/火災加成係數
│   │   ├── BuildingSystem.ts   # 藍圖擺放與取消退料、升級工時/費用、建築老化、火災事件、手動修復
│   │   ├── LogisticsManager.ts # 五層優先級調度引擎（滅火→建料搬運→生產/維修→取水→清空產物）
│   │   ├── TownieAI.ts         # 居民狀態機（採集/生產/搬運/建造/升級/滅火/維護修繕/返家錯峰休息）
│   │   ├── WildlifeSystem.ts   # 小鹿與野豬森林漫遊、避水與自然再生
│   │   └── EconomySystem.ts    # 日結算：稅收（含老化稅率折減）、民心計算、飢餓與進食優先級、冬季取暖與過期
│   ├── render/
│   │   ├── TerrainCache.ts     # 離屏靜態地表（四季色票、海岸線、泥土/石板路微像素精繪）
│   │   ├── SpriteBank.ts       # Hi-Bit 微像素離屏快取（30 種建築、鷹架、4 階林木、野生動物、小人）
│   │   ├── IsoRenderer.ts      # 視口裁剪後之主繪圖管線、老化色調/徽章、藍圖待料狀態、道路十字瞄準桿
│   │   └── MiniMap.ts          # 等角螢幕對齊投影小地圖與無變形直角白框視口、點擊拖曳傳送
│   ├── input/
│   │   └── PointerManager.ts   # 觸控/滑鼠手勢（平移、捏合縮放、藍圖拖曳、roadGrabOffsetY 23px 瞄準手把）
│   ├── storage/
│   │   └── SaveManager.ts      # 多欄位 localStorage（含異常舊檔防呆與 v1.9 欄位補齊）與 JSON 匯出入
│   ├── audio/
│   │   └── SoundSynth.ts       # Web Audio API 程式合成中世紀音效（預設靜音、防誤觸鎖定滑桿）
│   └── ui/
│       └── HudController.ts    # 首頁、HUD 頂部列、建造列、檢查器、人力總覽視窗、物資 ±1/±10 視窗與定時刷幀
└── tests/
    └── simulation.test.ts      # 24 項模擬整合測試（npm test）
```

---

## 3. 核心模擬系統與規則（v1.9.0 規格）

### 3.1 建築生命週期：藍圖 → 備料 → 施工 → 升級
1. **放置藍圖（`placeBuilding`）**：非道路建築擺放時**僅檢查並預扣金幣（`gold`）**，保留木材/木板/石材於倉庫並以半透明藍圖（`isConstructed = false`）顯示於地圖。
2. **取消藍圖（`demolishAt`）**：未完工藍圖執行取消時，**100% 全額退還預扣金幣與任何已搬運至工地（`constructionDelivered`）的建材**；已完工建築拆除時則維持退還 50% 建材。
3. **工地備料（`LogisticsManager` Priority 0.5）**：搬運工（優先調度未分配工作的自由居民）自動自倉庫或市政廳提取缺料搬運至 `b.constructionDelivered`；僅當所有項目皆滿足 `constructionCost` 時，工人方可進入 `WALK_TO_BUILD` / `BUILDING` 施工。
4. **進階升級工程（`upgradeBuilding`）**：
   - Lv.1→Lv.2 與 Lv.2→Lv.3 依 `getUpgradeCost(b)` 需消耗明顯增加之木板/石材/工具（Lv.3 起）與金幣，並依 `getUpgradeDurationSec(b)` 需耗費對應施工秒數（Lv.1 約 2.0×、Lv.2 約 3.4× 基礎建時）。
   - 僅當工地備齊升級材料且居民完成施工條（`upgradeProgress >= upgradeDurationSec`）後才呼叫 `completeBuildingUpgrade`，提升建築等級、恢復 100% 耐久度並增加容納人口或工人上限。中途可透過 `cancelBuildingUpgrade` 全額退還升級款與已運建材。

### 3.2 建築老化、修繕工坊與火災連動
- **漸進老化（`BuildingSystem.tickFires`）**：已完工非道路建築每秒依建物類型與高溫作業風險（`baseWear`）扣減 `condition`（`100 → 0`）。
- **四階老化狀態（`getAgeStageInfo`）**：

| 耐久度區間 | 狀態標籤 | 稅收倍率 (`taxMult`) | 起火風險倍率 (`fireMult`) | 民心懲罰 (`moodPenalty`) |
| :---: | :--- | :---: | :---: | :---: |
| `75 – 100` | ✨ 狀態良好 | `1.00×` | `1.00×` | `0` |
| `45 – 74` | 🕰️ 略顯陳舊 | `0.90×` | `1.35×` | `0` |
| `20 – 44` | ⚠️ 年久失修 | `0.70×` | `2.00×` | `-2` |
| `0 – 19` | 🏚️ 破敗危樓 | `0.50×` | `3.00×` | `-5` |

- **修繕機制**：
  - **自動巡檢修繕（「🧰 修繕工坊 `repair_workshop`」）**：派駐工匠主動巡視全鎮 `condition < 72` 之老舊建築與受損停工（`isDamaged`）建築，消耗少量工坊時間進行預防性保養與修復至 `100%`。
  - **手動即時修復（`repairDamagedBuilding`）**：所有已完工建築在檢查器面板均提供「🛠️ 手動修復」按鈕，支付對應木板與金幣（1–2 木板 + 4–8 金幣）立即翻新至 `100%`。
- **火災與望樓防護**：`fire_tower`（消防望樓）自帶蓄水池（`outputMax: 4`）並駐守消防員，降低防護圈內 `75%` 起火率；起火時消防員提水以高倍率滅火，未及撲滅則轉為 `isDamaged` 受損停工。

### 3.3 儲倉機制、物資管理與 20 種資源
- **全域儲倉容量（`getWarehouseCapacity`）**：
  - `warehouse`（倉庫）：基礎容量 **`320`**（每升 1 級 `+160`）。
  - `town_hall`（市政廳）：基礎儲存空間 **`140`**（每升 1 級 `+80`），與倉庫共享為全鎮合併總容量；搬運工亦支援往返市政廳存料與領料。
  - **按需水井例外**：`water` 標記為 `nonWarehouse: true`，僅存放於水井現場儲槽或望樓內建蓄水池，按需供應釀酒廠與製革廠，不佔倉庫格位。
- **20 種資源分類（`ResourceCategory`）**：
  - `material`（建材）：原木 `log`、木板 `plank`、石材 `stone`、鐵礦 `iron_ore`、木炭 `charcoal`、工具 `tools`
  - `food`（糧飲）：清水 `water`、小麥 `wheat`、麵粉 `flour`、麵包 `bread`、鮮魚 `fish`、生肉 `raw_meat`、燻醃肉 `cured_meat`、麥酒 `ale`
  - `craft`（工藝）：羊毛 `wool`、布料 `fabric`、衣物 `clothes`、生獸皮 `hide`、皮革 `leather`、皮靴 `boots`
- **生鮮過期與進食優先序**：每種食物安全庫存 12 份，超額生鮮每日結算損耗率約 25%（`cured_meat` 燻醃肉永久不過期）。居民進食優先序：`raw_meat → fish → bread → cured_meat`。
- **HUD「📦 物資」互動設計**：
  - 物資詳細用途說明收納於右上角 `？` 彈窗中，主列表精簡顯示圖示、名稱、現存量與昨日漲跌。
  - 獨立停產上限（`state.resourceCaps`）與定量丟棄彈窗（`discardResource`）全面採用 `-10 / -1 / +1 / +10` 步進按鈕操作，避免手機誤觸。

### 3.4 居民 AI、人力面板與錯峰休息
- **人力總覽視窗（`#btn-workforce`）**：點擊頂部人口膠囊即開啟「👷 全鎮人力分配與居民面板」，上方列出「總人口 / 廠房佔位 / 自由搬運工 / 休息中人數 / 平均體力」摘要，下方可一鍵加減調整各已完工設施目標人力（`setBuildingTargetWorkers`），將廠房人數調低或設為 `0` 可立即釋放居民投入搬運與基建。
- **體力消耗與錯峰休息（`TownieInstance.energy`）**：
  - 新生成或開局居民帶有錯開的初始體力（`55–100`），工作/搬運/移動時緩慢扣減精力。
  - 當 `energy <= 18`（或閒置且 `<= 32`）時，居民結束手邊循環後切換為 `WALK_TO_REST` 返家進入 `RESTING`，於住宅快速回滿精力後再重返崗位，避免全鎮同期停擺。

---

## 4. 30 種建築完整一覽表（`BUILDINGS`）

| 分類 | ID | 名稱 | 占地 | 人力 | 核心功能 / 配方 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| 道路 | `road` / `cobble_road` | 土路 / 石板路 | 1×1 | 0 | 土路移速 `+45%`、石板路 `+90%`（拖曳瞄準桿批鋪） |
| 民居 | `townhouse` | 民宅 | 2×2 | 0 | 每棟住 3 人（升級 +2/級），提供每日稅收 |
| 民生 | `well` | 水井 | 1×1 | 0 | 被動取水供給釀酒/製革；民心 `+4` |
| 民生 | `fire_tower` | 消防望樓 | 2×2 | 1 | 內建蓄水池 `water`；半徑 11+ 格降 75% 起火並滅火 |
| 民生 | `repair_workshop` | 修繕工坊 | 1×1 | 1 | 派駐工匠自動巡檢保養老化建築與修復受損建物 |
| 民生 | `herbary` / `tavern` / `church` | 草藥鋪 / 酒館 / 教堂 | 1×1~2×2 | 1 | 減緩飢餓、消耗麥酒增稅與民心、大量提升民心 |
| 採集 | `woodcutter` | 伐木場 | 2×2 | 1 | 砍伐周邊成樹產出原木 `log`（樹木降至樹樁後隨季節再生） |
| 採集 | `hunter_lodge` | 獵人小屋 | 1×1 | 1 | 狩獵森林小鹿/野豬，雙產出生肉 `raw_meat` + 獸皮 `hide` |
| 採集 | `farm` / `sheep_farm` | 農田 / 牧羊場 | 2×2 | 1 | 產出小麥 `wheat`（冬季休耕） / 羊毛 `wool` |
| 採集 | `quarry` / `iron_mine` / `fisherman` | 採石場 / 鐵礦場 / 漁夫小屋 | 2×2~1×1 | 1 | 依山開採石材 `stone` / 鐵礦 `iron_ore`；水邊捕獲鮮魚 `fish` |
| 加工 | `sawmill` / `charcoal_kiln` | 鋸木廠 / 木炭窯 | 2×2~1×1 | 1 | `log → plank` / `log → charcoal`（冬季取暖與鍛造燃料） |
| 加工 | `windmill` / `bakery` / `smokehouse` | 風車 / 麵包坊 / 燻肉坊 | 2×2~1×1 | 1 | 小麥→麵粉→麵包；`raw_meat + log → cured_meat`（長期保存） |
| 加工 | `brewery` | 釀酒廠 | 2×2 | 1 | `2 wheat + water → 2 ale` |
| 加工 | `weaver` / `tailor` | 織布坊 / 裁縫鋪 | 1×1~2×2 | 1 | `wool → fabric → clothes` |
| 加工 | `tannery` / `cobbler` | 製革廠 / 鞋匠鋪 | 2×2~1×1 | 1 | `hide + water → leather → boots`（有皮靴時全鎮移速 `+15%`） |
| 加工 | `blacksmith` | 鍛造坊 | 2×2 | 1 | `iron_ore + charcoal → tools`（有工具時全鎮效率 `+15%`） |
| 商業 | `warehouse` / `market` / `town_hall` | 倉庫 / 市集 / 市政廳 | 2×2 | 0~1 | 倉庫 `+320` 容；市集貿易加薪；市政廳 `+140` 容且民宅稅收 `+25%` |

---

## 5. 渲染、小地圖與行動端 UX 設計

1. **離屏快取與像素繪製**：
   - `TerrainCache` 快取地表菱格，包含季節色票與強化後之土路（路緣草邊、車轍痕、鵝卵石）與石板路（切角立體磚面與灰縫）。
   - `SpriteBank` 啟動時離屏烘焙所有建築（含 `repair_workshop` 工具架與屋簷精繪），渲染時僅執行整數座標 `drawImage`。
2. **等角對齊小地圖（`MiniMap.ts`）**：
   - 採用與主畫面完全一致的 45° 等角方向投影：`nx = (gx - gy) / (2 * mapSize) + 0.5`、`ny = (gx + gy) / (2 * mapSize)`。
   - 視口指示框直接在旋轉後的小地圖空間以直正無變形白框 `strokeRect` 繪製，不再因螢幕長寬比而傾斜拉扯。
   - 手機端將 `#cam-controls`（橫排縮放鍵）與 `#minimap-wrap` 共同收納進 `#right-hud-dock` 垂直 Flexbox 停靠槽，徹底消除高寬比變窄時的元件重疊。
3. **不遮手道路瞄準桿（`IsoRenderer` + `PointerManager`）**：
   - 道路規劃模式於當前游標位置繪製兩條等角網格延伸十字準線，並在格點下方偏移 `23px` 繪製綠色圓形 `✥ 瞄準` 拖曳手把；觸控點與實體選擇格分離，指尖不會再遮擋目標地塊。

---

## 6. 開發進度總覽與下一階段規劃（Roadmap）

### 已完成里程碑（`v1.0.0 – v1.9.0`）
- **v1.0 – v1.3**：等角地圖、A* 尋路、雙閉環物流、多欄位存檔、Web Audio、23 種建築與 13 種物資完整中世紀鏈。
- **v1.4 – v1.6**：遊戲首頁、地形大小選擇、PWA 自動更新架構、建築升級/停工、三段紡織、工地施工、林木砍伐再生與生鮮過期。
- **v1.7 – v1.8**：野生動物與狩獵/燻肉/製革製鞋鏈、80×80 特大地圖、Binary Min-Heap A* 與視口裁剪、四季流轉與冬雪、消防望樓與火災受損停工機制、可收合互動小地圖與物資停產上限。
- **v1.9.0（本版）**：藍圖預扣金幣+工地運料+全額取消退費、高階升級工時與材料、全鎮人力總覽與錯峰休息、建築老化衰退與「修繕工坊」自動保養、倉庫擴容(`320`)+市政廳儲倉(`140`)、等角不變形小地圖、道路十字瞄準桿與路面重繪、物資說明收納(`？`)與 `±1/±10` 微調/定量丟棄、技術文件整併。

### 後續候選開發路線（v2.0 展望）
1. **商隊與港口貿易系統**：新增河岸貿易碼頭 / 行商馬車，支援用過剩工藝品手動或自動買賣稀缺物資與金幣。
2. **建築熱點切換與快速定位列**：於人力總覽或警報徽章支援一鍵輪巡所有「待料 / 年久失修 / 缺原料」建築，強化大城管理節奏。
3. **進階成就與城鎮年鑑**：記錄歷史人口峰值、撲滅火災次數、總稅收與季節大事記之年鑑視窗。

---

## 7. 驗證與發布流程（Developer Workflow）

```bash
# 1. 執行 24 項模擬引擎整合測試
npm test

# 2. TypeScript 嚴格檢查 + 雙模式生產建置 (dist/ 與 dist-single/)
npm run build && npm run build:single

# 3. 本機啟動測試伺服器驗證 390×844 行動端實機佈局
npx vite preview --host 127.0.0.1 --port 4173 --strictPort
```

每次更新發布時，請同步確認：
1. `src/core/version.ts`、`public/version.json`、`public/sw.js`（`CACHE_NAME`）與 `package.json` 四處版本號完全一致。
2. Git push 至 `origin main` 並部署 Vercel 生產環境（`vercel --prod --yes`），驗證線上的 `/version.json` 即刻生效。
3. 同步更新 Google Drive `Townsmen MVP` 專案資料夾內的來源碼壓縮包、單檔離線 HTML 與技術文件。
