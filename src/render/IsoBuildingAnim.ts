import { BuildingInstance, BuildingType, clampBuildingLevel } from '../core/types';
import { poly, pt } from './sprites/ArchitecturalForms';
import { getWindmillTowerHeight } from './sprites/FoodWorkshopSprites';

export type ArtisanWorkKind = 'hammer' | 'farm' | 'craft' | 'civic';

interface ArtisanSpec {
  gx: number;
  gy: number;
  kind: ArtisanWorkKind;
  tunic: string;
  spark?: 'fire' | 'wood' | 'steam';
}

const ARTISAN_SPECS: Partial<Record<BuildingType, ArtisanSpec>> = {
  // Heavy striking / chopping / mining / carpentry
  woodcutter: { gx: 0.56, gy: 0.86, kind: 'hammer', tunic: '#4d7c0f', spark: 'wood' },
  sawmill: { gx: 1.38, gy: 1.18, kind: 'hammer', tunic: '#854d0e', spark: 'wood' },
  quarry: { gx: 1.18, gy: 1.48, kind: 'hammer', tunic: '#64748b', spark: 'wood' },
  iron_mine: { gx: 1.12, gy: 1.38, kind: 'hammer', tunic: '#475569', spark: 'fire' },
  gold_mine: { gx: 1.12, gy: 1.38, kind: 'hammer', tunic: '#b45309', spark: 'fire' },
  blacksmith: { gx: 1.54, gy: 1.24, kind: 'hammer', tunic: '#334155', spark: 'fire' },
  smelter: { gx: 1.36, gy: 1.38, kind: 'hammer', tunic: '#7c2d12', spark: 'fire' },
  armory: { gx: 1.36, gy: 1.36, kind: 'hammer', tunic: '#991b1b', spark: 'fire' },
  goldsmith: { gx: 1.34, gy: 1.44, kind: 'hammer', tunic: '#1e3a8a', spark: 'fire' },
  furniture_shop: { gx: 1.42, gy: 1.24, kind: 'hammer', tunic: '#9a3412', spark: 'wood' },
  wheelwright: { gx: 1.28, gy: 1.4, kind: 'hammer', tunic: '#78350f', spark: 'wood' },
  repair_workshop: { gx: 0.64, gy: 0.82, kind: 'hammer', tunic: '#a16207', spark: 'wood' },

  // Farming, herding, tending, fishing, hunting
  farm: { gx: 1.28, gy: 1.46, kind: 'farm', tunic: '#ca8a04' },
  vineyard: { gx: 1.16, gy: 1.48, kind: 'farm', tunic: '#6b21a8' },
  herb_garden: { gx: 1.02, gy: 1.36, kind: 'farm', tunic: '#15803d' },
  apiary: { gx: 0.56, gy: 0.78, kind: 'farm', tunic: '#d97706' },
  dairy_farm: { gx: 1.1, gy: 1.32, kind: 'farm', tunic: '#1d4ed8' },
  sheep_farm: { gx: 1.02, gy: 1.38, kind: 'farm', tunic: '#4d7c0f' },
  pig_farm: { gx: 1.28, gy: 1.32, kind: 'farm', tunic: '#9a3412' },
  clay_pit: { gx: 0.92, gy: 1.48, kind: 'farm', tunic: '#b45309' },
  fisherman: { gx: 0.68, gy: 0.62, kind: 'farm', tunic: '#0369a1' },
  hunter_lodge: { gx: 0.64, gy: 0.82, kind: 'farm', tunic: '#166534' },
  compost_yard: { gx: 0.64, gy: 0.76, kind: 'farm', tunic: '#57534e' },

  // Food, kilns, textile, leather, craft workshops
  windmill: { gx: 0.82, gy: 1.54, kind: 'craft', tunic: '#d4c5a9' },
  bakery: { gx: 1.14, gy: 1.46, kind: 'craft', tunic: '#f5f0e1', spark: 'steam' },
  brewery: { gx: 1.36, gy: 1.28, kind: 'craft', tunic: '#b45309', spark: 'steam' },
  winery: { gx: 1.36, gy: 1.32, kind: 'craft', tunic: '#7e22ce' },
  cheese_dairy: { gx: 1.3, gy: 1.34, kind: 'craft', tunic: '#2563eb' },
  butcher: { gx: 1.12, gy: 1.48, kind: 'craft', tunic: '#dc2626' },
  smokehouse: { gx: 1.36, gy: 1.38, kind: 'craft', tunic: '#7c2d12', spark: 'steam' },
  charcoal_kiln: { gx: 0.68, gy: 0.82, kind: 'craft', tunic: '#374151', spark: 'steam' },
  pottery_kiln: { gx: 1.32, gy: 1.34, kind: 'craft', tunic: '#c2410c', spark: 'steam' },
  weaver: { gx: 1.32, gy: 1.32, kind: 'craft', tunic: '#0d9488' },
  tailor: { gx: 1.28, gy: 1.44, kind: 'craft', tunic: '#4f46e5' },
  tannery: { gx: 1.12, gy: 1.42, kind: 'craft', tunic: '#78350f' },
  cobbler: { gx: 1.22, gy: 1.44, kind: 'craft', tunic: '#15803d' },
  basket_shop: { gx: 0.54, gy: 0.82, kind: 'craft', tunic: '#a16207' },
  chandler: { gx: 0.62, gy: 0.8, kind: 'craft', tunic: '#d97706', spark: 'steam' },
  soap_works: { gx: 0.62, gy: 0.8, kind: 'craft', tunic: '#0284c7', spark: 'steam' },
  fletcher: { gx: 0.56, gy: 0.82, kind: 'craft', tunic: '#166534' },

  // Markets, trade, civic, military
  market: { gx: 1.22, gy: 1.38, kind: 'civic', tunic: '#b91c1c' },
  trading_post: { gx: 1.06, gy: 1.46, kind: 'civic', tunic: '#1d4ed8' },
  river_dock: { gx: 1.12, gy: 1.32, kind: 'civic', tunic: '#0369a1' },
  tavern: { gx: 1.18, gy: 1.48, kind: 'civic', tunic: '#991b1b' },
  town_hall: { gx: 1.04, gy: 1.54, kind: 'civic', tunic: '#7e22ce' },
  exchequer: { gx: 1.08, gy: 1.52, kind: 'civic', tunic: '#1e3a8a' },
  infirmary: { gx: 1.04, gy: 1.52, kind: 'civic', tunic: '#f8fafc' },
  herbary: { gx: 0.64, gy: 0.8, kind: 'civic', tunic: '#15803d' },
  bathhouse: { gx: 1.12, gy: 1.54, kind: 'craft', tunic: '#0ea5e9', spark: 'steam' },
  fire_tower: { gx: 0.62, gy: 0.86, kind: 'civic', tunic: '#dc2626' },
  barracks: { gx: 2.02, gy: 2.06, kind: 'hammer', tunic: '#b91c1c' },
  church: { gx: 1.04, gy: 1.5, kind: 'civic', tunic: '#475569' },
  cathedral: { gx: 1.56, gy: 2.58, kind: 'civic', tunic: '#334155' },
};

