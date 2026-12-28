import './style.css';
import {
  BuildingType,
  GameState,
  GridPoint,
  isWallLineBuildingType,
  NewGameOptions,
  ToolMode,
  WorldPoint,
} from './core/types';
import { EventBus } from './core/EventBus';
import { GameLoop } from './core/GameLoop';
import { MessageLog } from './core/MessageLog';
import { UpdateManager } from './core/UpdateManager';
import { SoundSynth } from './audio/SoundSynth';
import { createInitialGameState } from './simulation/GameState';
import { BUILDINGS } from './simulation/ResourceDef';
import {
  cancelBuildingUpgrade,
  demolishAt,
  discardResource,
  invalidateForestTileCache,
  isRoadBuildingType,
  placeBuilding,
  placeRoadBatch,
  placeWallBatch,
  repairDamagedBuilding,
  setBuildingRecipe,
  setBuildingSlotRecipe,
  setBuildingTargetWorkers,
  setCustomResourceCap,
  tickEnvironmentRegrowth,
  tickFires,
  toggleResourceCapAuto,
  upgradeBuilding,
} from './simulation/BuildingSystem';
import {
  payRaidTribute,
  repairDamagedWallsBatch,
  setBarracksSoldierTarget,
  setDefenseRallyDir,
  setPeaceMode,
  setWatchtowerGarrisonMode,
  tickDefense,
  toggleDefenseAlarm,
} from './simulation/DefenseSystem';
import { chooseSeasonalFestival } from './simulation/AlmanacSystem';
import { setActiveDecree, unlockCharter } from './simulation/CharterSystem';
import {
  dispatchExpedition,
  executeManualTrade,
  executeTradeCart,
  setAutoExpeditionEnabled,
  setAutoExpeditionReserveGold,
  setAutoExpeditionRule,
  setAutoTradeRule,
  toggleAutoTradeRuleEnabled,
  toggleRequestedResource,
} from './simulation/TradeSystem';
import { cancelTownieJob, tickTownies } from './simulation/TownieAI';
import { buildSimIndex } from './simulation/SimIndex';
import {
  invalidateEconomyTileCache,
  recalculateTargetHappiness,
  tickEconomy,
} from './simulation/EconomySystem';
import { gridCenterToWorld, resolvePlacementAnchor, worldToGrid, worldToGridFloat } from './world/IsoMath';
import { getTile, getTileDepositType, isInBounds } from './world/WorldMap';
import { planRoadPath, planWallPath } from './world/Pathfinder';
import { Camera2D } from './render/Camera2D';
import { BuildPreviewState, IsoRenderer } from './render/IsoRenderer';
import { BuildingThumbnails } from './render/BuildingThumbnails';
import { MiniMap } from './render/MiniMap';
import { PointerManager } from './input/PointerManager';
import { KeyboardShortcuts } from './input/KeyboardShortcuts';
import { AUTOSAVE_SLOT, initSaveStorage, saveToSlot, syncAllPendingSlots } from './storage/SaveManager';
import { initCloudSyncAdapter } from './storage/CloudSync';
import { HudController } from './ui/HudController';
import { computeBuildBannerState, createMapQuickConfirmUpdater } from './ui/BuildBannerHelper';

const POWER_SAVER_KEY = 'medieval_town_power_saver_v1';
const SEASON_FX_KEY = 'medieval_town_season_fx_v1';
const TERRAIN_GRID_KEY = 'medieval_town_terrain_grid_v1';
const DAYLIGHT_FX_KEY = 'medieval_town_daylight_fx_v1';

