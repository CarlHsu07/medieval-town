import {
  BakedSprite,
  drawGroundPad,
  drawPixelIsoBox,
  fillPixelPoly,
  isoPt,
  makeCanvas,
} from './SpritePrimitives';

export function bakeFlowerBed(): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 56);
  const ax = 36;
  const ay = 20;
  drawGroundPad(ctx, ax, ay, 1, 1, '#5a7d43', '#496a35');
  // Low stone planter rim
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 4, 'stone', '#6b472a');
  // Inner rich soil bed
  const soilPts = [
    isoPt(ax, ay, 0.22, 0.22, 4),
    isoPt(ax, ay, 0.78, 0.22, 4),
    isoPt(ax, ay, 0.78, 0.78, 4),
    isoPt(ax, ay, 0.22, 0.78, 4),
  ];
  fillPixelPoly(ctx, soilPts, (x, y) => ((x + y) % 2 === 0 ? '#5b3c22' : '#4a301b'));
  // Colorful flower tufts
  const blooms: Array<[number, number, string, string]> = [
    [0.34, 0.34, '#e11d48', '#fecdd3'],
    [0.64, 0.36, '#facc15', '#fef9c3'],
    [0.48, 0.52, '#a855f7', '#f3e8ff'],
    [0.36, 0.68, '#f97316', '#ffedd5'],
    [0.66, 0.64, '#ec4899', '#fce7f3'],
  ];
  for (const [bx, by, petal, center] of blooms) {
    const p = isoPt(ax, ay, bx, by, 5);
    ctx.fillStyle = '#1f5c2b';
    ctx.fillRect(p[0] - 2, p[1] - 1, 5, 3);
    ctx.fillStyle = petal;
    ctx.fillRect(p[0] - 2, p[1] - 4, 4, 3);
    ctx.fillRect(p[0] - 1, p[1] - 5, 2, 1);
    ctx.fillStyle = center;
    ctx.fillRect(p[0] - 1, p[1] - 3, 2, 1);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeHedge(): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 60);
  const ax = 36;
  const ay = 24;
  drawGroundPad(ctx, ax, ay, 1, 1, '#4c7036', '#3d5c2b');
  // Base shadow / trimmed soil strip
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.68, 0, 2, 'wood', '#3d2a18');
  // Sculpted boxwood hedge block with leafy pixel stipple
  const l0 = isoPt(ax, ay, 0.18, 0.82, 2);
  const b0 = isoPt(ax, ay, 0.82, 0.82, 2);
  const r0 = isoPt(ax, ay, 0.82, 0.18, 2);
  const t1 = isoPt(ax, ay, 0.18, 0.18, 12);
  const r1 = isoPt(ax, ay, 0.82, 0.18, 12);
  const b1 = isoPt(ax, ay, 0.82, 0.82, 12);
  const l1 = isoPt(ax, ay, 0.18, 0.82, 12);

  fillPixelPoly(
    ctx,
    [l0, b0, b1, l1],
    (x, y) => ((x * 7 + y * 13) % 5 === 0 ? '#4d8b3e' : (x + y) % 2 === 0 ? '#3a7230' : '#2e5d27'),
    '#1b3617'
  );
  fillPixelPoly(
    ctx,
    [b0, r0, r1, b1],
    (x, y) => ((x * 11 + y * 5) % 4 === 0 ? '#2f5f27' : '#234a1d'),
    '#162d12'
  );
  fillPixelPoly(
    ctx,
    [t1, r1, b1, l1],
    (x, y) => ((x * 3 + y * 7) % 6 === 0 ? '#84cc5c' : (x + y) % 2 === 0 ? '#5fa143' : '#4d8c37'),
    '#1f4018'
  );
  // Subtle berry flecks
  const berryPts: Array<[number, number]> = [
    [0.35, 0.45],
    [0.62, 0.35],
    [0.52, 0.68],
  ];
  for (const [bx, by] of berryPts) {
    const p = isoPt(ax, ay, bx, by, 12);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(p[0], p[1] - 1, 1, 1);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeStreetLamp(): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 74);
  const ax = 36;
  const ay = 34;
  drawGroundPad(ctx, ax, ay, 1, 1, '#686259', '#534e47');
  // Small octagonal stone plinth
  drawPixelIsoBox(ctx, ax, ay, 0.36, 0.36, 0.28, 0.28, 0, 4, 'stone', '#a8a29e');
  const base = isoPt(ax, ay, 0.5, 0.5, 4);
  // Wrought-iron post
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(base[0] - 2, base[1] - 22, 4, 22);
  ctx.fillStyle = '#475569';
  ctx.fillRect(base[0] - 1, base[1] - 22, 1, 22);
  // Crossbar arm + lantern cage
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(base[0] - 2, base[1] - 24, 9, 2);
  ctx.fillRect(base[0] + 5, base[1] - 22, 1, 3);
  // Lantern glass & warm flame core
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(base[0] + 3, base[1] - 19, 5, 6);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(base[0] + 4, base[1] - 18, 3, 4);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(base[0] + 5, base[1] - 17, 2, 2);
  // Lantern cap
  ctx.fillStyle = '#334155';
  ctx.fillRect(base[0] + 2, base[1] - 20, 7, 1);
  // Small brass finial
  ctx.fillStyle = '#eab308';
  ctx.fillRect(base[0] - 1, base[1] - 25, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBannerArch(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 84);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, '#6f6250', '#5a4e40');
  // Twin stone bases + tall timber pillars
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.38, 0.2, 0.24, 0, 5, 'stone', '#a8a29e');
  drawPixelIsoBox(ctx, ax, ay, 0.66, 0.38, 0.2, 0.24, 0, 5, 'stone', '#a8a29e');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.42, 0.12, 0.14, 5, 24, 'wood', '#78502b');
  drawPixelIsoBox(ctx, ax, ay, 0.7, 0.42, 0.12, 0.14, 5, 24, 'wood', '#78502b');
  // Crossbeam arch roof
  drawPixelIsoBox(ctx, ax, ay, 0.1, 0.36, 0.8, 0.26, 26, 5, 'shingle_red', '#b91c1c');
  // Twin heraldic banners draped down front
  const leftB = isoPt(ax, ay, 0.34, 0.52, 25);
  const rightB = isoPt(ax, ay, 0.66, 0.52, 25);
  for (const [bx, by] of [leftB, rightB]) {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(bx - 3, by, 6, 11);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(bx - 2, by + 1, 4, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx - 1, by + 3, 2, 3);
    ctx.fillRect(bx - 2, by + 10, 1, 2);
    ctx.fillRect(bx + 1, by + 10, 1, 2);
  }
  // Hanging center warm lantern
  const mid = isoPt(ax, ay, 0.5, 0.52, 25);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(mid[0] - 2, mid[1] + 1, 4, 5);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(mid[0] - 1, mid[1] + 2, 2, 3);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(mid[0] - 1, mid[1] + 2, 1, 1);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeStoneFountain(frame = 0): BakedSprite {
  const { canvas, ctx } = makeCanvas(144, 116);
  const ax = 72;
  const ay = 46;
  drawGroundPad(ctx, ax, ay, 2, 2, '#78716c', '#635d58');
  // Outer octagonal-feel stone curb & tiered basin
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.22, 1.56, 1.56, 0, 7, 'stone', '#cbd5e1');
  // Water surface inside basin
  const waterPts = [
    isoPt(ax, ay, 0.34, 0.34, 7),
    isoPt(ax, ay, 1.66, 0.34, 7),
    isoPt(ax, ay, 1.66, 1.66, 7),
    isoPt(ax, ay, 0.34, 1.66, 7),
  ];
  fillPixelPoly(ctx, waterPts, (x, y) => {
    const wave = (x + y + frame * 2) % 5 === 0;
    return wave ? '#7dd3fc' : (x + y) % 2 === 0 ? '#0284c7' : '#0ea5e9';
  });
  // Animated concentric ripple highlights
  const ctr = isoPt(ax, ay, 1.0, 1.0, 7);
  ctx.fillStyle = '#e0f2fe';
  if (frame % 2 === 0) {
    ctx.fillRect(ctr[0] - 10, ctr[1] - 2, 3, 1);
    ctx.fillRect(ctr[0] + 7, ctr[1] + 2, 4, 1);
    ctx.fillRect(ctr[0] - 4, ctr[1] + 5, 3, 1);
  } else {
    ctx.fillRect(ctr[0] - 14, ctr[1] + 1, 4, 1);
    ctx.fillRect(ctr[0] + 10, ctr[1] - 1, 3, 1);
    ctx.fillRect(ctr[0] + 1, ctr[1] + 6, 4, 1);
  }
  // Central sculpted pedestal & upper bowl
  drawPixelIsoBox(ctx, ax, ay, 0.82, 0.82, 0.36, 0.36, 7, 15, 'stone', '#e2e8f0');
  drawPixelIsoBox(ctx, ax, ay, 0.68, 0.68, 0.64, 0.64, 19, 4, 'stone', '#38bdf8');
  // Central spout & arcing water jets (animated between frames)
  const spout = isoPt(ax, ay, 1.0, 1.0, 23);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(spout[0] - 2, spout[1] - 5, 4, 5);
  ctx.fillStyle = '#e0f2fe';
  const h = frame % 2 === 0 ? 5 : 7;
  ctx.fillRect(spout[0] - 1, spout[1] - 5 - h, 2, h);
  ctx.fillStyle = '#bae6fd';
  for (const dir of [-1, 1]) {
    ctx.fillRect(spout[0] + dir * 3, spout[1] - 6 - (frame % 2), 2, 2);
    ctx.fillRect(spout[0] + dir * 6, spout[1] - 2 + (frame % 2), 2, 3);
    ctx.fillRect(spout[0] + dir * 9, spout[1] + 4 + (frame % 2), 2, 5);
    ctx.fillRect(spout[0] + dir * 11, spout[1] + 11, 2, 4);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeStatue(): BakedSprite {
  const { canvas, ctx } = makeCanvas(144, 134);
  const ax = 72;
  const ay = 62;
  drawGroundPad(ctx, ax, ay, 2, 2, '#6b655e', '#57524c');
  // Stepped marble-stone monument plinth
  drawPixelIsoBox(ctx, ax, ay, 0.24, 0.24, 1.52, 1.52, 0, 5, 'stone', '#cbd5e1');
  drawPixelIsoBox(ctx, ax, ay, 0.44, 0.44, 1.12, 1.12, 5, 6, 'stone', '#d6d3d1');
  drawPixelIsoBox(ctx, ax, ay, 0.62, 0.62, 0.76, 0.76, 11, 14, 'stone', '#e7e5e4');
  // Brass plaque on front face
  const plaque = isoPt(ax, ay, 1.0, 1.39, 15);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(plaque[0] - 5, plaque[1] - 3, 10, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(plaque[0] - 4, plaque[1] - 2, 8, 4);
  // Corner floral urns on stepped base
  for (const [ux, uy] of [
    [0.36, 1.56],
    [1.56, 0.36],
  ]) {
    const up = isoPt(ax, ay, ux, uy, 5);
    ctx.fillStyle = '#78716c';
    ctx.fillRect(up[0] - 2, up[1] - 4, 4, 4);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(up[0] - 3, up[1] - 7, 6, 3);
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(up[0] - 1, up[1] - 8, 2, 2);
  }
  // Sculpted stone/bronze knight statue figure atop pedestal
  const foot = isoPt(ax, ay, 1.0, 1.0, 25);
  // Cape & legs
  ctx.fillStyle = '#334155';
  ctx.fillRect(foot[0] - 5, foot[1] - 11, 10, 11);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(foot[0] - 4, foot[1] - 11, 4, 10);
  // Armored torso
  ctx.fillStyle = '#475569';
  ctx.fillRect(foot[0] - 6, foot[1] - 22, 12, 12);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(foot[0] - 5, foot[1] - 21, 5, 10);
  // Shoulder pauldrons & helm
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(foot[0] - 7, foot[1] - 22, 3, 4);
  ctx.fillRect(foot[0] + 4, foot[1] - 22, 3, 4);
  ctx.fillRect(foot[0] - 3, foot[1] - 29, 6, 7);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(foot[0] - 2, foot[1] - 26, 4, 1);
  // Plume crest & raised sword
  ctx.fillStyle = '#eab308';
  ctx.fillRect(foot[0] - 1, foot[1] - 32, 3, 3);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(foot[0] + 6, foot[1] - 35, 2, 16);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(foot[0] + 4, foot[1] - 21, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}
