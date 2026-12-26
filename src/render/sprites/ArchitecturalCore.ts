import { shadeHex } from './SpritePrimitives';

export type WallStyle =
  | 'stone'
  | 'dark_stone'
  | 'timber'
  | 'brick'
  | 'wood'
  | 'plaster'
  | 'slate';

export type RoofStyle =
  | 'red'
  | 'orange'
  | 'brown'
  | 'green'
  | 'blue'
  | 'slate'
  | 'thatch'
  | 'copper';

export const INK = '#23150b';

export function pt(ax: number, ay: number, gx: number, gy: number, elev = 0): [number, number] {
  return [ax + (gx - gy) * 32, ay + (gx + gy) * 16 - elev];
}

export function poly(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

export function drawHdGroundPad(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  w: number,
  h: number,
  fillTop: string,
  fillEdge: string,
  rimColor = 'rgba(35,21,11,0.34)',
  cobble = false
): void {
  const top = pt(ax, ay, 0.04, 0.04);
  const right = pt(ax, ay, w - 0.04, 0.04);
  const bottom = pt(ax, ay, w - 0.04, h - 0.04);
  const left = pt(ax, ay, 0.04, h - 0.04);

  // Soft cast drop shadow to bottom-right
  ctx.save();
  ctx.fillStyle = 'rgba(18, 12, 6, 0.24)';
  poly(ctx, [
    [top[0] + 4, top[1] + 3],
    [right[0] + 5, right[1] + 3],
    [bottom[0] + 4, bottom[1] + 4],
    [left[0] + 2, left[1] + 3],
  ]);
  ctx.fill();

  const grad = ctx.createLinearGradient(top[0], top[1], bottom[0], bottom[1]);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillEdge);
  poly(ctx, [top, right, bottom, left]);
  ctx.fillStyle = grad;
  ctx.fill();

  if (cobble) {
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(54, 42, 30, 0.22)';
    ctx.lineWidth = 0.65;
    const steps = Math.max(4, Math.round((w + h) * 2.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const a = pt(ax, ay, t * w, 0);
      const b = pt(ax, ay, t * w, h);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();

      const c = pt(ax, ay, 0, t * h);
      const d = pt(ax, ay, w, t * h);
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  poly(ctx, [top, right, bottom, left]);
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

export const WALL_PALETTE: Record<WallStyle, { light: string; dark: string; top: string; accent: string }> = {
  stone: { light: '#b8aea0', dark: '#887f73', top: '#cdc4b6', accent: '#625a51' },
  dark_stone: { light: '#7b7874', dark: '#565452', top: '#94908b', accent: '#3d3b39' },
  timber: { light: '#efe1c4', dark: '#c7b596', top: '#e2d2b4', accent: '#5a391e' },
  brick: { light: '#b9533c', dark: '#883a28', top: '#ca6851', accent: '#6e4738' },
  wood: { light: '#a87544', dark: '#79502c', top: '#bc8a57', accent: '#4d3017' },
  plaster: { light: '#f5ecda', dark: '#d4c8b2', top: '#faf3e6', accent: '#a89a84' },
  slate: { light: '#68798e', dark: '#475567', top: '#8092a8', accent: '#2f3947' },
};

function drawWallTextureDetail(
  ctx: CanvasRenderingContext2D,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  style: WallStyle,
  isDark: boolean,
  heightPx: number
): void {
  const pal = WALL_PALETTE[style];
  ctx.save();
  poly(ctx, [p0, p1, p2, p3]);
  ctx.clip();

  const lerp2 = (a: [number, number], b: [number, number], t: number): [number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];

  if (style === 'timber') {
    ctx.strokeStyle = isDark ? shadeHex(pal.accent, 0.78) : pal.accent;
    ctx.lineWidth = 1.6;
    // Top & bottom plates + corner posts
    ctx.beginPath();
    ctx.moveTo(p3[0], p3[1] + 0.8);
    ctx.lineTo(p2[0], p2[1] + 0.8);
    ctx.moveTo(p0[0], p0[1] - 0.8);
    ctx.lineTo(p1[0], p1[1] - 0.8);
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    // Mid vertical stud & cross braces
    const bm = lerp2(p0, p1, 0.5);
    const tm = lerp2(p3, p2, 0.5);
    ctx.moveTo(bm[0], bm[1]);
    ctx.lineTo(tm[0], tm[1]);
    ctx.stroke();

    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(tm[0], tm[1]);
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(tm[0], tm[1]);
    if (heightPx > 16) {
      const ml = lerp2(p0, p3, 0.52);
      const mr = lerp2(p1, p2, 0.52);
      ctx.moveTo(ml[0], ml[1]);
      ctx.lineTo(mr[0], mr[1]);
    }
    ctx.stroke();
  } else if (style === 'stone' || style === 'dark_stone' || style === 'brick') {
    const rows = Math.max(2, Math.round(heightPx / (style === 'brick' ? 3.5 : 5)));
    ctx.strokeStyle = isDark ? 'rgba(30,22,16,0.34)' : 'rgba(54,42,32,0.28)';
    ctx.lineWidth = 0.65;
    for (let r = 1; r < rows; r++) {
      const t = r / rows;
      const l = lerp2(p0, p3, t);
      const ri = lerp2(p1, p2, t);
      ctx.beginPath();
      ctx.moveTo(l[0], l[1]);
      ctx.lineTo(ri[0], ri[1]);
      ctx.stroke();
      const cols = style === 'brick' ? 5 : 3;
      for (let c = 1; c <= cols; c++) {
        const u = (c - (r % 2) * 0.45) / (cols + 0.5);
        if (u <= 0.05 || u >= 0.95) continue;
        const a = lerp2(l, ri, u);
        const lNext = lerp2(p0, p3, (r - 1) / rows);
        const rNext = lerp2(p1, p2, (r - 1) / rows);
        const b = lerp2(lNext, rNext, u);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
  } else if (style === 'wood') {
    const planks = Math.max(3, Math.round(heightPx / 3.4));
    ctx.strokeStyle = isDark ? 'rgba(36,20,8,0.42)' : 'rgba(64,38,16,0.34)';
    ctx.lineWidth = 0.7;
    for (let r = 1; r < planks; r++) {
      const t = r / planks;
      const l = lerp2(p0, p3, t);
      const ri = lerp2(p1, p2, t);
      ctx.beginPath();
      ctx.moveTo(l[0], l[1]);
      ctx.lineTo(ri[0], ri[1]);
      ctx.stroke();
    }
  }

  // Eave ambient occlusion strip at top + contact AO at bottom
  const topAO1 = lerp2(p3, p0, Math.min(0.26, 3.5 / Math.max(8, heightPx)));
  const topAO2 = lerp2(p2, p1, Math.min(0.26, 3.5 / Math.max(8, heightPx)));
  ctx.fillStyle = 'rgba(20, 12, 6, 0.22)';
  poly(ctx, [p3, p2, topAO2, topAO1]);
  ctx.fill();

  const botAO1 = lerp2(p0, p3, Math.min(0.18, 2.5 / Math.max(8, heightPx)));
  const botAO2 = lerp2(p1, p2, Math.min(0.18, 2.5 / Math.max(8, heightPx)));
  ctx.fillStyle = 'rgba(18, 12, 6, 0.16)';
  poly(ctx, [p0, p1, botAO2, botAO1]);
  ctx.fill();

  ctx.restore();
}

export function drawHdBox(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  heightPx: number,
  style: WallStyle,
  topOverride?: string
): void {
  const pal = WALL_PALETTE[style];
  const r0 = pt(ax, ay, gx + w, gy, baseElev);
  const b0 = pt(ax, ay, gx + w, gy + h, baseElev);
  const l0 = pt(ax, ay, gx, gy + h, baseElev);

  const t1 = pt(ax, ay, gx, gy, baseElev + heightPx);
  const r1 = pt(ax, ay, gx + w, gy, baseElev + heightPx);
  const b1 = pt(ax, ay, gx + w, gy + h, baseElev + heightPx);
  const l1 = pt(ax, ay, gx, gy + h, baseElev + heightPx);

  ctx.save();
  // Soft ground drop shadow right-front
  if (baseElev <= 2) {
    ctx.fillStyle = 'rgba(20, 12, 6, 0.2)';
    poly(ctx, [
      b0,
      r0,
      [r0[0] + Math.min(10, heightPx * 0.35), r0[1] + 3],
      [b0[0] + Math.min(9, heightPx * 0.3), b0[1] + 4],
    ]);
    ctx.fill();
  }

  // Left-front sunlit face
  const gLeft = ctx.createLinearGradient(l1[0], l1[1], b0[0], b0[1]);
  gLeft.addColorStop(0, shadeHex(pal.light, 1.06));
  gLeft.addColorStop(1, shadeHex(pal.light, 0.92));
  poly(ctx, [l0, b0, b1, l1]);
  ctx.fillStyle = gLeft;
  ctx.fill();
  drawWallTextureDetail(ctx, l0, b0, b1, l1, style, false, heightPx);

  // Right-front shaded face
  const gRight = ctx.createLinearGradient(b1[0], b1[1], r0[0], r0[1]);
  gRight.addColorStop(0, pal.dark);
  gRight.addColorStop(1, shadeHex(pal.dark, 0.84));
  poly(ctx, [b0, r0, r1, b1]);
  ctx.fillStyle = gRight;
  ctx.fill();
  drawWallTextureDetail(ctx, b0, r0, r1, b1, style, true, heightPx);

  // Top face
  poly(ctx, [t1, r1, b1, l1]);
  ctx.fillStyle = topOverride ?? pal.top;
  ctx.fill();

  // Crisp ink outline + subtle center corner highlight
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.95;
  ctx.lineJoin = 'round';
  poly(ctx, [l0, b0, b1, l1]);
  ctx.stroke();
  poly(ctx, [b0, r0, r1, b1]);
  ctx.stroke();
  poly(ctx, [t1, r1, b1, l1]);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 232, 0.35)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(b0[0], b0[1] - 1);
  ctx.lineTo(b1[0], b1[1] + 1);
  ctx.stroke();
  ctx.restore();
}

export const ROOF_PALETTE: Record<RoofStyle, { light: string; mid: string; dark: string; ridge: string }> = {
  red: { light: '#cf5340', mid: '#b03c2c', dark: '#7c271c', ridge: '#e37764' },
  orange: { light: '#e57a44', mid: '#c65928', dark: '#8d3a16', ridge: '#f29f6d' },
  brown: { light: '#9f6c3e', mid: '#7d502a', dark: '#543318', ridge: '#ba8654' },
  green: { light: '#6e9649', mid: '#527434', dark: '#365021', ridge: '#8eb365' },
  blue: { light: '#5b82ad', mid: '#41638a', dark: '#2a425e', ridge: '#7da4cf' },
  slate: { light: '#5d6e84', mid: '#445366', dark: '#2c3745', ridge: '#7b8da3' },
  thatch: { light: '#e4be55', mid: '#c69a2f', dark: '#946f1c', ridge: '#f2d57c' },
  copper: { light: '#5cb39f', mid: '#3f8c7b', dark: '#276155', ridge: '#83d1be' },
};

export function drawRoofCourses(
  ctx: CanvasRenderingContext2D,
  pTopA: [number, number],
  pTopB: [number, number],
  pBotB: [number, number],
  pBotA: [number, number],
  style: RoofStyle,
  isDark: boolean
): void {
  ctx.save();
  poly(ctx, [pTopA, pTopB, pBotB, pBotA]);
  ctx.clip();
  const lerp2 = (a: [number, number], b: [number, number], t: number): [number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  const rows = style === 'copper' ? 5 : 6;
  ctx.strokeStyle = isDark ? 'rgba(20,12,8,0.34)' : 'rgba(42,24,14,0.28)';
  ctx.lineWidth = style === 'thatch' ? 0.8 : 0.65;

  if (style === 'copper') {
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const a = lerp2(pTopA, pTopB, t);
      const b = lerp2(pBotA, pBotB, t);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  } else {
    for (let r = 1; r < rows; r++) {
      const t = r / rows;
      const a = lerp2(pTopA, pBotA, t);
      const b = lerp2(pTopB, pBotB, t);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    if (style !== 'thatch') {
      for (let i = 1; i < 6; i++) {
        const u = i / 6;
        const a = lerp2(pTopA, pTopB, u);
        const b = lerp2(pBotA, pBotB, u);
        ctx.strokeStyle = isDark ? 'rgba(20,12,8,0.2)' : 'rgba(35,20,10,0.16)';
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawHdGableRoof(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  ridgePx: number,
  roofStyle: RoofStyle,
  gableWall: WallStyle = 'timber',
  axis: 'x' | 'y' = 'x'
): void {
  const pal = ROOF_PALETTE[roofStyle];
  const wallPal = WALL_PALETTE[gableWall];
  const ov = 0.08;
  const x0 = gx - ov;
  const y0 = gy - ov;
  const x1 = gx + w + ov;
  const y1 = gy + h + ov;

  ctx.save();
  ctx.lineJoin = 'round';
  if (axis === 'x') {
    const rLeft = pt(ax, ay, x0, gy + h * 0.5, baseElev + ridgePx);
    const rRight = pt(ax, ay, x1, gy + h * 0.5, baseElev + ridgePx);
    const tE = pt(ax, ay, x0, y0, baseElev);
    const rE = pt(ax, ay, x1, y0, baseElev);
    const bE = pt(ax, ay, x1, y1, baseElev);
    const lE = pt(ax, ay, x0, y1, baseElev);

    // Back-right slope (partially visible top)
    poly(ctx, [tE, rE, rRight, rLeft]);
    ctx.fillStyle = pal.mid;
    ctx.fill();
    drawRoofCourses(ctx, rLeft, rRight, rE, tE, roofStyle, false);

    // Front-left sunlit slope
    const gFront = ctx.createLinearGradient(rLeft[0], rLeft[1], bE[0], bE[1]);
    gFront.addColorStop(0, pal.light);
    gFront.addColorStop(1, pal.mid);
    poly(ctx, [lE, bE, rRight, rLeft]);
    ctx.fillStyle = gFront;
    ctx.fill();
    drawRoofCourses(ctx, rLeft, rRight, bE, lE, roofStyle, false);

    // Right gable triangle
    const gBaseR = pt(ax, ay, gx + w, gy, baseElev);
    const gBaseB = pt(ax, ay, gx + w, gy + h, baseElev);
    const gPeak = pt(ax, ay, gx + w, gy + h * 0.5, baseElev + ridgePx - 1);
    poly(ctx, [gBaseB, gBaseR, gPeak]);
    ctx.fillStyle = wallPal.dark;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Bargeboard fascia & ridge cap
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    poly(ctx, [tE, rE, rRight, rLeft]);
    ctx.stroke();
    poly(ctx, [lE, bE, rRight, rLeft]);
    ctx.stroke();

    ctx.strokeStyle = pal.ridge;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rLeft[0], rLeft[1]);
    ctx.lineTo(rRight[0], rRight[1]);
    ctx.stroke();

    // Bargeboard trim on front gable edge
    ctx.strokeStyle = '#4e3119';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bE[0], bE[1]);
    ctx.lineTo(rRight[0], rRight[1]);
    ctx.lineTo(rE[0], rE[1]);
    ctx.stroke();
  } else {
    const rTop = pt(ax, ay, gx + w * 0.5, y0, baseElev + ridgePx);
    const rBot = pt(ax, ay, gx + w * 0.5, y1, baseElev + ridgePx);
    const tE = pt(ax, ay, x0, y0, baseElev);
    const rE = pt(ax, ay, x1, y0, baseElev);
    const bE = pt(ax, ay, x1, y1, baseElev);
    const lE = pt(ax, ay, x0, y1, baseElev);

    // Back-left slope
    poly(ctx, [tE, rTop, rBot, lE]);
    ctx.fillStyle = pal.light;
    ctx.fill();
    drawRoofCourses(ctx, rTop, rBot, lE, tE, roofStyle, false);

    // Right shaded slope
    const gRight = ctx.createLinearGradient(rTop[0], rTop[1], bE[0], bE[1]);
    gRight.addColorStop(0, pal.mid);
    gRight.addColorStop(1, pal.dark);
    poly(ctx, [rE, bE, rBot, rTop]);
    ctx.fillStyle = gRight;
    ctx.fill();
    drawRoofCourses(ctx, rTop, rBot, bE, rE, roofStyle, true);

    // Front-left gable triangle
    const gBaseL = pt(ax, ay, gx, gy + h, baseElev);
    const gBaseB = pt(ax, ay, gx + w, gy + h, baseElev);
    const gPeak = pt(ax, ay, gx + w * 0.5, gy + h, baseElev + ridgePx - 1);
    poly(ctx, [gBaseL, gBaseB, gPeak]);
    ctx.fillStyle = wallPal.light;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    poly(ctx, [tE, rTop, rBot, lE]);
    ctx.stroke();
    poly(ctx, [rE, bE, rBot, rTop]);
    ctx.stroke();

    ctx.strokeStyle = pal.ridge;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rTop[0], rTop[1]);
    ctx.lineTo(rBot[0], rBot[1]);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSteppedGableRoof(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  baseElev: number,
  ridgePx: number,
  roofStyle: RoofStyle,
  wallStyle: WallStyle = 'brick'
): void {
  // Draw core gable roof first
  drawHdGableRoof(ctx, ax, ay, gx, gy, w, h, baseElev, ridgePx, roofStyle, wallStyle, 'x');

  // Overlay Flemish stepped masonry gable on right front end
  const pal = WALL_PALETTE[wallStyle];
  const steps = 4;
  ctx.save();
  for (let s = 0; s < steps; s++) {
    const frac = s / steps;
    const span = 1 - frac * 0.85;
    const gy0 = gy + h * (0.5 - span * 0.5);
    const gy1 = gy + h * (0.5 + span * 0.5);
    const e0 = baseElev + frac * ridgePx;
    const e1 = baseElev + ((s + 1) / steps) * ridgePx + 2.5;
    const p0 = pt(ax, ay, gx + w + 0.02, gy0, e0);
    const p1 = pt(ax, ay, gx + w + 0.02, gy1, e0);
    const p2 = pt(ax, ay, gx + w + 0.02, gy1, e1);
    const p3 = pt(ax, ay, gx + w + 0.02, gy0, e1);
    poly(ctx, [p0, p1, p2, p3]);
    ctx.fillStyle = pal.dark;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Stone cap
    ctx.strokeStyle = '#dfd5c3';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p3[0], p3[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();
  }
  ctx.restore();
}

