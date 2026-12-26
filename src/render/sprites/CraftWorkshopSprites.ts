import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawBarrelCluster,
  drawCauldronFire,
  drawDryingFrame,
  drawGuildSign,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawLeanToCanopy,
  drawSackPile,
  drawSpokedWheel,
  drawStripedAwning,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeWeaver(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#beb296', '#9a8e72', undefined, true);

  // Timber weaver workshop hall
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.98, 0.82, 0, 20, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.98, 0.82, 20, 14, 'blue', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 0.96, 0, 8, 11.5, 'left', true);

  // Open covered loom veranda with wooden handloom & colorful cloth!
  drawLeanToCanopy(ctx, ax, ay, 1.08, 0.34, 0.78, 0.88, 0, 16, 'brown', () => {
    const [lx, ly] = pt(ax, ay, 1.46, 0.78, 0);
    ctx.strokeStyle = '#683f1d';
    ctx.lineWidth = 2;
    ctx.strokeRect(lx - 10, ly - 12, 20, 12);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(lx - 8, ly - 10, 16, 6);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(lx - 8, ly - 7, 16, 2);
  });

  // Two vivid hanging colorful cloth drying racks in front courtyard!
  const [c1x, c1y] = pt(ax, ay, 0.62, 1.5, 0);
  drawDryingFrame(ctx, c1x, c1y, 'cloth', '#2563eb');
  const [c2x, c2y] = pt(ax, ay, 1.38, 1.52, 0);
  drawDryingFrame(ctx, c2x, c2y, 'cloth', '#16a34a');

  return hd.finish();
}

