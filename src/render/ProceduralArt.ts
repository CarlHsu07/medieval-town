import { BuildingInstance, BuildingType, TownieInstance } from '../core/types';
import { getFootprintDiamond, gridCenterToWorld } from '../world/IsoMath';
import { RESOURCES } from '../simulation/ResourceDef';

/**
 * Helper to draw an isometric extruded 3D box anchored on a footprint diamond.
 */
function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  elevation: number,
  topColor: string,
  leftColor: string,
  rightColor: string
): void {
  const [top, right, bottom, left] = getFootprintDiamond(gx, gy, w, h);

  // Left wall
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(bottom.x, bottom.y - elevation);
  ctx.lineTo(left.x, left.y - elevation);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Right wall
  ctx.beginPath();
  ctx.moveTo(bottom.x, bottom.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(right.x, right.y - elevation);
  ctx.lineTo(bottom.x, bottom.y - elevation);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  ctx.stroke();

  // Top face
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - elevation);
  ctx.lineTo(right.x, right.y - elevation);
  ctx.lineTo(bottom.x, bottom.y - elevation);
  ctx.lineTo(left.x, left.y - elevation);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.stroke();
}

/**
 * Helper to draw a pitched medieval gable roof over an isometric footprint.
 */
function drawGableRoof(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  ridgeHeight: number,
  slopeLight: string,
  slopeDark: string,
  gableColor: string
): void {
  const [top, right, bottom, left] = getFootprintDiamond(gx - 0.01, gy - 0.01, w + 0.02, h + 0.02);

  // Ridge runs from mid(top,left) to mid(right,bottom)
  const ridgeBackX = (top.x + left.x) * 0.5;
  const ridgeBackY = (top.y + left.y) * 0.5 - baseElev - ridgeHeight;
  const ridgeFrontX = (right.x + bottom.x) * 0.5;
  const ridgeFrontY = (right.y + bottom.y) * 0.5 - baseElev - ridgeHeight;

  // Back/Right roof slope
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - baseElev);
  ctx.lineTo(right.x, right.y - baseElev);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.lineTo(ridgeBackX, ridgeBackY);
  ctx.closePath();
  ctx.fillStyle = slopeLight;
  ctx.fill();
  ctx.strokeStyle = 'rgba(35,18,10,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Front/Left roof slope
  ctx.beginPath();
  ctx.moveTo(left.x, left.y - baseElev);
  ctx.lineTo(bottom.x, bottom.y - baseElev);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.lineTo(ridgeBackX, ridgeBackY);
  ctx.closePath();
  ctx.fillStyle = slopeDark;
  ctx.fill();
  ctx.stroke();

  // Front gable triangle
  ctx.beginPath();
  ctx.moveTo(bottom.x, bottom.y - baseElev);
  ctx.lineTo(right.x, right.y - baseElev);
  ctx.lineTo(ridgeFrontX, ridgeFrontY);
  ctx.closePath();
  ctx.fillStyle = gableColor;
  ctx.fill();
  ctx.stroke();
}