const readPref = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writePref = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // ignore storage errors
  }
};

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('HTML5 Canvas 2D context not available');

  const bus = new EventBus();
  initCloudSyncAdapter(syncAllPendingSlots);
  void initSaveStorage();
  const messageLog = new MessageLog();
  const sound = new SoundSynth();
  const updater = new UpdateManager();

  let state: GameState = createInitialGameState();
  let toolMode: ToolMode = { kind: 'inspect' };
  let hoverTile: GridPoint | null = null;
  let hoverWorld: WorldPoint | null = null;
  let selectedBuildingId: string | null = null;
  let selectedTownieId: string | null = null;
  let selectedTile: GridPoint | null = null;
  let lastAutoSaveDay = 1;
  let powerSaver = readPref(POWER_SAVER_KEY) === '1';
  let seasonFxEnabled = readPref(SEASON_FX_KEY) !== '0';
  const savedGrid = readPref(TERRAIN_GRID_KEY);
  let terrainGridMode: 'build_only' | 'always' | 'off' =
    savedGrid === 'always' || savedGrid === 'off' ? savedGrid : 'build_only';
  let daylightFxEnabled = readPref(DAYLIGHT_FX_KEY) !== '0';
  let continuousBuild = false;
  let roadBrushMode = false;
  let isPlaying = false;
  let draggingTarget: 'start' | 'end' | 'line' | 'building' | null = null;

  const preview: BuildPreviewState = {
    buildingAnchor: null,
    roadCursor: null,
    roadStart: null,
    roadEnd: null,
    roadPlan: null,
  };

  const clearPreview = () => {
    preview.buildingAnchor = null;
    preview.roadCursor = null;
    preview.roadStart = null;
    preview.roadEnd = null;
    preview.roadPlan = null;
    draggingTarget = null;
  };

  const camera = new Camera2D();
  const renderer = new IsoRenderer();
  const buildingThumbs = new BuildingThumbnails(renderer.getSpriteBank());
  renderer.setPowerSaver(powerSaver);
  renderer.setSeasonFxEnabled(seasonFxEnabled);
  renderer.setTerrainGridMode(terrainGridMode);
  renderer.setDaylightFxEnabled(daylightFxEnabled);

  const defaultZoom = () => (window.innerWidth < 640 ? 0.85 : 1.05);

  const centerOnTown = () => {
    camera.setMapSize(state.mapSize);
    camera.centerOnGrid(state.mapSize * 0.5 - 0.5, state.mapSize * 0.5 - 0.5, defaultZoom());
  };

  const computeAnchorFromWorld = (
    worldX: number,
    worldY: number,
    width: number,
    height: number
  ): GridPoint => resolvePlacementAnchor(worldX, worldY, width, height, state.mapSize);

  const isLineDragType = (type: BuildingType) =>
    isRoadBuildingType(type) || isWallLineBuildingType(type);

  const isValidLineTile = (bType: BuildingType, tile: GridPoint): boolean => {
    if (!isInBounds(tile.x, tile.y, state.mapSize)) return false;
    const t = getTile(state, tile.x, tile.y);
    return Boolean(
      t && (t.buildingId === null || (isWallLineBuildingType(bType) && t.terrain !== 'water'))
    );
  };

  const computeLinePlan = (bType: BuildingType, start: GridPoint, end: GridPoint) => {
    if (bType === 'palisade' || bType === 'stone_wall') {
      return planWallPath(state, start, end, bType);
    }
    return planRoadPath(state, start, end, bType === 'cobble_road' ? 2 : 1);
  };

  const spawnCenterPreviewForBuilding = (mode: ToolMode) => {
    if (mode.kind !== 'build' || isLineDragType(mode.buildingType)) return;
    const isTouchPrimary =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    if (!isTouchPrimary) return;
    const centerWorld = camera.screenToWorld(camera.viewportW * 0.5, camera.viewportH * 0.45);
    const def = BUILDINGS[mode.buildingType];
    preview.buildingAnchor = computeAnchorFromWorld(
      centerWorld.x,
      centerWorld.y,
      def.width,
      def.height
    );
  };

  const resizeCanvas = () => {
    const maxDpr = powerSaver ? 1 : 2;
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    camera.resize(w, h);
    if (!isPlaying) {
      renderer.clearScreen(ctx, w, h);
    }
  };

  resizeCanvas();
  centerOnTown();
  window.addEventListener('resize', resizeCanvas);

  bus.on('floating:spawn', ({ gx, gy, text, color }) => {
    renderer.spawnFloatingText(gx, gy, text, color);
  });
  bus.on('projectile:spawn', ({ fromGx, fromGy, toGx, toGy, color }) => {
    renderer.spawnProjectile(fromGx, fromGy, toGx, toGy, color);
  });
  bus.on('sound:play', (kind) => {
    if (kind === 'click') sound.playClick();
    else if (kind === 'build') sound.playBuild();
    else if (kind === 'demolish') sound.playDemolish();
    else if (kind === 'coin') sound.playCoin();
    else if (kind === 'alert') sound.playAlert();
  });

  const confirmCurrentBuild = () => {
    if (toolMode.kind !== 'build') return;

    if (isLineDragType(toolMode.buildingType)) {
      if (preview.roadPlan && preview.roadPlan.reachable && preview.roadPlan.newTiles.length > 0) {
        if (isWallLineBuildingType(toolMode.buildingType)) {
          placeWallBatch(
            state,
            bus,
            preview.roadPlan.tiles,
            toolMode.buildingType as 'palisade' | 'stone_wall'
          );
        } else {
          placeRoadBatch(
            state,
            bus,
            preview.roadPlan.tiles,
            toolMode.buildingType === 'cobble_road' ? 'cobble_road' : 'road'
          );
        }
        clearPreview();
      }
      return;
    }

    if (preview.buildingAnchor) {
      const def = BUILDINGS[toolMode.buildingType];
      const ok = placeBuilding(
        state,
        bus,
        toolMode.buildingType,
        preview.buildingAnchor.x,
        preview.buildingAnchor.y
      );
      if (ok) {
        if (continuousBuild) {
          preview.buildingAnchor = {
            x: Math.min(state.mapSize - def.width, preview.buildingAnchor.x + def.width),
            y: preview.buildingAnchor.y,
          };
        } else {
          clearPreview();
        }
      }
    }
  };

  const minimap = new MiniMap(104);
  const minimapWrap = document.getElementById('minimap-wrap');
  const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;

  let keyboardShortcuts: KeyboardShortcuts | null = null;

  const loop = new GameLoop(
    (dt) => {
      if (!isPlaying) return;
      state.tick += 1;
      tickEnvironmentRegrowth(state, dt, bus);
      tickFires(state, bus, dt);
      const simIndex = buildSimIndex(state);
      tickTownies(state, bus, dt, simIndex);
      tickDefense(state, bus, dt, simIndex);
      tickEconomy(state, bus, dt);

      if (state.tick % 5 === 0) {
        bus.emit('hud:update');
      }

      if (state.day >= lastAutoSaveDay + 2) {
        lastAutoSaveDay = state.day;
        saveToSlot(AUTOSAVE_SLOT, '自動存檔', state);
      }
    },
    (alpha, realDt) => {
      if (!isPlaying) return;
      if (keyboardShortcuts) {
        const pv = keyboardShortcuts.getPanVector();
        if (pv.x !== 0 || pv.y !== 0) {
          camera.pan(pv.x * 540 * realDt, pv.y * 540 * realDt);
        }
      }
      camera.updateInertia(realDt);
      renderer.render(
        ctx,
        camera.viewportW,
        camera.viewportH,
        state,
        camera,
        alpha,
        realDt,
        toolMode,
        hoverTile,
        preview,
        selectedBuildingId,
        selectedTownieId,
        hoverWorld
      );
      syncQuickConfirmPill(isPlaying, state, toolMode, preview, camera);
      if (isPlaying && minimapCanvas && !minimapWrap?.classList.contains('collapsed')) {
        minimap.render(minimapCanvas, state, camera);
      }
    }
  );
  loop.setPowerSaver(powerSaver);

  const syncQuickConfirmPill = createMapQuickConfirmUpdater(gridCenterToWorld);

  const isHitPinScreen = (pt: GridPoint | null, sx: number, sy: number): boolean => {
    if (!pt) return false;
    const wPt = gridCenterToWorld(pt.x, pt.y);
    const sPt = camera.worldToScreen(wPt.x, wPt.y);
    return Math.hypot(sx - sPt.x, sy - sPt.y) <= 32 || Math.hypot(sx - sPt.x, sy - (sPt.y - 26)) <= 30;
  };

  const pointerMgr = new PointerManager(
    canvas,
    {
      screenToWorld: (sx, sy) => camera.screenToWorld(sx, sy),
      worldToGrid,
      pan: (dx, dy) => camera.pan(dx, dy),
      zoomAt: (sx, sy, factor) => camera.zoomAt(sx, sy, factor),
      zoomAtSmooth: (sx, sy, factor) => camera.zoomAtSmooth(sx, sy, factor),
      setVelocity: (vx, vy) => camera.setVelocity(vx, vy),
    },
    {
    onHoverTile: (tile) => {
      hoverTile = tile;
      if (
        toolMode.kind === 'build' &&
        isLineDragType(toolMode.buildingType) &&
        preview.roadStart &&
        !preview.roadEnd &&
        tile &&
        isInBounds(tile.x, tile.y, state.mapSize)
      ) {
        preview.roadPlan = computeLinePlan(toolMode.buildingType, preview.roadStart, tile);
      }
    },
    onHoverWorld: (wx, wy, tile) => {
      hoverWorld = tile ? { x: wx, y: wy } : null;
    },
    onRightClick: () => {
      if (toolMode.kind !== 'inspect') {
        toolMode = { kind: 'inspect' };
        clearPreview();
        hud.refreshDockActiveState();
      }
    },
    shouldDragPreview: (worldX, worldY, screenX, screenY, pointerType) => {
      if (!isPlaying || toolMode.kind !== 'build') return false;
      draggingTarget = null;

      if (isLineDragType(toolMode.buildingType)) {
        // Screen-space 32px hit zones for existing Start/End pins (always easy to grab regardless of zoom)
        if (isHitPinScreen(preview.roadEnd, screenX, screenY)) {
          draggingTarget = 'end';
          return true;
        }
        if (isHitPinScreen(preview.roadStart, screenX, screenY)) {
          draggingTarget = 'start';
          return true;
        }
        // Desktop mouse always supports one-stroke left-drag road painting; touch uses brush toggle
        if (pointerType !== 'touch' || roadBrushMode) {
          const startTile = computeAnchorFromWorld(worldX, worldY, 1, 1);
          if (isValidLineTile(toolMode.buildingType, startTile)) {
            draggingTarget = 'line';
            return true;
          }
        }
        return false;
      }

      if (!preview.buildingAnchor) return false;
      const f = worldToGridFloat(worldX, worldY);
      const def = BUILDINGS[toolMode.buildingType];
      const inFootprint =
        f.x >= preview.buildingAnchor.x - 0.35 &&
        f.x <= preview.buildingAnchor.x + def.width + 0.35 &&
        f.y >= preview.buildingAnchor.y - 0.35 &&
        f.y <= preview.buildingAnchor.y + def.height + 0.35;
      if (inFootprint) {
        draggingTarget = 'building';
        return true;
      }
      return false;
    },
    onDragPreviewStart: (worldX, worldY) => {
      if (toolMode.kind !== 'build') return;
      if (draggingTarget === 'line' && isLineDragType(toolMode.buildingType)) {
        const startTile = computeAnchorFromWorld(worldX, worldY, 1, 1);
        if (isValidLineTile(toolMode.buildingType, startTile)) {
          preview.roadStart = startTile;
          preview.roadEnd = { ...startTile };
          preview.roadCursor = { ...startTile };
          preview.roadPlan = computeLinePlan(toolMode.buildingType, startTile, startTile);
          sound.playClick();
          hud.refreshDockActiveState();
        }
      }
    },
    onDragPreview: (worldX, worldY) => {
      if (toolMode.kind !== 'build') return;
      if (isLineDragType(toolMode.buildingType)) {
        const next = computeAnchorFromWorld(worldX, worldY, 1, 1);
        preview.roadCursor = next;
        if (draggingTarget === 'start') {
          if (isValidLineTile(toolMode.buildingType, next)) {
            preview.roadStart = next;
            const endPt = preview.roadEnd ?? next;
            preview.roadPlan = computeLinePlan(toolMode.buildingType, preview.roadStart, endPt);
          }
        } else if (preview.roadStart) {
          if (!preview.roadEnd || preview.roadEnd.x !== next.x || preview.roadEnd.y !== next.y) {
            preview.roadEnd = { ...next };
            preview.roadPlan = computeLinePlan(toolMode.buildingType, preview.roadStart, preview.roadEnd);
          }
        }
        hud.refreshDockActiveState();
        return;
      }
      const def = BUILDINGS[toolMode.buildingType];
      const next = computeAnchorFromWorld(worldX, worldY, def.width, def.height);
      if (
        !preview.buildingAnchor ||
        preview.buildingAnchor.x !== next.x ||
        preview.buildingAnchor.y !== next.y
      ) {
        preview.buildingAnchor = next;
        hud.refreshDockActiveState();
      }
    },
    onDragPreviewEnd: () => {
      draggingTarget = null;
      hud.refreshDockActiveState();
    },
    onTapWorld: (worldX, worldY, tile) => {
      if (!isPlaying) return;
      if (isInBounds(tile.x, tile.y, state.mapSize)) {
        renderer.triggerTapRipple(tile.x, tile.y);
      }
      if (toolMode.kind === 'build') {
        if (isLineDragType(toolMode.buildingType)) {
          if (!isValidLineTile(toolMode.buildingType, tile)) {
            bus.emit('log:message', { message: '無法在既有建築上鋪設路徑', category: 'alert' });
            sound.playAlert();
            return;
          }
          preview.roadCursor = { ...tile };
          if (!preview.roadStart) {
            preview.roadStart = { ...tile };
            preview.roadEnd = null;
            preview.roadPlan = computeLinePlan(toolMode.buildingType, tile, tile);
            sound.playClick();
          } else if (
            preview.roadEnd &&
            preview.roadEnd.x === tile.x &&
            preview.roadEnd.y === tile.y &&
            preview.roadPlan?.reachable &&
            preview.roadPlan.newTiles.length > 0
          ) {
            confirmCurrentBuild();
          } else {
            preview.roadEnd = { ...tile };
            preview.roadPlan = computeLinePlan(toolMode.buildingType, preview.roadStart, preview.roadEnd);
            sound.playClick();
          }
          hud.refreshDockActiveState();
          return;
        }

        const def = BUILDINGS[toolMode.buildingType];
        const nextAnchor = computeAnchorFromWorld(worldX, worldY, def.width, def.height);
        if (
          preview.buildingAnchor &&
          preview.buildingAnchor.x === nextAnchor.x &&
          preview.buildingAnchor.y === nextAnchor.y
        ) {
          confirmCurrentBuild();
        } else {
          preview.buildingAnchor = nextAnchor;
          sound.playClick();
        }
        hud.refreshDockActiveState();
        return;
      }

      if (toolMode.kind === 'demolish') {
        demolishAt(state, bus, tile.x, tile.y, cancelTownieJob);
        return;
      }

      const picked = renderer.pickEntityAt(state, worldX, worldY, tile);
      selectedBuildingId = picked.building?.id ?? null;
      selectedTownieId = picked.townie?.id ?? null;
      selectedTile = null;
      if (!selectedBuildingId && !selectedTownieId && isInBounds(tile.x, tile.y, state.mapSize)) {
        const clickedTile = getTile(state, tile.x, tile.y);
        if (
          clickedTile &&
          (clickedTile.terrain === 'forest' ||
            (getTileDepositType(clickedTile) !== null && (clickedTile.depositAmount ?? 1) > 0))
        ) {
          selectedTile = { x: clickedTile.x, y: clickedTile.y };
        }
      }
      if (selectedBuildingId || selectedTownieId || selectedTile) {
        sound.playClick();
      }
      bus.emit('selection:changed', {
        buildingId: selectedBuildingId,
        townieId: selectedTownieId,
      });
    },
  });

  const hud = new HudController(bus, messageLog, sound, updater, {
    getState: () => state,
    setState: (next) => {
      state = next;
      lastAutoSaveDay = state.day;
      selectedBuildingId = null;
      selectedTownieId = null;
      selectedTile = null;
      clearPreview();
      renderer.markTerrainDirty();
      invalidateEconomyTileCache(state);
      invalidateForestTileCache(state);
      centerOnTown();
      bus.emit('selection:changed', { buildingId: null, townieId: null });
      bus.emit('hud:update');
    },
    startNewGame: (options: NewGameOptions) => {
      state = createInitialGameState(options);
      lastAutoSaveDay = 1;
      selectedBuildingId = null;
      selectedTownieId = null;
      selectedTile = null;
      toolMode = { kind: 'inspect' };
      clearPreview();
      messageLog.clear();
      renderer.markTerrainDirty();
      invalidateEconomyTileCache(state);
      invalidateForestTileCache(state);
      centerOnTown();
      bus.emit('selection:changed', { buildingId: null, townieId: null });
      bus.emit('hud:update');
    },
    getToolMode: () => toolMode,
    setToolMode: (mode) => {
      toolMode = mode;
      clearPreview();
      if (mode.kind === 'build') {
        spawnCenterPreviewForBuilding(mode);
      }
      if (mode.kind !== 'inspect') {
        selectedBuildingId = null;
        selectedTownieId = null;
        selectedTile = null;
        bus.emit('selection:changed', { buildingId: null, townieId: null });
      }
    },
    getSpeed: () => loop.getSpeed(),
    setSpeed: (s) => loop.setSpeed(s),
    isPowerSaver: () => powerSaver,
    setPowerSaver: (enabled) => {
      powerSaver = enabled;
      writePref(POWER_SAVER_KEY, enabled ? '1' : '0');
      loop.setPowerSaver(enabled);
      renderer.setPowerSaver(enabled);
      resizeCanvas();
    },
    isSeasonFxEnabled: () => seasonFxEnabled,
    setSeasonFxEnabled: (enabled) => {
      seasonFxEnabled = enabled;
      writePref(SEASON_FX_KEY, enabled ? '1' : '0');
      renderer.setSeasonFxEnabled(enabled);
    },
    getTerrainGridMode: () => terrainGridMode,
    setTerrainGridMode: (mode) => {
      terrainGridMode = mode;
      writePref(TERRAIN_GRID_KEY, mode);
      renderer.setTerrainGridMode(mode);
    },
    isDaylightFxEnabled: () => daylightFxEnabled,
    setDaylightFxEnabled: (enabled) => {
      daylightFxEnabled = enabled;
      writePref(DAYLIGHT_FX_KEY, enabled ? '1' : '0');
      renderer.setDaylightFxEnabled(enabled);
    },
    isContinuousBuild: () => continuousBuild,
    setContinuousBuild: (enabled) => {
      continuousBuild = enabled;
    },
    isRoadBrushMode: () => roadBrushMode,
    setRoadBrushMode: (enabled) => {
      roadBrushMode = enabled;
    },
    getBuildingThumb: (type, level) => buildingThumbs.getThumbnail(type, level),
    onCenterCamera: centerOnTown,
    onPanToGrid: (gx, gy) => {
      camera.centerOnGrid(gx, gy);
    },
    onZoomStep: (factor) => {
      camera.zoomAtSmooth(camera.viewportW * 0.5, camera.viewportH * 0.5, factor);
    },
    onDemolishBuilding: (gx, gy) => {
      demolishAt(state, bus, gx, gy, cancelTownieJob);
    },
    onUpgradeBuilding: (buildingId) => {
      upgradeBuilding(state, bus, buildingId);
    },
    onSetBuildingRecipe: (buildingId, recipeId) => {
      setBuildingRecipe(state, bus, buildingId, recipeId);
    },
    onSetSlotRecipe: (buildingId, slotIdx, recipeId) => {
      setBuildingSlotRecipe(state, bus, buildingId, slotIdx, recipeId);
    },
    onSetTargetWorkers: (buildingId, target) => {
      setBuildingTargetWorkers(state, bus, buildingId, target);
    },
    onDiscardResource: (res, amount) => {
      discardResource(state, bus, res, amount);
    },
    onSetResourceCap: (res, cap) => {
      setCustomResourceCap(state, bus, res, cap);
    },
    onToggleResourceCapAuto: (res) => {
      toggleResourceCapAuto(state, bus, res);
    },
    onSetManualResourceCap: (res, cap) => {
      setCustomResourceCap(state, bus, res, cap);
    },
    onManualTrade: (res, side, amount) => {
      executeManualTrade(state, bus, res, side, amount);
    },
    onExecuteTradeCart: (cart, merchantId) => executeTradeCart(state, bus, cart, merchantId),
    onDispatchExpedition: (cart) => dispatchExpedition(state, bus, cart),
    onSetAutoTradeRule: (res, sellAbove, buyBelow) => {
      setAutoTradeRule(state, bus, res, { sellAbove, buyBelow });
    },
    onToggleAutoTradeRuleEnabled: (res) => toggleAutoTradeRuleEnabled(state, bus, res),
    onToggleRequestedResource: (res) => toggleRequestedResource(state, bus, res),
    onSetAutoExpeditionEnabled: (enabled) => setAutoExpeditionEnabled(state, bus, enabled),
    onSetAutoExpeditionReserveGold: (gold) => setAutoExpeditionReserveGold(state, bus, gold),
    onSetAutoExpeditionRule: (mode, res, threshold) =>
      setAutoExpeditionRule(state, bus, mode, res, threshold),
    onRepairBuilding: (buildingId) => {
      repairDamagedBuilding(state, bus, buildingId);
    },
    onCancelUpgrade: (buildingId) => {
      cancelBuildingUpgrade(state, bus, buildingId, cancelTownieJob);
    },
    onSetBarracksSoldierTarget: (barracksId, cls, target) => {
      setBarracksSoldierTarget(state, bus, barracksId, cls, target);
    },
    onSetDefenseRallyDir: (dir) => {
      setDefenseRallyDir(state, bus, dir);
    },
    onSetWatchtowerGarrisonMode: (towerId, mode) => {
      setWatchtowerGarrisonMode(state, bus, towerId, mode);
    },
    onRepairAllWalls: () => {
      repairDamagedWallsBatch(state, bus);
    },
    onPayRaidTribute: () => payRaidTribute(state, bus),
    onChooseFestival: (id) => {
      const ok = chooseSeasonalFestival(state, bus, id);
      if (ok) recalculateTargetHappiness(state);
      return ok;
    },
    onUnlockCharter: (id) => {
      const ok = unlockCharter(state, bus, id);
      if (ok) recalculateTargetHappiness(state);
      return ok;
    },
    onSetDecree: (id) => {
      const ok = setActiveDecree(state, bus, id);
      if (ok) recalculateTargetHappiness(state);
      return ok;
    },
    onTogglePeaceMode: (peace) => {
      setPeaceMode(state, bus, peace);
    },
    onToggleAlarm: () => {
      toggleDefenseAlarm(state, bus);
    },
    getPerfStats: () => loop.getPerfStats(),
    getSelection: () => ({
      buildingId: selectedBuildingId,
      townieId: selectedTownieId,
      tile: selectedTile,
    }),
    onSelectBuilding: (buildingId) => {
      selectedBuildingId = buildingId;
      selectedTownieId = null;
      selectedTile = null;
      bus.emit('selection:changed', { buildingId: selectedBuildingId, townieId: null });
    },
    clearSelection: () => {
      selectedBuildingId = null;
      selectedTownieId = null;
      selectedTile = null;
      bus.emit('selection:changed', { buildingId: null, townieId: null });
    },
    getBuildBannerState: () => computeBuildBannerState(state, toolMode, preview),
    onConfirmBuild: confirmCurrentBuild,
    onResetBuildPreview: () => {
      clearPreview();
      spawnCenterPreviewForBuilding(toolMode);
    },
    onNudgeBuildPreview: (dx, dy) => {
      if (toolMode.kind !== 'build') return;
      if (isLineDragType(toolMode.buildingType)) {
        const cur = preview.roadCursor ?? preview.roadStart ?? { x: Math.floor(state.mapSize * 0.5), y: Math.floor(state.mapSize * 0.5) };
        const next = {
          x: Math.max(0, Math.min(state.mapSize - 1, cur.x + dx)),
          y: Math.max(0, Math.min(state.mapSize - 1, cur.y + dy)),
        };
        preview.roadCursor = next;
        if (preview.roadStart) {
          preview.roadEnd = { ...next };
          preview.roadPlan = computeLinePlan(toolMode.buildingType, preview.roadStart, preview.roadEnd);
        }
        return;
      }
      if (!preview.buildingAnchor) return;
      const def = BUILDINGS[toolMode.buildingType];
      preview.buildingAnchor = {
        x: Math.max(0, Math.min(state.mapSize - def.width, preview.buildingAnchor.x + dx)),
        y: Math.max(0, Math.min(state.mapSize - def.height, preview.buildingAnchor.y + dy)),
      };
    },
    onEnterGame: () => {
      isPlaying = true;
      renderer.markTerrainDirty();
      minimap.invalidate();
      loop.start();
    },
    onExitToHome: () => {
      isPlaying = false;
      loop.stop();
      pointerMgr.resetPointers();
      keyboardShortcuts?.clearHeld();
      toolMode = { kind: 'inspect' };
      clearPreview();
      hoverTile = null;
      hoverWorld = null;
      selectedBuildingId = null;
      selectedTownieId = null;
      selectedTile = null;
      syncQuickConfirmPill(false, state, toolMode, preview, camera);
      renderer.clearFrameResources();
      renderer.clearScreen(ctx, camera.viewportW, camera.viewportH);
      minimap.invalidate();
    },
  });

  bus.on('terrain:dirty', (payload) => {
    if (!payload?.minimapOnly) {
      renderer.markTerrainDirty(payload?.gx, payload?.gy);
    }
    minimap.invalidate();
    invalidateEconomyTileCache(state);
    invalidateForestTileCache(state);
  });

  const minimapToggle = document.getElementById('btn-minimap-toggle');
  const minimapArrow = document.getElementById('minimap-toggle-arrow');
  const toggleMinimapCollapse = () => {
    sound.playClick();
    if (!minimapWrap) return;
    const next = minimapWrap.classList.toggle('collapsed');
    if (minimapArrow) minimapArrow.textContent = next ? '▸' : '▾';
  };
  minimapToggle?.addEventListener('click', toggleMinimapCollapse);

  keyboardShortcuts = new KeyboardShortcuts({
    isPlaying: () => isPlaying,
    getSpeed: () => loop.getSpeed(),
    setSpeed: (sp) => {
      sound.playClick();
      loop.setSpeed(sp);
      hud.syncSpeedButtons();
    },
    onEscape: () => {
      if (hud.handleEscapeKey()) return;
      if (!isPlaying) return;
      if (toolMode.kind !== 'inspect') {
        toolMode = { kind: 'inspect' };
        clearPreview();
        hud.refreshDockActiveState();
        return;
      }
      if (selectedBuildingId || selectedTownieId || selectedTile) {
        selectedBuildingId = null;
        selectedTownieId = null;
        selectedTile = null;
        bus.emit('selection:changed', { buildingId: null, townieId: null });
      }
    },
    onToggleBuildCatalog: () => hud.toggleBuildCatalog(),
    onEnter: () => {
      if (toolMode.kind === 'build') {
        confirmCurrentBuild();
        hud.refreshDockActiveState();
      }
    },
    onToggleMinimap: toggleMinimapCollapse,
    onCenterCamera: () => {
      sound.playClick();
      centerOnTown();
    },
  });

  if (minimapCanvas) {
    let draggingMini = false;
    const panFromEvent = (ev: PointerEvent) => {
      const { gx, gy } = minimap.clientToGrid(minimapCanvas, ev.clientX, ev.clientY, state.mapSize);
      camera.centerOnGrid(gx, gy);
    };
    minimapCanvas.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      draggingMini = true;
      minimapCanvas.setPointerCapture(ev.pointerId);
      panFromEvent(ev);
    });
    minimapCanvas.addEventListener('pointermove', (ev) => {
      if (!draggingMini) return;
      ev.stopPropagation();
      panFromEvent(ev);
    });
    const endMini = (ev: PointerEvent) => {
      if (!draggingMini) return;
      draggingMini = false;
      try {
        minimapCanvas.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };
    minimapCanvas.addEventListener('pointerup', endMini);
    minimapCanvas.addEventListener('pointercancel', endMini);
  }

  updater.initServiceWorker();
  updater.checkForUpdates();
}

bootstrap();
