export const APP_VERSION = '3.6.2';

export const APP_RELEASE_HIGHLIGHTS = [
  '🧩 Phase C 大型模組全面解耦（全專案 102 支 TS 檔無任何單檔超過 900 行）：將 `DefenseSystem` 拆分為 `defense/` 4 層子模組、`LogisticsManager` 拆分為 `logistics/` 3 層子模組，保留完整向下相容 Barrel 匯出，維持 0 循環相依與 0 `any`。',
  '🎨 渲染、UI 與樣式分層模組化：`IsoRenderer` 抽出 `IsoParticles`（煙霧／季節粒子／投射物／浮字）與 `IsoOverlays`（放置預覽／道路牆線／保護半徑）；`TradeModal` 拆為 `trade/` 5 個視圖子模組；`HudController` 抽出 `HomeScreenController` 與 `ModalRouter`；`style.css` 拆為 `styles/{tokens,hud,modals,responsive}.css`。',
  '🔌 零分層越界：`PointerManager` 改以 `PointerViewportAdapter` 介面注入座標轉換與攝影機控制，徹底消除 `input → render/world` 的跨層直接依賴，讓輸入層可獨立無頭單元測試。',
  '✅ 完整相容與回歸驗證：109/109 無頭整合測試（36 套件）穩定通過，PWA 多包與單檔離線版 `dist-single/index.html` 雙視口實機零錯誤。',
];
