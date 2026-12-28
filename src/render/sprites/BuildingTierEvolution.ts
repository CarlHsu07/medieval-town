import { BuildingInstance, BuildingLevel, BuildingType } from '../../core/types';
import { BUILDINGS } from '../../simulation/ResourceDef';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import { drawBarrelCluster, drawPennantBanner, poly, pt } from './ArchitecturalForms';

function getGuildBannerColor(type: BuildingType): [string, string] {
  const cat = BUILDINGS[type]?.category;
  if (cat === 'gather') return ['#15803d', '#fde047'];
  if (cat === 'craft') return ['#b45309', '#fef08a'];
  if (cat === 'military') return ['#991b1b', '#facc15'];
  return ['#1d4ed8', '#facc15'];
}

/**
 * Universal 2x HD Architectural Tier Evolution composer for the ~51 upgradeable buildings
 * that do not have a bespoke 3-geometry baker. Baked lazily on demand into SpriteBank (zero per-frame cost!).
 * - Lv.2: Dressed stone border apron, warm wrought-iron corner lantern, extra supply barrels & iron roof finial.
 * - Lv.3: Grand cobblestone courtyard rim, twin warm lanterns, festive flower trim, gilded copper finial & guild banner.
 */
export function applyBuildingTierEvolution(
  base: BakedSprite,
  type: BuildingType,
  w: number,
  h: number,
  level: BuildingLevel
): BakedSprite {
  if (level <= 1) return base;
  const scale = base.scale ?? 2;
  const w1x = Math.ceil(base.canvas.width / scale);
  const h1x = Math.ceil(base.canvas.height / scale);
  const padTop = level === 3 ? 12 : 6;
  const hd = makeHdCanvas(w1x, h1x + padTop, base.anchorX, base.anchorY + padTop);
  const { ctx, ax, ay } = hd;

  // 1. Upgraded courtyard stone apron / cobblestone rim underneath the building
  const top = pt(ax, ay, 0.02, 0.02);
  const right = pt(ax, ay, w - 0.02, 0.02);
  const bottom = pt(ax, ay, w - 0.02, h - 0.02);
  const left = pt(ax, ay, 0.02, h - 0.02);
  ctx.save();
  poly(ctx, [top, right, bottom, left]);
  ctx.strokeStyle = level === 3 ? '#d6ccb8' : '#a89f8e';
  ctx.lineWidth = level === 3 ? 2.8 : 1.8;
  ctx.stroke();
  ctx.strokeStyle = level === 3 ? '#eab308' : 'rgba(35, 21, 11, 0.45)';
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.restore();

  // 2. Blit original 2x HD building sprite cleanly onto the upgraded canvas
  ctx.save();
  ctx.drawImage(base.canvas, 0, padTop, w1x, h1x);
  ctx.restore();

  // 3. Foreground architectural tier craftsmanship (lanterns, extra cargo, flower boxes, guild banner)
  const [bannerMain, bannerTrim] = getGuildBannerColor(type);

  // Corner wrought-iron lamp post at south-west entrance apron
  const [lx, ly] = pt(ax, ay, 0.14, h - 0.14, 0);
  ctx.save();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(lx, ly - 11);
  ctx.lineTo(lx + 3, ly - 11);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(lx + 3, ly - 9.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (level === 3) {
    // Second lamp post on south-east corner
    const [rx, ry] = pt(ax, ay, w - 0.14, h - 0.14, 0);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx, ry - 11);
    ctx.lineTo(rx - 3, ry - 11);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(rx - 3, ry - 9.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Blooming ornamental flower boxes flanking front pad
    const [fx, fy] = pt(ax, ay, w * 0.32, h - 0.06, 0);
    ctx.fillStyle = '#6c3e1b';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.7;
    ctx.fillRect(fx - 5, fy - 2, 10, 3);
    ctx.strokeRect(fx - 5, fy - 2, 10, 3);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(fx - 4.2, fy - 3.6, 8.4, 2);
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(fx - 2, fy - 3.4, 1.3, 0, Math.PI * 2);
    ctx.arc(fx + 2, fy - 3.4, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Guild master pennant raised at roof/rear corner
    const poleElev = w >= 3 ? 42 : w >= 2 ? 32 : 24;
    const [px, py] = pt(ax, ay, w * 0.5, h * 0.25, poleElev);
    drawPennantBanner(ctx, px, py, 14, bannerMain, bannerTrim);
  } else {
    // Lv.2: Extra supply barrel cluster & iron finial marker
    const [bx, by] = pt(ax, ay, w - 0.22, h - 0.26, 0);
    drawBarrelCluster(ctx, bx, by, 1);
  }
  ctx.restore();

  return hd.finish();
}

/**
 * Lightweight world-space timber scaffolding drawn over any building while b.isUpgrading is active.
 */
export function drawUpgradeScaffoldingOverlay(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number
): void {
  const w = b.width;
  const h = b.height;
  const postH = w >= 3 ? 34 : w >= 2 ? 26 : 18;
  const cW = pt(ax, ay, 0.08, h - 0.08, 0);
  const cS = pt(ax, ay, w - 0.08, h - 0.08, 0);
  const cE = pt(ax, ay, w - 0.08, 0.08, 0);

  ctx.save();
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  for (const c of [cW, cS, cE]) {
    ctx.beginPath();
    ctx.moveTo(c[0], c[1]);
    ctx.lineTo(c[0], c[1] - postH);
    ctx.stroke();
  }
  // Catwalk ledger planks
  ctx.strokeStyle = '#d4a36a';
  ctx.lineWidth = 1.7;
  for (const frac of [0.42, 0.8]) {
    const dy = postH * frac;
    ctx.beginPath();
    ctx.moveTo(cW[0], cW[1] - dy);
    ctx.lineTo(cS[0], cS[1] - dy);
    ctx.lineTo(cE[0], cE[1] - dy);
    ctx.stroke();
  }
  // Diagonal brace
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cW[0], cW[1] - 3);
  ctx.lineTo(cS[0], cS[1] - postH * 0.8);
  ctx.moveTo(cS[0], cS[1] - 3);
  ctx.lineTo(cE[0], cE[1] - postH * 0.8);
  ctx.stroke();
  ctx.restore();
}

/**
 * Realistic scorched soot, structural cracks & nailed wooden repair boards for damaged or heavily aged buildings.
 * Replaces ghostly globalAlpha translucency.
 */
export function drawBuildingDamageOverlay(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number
): void {
  const cond = b.condition ?? 100;
  const severe = Boolean(b.isDamaged) || cond < 25;
  const [cx, cy] = pt(ax, ay, b.width * 0.5, b.height * 0.5, b.width >= 2 ? 14 : 9);

  ctx.save();
  // Dark scorch/soot stain on wall/roof
  ctx.fillStyle = severe ? 'rgba(28, 18, 12, 0.44)' : 'rgba(38, 26, 16, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx - 2, cy - 3, b.width * 9, b.width * 5.5, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Jagged structural crack line
  ctx.strokeStyle = '#1c120c';
  ctx.lineWidth = severe ? 1.5 : 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy - 8);
  ctx.lineTo(cx - 2, cy - 3);
  ctx.lineTo(cx - 4, cy + 2);
  ctx.lineTo(cx + 1, cy + 7);
  ctx.stroke();

  // Crossed wooden patch boards on severely damaged buildings
  if (severe) {
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 2);
    ctx.lineTo(cx + 8, cy - 4);
    ctx.moveTo(cx - 7, cy - 5);
    ctx.lineTo(cx + 7, cy + 3);
    ctx.stroke();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Subtle winter snow ridge & frost highlight layered softly over constructed non-burning roofs in winter.
 */
export function drawWinterRoofSnowOverlay(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number
): void {
  if (!b.isConstructed || b.isOnFire) return;
  const def = BUILDINGS[b.type];
  if (def.isWall || def.isDecor || b.type === 'farm' || b.type === 'vineyard' || b.type === 'herb_garden') {
    return;
  }
  const lvlBonus = ((b.level ?? 1) - 1) * 5;
  const roofH = (b.width >= 3 ? 42 : b.width >= 2 ? 28 : 19) + lvlBonus;
  const [rx, ry] = pt(ax, ay, b.width * 0.48, b.height * 0.48, roofH);
  const spanX = b.width >= 3 ? 28 : b.width >= 2 ? 18 : 10;
  const spanY = b.width >= 3 ? 11 : b.width >= 2 ? 7 : 4.5;

  ctx.save();
  ctx.fillStyle = 'rgba(241, 248, 255, 0.62)';
  ctx.beginPath();
  ctx.ellipse(rx, ry, spanX, spanY, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.ellipse(rx - spanX * 0.16, ry - 1.5, spanX * 0.62, spanY * 0.48, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Crisp 2-wheeled wooden handcart drawn right beside heavy-load carriers when carts are available.
 */
export function drawCarrierHandcart(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  facing: number
): void {
  const dir = facing < 0 ? -1 : 1;
  const cx = px + dir * 7.5;
  const cy = py - 2.5;
  ctx.save();
  // Shaft handles toward townie
  ctx.strokeStyle = '#6b3e1b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(px + dir * 1.5, py - 6.5);
  ctx.lineTo(cx, cy - 2);
  ctx.stroke();
  // Wooden cart bed
  ctx.fillStyle = '#a87544';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(cx - 4.5, cy - 4.5, 9, 4.2);
  ctx.strokeRect(cx - 4.5, cy - 4.5, 9, 4.2);
  // Spoked wooden wheel
  ctx.fillStyle = '#5c381a';
  ctx.beginPath();
  ctx.arc(cx, cy + 0.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e5c185';
  ctx.beginPath();
  ctx.arc(cx, cy + 0.5, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
