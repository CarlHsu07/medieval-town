import { shadeHex } from './SpritePrimitives';
import { drawHdBox, INK, poly, pt } from './ArchitecturalCore';
export function drawHdDoor(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  baseElev: number,
  wPx: number,
  hPx: number,
  face: 'left' | 'right' = 'left',
  arched = true,
  ironBanded = false
): void {
  const [x, y] = pt(ax, ay, gx, gy, baseElev);
  const skewY = face === 'left' ? 0.5 : -0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, skewY * 0.5, 0, 1, 0, 0);
  ctx.fillStyle = face === 'left' ? '#5c361a' : '#452712';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  if (arched) {
    ctx.arc(0, -hPx + wPx * 0.5, wPx * 0.5, Math.PI, 0);
    ctx.lineTo(wPx * 0.5, 0);
    ctx.lineTo(-wPx * 0.5, 0);
  } else {
    ctx.rect(-wPx * 0.5, -hPx, wPx, hPx);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (ironBanded) {
    ctx.strokeStyle = '#2b3038';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-wPx * 0.45, -hPx * 0.62);
    ctx.lineTo(wPx * 0.45, -hPx * 0.62);
    ctx.moveTo(-wPx * 0.45, -hPx * 0.28);
    ctx.lineTo(wPx * 0.45, -hPx * 0.28);
    ctx.stroke();
  }
  ctx.fillStyle = '#e8c468';
  ctx.beginPath();
  ctx.arc(wPx * 0.22, -hPx * 0.45, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawHdWindow(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  baseElev: number,
  wPx: number,
  hPx: number,
  face: 'left' | 'right' = 'left',
  lit = true,
  gothic = false
): void {
  const [x, y] = pt(ax, ay, gx, gy, baseElev);
  const skewY = face === 'left' ? 0.5 : -0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, skewY * 0.5, 0, 1, 0, 0);

  // Frame
  ctx.fillStyle = '#3b2414';
  ctx.beginPath();
  if (gothic) {
    ctx.moveTo(-wPx * 0.55, 0);
    ctx.lineTo(-wPx * 0.55, -hPx * 0.6);
    ctx.quadraticCurveTo(0, -hPx * 1.15, wPx * 0.55, -hPx * 0.6);
    ctx.lineTo(wPx * 0.55, 0);
  } else {
    ctx.rect(-wPx * 0.55, -hPx, wPx * 1.1, hPx);
  }
  ctx.closePath();
  ctx.fill();

  // Glass
  ctx.fillStyle = lit ? '#f9d578' : '#587896';
  ctx.fillRect(-wPx * 0.38, -hPx * 0.85, wPx * 0.76, hPx * 0.75);
  // Mullion cross
  ctx.strokeStyle = '#3b2414';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, -hPx * 0.85);
  ctx.lineTo(0, -hPx * 0.1);
  ctx.moveTo(-wPx * 0.38, -hPx * 0.48);
  ctx.lineTo(wPx * 0.38, -hPx * 0.48);
  ctx.stroke();
  ctx.restore();
}

