import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import { drawHdBox, drawHdGroundPad, poly, pt } from './ArchitecturalForms';

export function bakeFlowerBed(): BakedSprite {
  const hd = makeHdCanvas(84, 72, 42, 34);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#79a64a', '#5a8433');

  // Carved stone planter rim filled with dark garden loam
  drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 5, 'stone', '#54361d');

  // Lush foliage tufts & colorful layered blossoms
  const blooms: [number, number, string, string][] = [
    [0.32, 0.32, '#e11d48', '#fecdd3'],
    [0.66, 0.34, '#facc15', '#fef9c3'],
    [0.5, 0.5, '#a855f7', '#f3e8ff'],
    [0.34, 0.68, '#f97316', '#ffedd5'],
    [0.66, 0.66, '#ec4899', '#fce7f3'],
    [0.5, 0.28, '#38bdf8', '#e0f2fe'],
  ];
  for (const [bx, by, petal, center] of blooms) {
    const [px, py] = pt(ax, ay, bx, by, 5.5);
    ctx.fillStyle = '#26632d';
    ctx.beginPath();
    ctx.ellipse(px, py, 4.5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = petal;
    ctx.strokeStyle = '#3b1520';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(px, py - 2.4, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = center;
    ctx.beginPath();
    ctx.arc(px, py - 2.6, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  return hd.finish();
}

export function bakeHedge(): BakedSprite {
  const hd = makeHdCanvas(84, 76, 42, 38);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#6d9941', '#50782d');

  // Neat timber edging base
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.68, 0, 2.5, 'wood', '#4a311a');

  // Sculpted isometric boxwood topiary hedge with painterly foliage lighting
  const l0 = pt(ax, ay, 0.18, 0.82, 2.5);
  const b0 = pt(ax, ay, 0.82, 0.82, 2.5);
  const r0 = pt(ax, ay, 0.82, 0.18, 2.5);
  const t1 = pt(ax, ay, 0.18, 0.18, 13.5);
  const r1 = pt(ax, ay, 0.82, 0.18, 13.5);
  const b1 = pt(ax, ay, 0.82, 0.82, 13.5);
  const l1 = pt(ax, ay, 0.18, 0.82, 13.5);

  poly(ctx, [l0, b0, b1, l1]);
  ctx.fillStyle = '#3e7a33';
  ctx.fill();
  poly(ctx, [b0, r0, r1, b1]);
  ctx.fillStyle = '#2b5924';
  ctx.fill();
  poly(ctx, [t1, r1, b1, l1]);
  ctx.fillStyle = '#62a846';
  ctx.fill();

  // Organic sunlit leaf clusters & golden trim blossoms on top
  const tufts: [number, number, string][] = [
    [0.34, 0.34, '#84cc5c'],
    [0.64, 0.36, '#76bc50'],
    [0.48, 0.54, '#8ad463'],
    [0.36, 0.68, '#72b84c'],
    [0.66, 0.64, '#5fa33e'],
  ];
  for (const [gx, gy, col] of tufts) {
    const [px, py] = pt(ax, ay, gx, gy, 13.5);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#1b3617';
  ctx.lineWidth = 0.85;
  poly(ctx, [l0, b0, b1, l1]);
  ctx.stroke();
  poly(ctx, [b0, r0, r1, b1]);
  ctx.stroke();
  poly(ctx, [t1, r1, b1, l1]);
  ctx.stroke();

  // Subtle golden berry dots
  for (const [bx, by] of [
    [0.36, 0.45],
    [0.62, 0.36],
    [0.52, 0.66],
  ] as [number, number][]) {
    const [px, py] = pt(ax, ay, bx, by, 14);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  return hd.finish();
}

export function bakeStreetLamp(): BakedSprite {
  const hd = makeHdCanvas(84, 92, 42, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#b5ac9b', '#92897a', undefined, true);

  // Carved stone plinth
  drawHdBox(ctx, ax, ay, 0.34, 0.34, 0.32, 0.32, 0, 5, 'stone', '#cfc8bc');
  const [bx, by] = pt(ax, ay, 0.5, 0.5, 5);

  ctx.save();
  // Graceful wrought-iron lamp post with curved shepherd's-crook arm
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx, by - 26);
  ctx.quadraticCurveTo(bx, by - 32, bx + 8, by - 31);
  ctx.lineTo(bx + 9, by - 27);
  ctx.stroke();
  // Highlight sheen on iron shaft
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(bx - 0.8, by - 1);
  ctx.lineTo(bx - 0.8, by - 25);
  ctx.stroke();

  // Warm lantern glow halo
  const lx = bx + 9;
  const ly = by - 23;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 11);
  glow.addColorStop(0, 'rgba(253, 224, 71, 0.72)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, 11, 0, Math.PI * 2);
  ctx.fill();

  // Hexagonal medieval brass-and-glass hanging lantern
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.9;
  poly(ctx, [
    [lx - 3.5, ly - 3],
    [lx + 3.5, ly - 3],
    [lx + 2.4, ly + 3.5],
    [lx - 2.4, ly + 3.5],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(lx, ly, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // Lantern roof cap
  ctx.fillStyle = '#334155';
  poly(ctx, [
    [lx - 4.5, ly - 3],
    [lx, ly - 6.5],
    [lx + 4.5, ly - 3],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  return hd.finish();
}

export function bakeBannerArch(): BakedSprite {
  const hd = makeHdCanvas(92, 98, 46, 56);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#c4b69b', '#a0937a', undefined, true);

  // Twin carved stone plinths + tall timber triumphal arch columns
  drawHdBox(ctx, ax, ay, 0.12, 0.36, 0.22, 0.26, 0, 5.5, 'stone');
  drawHdBox(ctx, ax, ay, 0.66, 0.36, 0.22, 0.26, 0, 5.5, 'stone');
  drawHdBox(ctx, ax, ay, 0.16, 0.4, 0.14, 0.16, 5.5, 25, 'wood');
  drawHdBox(ctx, ax, ay, 0.7, 0.4, 0.14, 0.16, 5.5, 25, 'wood');

  // Shingled crimson ceremonial roof beam
  drawHdBox(ctx, ax, ay, 0.08, 0.34, 0.84, 0.28, 28, 5, 'brick', '#cf5340');

  // Twin draped crimson-and-gold swallowtail heraldic banners
  for (const gx of [0.32, 0.68]) {
    const [bx, by] = pt(ax, ay, gx, 0.52, 27.5);
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.75;
    poly(ctx, [
      [bx - 3.6, by],
      [bx + 3.6, by],
      [bx + 3.6, by + 13],
      [bx, by + 9.5],
      [bx - 3.6, by + 13],
    ]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx - 1.4, by + 3, 2.8, 4);
  }

  // Central hanging warm brass lantern
  const [mx, my] = pt(ax, ay, 0.5, 0.52, 27);
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.8;
  ctx.fillRect(mx - 2.4, my + 2, 4.8, 5.5);
  ctx.strokeRect(mx - 2.4, my + 2, 4.8, 5.5);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(mx - 1.2, my + 3.5, 2.4, 2.6);

  return hd.finish();
}

export function bakeStoneFountain(frame = 0): BakedSprite {
  const hd = makeHdCanvas(156, 134, 78, 62);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#ccc2b0', '#a69c8b', undefined, true);

  const [cx, cy] = pt(ax, ay, 1.0, 1.0, 0);
  ctx.save();
  // Sculpted octagonal-feel marble outer fountain basin
  ctx.fillStyle = '#b5ada0';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 42, 21, 0, 0, Math.PI);
  ctx.lineTo(cx - 42, cy - 5);
  ctx.ellipse(cx, cy - 5, 42, 21, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wide white marble rim & shimmering turquoise water pool
  ctx.fillStyle = '#dfd8cc';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 5, 42, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const wGrad = ctx.createRadialGradient(cx - 6, cy - 7, 3, cx, cy - 5, 36);
  wGrad.addColorStop(0, '#7dd3fc');
  wGrad.addColorStop(0.65, '#0ea5e9');
  wGrad.addColorStop(1, '#0369a1');
  ctx.fillStyle = wGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 5, 34, 16.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated concentric water ripples
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
  ctx.lineWidth = 1;
  const rOff = frame % 2 === 0 ? 0 : 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 5, 18 + rOff, 8.5 + rOff * 0.45, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Central sculpted stone pedestal + upper bowl
  ctx.fillStyle = '#d6cfc2';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  ctx.fillRect(cx - 5.5, cy - 26, 11, 21);
  ctx.strokeRect(cx - 5.5, cy - 26, 11, 21);

  ctx.fillStyle = '#e8e2d7';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 24, 15, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 24.5, 11.5, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Graceful arcing white water jets (2-frame lively splash animation!)
  const jetH = frame % 2 === 0 ? 11 : 13.5;
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 25);
  ctx.lineTo(cx, cy - 25 - jetH);
  // Arcing side sprays into lower basin
  for (const dir of [-1, 1]) {
    ctx.moveTo(cx, cy - 25 - jetH + 2);
    ctx.quadraticCurveTo(cx + dir * 14, cy - 30 - (frame % 2) * 2, cx + dir * 21, cy - 5);
  }
  ctx.stroke();
  ctx.restore();

  return hd.finish();
}

export function bakeStatue(): BakedSprite {
  const hd = makeHdCanvas(156, 152, 78, 78);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c8bfb0', '#a49b8d', undefined, true);

  // Stepped marble monument pedestal
  drawHdBox(ctx, ax, ay, 0.24, 0.24, 1.52, 1.52, 0, 5.5, 'stone', '#dad3c7');
  drawHdBox(ctx, ax, ay, 0.44, 0.44, 1.12, 1.12, 5.5, 6.5, 'stone', '#e3ddd2');
  drawHdBox(ctx, ax, ay, 0.62, 0.62, 0.76, 0.76, 12, 14, 'plaster', '#efe9de');

  // Gleaming golden commemorative plaque on front face
  const [pqx, pqy] = pt(ax, ay, 1.0, 1.38, 17);
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.8;
  ctx.fillRect(pqx - 6, pqy - 3.5, 12, 6.5);
  ctx.strokeRect(pqx - 6, pqy - 3.5, 12, 6.5);

  // Decorative corner floral urns on lower terrace
  for (const [ux, uy] of [
    [0.36, 1.56],
    [1.56, 0.36],
  ] as [number, number][]) {
    const [x, y] = pt(ax, ay, ux, uy, 5.5);
    ctx.fillStyle = '#8b8378';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.7;
    ctx.fillRect(x - 3, y - 5, 6, 5);
    ctx.strokeRect(x - 3, y - 5, 6, 5);
    ctx.fillStyle = '#2f7a38';
    ctx.beginPath();
    ctx.arc(x, y - 7, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(x, y - 8.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Detailed sculpted silver-bronze heroic knight statue raising a gleaming sword!
  const [fx, fy] = pt(ax, ay, 1.0, 1.0, 26);
  ctx.save();
  // Flowing hero cape
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.9;
  poly(ctx, [
    [fx - 7, fy],
    [fx - 4, fy - 20],
    [fx + 5, fy - 20],
    [fx + 8, fy],
  ]);
  ctx.fill();
  ctx.stroke();

  // Armored greaves & breastplate
  const mGrad = ctx.createLinearGradient(fx - 7, fy - 24, fx + 7, fy);
  mGrad.addColorStop(0, '#f1f5f9');
  mGrad.addColorStop(0.5, '#94a3b8');
  mGrad.addColorStop(1, '#475569');
  ctx.fillStyle = mGrad;
  poly(ctx, [
    [fx - 6.5, fy - 22],
    [fx + 6.5, fy - 22],
    [fx + 4.5, fy - 9],
    [fx - 4.5, fy - 9],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(fx - 4.5, fy - 9, 3.8, 9);
  ctx.strokeRect(fx - 4.5, fy - 9, 3.8, 9);
  ctx.fillRect(fx + 0.7, fy - 9, 3.8, 9);
  ctx.strokeRect(fx + 0.7, fy - 9, 3.8, 9);

  // Crested knight great-helm with golden plume
  ctx.beginPath();
  ctx.roundRect(fx - 4, fy - 30, 8, 8, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(fx - 2.6, fy - 26.5, 5.2, 1.3);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(fx, fy - 32, 3.8, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Raised gleaming broadsword with golden crossguard!
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(fx + 7.5, fy - 18);
  ctx.lineTo(fx + 8.5, fy - 38);
  ctx.stroke();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx + 4.5, fy - 21);
  ctx.lineTo(fx + 11.5, fy - 21);
  ctx.stroke();
  ctx.restore();

  return hd.finish();
}
