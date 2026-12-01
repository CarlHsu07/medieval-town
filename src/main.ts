import './style.css';
import { GameState, GridPoint, NewGameOptions, ToolMode } from './core/types';
import { EventBus } from './core/EventBus';
import { GameLoop } from './core/GameLoop';
import { MessageLog } from './core/MessageLog';
import { UpdateManager } from './core/UpdateManager';
import { SoundSynth } from './audio/SoundSynth';
import { createInitialGameState } from './simulation/GameState';
import { BUILDINGS } from './simulation/ResourceDef';
import {
  checkPlacement,
  demolishAt,
  isRoadBuildingType,
  placeBuilding,
  placeRoadBatch,
  tickEnvironmentRegrowth,
} from './simulation/BuildingSystem';
import { cancelTownieJob, tickTownies } from './simulation/TownieAI';
import { tickEconomy } from './simulation/EconomySystem';
import { worldToGridFloat } from './world/IsoMath';
import { getTile, isInBounds } from './world/WorldMap';
import { planRoadPath } from './world/Pathfinder';
import { Camera2D } from './render/Camera2D';
import { BuildPreviewState, IsoRenderer } from './render/IsoRenderer';
import { PointerManager } from './input/PointerManager';
import { AUTOSAVE_SLOT, saveToSlot } from './storage/SaveManager';
import { HudController } from './ui/HudController';