export function drawHdChimney(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  gx: number,
  gy: number,
  baseElev: number,
  hPx: number,
  brick = true,
  smoking = false
): void {
  drawHdBox(ctx, ax, ay, gx, gy, 0.2, 0.2, baseElev, hPx, brick ? 'brick' : 'stone', '#38302a');
  const [tx, ty] = pt(ax, ay, gx + 0.1, gy + 0.1, baseElev + hPx);
  ctx.save();
  ctx.fillStyle = '#4a3d35';
  ctx.fillRect(tx - 5, ty - 2, 10, 2.5);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.7;
  ctx.strokeRect(tx - 5, ty - 2, 10, 2.5);
  if (smoking) {
    ctx.fillStyle = 'rgba(235, 232, 224, 0.68)';
    ctx.beginPath();
    ctx.arc(tx + 1, ty - 6, 3.2, 0, Math.PI * 2);
    ctx.arc(tx + 4, ty - 11, 4.4, 0, Math.PI * 2);
    ctx.arc(tx + 8, ty - 16, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawLivestock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: 'cow' | 'sheep' | 'pig' | 'beehive',
  flip = false
): void {
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);

  if (kind === 'beehive') {
    // Wooden stand
    ctx.strokeStyle = '#5a361a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-3.5, 2);
    ctx.lineTo(-3.5, -2);
    ctx.moveTo(3.5, 2);
    ctx.lineTo(3.5, -2);
    ctx.moveTo(-4.8, -2);
    ctx.lineTo(4.8, -2);
    ctx.stroke();
    // Coiled golden woven straw skep dome
    ctx.fillStyle = '#e5b84b';
    ctx.beginPath();
    ctx.arc(0, -5, 4.4, Math.PI, 0);
    ctx.lineTo(4.4, -2);
    ctx.lineTo(-4.4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8a5f14';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-4.2, -3.5);
    ctx.lineTo(4.2, -3.5);
    ctx.moveTo(-3.8, -5.5);
    ctx.lineTo(3.8, -5.5);
    ctx.moveTo(-2.6, -7.4);
    ctx.lineTo(2.6, -7.4);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // Dark bee entrance hole
    ctx.fillStyle = '#24160a';
    ctx.beginPath();
    ctx.arc(0, -3.1, 1.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'cow') {
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 6.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs
    ctx.strokeStyle = '#2c2420';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(-4, 2.2);
    ctx.moveTo(-1.5, -2);
    ctx.lineTo(-1.5, 2.2);
    ctx.moveTo(2.5, -2);
    ctx.lineTo(2.5, 2.2);
    ctx.moveTo(4.5, -2);
    ctx.lineTo(4.5, 2.2);
    ctx.stroke();
    // White body + black dairy patches
    ctx.fillStyle = '#f6f3ec';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(0, -4.5, 6.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#262320';
    ctx.beginPath();
    ctx.ellipse(-1.5, -5.2, 2.5, 1.8, 0.2, 0, Math.PI * 2);
    ctx.ellipse(3, -3.8, 1.8, 1.4, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Head + horns
    ctx.fillStyle = '#f6f3ec';
    ctx.beginPath();
    ctx.ellipse(6.4, -6.2, 2.6, 2.1, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#d6c6a2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5.6, -8);
    ctx.lineTo(4.8, -9.8);
    ctx.moveTo(7.2, -8);
    ctx.lineTo(8.2, -9.6);
    ctx.stroke();
  } else if (kind === 'sheep') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 1.8, 5, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c2520';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2.5, -1);
    ctx.lineTo(-2.5, 1.8);
    ctx.moveTo(2, -1);
    ctx.lineTo(2, 1.8);
    ctx.stroke();
    // Fluffy cream fleece cloud
    ctx.fillStyle = '#f4efe2';
    ctx.strokeStyle = '#6c6256';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(-2.2, -3.5, 2.8, 0, Math.PI * 2);
    ctx.arc(0.5, -4.5, 3.2, 0, Math.PI * 2);
    ctx.arc(2.6, -3.2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Dark head
    ctx.fillStyle = '#332c28';
    ctx.beginPath();
    ctx.ellipse(4.8, -4, 1.9, 1.6, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Plump pink pig
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 1.8, 5.2, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b06d68';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-3, -1);
    ctx.lineTo(-3, 1.8);
    ctx.moveTo(2.5, -1);
    ctx.lineTo(2.5, 1.8);
    ctx.stroke();
    ctx.fillStyle = '#f2a7a0';
    ctx.strokeStyle = '#7a3f3a';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(0, -3.4, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Snout
    ctx.fillStyle = '#e5867e';
    ctx.beginPath();
    ctx.ellipse(5, -3.2, 1.8, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBarrelCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count = 2
): void {
  const offsets: [number, number][] =
    count === 1 ? [[0, 0]] : count === 2 ? [[-3.5, 1], [3.5, -1]] : [[-4, 1.5], [3.5, 1.5], [0, -3.5]];
  ctx.save();
  for (const [ox, oy] of offsets) {
    const bx = x + ox;
    const by = y + oy;
    ctx.fillStyle = '#8f5b2d';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(bx, by, 3.4, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#383d45';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(bx - 3.2, by - 1.5);
    ctx.lineTo(bx + 3.2, by - 1.5);
    ctx.moveTo(bx - 3.2, by + 1.5);
    ctx.lineTo(bx + 3.2, by + 1.5);
    ctx.stroke();
    ctx.fillStyle = '#b9834e';
    ctx.beginPath();
    ctx.ellipse(bx, by - 3.4, 2.4, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawSackPile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count = 3,
  color = '#dac18e'
): void {
  const offsets: [number, number][] =
    count <= 2 ? [[-3, 1], [3, 1]] : [[-4, 2], [3.5, 2], [0, -2.5]];
  ctx.save();
  for (const [ox, oy] of offsets) {
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(x + ox, y + oy, 3.6, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#6c4f28';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + ox - 2, y + oy - 2.6);
    ctx.lineTo(x + ox + 2, y + oy - 2.6);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCrateStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count = 2,
  tint = '#b98348'
): void {
  const drawOne = (cx: number, cy: number): void => {
    ctx.fillStyle = tint;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.fillRect(cx - 4.5, cy - 4.5, 9, 8);
    ctx.strokeRect(cx - 4.5, cy - 4.5, 9, 8);
    ctx.strokeStyle = shadeHex(tint, 0.65);
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, cy - 4.5);
    ctx.lineTo(cx + 4.5, cy + 3.5);
    ctx.stroke();
  };
  ctx.save();
  drawOne(x - 4, y);
  if (count >= 2) drawOne(x + 4, y + 1);
  if (count >= 3) drawOne(x, y - 6.5);
  ctx.restore();
}

export function drawWoodPile(ctx: CanvasRenderingContext2D, x: number, y: number, planks = false): void {
  ctx.save();
  if (planks) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#dfb374' : '#c99755';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.65;
      ctx.fillRect(x - 10, y - i * 2.4, 20, 2.4);
      ctx.strokeRect(x - 10, y - i * 2.4, 20, 2.4);
    }
  } else {
    const rows = [
      [-6, 0],
      [-2, 0],
      [2, 0],
      [6, 0],
      [-4, -3.2],
      [0, -3.2],
      [4, -3.2],
      [-2, -6.2],
      [2, -6.2],
    ];
    for (const [ox, oy] of rows) {
      ctx.fillStyle = '#6c4220';
      ctx.fillRect(x + ox - 4, y + oy - 1.5, 8, 3.2);
      ctx.fillStyle = '#d6b07a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.arc(x + ox + 4, y + oy, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawCauldronFire(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  liquidColor: string,
  glowing = true
): void {
  ctx.save();
  if (glowing) {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(x, y + 3.2, 5.5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.ellipse(x, y + 3, 2.8, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Black iron pot
  ctx.fillStyle = '#2a2e35';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y - 1, 5.8, 0, Math.PI);
  ctx.lineTo(x - 5.8, y - 3.5);
  ctx.lineTo(x + 5.8, y - 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Bubbling surface
  ctx.fillStyle = liquidColor;
  ctx.beginPath();
  ctx.ellipse(x, y - 3.5, 5.2, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#474e58';
  ctx.stroke();
  ctx.restore();
}

export function drawDryingFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  content: 'hide' | 'cloth' | 'fish' | 'herb' | 'meat',
  accentColor = '#3b82f6'
): void {
  ctx.save();
  // Wooden crossbar frame
  ctx.strokeStyle = '#684121';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x - 9, y + 3);
  ctx.lineTo(x - 9, y - 13);
  ctx.moveTo(x + 9, y + 3);
  ctx.lineTo(x + 9, y - 13);
  ctx.moveTo(x - 11, y - 12);
  ctx.lineTo(x + 11, y - 12);
  ctx.stroke();

  if (content === 'hide') {
    ctx.fillStyle = '#c4864b';
    ctx.strokeStyle = '#5a3517';
    ctx.lineWidth = 0.8;
    poly(ctx, [
      [x - 6, y - 10],
      [x + 6, y - 10],
      [x + 7, y - 2],
      [x + 3, y + 1],
      [x - 3, y + 1],
      [x - 7, y - 2],
    ]);
    ctx.fill();
    ctx.stroke();
  } else if (content === 'cloth') {
    const cols = [accentColor, '#e5534b', '#eab308'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[i];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.fillRect(x - 7.5 + i * 5.2, y - 11.5, 4.4, 10.5);
      ctx.strokeRect(x - 7.5 + i * 5.2, y - 11.5, 4.4, 10.5);
    }
  } else if (content === 'fish') {
    for (let i = 0; i < 3; i++) {
      const fx = x - 5.5 + i * 5.5;
      ctx.fillStyle = '#9ec5e6';
      ctx.strokeStyle = '#2d4b66';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(fx, y - 6.5, 1.8, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (content === 'herb') {
    for (let i = 0; i < 3; i++) {
      const fx = x - 5.5 + i * 5.5;
      ctx.fillStyle = i === 1 ? '#8b5cf6' : '#4d8a3b';
      ctx.beginPath();
      ctx.ellipse(fx, y - 6.5, 2.2, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Smoked hams / sausages
    for (let i = 0; i < 3; i++) {
      const fx = x - 5.5 + i * 5.5;
      ctx.fillStyle = '#a83c2b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(fx, y - 6, 2.4, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawArcheryTarget(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  // Wooden tripod stand
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x - 6, y + 3);
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x + 6, y + 3);
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x + 2, y + 1);
  ctx.stroke();
  // Bullseye concentric rings
  const rings: [number, string][] = [
    [6.5, '#f5efe0'],
    [4.9, '#2563eb'],
    [3.3, '#dc2626'],
    [1.6, '#facc15'],
  ];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y - 7.5, r * 0.85, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(x, y - 7.5, 5.5, 6.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawSpokedWheel(ctx: CanvasRenderingContext2D, x: number, y: number, r = 7): void {
  ctx.save();
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#a8703b';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.fillStyle = '#4e3119';
  ctx.beginPath();
  ctx.arc(x, y, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawPennantBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  color: string,
  trimColor = '#f6d57a'
): void {
  ctx.save();
  ctx.strokeStyle = '#4b3019';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.6;
  poly(ctx, [
    [x, y - h],
    [x + 10, y - h + 2.5],
    [x + 7.5, y - h + 4.5],
    [x + 10, y - h + 6.5],
    [x, y - h + 6.5],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = trimColor;
  ctx.fillRect(x + 1.5, y - h + 2.5, 4, 1.4);
  ctx.restore();
}

export function drawGuildSign(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bgColor: string,
  symbol: 'mug' | 'boot' | 'bread' | 'cross' | 'scales' | 'anvil' | 'shield' | 'crown'
): void {
  ctx.save();
  // Iron hanging bracket
  ctx.strokeStyle = '#2c3138';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 5);
  ctx.lineTo(x + 5, y - 5);
  ctx.stroke();
  // Wooden sign plaque
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.fillRect(x - 4, y - 4, 10, 9);
  ctx.strokeRect(x - 4, y - 4, 10, 9);

  // Miniature crisp icon
  if (symbol === 'cross') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(x - 0.5, y - 2.5, 3, 6);
    ctx.fillRect(x - 2, y - 1, 6, 3);
  } else if (symbol === 'mug') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x - 1.5, y - 1.5, 4.5, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 1.5, y - 2.8, 4.5, 1.5);
  } else if (symbol === 'boot') {
    ctx.fillStyle = '#5c3318';
    ctx.fillRect(x - 1.5, y - 2.5, 2.5, 5.5);
    ctx.fillRect(x - 1.5, y + 1, 5.2, 2.2);
  } else if (symbol === 'crown') {
    ctx.fillStyle = '#facc15';
    poly(ctx, [
      [x - 2.5, y + 2.5],
      [x - 2.5, y - 1.5],
      [x - 0.5, y + 0.3],
      [x + 1, y - 2],
      [x + 2.5, y + 0.3],
      [x + 4.5, y - 1.5],
      [x + 4.5, y + 2.5],
    ]);
    ctx.fill();
  } else if (symbol === 'scales') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 1, y - 2.8);
    ctx.lineTo(x + 1, y + 2.8);
    ctx.moveTo(x - 2.5, y - 1.5);
    ctx.lineTo(x + 4.5, y - 1.5);
    ctx.stroke();
  } else if (symbol === 'shield') {
    ctx.fillStyle = '#e2e8f0';
    poly(ctx, [
      [x - 2, y - 2.5],
      [x + 4, y - 2.5],
      [x + 4, y + 0.5],
      [x + 1, y + 3.2],
      [x - 2, y + 0.5],
    ]);
    ctx.fill();
  } else if (symbol === 'anvil') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - 2.5, y - 1.5, 7, 2.4);
    ctx.fillRect(x - 1, y + 0.9, 4, 2);
  } else {
    // Bread loaf
    ctx.fillStyle = '#e09f45';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 0.5, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
