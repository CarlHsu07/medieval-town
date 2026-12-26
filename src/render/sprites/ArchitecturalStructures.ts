import { shadeHex } from './SpritePrimitives';
import { drawRoofCourses, INK, poly, pt, ROOF_PALETTE, RoofStyle, WALL_PALETTE, WallStyle } from './ArchitecturalCore';
import { drawPennantBanner } from './ArchitecturalProps';
export function drawConicalTower(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  cx: number,
  cy: number,
  baseElev: number,
  radiusPx: number,
  towerH: number,
  roofH: number,
  wallStyle: WallStyle,
  roofStyle: RoofStyle,
  flagColor?: string
): void {
  const [bx, by] = pt(ax, ay, cx, cy, baseElev);
  const ry = radiusPx * 0.48;
  const pal = WALL_PALETTE[wallStyle];
  const rPal = ROOF_PALETTE[roofStyle];

  ctx.save();
  // Base shadow
  ctx.fillStyle = 'rgba(20, 12, 6, 0.24)';
  ctx.beginPath();
  ctx.ellipse(bx + 4, by + 2, radiusPx * 1.12, ry * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cylindrical body with sunlit-left to shaded-right gradient
  const grad = ctx.createLinearGradient(bx - radiusPx, by, bx + radiusPx, by);
  grad.addColorStop(0, shadeHex(pal.light, 1.08));
  grad.addColorStop(0.45, pal.light);
  grad.addColorStop(0.85, pal.dark);
  grad.addColorStop(1, shadeHex(pal.dark, 0.82));

  ctx.beginPath();
  ctx.ellipse(bx, by, radiusPx, ry, 0, 0, Math.PI);
  ctx.lineTo(bx - radiusPx, by - towerH);
  ctx.ellipse(bx, by - towerH, radiusPx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Horizontal masonry bands
  ctx.strokeStyle = 'rgba(35, 24, 16, 0.28)';
  ctx.lineWidth = 0.65;
  const bands = Math.max(2, Math.floor(towerH / 6));
  for (let i = 1; i < bands; i++) {
    const yy = by - (towerH * i) / bands;
    ctx.beginPath();
    ctx.ellipse(bx, yy, radiusPx, ry, 0, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();
  }

  // Outline cylinder
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(bx, by, radiusPx, ry, 0, 0, Math.PI);
  ctx.lineTo(bx - radiusPx, by - towerH);
  ctx.moveTo(bx + radiusPx, by);
  ctx.lineTo(bx + radiusPx, by - towerH);
  ctx.stroke();

  // Arrow-slit / small arched window
  ctx.fillStyle = '#231912';
  ctx.fillRect(bx - 1.5, by - towerH * 0.62, 3, 6);
  ctx.fillStyle = 'rgba(255, 224, 150, 0.55)';
  ctx.fillRect(bx - 0.8, by - towerH * 0.62 + 1, 1.6, 4);

  // Conical roof
  const eaveR = radiusPx * 1.18;
  const eaveRy = ry * 1.18;
  const topY = by - towerH - roofH;
  const rGrad = ctx.createLinearGradient(bx - eaveR, topY, bx + eaveR, by - towerH);
  rGrad.addColorStop(0, rPal.light);
  rGrad.addColorStop(0.55, rPal.mid);
  rGrad.addColorStop(1, rPal.dark);

  ctx.beginPath();
  ctx.moveTo(bx, topY);
  ctx.lineTo(bx - eaveR, by - towerH);
  ctx.ellipse(bx, by - towerH, eaveR, eaveRy, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = rGrad;
  ctx.fill();

  // Roof tile rings
  ctx.strokeStyle = 'rgba(24, 14, 8, 0.28)';
  ctx.lineWidth = 0.65;
  for (let r = 1; r <= 3; r++) {
    const f = r / 4;
    ctx.beginPath();
    ctx.ellipse(bx, topY + roofH * f, eaveR * f, eaveRy * f, 0, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(bx, topY);
  ctx.lineTo(bx - eaveR, by - towerH);
  ctx.ellipse(bx, by - towerH, eaveR, eaveRy, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.stroke();

  if (flagColor) {
    drawPennantBanner(ctx, bx, topY, 10, flagColor, '#f6d57a');
  }
  ctx.restore();
}

export function drawDomeKiln(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  cx: number,
  cy: number,
  baseElev: number,
  rx: number,
  domeH: number,
  baseColor: string,
  hasDoor: boolean,
  working = false,
  chimneyH = 0
): void {
  const [bx, by] = pt(ax, ay, cx, cy, baseElev);
  const ry = rx * 0.52;

  ctx.save();
  // Shadow
  ctx.fillStyle = 'rgba(20, 12, 6, 0.25)';
  ctx.beginPath();
  ctx.ellipse(bx + 4, by + 2, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dome shape
  const grad = ctx.createRadialGradient(bx - rx * 0.35, by - domeH * 0.65, rx * 0.12, bx, by - domeH * 0.3, rx * 1.25);
  grad.addColorStop(0, shadeHex(baseColor, 1.22));
  grad.addColorStop(0.55, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, 0.62));

  ctx.beginPath();
  ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI);
  ctx.bezierCurveTo(bx - rx, by - domeH * 0.85, bx - rx * 0.45, by - domeH, bx, by - domeH);
  ctx.bezierCurveTo(bx + rx * 0.45, by - domeH, bx + rx, by - domeH * 0.85, bx + rx, by);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Masonry ribs on dome
  ctx.strokeStyle = 'rgba(30, 18, 12, 0.24)';
  ctx.lineWidth = 0.65;
  for (let i = 1; i <= 3; i++) {
    const f = i / 4;
    const wAt = rx * Math.sqrt(Math.max(0.15, 1 - f * f * 0.82));
    ctx.beginPath();
    ctx.ellipse(bx, by - domeH * f, wAt, wAt * 0.44, 0, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  }

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();

  if (hasDoor) {
    const dx = bx - rx * 0.28;
    const dy = by + ry * 0.42;
    ctx.fillStyle = '#3d2a20';
    ctx.beginPath();
    ctx.arc(dx, dy - 3.5, 4.8, Math.PI, 0);
    ctx.lineTo(dx + 4.8, dy + 1.5);
    ctx.lineTo(dx - 4.8, dy + 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Inner furnace cavity (glowing when active)
    ctx.fillStyle = working ? '#ff6a1a' : '#1b110b';
    ctx.beginPath();
    ctx.arc(dx, dy - 3, 3.2, Math.PI, 0);
    ctx.lineTo(dx + 3.2, dy + 1);
    ctx.lineTo(dx - 3.2, dy + 1);
    ctx.closePath();
    ctx.fill();
    if (working) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(dx, dy - 1, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (chimneyH > 0) {
    const cw = 4.2;
    ctx.fillStyle = shadeHex(baseColor, 0.85);
    ctx.fillRect(bx - cw * 0.5, by - domeH - chimneyH, cw, chimneyH + 3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.85;
    ctx.strokeRect(bx - cw * 0.5, by - domeH - chimneyH, cw, chimneyH + 3);
    ctx.fillStyle = '#2d241e';
    ctx.fillRect(bx - cw * 0.65, by - domeH - chimneyH - 1.5, cw * 1.3, 2);
  }
  ctx.restore();
}

export function drawLeanToCanopy(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  postH: number,
  roofStyle: RoofStyle,
  drawUnder?: () => void
): void {
  const pal = ROOF_PALETTE[roofStyle];
  const pT = pt(ax, ay, gx, gy, baseElev);
  const pR = pt(ax, ay, gx + w, gy, baseElev);
  const pB = pt(ax, ay, gx + w, gy + h, baseElev);
  const pL = pt(ax, ay, gx, gy + h, baseElev);

  const highH = postH + 7;
  const rT = pt(ax, ay, gx - 0.08, gy - 0.08, baseElev + highH);
  const rR = pt(ax, ay, gx + w + 0.08, gy - 0.08, baseElev + highH);
  const rB = pt(ax, ay, gx + w + 0.08, gy + h + 0.08, baseElev + postH);
  const rL = pt(ax, ay, gx - 0.08, gy + h + 0.08, baseElev + postH);

  ctx.save();
  // Back posts
  ctx.strokeStyle = '#4e3018';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(pT[0], pT[1]);
  ctx.lineTo(pT[0], pT[1] - highH);
  ctx.moveTo(pR[0], pR[1]);
  ctx.lineTo(pR[0], pR[1] - highH);
  ctx.stroke();

  // Interior contents (anvil, carts, tables, looms) rendered beneath canopy roof!
  if (drawUnder) drawUnder();

  // Front posts
  ctx.strokeStyle = '#6b4322';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(pL[0], pL[1]);
  ctx.lineTo(pL[0], pL[1] - postH);
  ctx.moveTo(pB[0], pB[1]);
  ctx.lineTo(pB[0], pB[1] - postH);
  ctx.stroke();

  // Sloped canopy roof
  const gRoof = ctx.createLinearGradient(rT[0], rT[1], rB[0], rB[1]);
  gRoof.addColorStop(0, pal.light);
  gRoof.addColorStop(1, pal.mid);
  poly(ctx, [rT, rR, rB, rL]);
  ctx.fillStyle = gRoof;
  ctx.fill();
  drawRoofCourses(ctx, rT, rR, rB, rL, roofStyle, false);

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  poly(ctx, [rT, rR, rB, rL]);
  ctx.stroke();
  ctx.restore();
}

export function drawStripedAwning(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  len: number,
  baseElev: number,
  depth: number,
  colorA: string,
  colorB: string,
  face: 'left' | 'right' = 'left'
): void {
  const stripes = 6;
  ctx.save();
  for (let i = 0; i < stripes; i++) {
    const t0 = i / stripes;
    const t1 = (i + 1) / stripes;
    let p0: [number, number];
    let p1: [number, number];
    let p2: [number, number];
    let p3: [number, number];
    if (face === 'left') {
      p0 = pt(ax, ay, gx + len * t0, gy, baseElev + 4.5);
      p1 = pt(ax, ay, gx + len * t1, gy, baseElev + 4.5);
      p2 = pt(ax, ay, gx + len * t1, gy + depth, baseElev);
      p3 = pt(ax, ay, gx + len * t0, gy + depth, baseElev);
    } else {
      p0 = pt(ax, ay, gx, gy + len * t0, baseElev + 4.5);
      p1 = pt(ax, ay, gx, gy + len * t1, baseElev + 4.5);
      p2 = pt(ax, ay, gx + depth, gy + len * t1, baseElev);
      p3 = pt(ax, ay, gx + depth, gy + len * t0, baseElev);
    }
    const baseCol = i % 2 === 0 ? colorA : colorB;
    poly(ctx, [p0, p1, p2, p3]);
    ctx.fillStyle = face === 'right' ? shadeHex(baseCol, 0.85) : baseCol;
    ctx.fill();
    // Front valance flap
    poly(ctx, [p3, p2, [p2[0], p2[1] + 2.4], [p3[0], p3[1] + 2.4]]);
    ctx.fillStyle = shadeHex(baseCol, 0.72);
    ctx.fill();
  }
  // Outline whole awning
  const a0 =
    face === 'left' ? pt(ax, ay, gx, gy, baseElev + 4.5) : pt(ax, ay, gx, gy, baseElev + 4.5);
  const a1 =
    face === 'left'
      ? pt(ax, ay, gx + len, gy, baseElev + 4.5)
      : pt(ax, ay, gx, gy + len, baseElev + 4.5);
  const a2 =
    face === 'left'
      ? pt(ax, ay, gx + len, gy + depth, baseElev)
      : pt(ax, ay, gx + depth, gy + len, baseElev);
  const a3 =
    face === 'left' ? pt(ax, ay, gx, gy + depth, baseElev) : pt(ax, ay, gx + depth, gy, baseElev);
  poly(ctx, [a0, a1, a2, a3]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();
}

export function drawHoistGable(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  baseElev: number,
  hangingKind: 'crate' | 'sack' = 'crate'
): void {
  const [x0, y0] = pt(ax, ay, gx, gy, baseElev);
  const [x1, y1] = pt(ax, ay, gx + 0.32, gy + 0.12, baseElev + 1);
  ctx.save();
  // Projecting timber crane beam
  ctx.strokeStyle = '#5a361a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  // Pulley wheel
  ctx.fillStyle = '#3b2412';
  ctx.beginPath();
  ctx.arc(x1 - 1, y1 + 1.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Rope
  ctx.strokeStyle = '#d4b483';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1 - 1, y1 + 2.5);
  ctx.lineTo(x1 - 1, y1 + 14);
  ctx.stroke();
  // Hanging cargo
  if (hangingKind === 'crate') {
    ctx.fillStyle = '#b47d43';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.fillRect(x1 - 5, y1 + 12, 8, 7);
    ctx.strokeRect(x1 - 5, y1 + 12, 8, 7);
    ctx.beginPath();
    ctx.moveTo(x1 - 5, y1 + 12);
    ctx.lineTo(x1 + 3, y1 + 19);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#d8be8a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(x1 - 1, y1 + 16, 4.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawEarthMoundCellar(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number
): void {
  const [cx, cy] = pt(ax, ay, gx + w * 0.48, gy + h * 0.48, 0);
  const rx = 38;
  const moundH = 26;

  ctx.save();
  // Grassy earthen hill mound
  const gGrass = ctx.createRadialGradient(cx - 12, cy - 18, 4, cx, cy - 4, rx * 1.25);
  gGrass.addColorStop(0, '#78a84b');
  gGrass.addColorStop(0.6, '#568036');
  gGrass.addColorStop(1, '#395724');
  ctx.beginPath();
  ctx.ellipse(cx, cy + 5, rx, 19, 0, 0, Math.PI);
  ctx.bezierCurveTo(cx - rx, cy - 18, cx - 18, cy - moundH, cx, cy - moundH);
  ctx.bezierCurveTo(cx + 18, cy - moundH, cx + rx, cy - 18, cx + rx, cy + 5);
  ctx.closePath();
  ctx.fillStyle = gGrass;
  ctx.fill();
  ctx.strokeStyle = '#243616';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Small stone ventilation chimney on top of mound
  ctx.fillStyle = '#999082';
  ctx.fillRect(cx - 3, cy - moundH - 5, 6, 7);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(cx - 3, cy - moundH - 5, 6, 7);
  ctx.fillStyle = '#6b6358';
  ctx.fillRect(cx - 4.5, cy - moundH - 6.5, 9, 2.2);

  // Recessed stone masonry facade cut into front-left face of mound
  const fx = cx - 8;
  const fy = cy + 12;
  ctx.fillStyle = '#9c9284';
  ctx.beginPath();
  ctx.moveTo(fx - 14, fy + 4);
  ctx.lineTo(fx - 14, fy - 11);
  ctx.quadraticCurveTo(fx, fy - 22, fx + 14, fy - 11);
  ctx.lineTo(fx + 14, fy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Heavy arched wooden cellar door with iron straps
  ctx.fillStyle = '#5e381b';
  ctx.beginPath();
  ctx.arc(fx, fy - 7, 7.5, Math.PI, 0);
  ctx.lineTo(fx + 7.5, fy + 4);
  ctx.lineTo(fx - 7.5, fy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Iron hinge straps & handle ring
  ctx.strokeStyle = '#2d3138';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(fx - 7, fy - 4);
  ctx.lineTo(fx + 7, fy - 4);
  ctx.moveTo(fx - 7, fy + 0.5);
  ctx.lineTo(fx + 7, fy + 0.5);
  ctx.stroke();
  ctx.fillStyle = '#e5c158';
  ctx.beginPath();
  ctx.arc(fx + 3.5, fy - 1.5, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Stone entry steps descending from door
  ctx.fillStyle = '#b4ab9c';
  for (let s = 0; s < 3; s++) {
    ctx.fillRect(fx - 9 - s * 1.5, fy + 3.5 + s * 2.5, 18 + s * 3, 2.5);
    ctx.strokeStyle = '#473e36';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(fx - 9 - s * 1.5, fy + 3.5 + s * 2.5, 18 + s * 3, 2.5);
  }
  ctx.restore();
}

export function drawMineShaft(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  rockLight: string,
  rockDark: string,
  oreColor: string,
  oreSparkle: string
): void {
  const [cx, cy] = pt(ax, ay, 0.85, 0.72, 0);
  ctx.save();

  // Layered rocky cliff mound (back-left & back-top)
  const cliffGrad = ctx.createLinearGradient(cx - 32, cy - 36, cx + 30, cy + 10);
  cliffGrad.addColorStop(0, rockLight);
  cliffGrad.addColorStop(0.55, shadeHex(rockLight, 0.82));
  cliffGrad.addColorStop(1, rockDark);

  poly(ctx, [
    [cx - 38, cy + 8],
    [cx - 32, cy - 18],
    [cx - 14, cy - 34],
    [cx + 12, cy - 32],
    [cx + 30, cy - 16],
    [cx + 38, cy + 6],
    [cx + 12, cy + 16],
    [cx - 18, cy + 15],
  ]);
  ctx.fillStyle = cliffGrad;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Faceted rock ridges & embedded ore veins
  poly(ctx, [
    [cx - 14, cy - 34],
    [cx - 4, cy - 14],
    [cx - 26, cy - 10],
    [cx - 32, cy - 18],
  ]);
  ctx.fillStyle = shadeHex(rockLight, 1.12);
  ctx.fill();

  poly(ctx, [
    [cx + 12, cy - 32],
    [cx + 30, cy - 16],
    [cx + 20, cy - 4],
    [cx + 4, cy - 16],
  ]);
  ctx.fillStyle = shadeHex(rockDark, 0.85);
  ctx.fill();

  // Glistening ore flecks on cliff rock
  const flecks: [number, number, number][] = [
    [cx - 22, cy - 16, 2.4],
    [cx - 16, cy - 22, 1.8],
    [cx + 18, cy - 18, 2.2],
    [cx + 24, cy - 10, 1.9],
    [cx - 4, cy - 26, 2.1],
  ];
  for (const [fx, fy, r] of flecks) {
    ctx.fillStyle = oreColor;
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = oreSparkle;
    ctx.fillRect(fx - 0.8, fy - 0.8, 1.4, 1.4);
  }

  // Dark mine tunnel mouth framed by heavy notched timber beams
  const tx = cx + 2;
  const ty = cy + 6;
  ctx.fillStyle = '#140e0a';
  ctx.beginPath();
  ctx.moveTo(tx - 11, ty + 4);
  ctx.lineTo(tx - 10, ty - 14);
  ctx.lineTo(tx + 10, ty - 14);
  ctx.lineTo(tx + 11, ty + 4);
  ctx.closePath();
  ctx.fill();

  // Heavy timber portal frame (left post, right post, lintel beam)
  ctx.fillStyle = '#734824';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.85;
  ctx.fillRect(tx - 13, ty - 15, 3.8, 19);
  ctx.strokeRect(tx - 13, ty - 15, 3.8, 19);
  ctx.fillRect(tx + 9.2, ty - 15, 3.8, 19);
  ctx.strokeRect(tx + 9.2, ty - 15, 3.8, 19);
  ctx.fillStyle = '#8b592e';
  ctx.fillRect(tx - 15, ty - 18.5, 30, 4.2);
  ctx.strokeRect(tx - 15, ty - 18.5, 30, 4.2);

  // Wooden rail tracks + sleepers leading out to front-right courtyard
  const rStart = pt(ax, ay, 0.95, 0.85, 0);
  const rEnd = pt(ax, ay, 1.75, 1.65, 0);
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const sx = rStart[0] + (rEnd[0] - rStart[0]) * t;
    const sy = rStart[1] + (rEnd[1] - rStart[1]) * t;
    ctx.strokeStyle = '#5c3a1d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy + 2.5);
    ctx.lineTo(sx + 6, sy - 2.5);
    ctx.stroke();
  }
  ctx.strokeStyle = '#9aa4b2';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(rStart[0] - 4, rStart[1] + 1.5);
  ctx.lineTo(rEnd[0] - 4, rEnd[1] + 1.5);
  ctx.moveTo(rStart[0] + 4, rStart[1] - 1.5);
  ctx.lineTo(rEnd[0] + 4, rEnd[1] - 1.5);
  ctx.stroke();

  // Wheeled minecart brimming with glowing ore on tracks!
  const [mx, my] = pt(ax, ay, 1.4, 1.32, 0);
  // Wheels
  ctx.fillStyle = '#2d333b';
  ctx.beginPath();
  ctx.arc(mx - 4.5, my + 2, 2.3, 0, Math.PI * 2);
  ctx.arc(mx + 4.5, my + 2, 2.3, 0, Math.PI * 2);
  ctx.fill();
  // Ore heap inside cart
  ctx.fillStyle = oreColor;
  ctx.beginPath();
  ctx.ellipse(mx, my - 6.5, 7.5, 4.5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = oreSparkle;
  ctx.fillRect(mx - 3, my - 9, 2.4, 2);
  ctx.fillRect(mx + 1.5, my - 8, 2.2, 1.8);
  // Trapezoid wood/iron cart body
  poly(ctx, [
    [mx - 9, my - 6.5],
    [mx + 9, my - 6.5],
    [mx + 7, my + 1.5],
    [mx - 7, my + 1.5],
  ]);
  ctx.fillStyle = '#6c4829';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Iron straps on cart
  ctx.strokeStyle = '#38404a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(mx - 4, my - 6.5);
  ctx.lineTo(mx - 3, my + 1.5);
  ctx.moveTo(mx + 4, my - 6.5);
  ctx.lineTo(mx + 3, my + 1.5);
  ctx.stroke();

  ctx.restore();
}

export function drawCourtyardFence(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  frontOnly = false
): void {
  const drawEdge = (x0: number, y0: number, x1: number, y1: number, segs: number): void => {
    const a = pt(ax, ay, x0, y0, 0);
    const b = pt(ax, ay, x1, y1, 0);
    ctx.strokeStyle = '#754c29';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1] - 3);
    ctx.lineTo(b[0], b[1] - 3);
    ctx.moveTo(a[0], a[1] - 6.2);
    ctx.lineTo(b[0], b[1] - 6.2);
    ctx.stroke();

    ctx.strokeStyle = '#4e3017';
    ctx.lineWidth = 1.8;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const px = a[0] + (b[0] - a[0]) * t;
      const py = a[1] + (b[1] - a[1]) * t;
      ctx.beginPath();
      ctx.moveTo(px, py + 0.5);
      ctx.lineTo(px, py - 8);
      ctx.stroke();
    }
  };
  ctx.save();
  if (!frontOnly) {
    drawEdge(gx, gy, gx + w, gy, Math.max(2, Math.round(w * 3)));
    drawEdge(gx, gy, gx, gy + h, Math.max(2, Math.round(h * 3)));
  }
  drawEdge(gx, gy + h, gx + w, gy + h, Math.max(2, Math.round(w * 3)));
  drawEdge(gx + w, gy, gx + w, gy + h, Math.max(2, Math.round(h * 3)));
  ctx.restore();
}