export function bakeTailor(): BakedSprite {
  const hd = makeHdCanvas(156, 148, 78, 72);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8beaa', '#a49984', undefined, true);

  // Elegant two-story plaster-and-timber tailor boutique
  drawHdBox(ctx, ax, ay, 0.18, 0.16, 1.12, 0.92, 0, 23, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.18, 0.16, 1.12, 0.92, 23, 15, 'blue', 'plaster', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 1.08, 0, 8, 12, 'left', true);
  drawHdWindow(ctx, ax, ay, 1.02, 1.08, 10, 7, 8, 'left', true);

  // Royal blue-and-gold striped boutique awning!
  drawStripedAwning(ctx, ax, ay, 0.24, 1.08, 1.0, 14, 0.36, '#1d4ed8', '#facc15', 'left');

  // Dressed mannequin stand & colorful rolled fabric bolts in courtyard
  const [mx, my] = pt(ax, ay, 1.5, 1.05, 0);
  // Stand post
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(mx, my + 2);
  ctx.lineTo(mx, my - 15);
  ctx.stroke();
  // Scarlet & gold tunic on mannequin
  ctx.fillStyle = '#dc2626';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  poly(ctx, [
    [mx - 4, my - 15],
    [mx + 4, my - 15],
    [mx + 6.5, my - 3],
    [mx - 6.5, my - 3],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(mx - 4.5, my - 9, 9, 2);

  // Stacked rolled bolts of silk & wool cloth
  const [bx, by] = pt(ax, ay, 0.78, 1.56, 0);
  const boltCols = ['#7c3aed', '#0ea5e9', '#e11d48'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = boltCols[i];
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.7;
    ctx.fillRect(bx - 10 + i * 7, by - 4 - i * 1.2, 6, 8);
    ctx.strokeRect(bx - 10 + i * 7, by - 4 - i * 1.2, 6, 8);
  }

  return hd.finish();
}

export function bakeTannery(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#9c8664', '#7b6647');

  // Rustic wooden tannery shed at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.88, 0.76, 0, 18, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.88, 0.76, 18, 12, 'brown', 'wood', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 0.9, 0, 7.5, 11, 'left', false);

  // Two unmistakable sunken stone-rimmed brown tanning vats!
  for (const [gx, gy] of [[1.38, 0.62], [1.38, 1.26]] as [number, number][]) {
    const [vx, vy] = pt(ax, ay, gx, gy, 0);
    ctx.fillStyle = '#8b8277';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(vx, vy, 12, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5c3718';
    ctx.beginPath();
    ctx.ellipse(vx, vy - 0.8, 9.2, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Soaking tan leather corner sticking out
    ctx.fillStyle = '#c4864b';
    ctx.fillRect(vx - 3, vy - 3, 6, 3.5);
  }

  // Two prominent wooden stretched-hide drying racks in front!
  const [h1x, h1y] = pt(ax, ay, 0.48, 1.44, 0);
  drawDryingFrame(ctx, h1x, h1y, 'hide');
  const [h2x, h2y] = pt(ax, ay, 1.0, 1.68, 0);
  drawDryingFrame(ctx, h2x, h2y, 'hide');

  return hd.finish();
}

export function bakeCobbler(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c2b398', '#9e8f75', undefined, true);

  // Cozy timber cobbler house
  drawHdBox(ctx, ax, ay, 0.16, 0.18, 1.08, 0.88, 0, 20, 'timber');
  drawHdGableRoof(ctx, ax, ay, 0.16, 0.18, 1.08, 0.88, 20, 14, 'green', 'timber', 'x');
  drawHdDoor(ctx, ax, ay, 0.54, 1.06, 0, 8, 11.5, 'left', true);
  drawHdWindow(ctx, ax, ay, 0.96, 1.06, 8, 6.5, 6.5, 'left', true);

  // Emerald-green & cream striped cobbler awning!
  drawStripedAwning(ctx, ax, ay, 0.24, 1.06, 0.94, 13.5, 0.34, '#2f7a44', '#faf3e3', 'left');

  // Hanging giant boot guild sign!
  const [gx, gy] = pt(ax, ay, 0.2, 1.24, 16);
  drawGuildSign(ctx, gx, gy, '#f4e3be', 'boot');

  // Outdoor cobbler shoe bench displaying finished leather boots
  const [bx, by] = pt(ax, ay, 1.46, 1.12, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  ctx.fillRect(bx - 12, by - 5, 24, 5.5);
  ctx.strokeRect(bx - 12, by - 5, 24, 5.5);
  // Pair of miniature boots
  for (const ox of [-6, 3]) {
    ctx.fillStyle = '#5c3317';
    ctx.fillRect(bx + ox, by - 11, 3.2, 6);
    ctx.fillRect(bx + ox, by - 7.5, 6.2, 2.6);
  }
  const [rx, ry] = pt(ax, ay, 0.85, 1.56, 0);
  drawBarrelCluster(ctx, rx, ry, 2);

  return hd.finish();
}

export function bakeFurnitureShop(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c3a87d', '#9f855c', undefined, true);

  // Joiner workshop hall at back-left
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.96, 0.8, 0, 20, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.96, 0.8, 20, 14, 'orange', 'wood', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 0.94, 0, 8, 12, 'left', false);

  // Open carpentry showcase canopy displaying finished wooden cabinet & chairs!
  drawLeanToCanopy(ctx, ax, ay, 1.04, 0.34, 0.82, 0.96, 0, 17, 'brown', () => {
    const [fx, fy] = pt(ax, ay, 1.44, 0.82, 0);
    // Tall carved wooden wardrobe cabinet
    ctx.fillStyle = '#8b572a';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.8;
    ctx.fillRect(fx - 10, fy - 14, 10, 14);
    ctx.strokeRect(fx - 10, fy - 14, 10, 14);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(fx - 6, fy - 8, 1.8, 1.8);
    // Finished wooden chair beside it
    ctx.strokeStyle = '#6c3e1b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx + 4, fy);
    ctx.lineTo(fx + 4, fy - 11);
    ctx.moveTo(fx + 10, fy);
    ctx.lineTo(fx + 10, fy - 5);
    ctx.moveTo(fx + 4, fy - 5);
    ctx.lineTo(fx + 10, fy - 5);
    ctx.stroke();
  });

  // Golden lumber plank stacks & carpenter workbench in front
  const [px, py] = pt(ax, ay, 0.62, 1.5, 0);
  drawWoodPile(ctx, px, py, true);
  const [px2, py2] = pt(ax, ay, 1.38, 1.56, 0);
  drawWoodPile(ctx, px2, py2, true);

  return hd.finish();
}

export function bakeWheelwright(): BakedSprite {
  const hd = makeHdCanvas(156, 146, 78, 70);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#bfa57a', '#9c835b');

  // Timber wagonmaker shop at back
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.94, 0.78, 0, 19, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.94, 0.78, 19, 13, 'brown', 'wood', 'x');
  drawHdDoor(ctx, ax, ay, 0.56, 0.92, 0, 9, 12, 'left', false);

  // Open wagon assembly shed with wooden cart body inside
  drawLeanToCanopy(ctx, ax, ay, 1.02, 0.28, 0.84, 0.92, 0, 17, 'brown', () => {
    const [cx, cy] = pt(ax, ay, 1.44, 0.78, 0);
    ctx.fillStyle = '#9e6835';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.85;
    ctx.fillRect(cx - 12, cy - 10, 22, 8);
    ctx.strokeRect(cx - 12, cy - 10, 22, 8);
    drawSpokedWheel(ctx, cx - 5, cy - 1, 5.5);
    drawSpokedWheel(ctx, cx + 6, cy - 1, 5.5);
  });

  // Two large unmistakable wooden spoked cartwheels leaning in front courtyard!
  const [w1x, w1y] = pt(ax, ay, 0.54, 1.42, 0);
  drawSpokedWheel(ctx, w1x, w1y - 6, 8.5);
  const [w2x, w2y] = pt(ax, ay, 0.96, 1.62, 0);
  drawSpokedWheel(ctx, w2x, w2y - 6, 8);

  // Spare lumber beams
  const [lx, ly] = pt(ax, ay, 1.48, 1.54, 0);
  drawWoodPile(ctx, lx, ly, true);

  return hd.finish();
}

export function bakeBasketShop(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#a99962', '#877849');

  // Open thatched willow-weaving pavilion
  drawLeanToCanopy(ctx, ax, ay, 0.1, 0.1, 0.78, 0.62, 0, 15, 'thatch', () => {
    const [wx, wy] = pt(ax, ay, 0.48, 0.44, 0);
    // Tall bundled golden willow reeds
    ctx.fillStyle = '#d9ae46';
    ctx.strokeStyle = '#5c4110';
    ctx.lineWidth = 0.75;
    ctx.fillRect(wx - 10, wy - 12, 5, 11);
    ctx.strokeRect(wx - 10, wy - 12, 5, 11);
    ctx.fillRect(wx + 5, wy - 11, 5, 10);
    ctx.strokeRect(wx + 5, wy - 11, 5, 10);
  });

  // Clusters of unmistakable woven golden baskets displayed in front!
  const baskets: [number, number, number][] = [
    [0.32, 0.76, 4.8],
    [0.54, 0.84, 5.2],
    [0.74, 0.72, 4.5],
    [0.46, 0.68, 4.2],
  ];
  for (const [gx, gy, r] of baskets) {
    const [bx, by] = pt(ax, ay, gx, gy, 0);
    ctx.fillStyle = '#e0b04b';
    ctx.strokeStyle = '#6c4914';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(bx, by - 1, r, 0, Math.PI);
    ctx.lineTo(bx - r, by - 4);
    ctx.lineTo(bx + r, by - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Basket handle arch
    ctx.strokeStyle = '#8b5e1d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bx, by - 4, r * 0.75, Math.PI, 0);
    ctx.stroke();
  }

  return hd.finish();
}

export function bakeChandler(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#bfa984', '#9a8563');

  // Cozy stone wax-melting cottage at back-left
  drawHdBox(ctx, ax, ay, 0.1, 0.1, 0.56, 0.52, 0, 16, 'stone');
  drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 0.56, 0.52, 16, 10, 'orange', 'stone', 'x');
  drawHdChimney(ctx, ax, ay, 0.18, 0.16, 22, 8, true, true);

  // Iconic spoked wooden candle-dipping rack dripping tall cream-white candles!
  const [rx, ry] = pt(ax, ay, 0.72, 0.58, 0);
  ctx.strokeStyle = '#5a361a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rx, ry + 2);
  ctx.lineTo(rx, ry - 16);
  ctx.moveTo(rx - 9, ry - 14);
  ctx.lineTo(rx + 9, ry - 14);
  ctx.stroke();
  for (const ox of [-7, -3.5, 0, 3.5, 7]) {
    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#927545';
    ctx.lineWidth = 0.6;
    ctx.fillRect(rx + ox - 1.2, ry - 13.5, 2.4, 8.5);
    ctx.strokeRect(rx + ox - 1.2, ry - 13.5, 2.4, 8.5);
    // Warm tiny flame/wick dot at tip
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(rx + ox - 0.6, ry - 15, 1.2, 1.5);
  }

  // Warm golden beeswax cauldron in front
  const [cx, cy] = pt(ax, ay, 0.42, 0.8, 0);
  drawCauldronFire(ctx, cx, cy, '#facc15', true);

  return hd.finish();
}

export function bakeSoapWorks(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#adb3a8', '#8b9187');

  // Stone lye-boiling shed at back-left
  drawHdBox(ctx, ax, ay, 0.1, 0.1, 0.56, 0.52, 0, 15, 'plaster');
  drawHdGableRoof(ctx, ax, ay, 0.1, 0.1, 0.56, 0.52, 15, 10, 'blue', 'plaster', 'x');
  drawHdChimney(ctx, ax, ay, 0.16, 0.16, 21, 8, false, true);

  // Bubbling outdoor iron lye & tallow cauldron with foaming pink-white suds!
  const [cx, cy] = pt(ax, ay, 0.4, 0.78, 0);
  drawCauldronFire(ctx, cx, cy, '#f9d6e0', true);
  // Floating soap bubbles above cauldron
  ctx.fillStyle = 'rgba(255, 240, 248, 0.85)';
  ctx.beginPath();
  ctx.arc(cx - 2, cy - 9, 2.2, 0, Math.PI * 2);
  ctx.arc(cx + 3, cy - 11.5, 1.8, 0, Math.PI * 2);
  ctx.arc(cx + 1, cy - 14.5, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Slatted wooden soap drying rack stacked with neat pale-cream soap bars!
  const [sx, sy] = pt(ax, ay, 0.74, 0.66, 0);
  ctx.fillStyle = '#7c4d25';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  ctx.fillRect(sx - 8, sy - 6, 16, 7);
  ctx.strokeRect(sx - 8, sy - 6, 16, 7);
  for (const ox of [-5.5, -1, 3.5]) {
    ctx.fillStyle = '#fdf2f8';
    ctx.strokeStyle = '#be9ca8';
    ctx.lineWidth = 0.6;
    ctx.fillRect(sx + ox, sy - 8.5, 3.5, 2.8);
    ctx.strokeRect(sx + ox, sy - 8.5, 3.5, 2.8);
  }
  const [kx, ky] = pt(ax, ay, 0.68, 0.28, 0);
  drawSackPile(ctx, kx, ky, 2, '#d1d5db');

  return hd.finish();
}
