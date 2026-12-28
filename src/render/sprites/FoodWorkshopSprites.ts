import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawDomeKiln,
  drawDryingFrame,
  drawGuildSign,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawLeanToCanopy,
  drawPennantBanner,
  drawSackPile,
  drawStripedAwning,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeBakery(working: boolean, level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(160, 160, 80, 82);
  const { ctx, ax, ay } = hd;
  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    isCobble ? '#c8b28e' : '#a38d68',
    isCobble ? '#a58d68' : '#806c4b',
    undefined,
    isCobble
  );

  if (level === 1) {
    // Lv.1 (cost: plank 5): Humble wood-plank bakehouse + modest clay bread oven
    drawHdBox(ctx, ax, ay, 0.16, 0.2, 1.0, 0.84, 0, 16, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.2, 1.0, 0.84, 16, 13, 'brown', 'wood', 'x');
    drawHdChimney(ctx, ax, ay, 0.26, 0.24, 24, 9, false, working);
    drawHdDoor(ctx, ax, ay, 0.5, 1.04, 0, 7.5, 11, 'left', false);
    drawDomeKiln(ctx, ax, ay, 1.44, 0.9, 0, 14, 16, '#9c6644', true, working, 8);
    const [sx, sy] = pt(ax, ay, 1.38, 1.48, 0);
    drawSackPile(ctx, sx, sy, 2, '#f3ebd8');
    return hd.finish();
  }

  // Lv.2 / Lv.3 Bakery shop
  if (level === 3) {
    drawHdBox(ctx, ax, ay, 0.12, 0.16, 1.12, 0.92, 0, 9, 'stone');
    drawHdBox(ctx, ax, ay, 0.12, 0.16, 1.12, 0.92, 9, 16, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.16, 1.12, 0.92, 25, 17, 'red', 'timber', 'x');
    drawHdChimney(ctx, ax, ay, 0.22, 0.22, 36, 13, true, working);
    drawHdChimney(ctx, ax, ay, 0.96, 0.22, 36, 11, true, working);
  } else {
    drawHdBox(ctx, ax, ay, 0.14, 0.18, 1.06, 0.88, 0, 21, 'timber');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.18, 1.06, 0.88, 21, 15, 'orange', 'timber', 'x');
    drawHdChimney(ctx, ax, ay, 0.24, 0.22, 31, 12, true, working);
  }
  drawHdDoor(ctx, ax, ay, 0.45, 1.08, 0, 8, 12, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.9, 1.08, level === 3 ? 11 : 8, 7, 7, 'left', true);

  drawStripedAwning(ctx, ax, ay, 0.22, 1.08, 0.9, 13, 0.34, '#c94a36', '#faf1de', 'left');
  drawDomeKiln(
    ctx,
    ax,
    ay,
    1.5,
    0.88,
    0,
    level === 3 ? 19 : 17,
    level === 3 ? 23 : 20,
    '#b94e34',
    true,
    working,
    level === 3 ? 13 : 11
  );

  // Bread display counter with golden loaves + flour sacks
  const [cx, cy] = pt(ax, ay, 0.72, 1.54, 0);
  ctx.fillStyle = '#7d4e25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.8;
  ctx.fillRect(cx - 12, cy - 5, 24, 5.5);
  ctx.strokeRect(cx - 12, cy - 5, 24, 5.5);
  for (const ox of [-7, 0, 7]) {
    ctx.fillStyle = '#e59a38';
    ctx.beginPath();
    ctx.ellipse(cx + ox, cy - 6.2, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const [sx, sy] = pt(ax, ay, 1.42, 1.45, 0);
  drawSackPile(ctx, sx, sy, 3, '#f3ebd8');

  const [gx, gy] = pt(ax, ay, 0.22, 1.26, 15);
  drawGuildSign(ctx, gx, gy, '#f4e3be', 'bread');

  return hd.finish();
}

export function getWindmillTowerHeight(level: BuildingLevel = 1): number {
  return level === 1 ? 42 : level === 2 ? 52 : 58;
}

export function bakeWindmill(
  frame: number,
  includeSails = true,
  level: BuildingLevel = 1
): BakedSprite {
  const hd = makeHdCanvas(168, 190, 84, 112);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    level === 3 ? '#c4b89c' : '#a79663',
    level === 3 ? '#9f9276' : '#877647',
    undefined,
    level === 3
  );

  // Base plinth (timber at Lv.1, dressed stone at Lv.2+)
  drawHdBox(ctx, ax, ay, 0.38, 0.38, 1.18, 1.18, 0, 7, level === 1 ? 'wood' : 'stone');

  const [bx, by] = pt(ax, ay, 0.96, 0.96, 7);
  const towerH = getWindmillTowerHeight(level);
  const rBot = level === 1 ? 19 : level === 2 ? 22 : 23.5;
  const rTop = level === 1 ? 12.5 : level === 2 ? 14 : 15;
  const grad = ctx.createLinearGradient(bx - rBot, by, bx + rBot, by);
  if (level === 1) {
    // Lv.1 Timber post-mill body
    grad.addColorStop(0, '#ba8752');
    grad.addColorStop(0.5, '#996839');
    grad.addColorStop(1, '#664220');
  } else {
    grad.addColorStop(0, '#cfc5b4');
    grad.addColorStop(0.5, '#b5aa98');
    grad.addColorStop(1, '#7d7468');
  }

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(bx, by, rBot, rBot * 0.48, 0, 0, Math.PI);
  ctx.lineTo(bx - rTop, by - towerH);
  ctx.ellipse(bx, by - towerH, rTop, rTop * 0.46, 0, Math.PI, 0, true);
  ctx.lineTo(bx + rBot, by);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Horizontal courses
  ctx.strokeStyle = 'rgba(40, 28, 18, 0.26)';
  ctx.lineWidth = 0.7;
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const r = rBot + (rTop - rBot) * t;
    ctx.beginPath();
    ctx.ellipse(bx, by - towerH * t, r, r * 0.46, 0, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  // Lv.3 encircling wooden miller's gallery ring!
  if (level === 3) {
    const gy = by - towerH * 0.36;
    const gr = rBot * 1.12;
    ctx.fillStyle = '#8b5a2b';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(bx, gy, gr, gr * 0.46, 0, 0.05 * Math.PI, 0.95 * Math.PI);
    ctx.lineTo(bx - gr, gy - 4);
    ctx.ellipse(bx, gy - 4, gr, gr * 0.46, 0, 0.95 * Math.PI, 0.05 * Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Arched wooden mill doorway & upper window
  ctx.fillStyle = '#5c361a';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(bx - 6, by - 4, 4.5, Math.PI, 0);
  ctx.lineTo(bx - 1.5, by + 5);
  ctx.lineTo(bx - 10.5, by + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8d57a';
  ctx.fillRect(bx + 3, by - towerH * 0.54, 4.5, 6);
  ctx.strokeRect(bx + 3, by - towerH * 0.54, 4.5, 6);

  // Conical cap (brown wood at Lv.1/2, crimson clay tile + pennant at Lv.3!)
  const capTopY = by - towerH - (level === 3 ? 21 : 17);
  const rCap = rTop * 1.26;
  const rGrad = ctx.createLinearGradient(bx - rCap, capTopY, bx + rCap, by - towerH);
  if (level === 3) {
    rGrad.addColorStop(0, '#dc4c36');
    rGrad.addColorStop(1, '#7f1d1d');
  } else {
    rGrad.addColorStop(0, '#a67243');
    rGrad.addColorStop(1, '#593619');
  }
  ctx.beginPath();
  ctx.moveTo(bx, capTopY);
  ctx.lineTo(bx - rCap, by - towerH);
  ctx.ellipse(bx, by - towerH, rCap, rCap * 0.45, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = rGrad;
  ctx.fill();
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (level === 3) {
    drawPennantBanner(ctx, bx, capTopY, 11, '#b91c1c', '#facc15');
  }

  if (includeSails) {
    const hubX = bx - 8;
    const hubY = by - towerH + 3;
    const baseAngle = frame % 2 === 0 ? 0.35 : 0.35 + Math.PI / 4;
    for (let i = 0; i < 4; i++) {
      const ang = baseAngle + (i * Math.PI) / 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const px = -dy;
      const py = dx;
      const len = level === 1 ? 28 : 34;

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
  }
  ctx.restore();

  const [sx, sy] = pt(ax, ay, 0.45, 1.56, 0);
  drawSackPile(ctx, sx, sy, level === 1 ? 2 : 3, '#f5efe0');
  if (level >= 2) {
    const [sx2, sy2] = pt(ax, ay, 1.48, 1.48, 0);
    drawSackPile(ctx, sx2, sy2, 2, '#e6d3a5');
  }

  return hd.finish();
}

export function bakeBrewery(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#b9a684', '#948160', undefined, true);

  // Stone-and-timber brewhouse at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.0, 0.84, 0, 22, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 1.0, 0.84, 22, 14, 'brown', 'timber', 'x');
  drawHdChimney(ctx, ax, ay, 0.24, 0.2, 31, 10, true, true);
  drawHdDoor(ctx, ax, ay, 0.56, 0.98, 0, 8, 12, 'left', true);

  // Open copper brew-kettle pavilion on front-right!
  drawLeanToCanopy(ctx, ax, ay, 1.04, 0.42, 0.82, 0.86, 0, 17, 'brown', () => {
    const [kx, ky] = pt(ax, ay, 1.44, 0.86, 0);
    // Brick firebox under copper vat
    ctx.fillStyle = '#8e3a28';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.8;
    ctx.fillRect(kx - 10, ky - 4, 20, 6);
    ctx.strokeRect(kx - 10, ky - 4, 20, 6);
    // Gleaming copper brew kettle!
    const cGrad = ctx.createLinearGradient(kx - 11, ky - 14, kx + 11, ky - 4);
    cGrad.addColorStop(0, '#f4a261');
    cGrad.addColorStop(0.5, '#d97736');
    cGrad.addColorStop(1, '#8c4218');
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.ellipse(kx, ky - 9, 10.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Foaming golden ale top
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(kx, ky - 13, 8, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Oak ale barrel stacks & malt grain sacks
  const [b1x, b1y] = pt(ax, ay, 0.54, 1.48, 0);
  drawBarrelCluster(ctx, b1x, b1y, 3);
  const [s1x, s1y] = pt(ax, ay, 1.32, 1.56, 0);
  drawSackPile(ctx, s1x, s1y, 3, '#dbb978');

  const [gx, gy] = pt(ax, ay, 0.2, 1.15, 16);
  drawGuildSign(ctx, gx, gy, '#f4e3be', 'mug');

  return hd.finish();
}

export function bakeWinery(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c5b494', '#a08e6e', undefined, true);

  // Warm Mediterranean-style stone winery hall with terracotta roof
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.04, 0.84, 0, 21, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 1.04, 0.84, 21, 14, 'orange', 'stone', 'x');
  drawHdDoor(ctx, ax, ay, 0.54, 0.98, 0, 8.5, 12, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 0.92, 0.98, 9, 6, 6.5, 'left', true);

  // Prominent outdoor wooden screw grape press brimming with purple grape must!
  const [px, py] = pt(ax, ay, 1.45, 0.92, 0);
  // Press frame posts & crossbeam
  ctx.strokeStyle = '#5a3518';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(px - 10, py + 3);
  ctx.lineTo(px - 10, py - 19);
  ctx.moveTo(px + 10, py + 3);
  ctx.lineTo(px + 10, py - 19);
  ctx.moveTo(px - 12, py - 18);
  ctx.lineTo(px + 12, py - 18);
  ctx.stroke();
  // Vertical central screw & lever bar
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(px, py - 24);
  ctx.lineTo(px, py - 8);
  ctx.moveTo(px - 8, py - 22);
  ctx.lineTo(px + 8, py - 22);
  ctx.stroke();
  // Slatted wooden grape vat overflowing purple must
  ctx.fillStyle = '#9c6633';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(px - 8.5, py - 10, 17, 11);
  ctx.strokeRect(px - 8.5, py - 10, 17, 11);
  ctx.fillStyle = '#7e22ce';
  ctx.beginPath();
  ctx.ellipse(px, py - 10, 8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rows of aging oak wine casks in front courtyard
  const [b1x, b1y] = pt(ax, ay, 0.56, 1.5, 0);
  drawBarrelCluster(ctx, b1x, b1y, 3);
  const [b2x, b2y] = pt(ax, ay, 1.24, 1.54, 0);
  drawBarrelCluster(ctx, b2x, b2y, 2);

  return hd.finish();
}

export function bakeCheeseDairy(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#b8bcab', '#949888', undefined, true);

  // Cool whitewashed stone creamery with blue-slate roof
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 1.0, 0.84, 0, 19, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 1.0, 0.84, 19, 13, 'blue', 'plaster', 'x');
  drawHdDoor(ctx, ax, ay, 0.54, 0.98, 0, 8, 11.5, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.9, 0.98, 8, 6, 6, 'left', false);

  // Open timber cheese-aging pavilion displaying bright golden cheese wheels!
  drawLeanToCanopy(ctx, ax, ay, 1.04, 0.44, 0.82, 0.96, 0, 16, 'blue', () => {
    const [rx, ry] = pt(ax, ay, 1.44, 0.92, 0);
    // 2-tier wooden aging rack
    ctx.fillStyle = '#7c4d25';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.8;
    ctx.fillRect(rx - 13, ry - 4, 26, 2.5);
    ctx.fillRect(rx - 13, ry - 11, 26, 2.5);
    // Bright golden wax cheese wheels on both tiers!
    for (const ty of [ry - 6.5, ry - 13.5]) {
      for (const ox of [-8, 0, 8]) {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.ellipse(rx + ox, ty, 3.8, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  });

  // Silver milk churns + extra giant golden cheese wheel on table
  const [tx, ty] = pt(ax, ay, 0.62, 1.5, 0);
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(tx, ty - 2, 6.5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.ellipse(tx, ty - 3.6, 6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}

export function bakeButcher(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#bfae96', '#9b8a72', undefined, true);

  // Timber butcher house
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.04, 0.88, 0, 20, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 1.04, 0.88, 20, 14, 'red', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.48, 1.04, 0, 8, 12, 'left', false);

  // Bold red-and-white striped butcher shop awning!
  drawStripedAwning(ctx, ax, ay, 0.22, 1.04, 0.94, 13.5, 0.36, '#dc2626', '#ffffff', 'left');

  // Hanging cured hams & crimson sausages rack on right courtyard
  const [rx, ry] = pt(ax, ay, 1.48, 0.92, 0);
  drawDryingFrame(ctx, rx, ry, 'meat');

  // Heavy wooden butcher chopping block with meat cut & steel cleaver in front!
  const [bx, by] = pt(ax, ay, 0.86, 1.52, 0);
  ctx.fillStyle = '#784822';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(bx - 7, by - 8, 14, 9);
  ctx.strokeRect(bx - 7, by - 8, 14, 9);
  ctx.fillStyle = '#e2be84';
  ctx.beginPath();
  ctx.ellipse(bx, by - 8, 7, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cut of red meat & gleaming cleaver
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.ellipse(bx - 2, by - 8.5, 3.6, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(bx + 2, by - 13, 5, 4);
  ctx.strokeRect(bx + 2, by - 13, 5, 4);

  const [kx, ky] = pt(ax, ay, 1.46, 1.48, 0);
  drawBarrelCluster(ctx, kx, ky, 2);

  return hd.finish();
}

export function bakeSmokehouse(working: boolean): BakedSprite {
  const hd = makeHdCanvas(156, 158, 78, 82);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#9e8d76', '#7d6c57');

  // Tall narrow dark-timber smoking chimney tower (unmistakable vertical silhouette!)
  drawHdBox(ctx, ax, ay, 0.44, 0.34, 0.92, 0.86, 0, 34, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.44, 0.34, 0.92, 0.86, 34, 14, 'slate', 'wood', 'x');
  // Smoke cupola vent on top of roof ridge
  drawHdBox(ctx, ax, ay, 0.72, 0.62, 0.36, 0.3, 44, 8, 'wood', '#38302a');
  drawHdChimney(ctx, ax, ay, 0.8, 0.68, 52, 6, false, working);

  // Attached glowing brick firebox at left base
  drawDomeKiln(ctx, ax, ay, 0.34, 1.06, 0, 12, 14, '#a6442c', true, working, 0);
  drawHdDoor(ctx, ax, ay, 0.9, 1.2, 0, 8, 12, 'left', false, true);

  // Outdoor hanging smoked meat rack + stacked smoking logs
  const [rx, ry] = pt(ax, ay, 1.56, 1.0, 0);
  drawDryingFrame(ctx, rx, ry, 'meat');
  const [wx, wy] = pt(ax, ay, 0.96, 1.62, 0);
  drawWoodPile(ctx, wx, wy, false);

  return hd.finish();
}