const HEARTH_GLOW_TYPES = new Set<BuildingType>([
  'blacksmith',
  'smelter',
  'bakery',
  'pottery_kiln',
  'charcoal_kiln',
  'smokehouse',
  'armory',
  'goldsmith',
]);

function drawWindmillRotatingSails(
  ctx: CanvasRenderingContext2D,
  hubX: number,
  hubY: number,
  angle: number,
  sailLen = 34
): void {
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const ang = angle + (i * Math.PI) / 2;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const px = -dy;
    const py = dx;
    const len = sailLen;

    const p0: [number, number] = [hubX + dx * 6, hubY + dy * 6];
    const p1: [number, number] = [hubX + dx * len, hubY + dy * len];
    const p2: [number, number] = [p1[0] + px * 8.5, p1[1] + py * 8.5];
    const p3: [number, number] = [p0[0] + px * 7.5, p0[1] + py * 7.5];

    poly(ctx, [p0, p1, p2, p3]);
    ctx.fillStyle = '#f6ecd4';
    ctx.fill();
    ctx.strokeStyle = '#6c4724';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    for (let s = 1; s <= 4; s++) {
      const f = s / 5;
      const sx = p0[0] + (p1[0] - p0[0]) * f;
      const sy = p0[1] + (p1[1] - p0[1]) * f;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + px * 8, sy + py * 8);
      ctx.stroke();
    }

    ctx.strokeStyle = '#4e2f16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hubX, hubY);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
  }

  ctx.fillStyle = '#3b2412';
  ctx.strokeStyle = '#f6d57a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(hubX, hubY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawWindPumpRotatingWheel(
  ctx: CanvasRenderingContext2D,
  wcX: number,
  wcY: number,
  angle: number,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(wcX, wcY);
  ctx.scale(0.84, 1.18);

  // Outer iron-banded wooden wheel rim
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating wooden spokes + exterior water paddles
  for (let i = 0; i < 8; i++) {
    const a = angle + (i * Math.PI) / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    ctx.strokeStyle = '#a8703b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(c * 14, s * 14);
    ctx.stroke();

    ctx.strokeStyle = '#5c381a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c * 12.5, s * 12.5);
    ctx.lineTo(c * 16.5, s * 16.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#4e3119';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Animated water droplets splashing beneath rotating wheel
  ctx.save();
  ctx.fillStyle = '#e0f2fe';
  for (let i = 0; i < 4; i++) {
    const ph = (timeSec * 3.8 + i * 0.25) % 1;
    const dx = -8 + i * 5.2 + Math.sin(ph * Math.PI) * 2;
    const dy = 14 + Math.sin(ph * Math.PI) * -5 + ph * 4;
    ctx.globalAlpha = 1 - ph * 0.7;
    ctx.beginPath();
    ctx.arc(wcX + dx, wcY + dy, 1.8 + (1 - ph) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMountainBeaconLiveFlame(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  timeSec: number,
  seed: number
): void {
  const sway1 = Math.sin(timeSec * 7.2 + seed) * 2.4;
  const sway2 = Math.cos(timeSec * 9.5 + seed * 1.7) * 1.8;
  const stretch = 1 + Math.sin(timeSec * 11 + seed) * 0.1;

  ctx.save();
  // Outer crimson-orange flame tongue
  ctx.fillStyle = '#ea580c';
  poly(ctx, [
    [fx - 10, fy + 2],
    [fx - 7 + sway2 * 0.5, fy - 12 * stretch],
    [fx - 2 + sway1, fy - 25 * stretch],
    [fx + 3 + sway2, fy - 16 * stretch],
    [fx + 7 - sway1 * 0.6, fy - 22 * stretch],
    [fx + 10, fy + 2],
  ]);
  ctx.fill();

  // Mid bright-gold flame
  ctx.fillStyle = '#facc15';
  poly(ctx, [
    [fx - 6, fy + 1],
    [fx - 2 + sway1 * 0.6, fy - 15 * stretch],
    [fx + 2 + sway2 * 0.6, fy - 17 * stretch],
    [fx + 6, fy + 1],
  ]);
  ctx.fill();

  // White-hot inner core
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.ellipse(fx + sway2 * 0.3, fy - 3.5, 3.2, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rising glowing sparks
  for (let i = 0; i < 3; i++) {
    const p = (timeSec * 1.3 + i * 0.33 + seed * 0.1) % 1;
    const sx = fx + Math.sin(timeSec * 4 + i * 2.1) * 7;
    const sy = fy - 14 - p * 24;
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.fillStyle = i === 0 ? '#fef08a' : '#fb923c';
    ctx.beginPath();
    ctx.arc(sx, sy, 1.3 * (1 - p * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWorkingArtisan(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  spec: ArtisanSpec,
  timeSec: number,
  seed: number
): void {
  const [baseX, baseY] = pt(ax, ay, spec.gx, spec.gy, 0);
  const phase = timeSec * (spec.kind === 'hammer' ? 7.5 : spec.kind === 'farm' ? 2.4 : 4.2) + seed;
  const paceX = spec.kind === 'farm' ? Math.sin(phase * 0.65) * 6 : Math.sin(phase * 0.5) * 1.6;
  const paceY = spec.kind === 'farm' ? Math.cos(phase * 0.65) * 2.4 : 0;
  const x = baseX + paceX;
  const y = baseY + paceY;
  const bob = Math.abs(Math.sin(phase)) * (spec.kind === 'hammer' ? -1.4 : -0.9);

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(18, 12, 6, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y + 0.5, 4.4, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boots
  ctx.fillStyle = '#3b2414';
  ctx.fillRect(x - 2.4, y - 3.2, 1.9, 3.2);
  ctx.fillRect(x + 0.6, y - 3.2, 1.9, 3.2);

  // Shaded artisan tunic
  ctx.fillStyle = spec.tunic;
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.roundRect(x - 3.4, y - 10.6 + bob, 6.8, 7.8, 1.8);
  ctx.fill();
  ctx.stroke();

  // Head + cap
  ctx.fillStyle = '#f2cfa9';
  ctx.beginPath();
  ctx.arc(x, y - 13.4 + bob, 2.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5c3b20';
  ctx.beginPath();
  ctx.arc(x, y - 14.2 + bob, 2.9, Math.PI, 0);
  ctx.fill();

  // Dynamic working arm + tool / gesture!
  const swing = Math.sin(phase);
  if (spec.kind === 'hammer') {
    const armAng = -0.9 + swing * 1.05;
    const hx = x + 3 + Math.cos(armAng) * 5.8;
    const hy = y - 8 + bob + Math.sin(armAng) * 5.8;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 2.2, y - 8 + bob);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(hx - 1.4, hy - 1.4, 3, 2.4);

    // Burst sparks or wood chips on strike downswing!
    if (swing > 0.65 && spec.spark) {
      const col = spec.spark === 'fire' ? '#fde047' : '#e5c185';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(hx + 2, hy - 1.5, 1.2, 0, Math.PI * 2);
      ctx.arc(hx - 1.5, hy - 3, 1, 0, Math.PI * 2);
      ctx.arc(hx + 3.5, hy + 1, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.kind === 'farm') {
    // Hoe / watering motion
    const tx = x + 4.5 + swing * 2.5;
    const ty = y - 2.5 + Math.abs(swing) * 2;
    ctx.strokeStyle = '#6c4220';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y - 8 + bob);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  } else {
    // Busy crafting / stirring / gesturing arms
    ctx.strokeStyle = '#f2cfa9';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x + 2.5, y - 8 + bob);
    ctx.lineTo(x + 5.8, y - 8.5 + swing * 2.2 + bob);
    ctx.stroke();
    if (spec.spark === 'steam') {
      const st = (timeSec * 1.4 + seed) % 1;
      ctx.globalAlpha = (1 - st) * 0.55;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(x + 5, y - 12 - st * 8, 1.8 + st * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawBuildingLiveAnimation(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  anchorX: number,
  anchorY: number,
  timeSec: number,
  lod: 'full' | 'medium' | 'overview',
  powerSaver: boolean
): void {
  if (!b.isConstructed || b.isDamaged) return;
  const seed = b.x * 1.73 + b.y * 2.41;

  // 1. Structural continuous 60 FPS animations (rendered in full & medium LOD)
  if (b.type === 'windmill') {
    const lvl = clampBuildingLevel(b.level);
    const speed = b.isWorking ? 1.55 : 0.28;
    const angle = timeSec * speed + seed;
    const hubY = anchorY + 26.72 - getWindmillTowerHeight(lvl);
    drawWindmillRotatingSails(ctx, anchorX - 8, hubY, angle, lvl === 1 ? 28 : 34);
  } else if (b.type === 'wind_pump') {
    const angle = timeSec * (powerSaver ? 1.1 : 2.15) + seed;
    drawWindPumpRotatingWheel(ctx, anchorX + 8.32, anchorY + 24.92, angle, timeSec);
  } else if (b.type === 'mountain_beacon') {
    drawMountainBeaconLiveFlame(ctx, anchorX, anchorY - 23, timeSec, seed);
  }

  if (lod !== 'full' || powerSaver) return;

  // 2. Subtle live structural sparkles (sawmill blade glint / furnace pulsing ember)
  if (b.isWorking && b.type === 'sawmill') {
    const [sx, sy] = pt(anchorX, anchorY, 1.38, 0.62, 10);
    const p = (timeSec * 5 + seed) % 1;
    ctx.save();
    ctx.fillStyle = '#fef08a';
    ctx.globalAlpha = 1 - p;
    ctx.beginPath();
    ctx.arc(sx + (p - 0.5) * 9, sy - p * 8, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (b.isWorking && HEARTH_GLOW_TYPES.has(b.type)) {
    const [gx, gy] = pt(anchorX, anchorY, b.width * 0.55, b.height * 0.55, 4);
    const pulse = 0.24 + Math.sin(timeSec * 6.4 + seed) * 0.1;
    ctx.save();
    ctx.fillStyle = `rgba(255, 130, 35, ${pulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Working On-Site Artisan Animation when building is actively operating!
  if (b.isWorking) {
    const spec = ARTISAN_SPECS[b.type];
    if (spec) {
      drawWorkingArtisan(ctx, anchorX, anchorY, spec, timeSec, seed);
    }
  }
}