const POWER_SAVER_KEY = 'medieval_town_power_saver_v1';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('HTML5 Canvas 2D context not available');

  const bus = new EventBus();
  const messageLog = new MessageLog();
  const sound = new SoundSynth();
  const updater = new UpdateManager();

  let state: GameState = createInitialGameState();
  let toolMode: ToolMode = { kind: 'inspect' };
  let hoverTile: GridPoint | null = null;
  let selectedBuildingId: string | null = null;
  let selectedTownieId: string | null = null;
  let lastAutoSaveDay = 1;
  let powerSaver = false;
  let isPlaying = false;

  const preview: BuildPreviewState = {
    buildingAnchor: null,
    roadStart: null,
    roadEnd: null,
    roadPlan: null,
  };

  const clearPreview = () => {
    preview.buildingAnchor = null;
    preview.roadStart = null;
    preview.roadEnd = null;
    preview.roadPlan = null;
  };

  try {
    powerSaver = localStorage.getItem(POWER_SAVER_KEY) === '1';
  } catch {
    powerSaver = false;
  }

  const camera = new Camera2D();
  const renderer = new IsoRenderer();
  renderer.setPowerSaver(powerSaver);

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
  ): GridPoint => {
    const f = worldToGridFloat(worldX, worldY);
    const ax =
      width === 1
        ? Math.floor(f.x)
        : Math.round(f.x - width * 0.5);
    const ay =
      height === 1
        ? Math.floor(f.y)
        : Math.round(f.y - height * 0.5);
    return {
      x: Math.max(0, Math.min(state.mapSize - width, ax)),
      y: Math.max(0, Math.min(state.mapSize - height, ay)),
    };
  };

  const spawnCenterPreviewForBuilding = (mode: ToolMode) => {
    if (mode.kind !== 'build' || isRoadBuildingType(mode.buildingType)) return;
    const def = BUILDINGS[mode.buildingType];
    const centerWorld = camera.screenToWorld(camera.viewportW * 0.5, camera.viewportH * 0.45);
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
  };

  resizeCanvas();
  centerOnTown();
  window.addEventListener('resize', resizeCanvas);

  bus.on('terrain:dirty', () => renderer.markTerrainDirty());
  bus.on('floating:spawn', ({ gx, gy, text, color }) => {
    renderer.spawnFloatingText(gx, gy, text, color);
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

    if (isRoadBuildingType(toolMode.buildingType)) {
      if (preview.roadPlan && preview.roadPlan.reachable && preview.roadPlan.newTiles.length > 0) {
        placeRoadBatch(
          state,
          bus,
          preview.roadPlan.tiles,
          toolMode.buildingType === 'cobble_road' ? 'cobble_road' : 'road'
        );
        clearPreview();
      }
      return;
    }

    if (preview.buildingAnchor) {
      const ok = placeBuilding(
        state,
        bus,
        toolMode.buildingType,
        preview.buildingAnchor.x,
        preview.buildingAnchor.y
      );
      if (ok) {
        clearPreview();
      }
    }
  };

  const loop = new GameLoop(
    (dt) => {
      if (!isPlaying) return;
      state.tick += 1;
      tickEnvironmentRegrowth(state, dt);
      tickTownies(state, bus, dt);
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
        selectedTownieId
      );
    }
  );
  loop.setPowerSaver(powerSaver);

  new PointerManager(canvas, camera, {
    onHoverTile: (tile) => {
      hoverTile = tile;
      if (
        toolMode.kind === 'build' &&
        isRoadBuildingType(toolMode.buildingType) &&
        preview.roadStart &&
        !preview.roadEnd &&
        tile &&
        isInBounds(tile.x, tile.y, state.mapSize)
      ) {
        const tier = toolMode.buildingType === 'cobble_road' ? 2 : 1;
        preview.roadPlan = planRoadPath(state, preview.roadStart, tile, tier);
      }
    },
    onRightClick: () => {
      if (toolMode.kind !== 'inspect') {
        toolMode = { kind: 'inspect' };
        clearPreview();
        hud.refreshDockActiveState();
      }
    },
    shouldDragPreview: (worldX, worldY) => {
      if (
        !isPlaying ||
        toolMode.kind !== 'build' ||
        isRoadBuildingType(toolMode.buildingType) ||
        !preview.buildingAnchor
      ) {
        return false;
      }
      const def = BUILDINGS[toolMode.buildingType];
      const f = worldToGridFloat(worldX, worldY);
      return (
        f.x >= preview.buildingAnchor.x - 0.35 &&
        f.x <= preview.buildingAnchor.x + def.width + 0.35 &&
        f.y >= preview.buildingAnchor.y - 0.35 &&
        f.y <= preview.buildingAnchor.y + def.height + 0.35
      );
    },
    onDragPreview: (worldX, worldY) => {
      if (toolMode.kind !== 'build' || isRoadBuildingType(toolMode.buildingType)) return;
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
    onTapWorld: (worldX, worldY, tile) => {
      if (!isPlaying) return;
      if (toolMode.kind === 'build') {
        if (isRoadBuildingType(toolMode.buildingType)) {
          if (!isInBounds(tile.x, tile.y, state.mapSize)) return;
          const t = getTile(state, tile.x, tile.y);
          if (!t || t.terrain === 'water' || t.terrain === 'stone' || t.buildingId !== null) {
            bus.emit('log:message', { message: '無法在該處鋪設道路，請選擇空地', category: 'alert' });
            sound.playAlert();
            return;
          }
          const tier = toolMode.buildingType === 'cobble_road' ? 2 : 1;
          if (!preview.roadStart) {
            preview.roadStart = { ...tile };
            preview.roadEnd = null;
            preview.roadPlan = planRoadPath(state, tile, tile, tier);
            sound.playClick();
          } else {
            preview.roadEnd = { ...tile };
            preview.roadPlan = planRoadPath(state, preview.roadStart, preview.roadEnd, tier);
            sound.playClick();
          }
          hud.refreshDockActiveState();
          return;
        }

        const def = BUILDINGS[toolMode.buildingType];
        preview.buildingAnchor = computeAnchorFromWorld(worldX, worldY, def.width, def.height);
        sound.playClick();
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
      if (selectedBuildingId || selectedTownieId) {
        sound.playClick();
      }
      bus.emit('selection:changed', {
        buildingId: selectedBuildingId,
        townieId: selectedTownieId,
      });
    },
  });

  window.addEventListener('keydown', (e) => {
    if (!isPlaying) return;
    if (e.key === 'Escape') {
      toolMode = { kind: 'inspect' };
      clearPreview();
      selectedBuildingId = null;
      selectedTownieId = null;
      hud.closeDialog();
      hud.closeModal();
      hud.refreshDockActiveState();
      bus.emit('selection:changed', { buildingId: null, townieId: null });
    } else if (e.key === 'Enter' && toolMode.kind === 'build') {
      confirmCurrentBuild();
      hud.refreshDockActiveState();
    } else if (e.key === ' ') {
      e.preventDefault();
      loop.setSpeed(loop.getSpeed() === 0 ? 1 : 0);
      hud.refresh();
    }
  });

  const hud = new HudController(bus, messageLog, sound, updater, {
    getState: () => state,
    setState: (next) => {
      state = next;
      lastAutoSaveDay = state.day;
      selectedBuildingId = null;
      selectedTownieId = null;
      clearPreview();
      renderer.markTerrainDirty();
      centerOnTown();
      bus.emit('selection:changed', { buildingId: null, townieId: null });
      bus.emit('hud:update');
    },
    startNewGame: (options: NewGameOptions) => {
      state = createInitialGameState(options);
      lastAutoSaveDay = 1;
      selectedBuildingId = null;
      selectedTownieId = null;
      toolMode = { kind: 'inspect' };
      clearPreview();
      messageLog.clear();
      renderer.markTerrainDirty();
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
        bus.emit('selection:changed', { buildingId: null, townieId: null });
      }
    },
    getSpeed: () => loop.getSpeed(),
    setSpeed: (s) => loop.setSpeed(s),
    isPowerSaver: () => powerSaver,
    setPowerSaver: (enabled) => {
      powerSaver = enabled;
      try {
        localStorage.setItem(POWER_SAVER_KEY, enabled ? '1' : '0');
      } catch {
        // ignore
      }
      loop.setPowerSaver(enabled);
      renderer.setPowerSaver(enabled);
      resizeCanvas();
    },
    onCenterCamera: centerOnTown,
    onPanToGrid: (gx, gy) => {
      camera.centerOnGrid(gx, gy);
    },
    onZoomStep: (factor) => {
      camera.zoomAt(camera.viewportW * 0.5, camera.viewportH * 0.5, factor);
    },
    onDemolishBuilding: (gx, gy) => {
      demolishAt(state, bus, gx, gy, cancelTownieJob);
    },
    getSelection: () => ({ buildingId: selectedBuildingId, townieId: selectedTownieId }),
    clearSelection: () => {
      selectedBuildingId = null;
      selectedTownieId = null;
      bus.emit('selection:changed', { buildingId: null, townieId: null });
    },
    getBuildBannerState: () => {
      if (toolMode.kind === 'demolish') {
        return {
          text: '拆除模式：點選建築或道路移除',
          canConfirm: false,
          showConfirm: false,
          confirmLabel: '確認',
          showReset: false,
          showNudge: false,
        };
      }
      if (toolMode.kind !== 'build') {
        return {
          text: '',
          canConfirm: false,
          showConfirm: false,
          confirmLabel: '確認',
          showReset: false,
          showNudge: false,
        };
      }

      if (isRoadBuildingType(toolMode.buildingType)) {
        const def = BUILDINGS[toolMode.buildingType];
        if (!preview.roadStart) {
          return {
            text: `${def.icon} 請先點選地圖設定「起點」`,
            canConfirm: false,
            showConfirm: false,
            confirmLabel: '確認鋪設',
            showReset: false,
            showNudge: false,
          };
        }
        if (!preview.roadEnd) {
          return {
            text: `${def.icon} 起點已定，請點選「終點」`,
            canConfirm: false,
            showConfirm: false,
            confirmLabel: '確認鋪設',
            showReset: true,
            showNudge: false,
          };
        }
        const plan = preview.roadPlan;
        if (!plan || !plan.reachable) {
          return {
            text: `${def.icon} 起訖點間有障礙無法連通`,
            canConfirm: false,
            showConfirm: true,
            confirmLabel: '✅ 確認鋪設',
            showReset: true,
            showNudge: false,
          };
        }
        if (plan.newTiles.length === 0) {
          return {
            text: `${def.icon} 此路徑皆已鋪設完成`,
            canConfirm: false,
            showConfirm: true,
            confirmLabel: '✅ 確認鋪設',
            showReset: true,
            showNudge: false,
          };
        }
        const affordable =
          state.resources.gold >= plan.totalCost && state.resources.stone >= plan.stoneCost;
        const costText =
          plan.stoneCost > 0 ? `💰${plan.totalCost} 🪨${plan.stoneCost}` : `💰${plan.totalCost}`;
        return {
          text: affordable
            ? `${def.icon} 規劃 ${plan.newTiles.length} 格 (${costText})`
            : `${def.icon} 資源不足 (需 ${costText})`,
          canConfirm: affordable,
          showConfirm: true,
          confirmLabel: '✅ 確認鋪設',
          showReset: true,
          showNudge: false,
        };
      }

      const def = BUILDINGS[toolMode.buildingType];
      if (!preview.buildingAnchor) {
        return {
          text: `${def.icon} 點地圖預覽「${def.name}」位置`,
          canConfirm: false,
          showConfirm: false,
          confirmLabel: '✅ 確認建造',
          showReset: false,
          showNudge: false,
        };
      }

      const check = checkPlacement(
        state,
        toolMode.buildingType,
        preview.buildingAnchor.x,
        preview.buildingAnchor.y
      );
      return {
        text: check.ok
          ? `${def.icon} ${def.name} 可建造`
          : `${def.icon} ${check.reason ?? '地塊受阻'}`,
        canConfirm: check.ok,
        showConfirm: true,
        confirmLabel: '✅ 確認建造',
        showReset: false,
        showNudge: true,
      };
    },
    onConfirmBuild: confirmCurrentBuild,
    onResetBuildPreview: clearPreview,
    onNudgeBuildPreview: (dx, dy) => {
      if (toolMode.kind !== 'build' || !preview.buildingAnchor) return;
      const def = BUILDINGS[toolMode.buildingType];
      preview.buildingAnchor = {
        x: Math.max(0, Math.min(state.mapSize - def.width, preview.buildingAnchor.x + dx)),
        y: Math.max(0, Math.min(state.mapSize - def.height, preview.buildingAnchor.y + dy)),
      };
    },
    onEnterGame: () => {
      isPlaying = true;
    },
    onExitToHome: () => {
      isPlaying = false;
      toolMode = { kind: 'inspect' };
      clearPreview();
      selectedBuildingId = null;
      selectedTownieId = null;
    },
  });

  updater.initServiceWorker();
  updater.checkForUpdates();
  loop.start();
}

bootstrap();