export function drawForestTree(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  variant: number,
  health: number,
  timeSec: number
): void {
  const c = gridCenterToWorld(gx, gy);
  const scale = 0.45 + (health / 100) * 0.55;
  const sway = Math.sin(timeSec * 1.4 + gx * 0.7 + gy * 0.5) * 1.2 * scale;

  ctx.save();
  ctx.translate(c.x, c.y);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(20, 35, 15, 0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 2, 13 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#634126';
  ctx.fillRect(-2.5 * scale, -12 * scale, 5 * scale, 13 * scale);

  if (variant % 2 === 0) {
    // Pine tree (layered triangles)
    const layers = [
      { y: -10, r: 14, h: 14, col: '#2d5c2b' },
      { y: -18, r: 11, h: 13, col: '#376f34' },
      { y: -25, r: 8, h: 11, col: '#44823f' },
    ];
    for (const l of layers) {
      ctx.beginPath();
      ctx.moveTo(sway * 0.8, (l.y - l.h) * scale);
      ctx.lineTo(l.r * scale, l.y * scale);
      ctx.lineTo(-l.r * scale, l.y * scale);
      ctx.closePath();
      ctx.fillStyle = l.col;
      ctx.fill();
    }
  } else {
    // Oak tree (rounded canopy clusters)
    ctx.fillStyle = '#36692f';
    ctx.beginPath();
    ctx.arc(-5 * scale + sway * 0.5, -18 * scale, 9 * scale, 0, Math.PI * 2);
    ctx.arc(6 * scale + sway * 0.5, -17 * scale, 8.5 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#48823c';
    ctx.beginPath();
    ctx.arc(sway, -23 * scale, 10 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  building: BuildingInstance,
  timeSec: number,
  isSelected: boolean
): void {
  const { x, y, width, height, type } = building;
  const [top, right, bottom, left] = getFootprintDiamond(x, y, width, height);

  // Foundation shadow / yard
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.fillStyle = type === 'farm' ? '#7b6136' : 'rgba(62, 46, 28, 0.35)';
  ctx.fill();

  if (isSelected) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  switch (type) {
    case 'warehouse':
      drawWarehouse(ctx, x, y);
      break;
    case 'townhouse':
      drawTownhouse(ctx, x, y);
      break;
    case 'woodcutter':
      drawWoodcutter(ctx, x, y, building.isWorking, timeSec);
      break;
    case 'sawmill':
      drawSawmill(ctx, x, y, building.isWorking, timeSec);
      break;
    case 'farm':
      drawFarm(ctx, x, y, timeSec);
      break;
    case 'bakery':
      drawBakery(ctx, x, y, building.isWorking);
      break;
    default:
      break;
  }

  // Production progress bar when actively working
  if (building.isWorking && building.productionProgress > 0) {
    const centerX = (top.x + bottom.x) * 0.5;
    const barY = top.y - 36;
    const barW = 36;
    ctx.fillStyle = 'rgba(20, 15, 10, 0.72)';
    ctx.fillRect(centerX - barW * 0.5, barY, barW, 5);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(centerX - barW * 0.5 + 1, barY + 1, (barW - 2) * building.productionProgress, 3);
  }

  ctx.restore();
}

export function drawGhostBuilding(
  ctx: CanvasRenderingContext2D,
  type: BuildingType,
  gx: number,
  gy: number,
  width: number,
  height: number,
  valid: boolean,
  tileValidity?: boolean[][]
): void {
  ctx.save();

  // Draw individual tile cells so players can see exact 1x1 / 2x2 footprint & which tile is blocked
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      const cellOk = tileValidity ? tileValidity[dy][dx] : valid;
      const [ct, cr, cb, cl] = getFootprintDiamond(gx + dx, gy + dy, 1, 1);
      ctx.beginPath();
      ctx.moveTo(ct.x, ct.y);
      ctx.lineTo(cr.x, cr.y);
      ctx.lineTo(cb.x, cb.y);
      ctx.lineTo(cl.x, cl.y);
      ctx.closePath();
      ctx.fillStyle = cellOk ? 'rgba(74, 222, 128, 0.42)' : 'rgba(248, 113, 113, 0.52)';
      ctx.fill();
      ctx.strokeStyle = cellOk ? '#86efac' : '#fca5a5';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  const [top, right, bottom, left] = getFootprintDiamond(gx, gy, width, height);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.strokeStyle = valid ? '#fde047' : '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  if (type !== 'road') {
    ctx.globalAlpha = 0.7;
    const dummy: BuildingInstance = {
      id: 'ghost',
      type,
      x: gx,
      y: gy,
      width,
      height,
      inputBuffer: {},
      outputBuffer: {},
      reservedIn: {},
      reservedOut: {},
      productionProgress: 0,
      isWorking: false,
      assignedWorkerIds: [],
      statusText: '',
      unreachableCooldown: 0,
    };
    drawBuilding(ctx, dummy, 0, false);
  }
  ctx.restore();
}

function drawWarehouse(ctx: CanvasRenderingContext2D, gx: number, gy: number): void {
  // Stone base + timber upper hall
  drawIsoBox(ctx, gx + 0.12, gy + 0.12, 1.76, 1.76, 14, '#c4b8a4', '#9c9284', '#7e7568');
  drawIsoBox(ctx, gx + 0.18, gy + 0.18, 1.64, 1.64, 30, '#e8dcc4', '#d9cab0', '#bfb095');
  drawGableRoof(ctx, gx + 0.14, gy + 0.14, 1.72, 1.72, 28, 22, '#9e382b', '#7d2a20', '#cfc0a4');

  // Arched wooden warehouse door on front-right wall
  const doorPos = gridCenterToWorld(gx + 1.35, gy + 1.0);
  ctx.fillStyle = '#4e321c';
  ctx.beginPath();
  ctx.roundRect(doorPos.x - 6, doorPos.y - 16, 12, 15, [6, 6, 0, 0]);
  ctx.fill();

  // Banner pennant on roof
  const top = gridCenterToWorld(gx + 0.5, gy + 0.5);
  ctx.strokeStyle = '#3b2514';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - 44);
  ctx.lineTo(top.x, top.y - 60);
  ctx.stroke();
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - 60);
  ctx.lineTo(top.x + 12, top.y - 56);
  ctx.lineTo(top.x, top.y - 52);
  ctx.closePath();
  ctx.fill();
}

function drawTownhouse(ctx: CanvasRenderingContext2D, gx: number, gy: number): void {
  // Cozy medieval half-timbered house
  drawIsoBox(ctx, gx + 0.2, gy + 0.25, 1.55, 1.45, 22, '#f0e4cc', '#e3d5ba', '#c8b89b');
  drawGableRoof(ctx, gx + 0.18, gy + 0.22, 1.6, 1.52, 21, 18, '#c25736', '#9e4124', '#dfd1b6');

  // Warm glowing windows on left wall
  const w1 = gridCenterToWorld(gx + 0.55, gy + 1.25);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(w1.x - 5, w1.y - 14, 6, 6);
  ctx.strokeStyle = '#5c3d24';
  ctx.lineWidth = 1;
  ctx.strokeRect(w1.x - 5, w1.y - 14, 6, 6);

  // Chimney
  const ch = gridCenterToWorld(gx + 0.65, gy + 0.55);
  ctx.fillStyle = '#7c6f64';
  ctx.fillRect(ch.x - 3, ch.y - 42, 6, 14);
}

function drawWoodcutter(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isWorking: boolean,
  timeSec: number
): void {
  drawIsoBox(ctx, gx + 0.14, gy + 0.14, 0.72, 0.72, 14, '#8f6239', '#7d522d', '#634022');
  drawGableRoof(ctx, gx + 0.12, gy + 0.12, 0.76, 0.76, 13, 11, '#5d733e', '#46592d', '#7d522d');

  // Stacked logs in front
  const c = gridCenterToWorld(gx + 0.2, gy + 0.65);
  ctx.fillStyle = '#6b4423';
  ctx.beginPath();
  ctx.ellipse(c.x - 10, c.y + 2, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (isWorking) {
    const pulse = Math.abs(Math.sin(timeSec * 6));
    ctx.fillStyle = `rgba(253, 224, 71, ${0.4 + pulse * 0.5})`;
    ctx.beginPath();
    ctx.arc(c.x + 8, c.y - 14, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSawmill(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isWorking: boolean,
  timeSec: number
): void {
  // Main timber shed
  drawIsoBox(ctx, gx + 0.15, gy + 0.15, 1.35, 1.2, 20, '#b98b55', '#9c7140', '#7e5930');
  drawGableRoof(ctx, gx + 0.12, gy + 0.12, 1.4, 1.25, 19, 14, '#7c5329', '#613f1d', '#9c7140');

  // Stacked pale planks in yard
  const p = gridCenterToWorld(gx + 1.35, gy + 1.45);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(p.x - 10, p.y - 5, 16, 4);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(p.x - 8, p.y - 9, 14, 4);

  // Spinning water/saw wheel on side when working
  const wheel = gridCenterToWorld(gx + 0.45, gy + 1.4);
  ctx.save();
  ctx.translate(wheel.x - 6, wheel.y - 10);
  ctx.rotate(isWorking ? timeSec * 5 : 0);
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.moveTo(-7, 0);
  ctx.lineTo(7, 0);
  ctx.moveTo(0, -7);
  ctx.lineTo(0, 7);
  ctx.stroke();
  ctx.restore();
}

function drawFarm(ctx: CanvasRenderingContext2D, gx: number, gy: number, timeSec: number): void {
  // Golden wheat rows covering most of the 2x2 footprint
  const sway = Math.sin(timeSec * 2.2 + gx) * 1.4;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      if (row < 2 && col < 2) continue; // space for barn
      const pt = gridCenterToWorld(gx + 0.25 + col * 0.44, gy + 0.25 + row * 0.44);
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + sway, pt.y - 8);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(pt.x + sway, pt.y - 9, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Small wooden farm barn in back corner
  drawIsoBox(ctx, gx + 0.1, gy + 0.1, 0.9, 0.9, 16, '#c7975c', '#a87c47', '#8a6234');
  drawGableRoof(ctx, gx + 0.08, gy + 0.08, 0.94, 0.94, 15, 12, '#d4a338', '#b58724', '#a87c47');
}

function drawBakery(ctx: CanvasRenderingContext2D, gx: number, gy: number, isWorking: boolean): void {
  // Whitewashed plaster bakery + brick oven
  drawIsoBox(ctx, gx + 0.18, gy + 0.18, 1.55, 1.5, 22, '#f5efe2', '#e8dfd0', '#cfc4b0');
  drawGableRoof(ctx, gx + 0.15, gy + 0.15, 1.62, 1.56, 21, 17, '#b44c30', '#8f3922', '#e8dfd0');

  // Brick chimney
  const ch = gridCenterToWorld(gx + 0.7, gy + 0.45);
  ctx.fillStyle = '#8c3b2b';
  ctx.fillRect(ch.x - 4, ch.y - 46, 8, 16);

  // Glowing oven arch on front wall
  const oven = gridCenterToWorld(gx + 1.35, gy + 1.15);
  ctx.fillStyle = isWorking ? '#fb923c' : '#4a2c1d';
  ctx.beginPath();
  ctx.arc(oven.x, oven.y - 8, 5, Math.PI, 0);
  ctx.lineTo(oven.x + 5, oven.y - 3);
  ctx.lineTo(oven.x - 5, oven.y - 3);
  ctx.closePath();
  ctx.fill();
}

export function drawTownie(
  ctx: CanvasRenderingContext2D,
  townie: TownieInstance,
  interpX: number,
  interpY: number,
  isSelected: boolean
): void {
  const pos = gridCenterToWorld(interpX, interpY);
  const isWalking =
    townie.state === 'WALK_TO_PICKUP' ||
    townie.state === 'WALK_TO_DELIVER' ||
    townie.state === 'WALK_TO_WORK' ||
    townie.state === 'WALK_TO_CHOP' ||
    townie.state === 'WALK_TO_EAT';
  const bob = isWalking ? Math.abs(Math.sin(townie.walkPhase)) * 2.5 : 0;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  if (isSelected) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 5.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body / medieval tunic
  ctx.fillStyle = townie.tunicColor;
  ctx.beginPath();
  ctx.roundRect(-3.5, -10 - bob, 7, 9, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 10, 5, 0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Head
  ctx.fillStyle = '#f3d2b3';
  ctx.beginPath();
  ctx.arc(0, -13 - bob, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Carried resource bundle above head
  if (townie.carrying) {
    const resMeta = RESOURCES[townie.carrying.resource];
    ctx.fillStyle = resMeta.color;
    ctx.strokeStyle = '#2b180b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-5, -22 - bob, 10, 6, 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
