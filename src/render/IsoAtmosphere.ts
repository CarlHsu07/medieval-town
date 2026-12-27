import { GameState } from '../core/types';
import { gridCenterToWorld } from '../world/IsoMath';
import { getTile } from '../world/WorldMap';

export interface DaylightAtmosphere {
  tintColor: string | null;
  tintAlpha: number;
  warmGlowFactor: number;
  isEveningOrNight: boolean;
}

/**
 * Pure computation of the diurnal daylight tint & lantern warm-glow multiplier.
 * Strictly capped at <= 0.24 tint alpha so buildings and roads stay effortlessly readable at night.
 */
export function computeDaylightAtmosphere(
  dayProgress: number,
  enabled: boolean,
  powerSaver: boolean
): DaylightAtmosphere {
  if (!enabled || powerSaver || !Number.isFinite(dayProgress)) {
    return { tintColor: null, tintAlpha: 0, warmGlowFactor: 0.22, isEveningOrNight: false };
  }
  const p = ((dayProgress % 1) + 1) % 1;

  // Dawn (0.00 -> 0.14): gentle rose-amber sunrise fading to clear day
  if (p < 0.14) {
    const t = 1 - p / 0.14;
    const alpha = Math.min(0.11, t * 0.11);
    return {
      tintColor: `rgba(255, 196, 134, ${alpha.toFixed(3)})`,
      tintAlpha: alpha,
      warmGlowFactor: 0.22 + t * 0.18,
      isEveningOrNight: false,
    };
  }

  // Clear midday (0.14 -> 0.64)
  if (p < 0.64) {
    return { tintColor: null, tintAlpha: 0, warmGlowFactor: 0.2, isEveningOrNight: false };
  }

  // Golden hour dusk (0.64 -> 0.80)
  if (p < 0.8) {
    const t = (p - 0.64) / 0.16;
    const bell = Math.sin(t * Math.PI);
    const alpha = Math.min(0.16, bell * 0.15 + t * 0.04);
    const r = Math.round(236 - t * 140);
    const g = Math.round(138 - t * 80);
    const b = Math.round(58 + t * 44);
    return {
      tintColor: `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`,
      tintAlpha: alpha,
      warmGlowFactor: 0.24 + t * 0.34,
      isEveningOrNight: t > 0.35,
    };
  }

  // Soft moonlit night (0.80 -> 1.00), easing back toward dawn at end
  const nt = (p - 0.8) / 0.2;
  const bell = Math.sin(nt * Math.PI);
  const alpha = Math.min(0.24, 0.1 + bell * 0.14);
  return {
    tintColor: `rgba(18, 32, 66, ${alpha.toFixed(3)})`,
    tintAlpha: alpha,
    warmGlowFactor: 0.45 + bell * 0.18,
    isEveningOrNight: true,
  };
}

export function drawWaterSparkles(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  minGx: number,
  maxGx: number,
  minGy: number,
  maxGy: number,
  timeSec: number
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.62)';
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';

  for (let ty = minGy; ty <= maxGy; ty++) {
    for (let tx = minGx; tx <= maxGx; tx++) {
      const tile = getTile(state, tx, ty);
      if (!tile || tile.terrain !== 'water') continue;
      // Sparse deterministic sparkle cadence so only ~22% of visible water tiles glisten at once
      const wave = Math.sin(timeSec * 2.4 + tx * 2.13 + ty * 3.17);
      if (wave < 0.58) continue;
      const c = gridCenterToWorld(tx, ty);
      const a = (wave - 0.58) / 0.42;
      const sx = c.x + Math.sin(tx * 4.7 + ty) * 10;
      const sy = c.y + Math.cos(ty * 3.9 - tx) * 4;
      ctx.globalAlpha = a * 0.65;
      ctx.beginPath();
      ctx.moveTo(sx - 3.5, sy);
      ctx.lineTo(sx + 3.5, sy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawScreenAtmosphereTint(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  atmo: DaylightAtmosphere
): void {
  if (!atmo.tintColor || atmo.tintAlpha <= 0.002) return;
  ctx.save();
  ctx.fillStyle = atmo.tintColor;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
