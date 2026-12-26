import {
  BakedSprite,
  makeCanvas,
  fillPixelPoly,
  textureColor,
  isoPt,
  drawPixelIsoBox,
  drawPixelGableRoof,
  drawGroundPad,
  drawPixelWindow,
  drawPixelDoor,
  drawPixelChimney,
} from './SpritePrimitives';

export function bakeWarehouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(92,74,50,0.55)', 'rgba(72,56,36,0.45)');
  // Stone ground floor + Tudor timber upper floor
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.72, 1.72, 0, 14, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.64, 1.64, 14, 15, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.72, 1.72, 28, 22, 'shingle_red', 'timber');

  // Double cargo door on front-right wall
  const door = isoPt(ax, ay, 1.35, 1.85, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 12, 9, 11);

  // Lit upper windows
  const w1 = isoPt(ax, ay, 0.55, 1.85, 18);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 4, true);
  const w2 = isoPt(ax, ay, 1.05, 1.85, 18);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 4, true);

  // Stacked crates & barrels in front yard
  const crate = isoPt(ax, ay, 1.75, 1.4, 0);
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(crate[0] - 6, crate[1] - 7, 8, 7);
  ctx.fillStyle = '#a8743a';
  ctx.fillRect(crate[0] - 5, crate[1] - 6, 6, 5);
  ctx.fillStyle = '#784e22';
  ctx.fillRect(crate[0] - 5, crate[1] - 4, 6, 1);

  // Royal golden pennant on roof peak
  const peak = isoPt(ax, ay, 0.85, 0.85, 48);
  ctx.fillStyle = '#3b2514';
  ctx.fillRect(peak[0], peak[1] - 15, 2, 15);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(peak[0] + 2, peak[1] - 15, 9, 5);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(peak[0] + 2, peak[1] - 13, 9, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWell(): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 76);
  const ax = 36;
  const ay = 38;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(110,104,92,0.55)', 'rgba(90,84,74,0.45)');
  // Stone well rim
  drawPixelIsoBox(ctx, ax, ay, 0.24, 0.24, 0.52, 0.52, 0, 8, 'stone', '#38bdf8');
  // Wooden canopy posts
  const p1 = isoPt(ax, ay, 0.26, 0.5, 8);
  const p2 = isoPt(ax, ay, 0.74, 0.5, 8);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(p1[0] - 1, p1[1] - 12, 2, 12);
  ctx.fillRect(p2[0] - 1, p2[1] - 12, 2, 12);
  // Mini roof
  drawPixelGableRoof(ctx, ax, ay, 0.2, 0.2, 0.6, 0.6, 18, 8, 'shingle_brown', 'wood');
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTavern(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(88,72,54,0.5)', 'rgba(68,54,40,0.4)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 1.66, 1.6, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.7, 1.64, 12, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 1.74, 1.68, 27, 20, 'shingle_blue', 'timber');

  const ch = isoPt(ax, ay, 0.6, 0.55, 36);
  drawPixelChimney(ctx, ch[0], ch[1], 14);

  const w1 = isoPt(ax, ay, 0.55, 1.8, 16);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  const w2 = isoPt(ax, ay, 1.15, 1.8, 16);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);

  const door = isoPt(ax, ay, 1.38, 1.78, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 11, 7, 10);

  // Hanging golden mug tavern sign
  const sign = isoPt(ax, ay, 1.85, 1.35, 13);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(sign[0], sign[1], 7, 1);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 5, 6);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 5, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeMarket(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 126);
  const ax = 68;
  const ay = 60;

  // Stone cobblestone market plaza
  const plaza = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, 1.96, 0.04),
    isoPt(ax, ay, 1.96, 1.96),
    isoPt(ax, ay, 0.04, 1.96),
  ];
  fillPixelPoly(
    ctx,
    plaza,
    (x, y) => ((x + y) % 3 === 0 ? '#a8a29e' : (x * 2 + y) % 2 === 0 ? '#8c8680' : '#78716c'),
    '#44403c'
  );

  // Two striped medieval merchant stalls
  const stalls = [
    { gx: 0.18, gy: 0.18, w: 0.78, h: 0.72, stripe: '#b91c1c' },
    { gx: 1.05, gy: 0.22, w: 0.78, h: 0.72, stripe: '#1d4ed8' },
    { gx: 0.25, gy: 1.08, w: 0.8, h: 0.7, stripe: '#15803d' },
  ];
  for (const s of stalls) {
    drawPixelIsoBox(ctx, ax, ay, s.gx, s.gy, s.w, s.h, 0, 7, 'wood', '#eab308');
    // Awning posts + striped canopy
    const t = isoPt(ax, ay, s.gx, s.gy, 15);
    const r = isoPt(ax, ay, s.gx + s.w, s.gy, 15);
    const b = isoPt(ax, ay, s.gx + s.w, s.gy + s.h, 13);
    const l = isoPt(ax, ay, s.gx, s.gy + s.h, 13);
    fillPixelPoly(
      ctx,
      [t, r, b, l],
      (x) => (Math.floor(x / 3) % 2 === 0 ? s.stripe : '#f8f4e6'),
      '#29140c'
    );
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeChurch(): BakedSprite {
  const { canvas, ctx } = makeCanvas(144, 162);
  const ax = 72;
  const ay = 90;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(98,94,88,0.52)', 'rgba(78,74,68,0.42)');
  // Stone nave hall
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.22, 1.56, 1.48, 0, 24, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.2, 1.6, 1.52, 23, 18, 'shingle_blue', 'stone');

  // Tall front bell tower & spire
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.24, 0.76, 0.76, 22, 24, 'stone');
  const t = isoPt(ax, ay, 0.22, 0.24, 46);
  const r = isoPt(ax, ay, 0.98, 0.24, 46);
  const b = isoPt(ax, ay, 0.98, 1.0, 46);
  const l = isoPt(ax, ay, 0.22, 1.0, 46);
  const apex: [number, number] = [Math.round((t[0] + b[0]) * 0.5), Math.round((t[1] + b[1]) * 0.5 - 26)];

  fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_blue', x, y, 'dark'), '#1e293b');
  fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_blue', x, y, 'light'), '#1e293b');

  // Golden cross atop spire
  ctx.fillStyle = '#facc15';
  ctx.fillRect(apex[0], apex[1] - 9, 2, 9);
  ctx.fillRect(apex[0] - 3, apex[1] - 6, 8, 2);

  // Stained glass rose window & arched oak portal
  const rose = isoPt(ax, ay, 1.38, 1.68, 15);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(rose[0] - 4, rose[1] - 4, 8, 8);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rose[0] - 3, rose[1] - 3, 6, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(rose[0] - 1, rose[1] - 1, 2, 2);

  const door = isoPt(ax, ay, 1.38, 1.7, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 11, 8, 10);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFestivalPillar(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(92,130,66,0.58)', 'rgba(68,98,48,0.48)');

  // Circular cobblestone dance court & flower beds
  const court = [
    isoPt(ax, ay, 0.28, 0.28),
    isoPt(ax, ay, 2.72, 0.28),
    isoPt(ax, ay, 2.72, 2.72),
    isoPt(ax, ay, 0.28, 2.72),
  ];
  fillPixelPoly(
    ctx,
    court,
    (x, y) => ((x + y) % 4 === 0 ? '#a8a29e' : '#78716c'),
    '#44403c'
  );

  // Corner flower/ribbon stands
  for (const [fx, fy, col] of [
    [0.55, 0.55, '#f43f5e'],
    [2.45, 0.55, '#f59e0b'],
    [0.55, 2.45, '#3b82f6'],
    [2.45, 2.45, '#22c55e'],
  ] as [number, number, string][]) {
    const p = isoPt(ax, ay, fx, fy, 0);
    ctx.fillStyle = '#5c381c';
    ctx.fillRect(p[0] - 5, p[1] - 4, 10, 5);
    ctx.fillStyle = col;
    ctx.fillRect(p[0] - 4, p[1] - 7, 8, 4);
  }

  // Central stone plinth & tall Maypole pillar with bright festival ribbons
  drawPixelIsoBox(ctx, ax, ay, 1.15, 1.15, 0.7, 0.7, 0, 8, 'stone');
  const poleBase = isoPt(ax, ay, 1.5, 1.5, 8);
  const poleTop: [number, number] = [poleBase[0], poleBase[1] - 56];

  ctx.fillStyle = '#3b2412';
  ctx.fillRect(poleBase[0] - 3, poleTop[1], 6, 56);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(poleBase[0] - 2, poleTop[1] + 1, 4, 54);
  // Barber-pole festive stripe bands
  for (let y = poleTop[1] + 6; y < poleBase[1] - 4; y += 6) {
    ctx.fillStyle = (y / 6) % 2 === 0 ? '#dc2626' : '#facc15';
    ctx.fillRect(poleBase[0] - 2, y, 4, 2);
  }

  // Radiant crown hoop & colorful streaming ribbons
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(poleTop[0] - 10, poleTop[1] + 4, 20, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(poleTop[0] - 3, poleTop[1] - 4, 6, 6);

  const ribbonTargets = [
    [isoPt(ax, ay, 0.7, 2.1, 3), '#ef4444'],
    [isoPt(ax, ay, 2.2, 0.7, 3), '#38bdf8'],
    [isoPt(ax, ay, 2.1, 2.2, 3), '#facc15'],
    [isoPt(ax, ay, 0.8, 0.8, 3), '#f472b6'],
  ] as [[number, number], string][];
  for (const [end, col] of ribbonTargets) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(poleTop[0], poleTop[1] + 6);
    ctx.lineTo(end[0], end[1]);
    ctx.stroke();
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeGrandPlaza(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(130,110,88,0.6)', 'rgba(95,78,60,0.5)');

  // Grand checkerboard terracotta & sandstone plaza pavement
  const pad = [
    isoPt(ax, ay, 0.08, 0.08),
    isoPt(ax, ay, 2.92, 0.08),
    isoPt(ax, ay, 2.92, 2.92),
    isoPt(ax, ay, 0.08, 2.92),
  ];
  fillPixelPoly(
    ctx,
    pad,
    (x, y) => {
      const check = (Math.floor(x / 6) + Math.floor(y / 3)) % 2 === 0;
      return check ? '#d6c3a5' : '#b45309';
    },
    '#44403c'
  );

  // Corner festive canopies (harvest & gala pavilions)
  const booths: { gx: number; gy: number; stripe: string }[] = [
    { gx: 0.24, gy: 0.26, stripe: '#dc2626' },
    { gx: 2.02, gy: 0.26, stripe: '#2563eb' },
    { gx: 0.24, gy: 2.02, stripe: '#ca8a04' },
  ];
  for (const s of booths) {
    drawPixelIsoBox(ctx, ax, ay, s.gx, s.gy, 0.72, 0.72, 0, 8, 'wood', '#f5e6c8');
    const t = isoPt(ax, ay, s.gx, s.gy, 15);
    const r = isoPt(ax, ay, s.gx + 0.74, s.gy, 15);
    const b = isoPt(ax, ay, s.gx + 0.74, s.gy + 0.74, 13);
    const l = isoPt(ax, ay, s.gx, s.gy + 0.74, 13);
    fillPixelPoly(ctx, [t, r, b, l], (x) => (Math.floor(x / 3) % 2 === 0 ? s.stripe : '#fef3c7'), '#29140c');
  }

  // Central tiered fountain & royal banner spire
  drawPixelIsoBox(ctx, ax, ay, 1.05, 1.05, 0.9, 0.9, 0, 7, 'stone', '#38bdf8');
  drawPixelIsoBox(ctx, ax, ay, 1.3, 1.3, 0.4, 0.4, 7, 9, 'stone', '#bae6fd');
  const fTop = isoPt(ax, ay, 1.5, 1.5, 16);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(fTop[0] - 2, fTop[1] - 7, 4, 7);
  ctx.fillRect(fTop[0] - 5, fTop[1] - 5, 10, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeArena(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 184);
  const ax = 106;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(116,96,68,0.62)', 'rgba(84,68,48,0.5)');

  // Outer perimeter grandstand tiers
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.12, 2.76, 0.56, 0, 16, 'stone', '#a89f91');
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.68, 0.56, 2.2, 0, 16, 'stone', '#a89f91');
  drawPixelIsoBox(ctx, ax, ay, 2.32, 0.68, 0.56, 2.2, 0, 14, 'stone', '#94a3b8');
  drawPixelIsoBox(ctx, ax, ay, 0.68, 2.36, 1.64, 0.52, 0, 11, 'stone', '#94a3b8');

  // Sandy tournament ground inside ring
  const sand = [
    isoPt(ax, ay, 0.68, 0.68, 1),
    isoPt(ax, ay, 2.32, 0.68, 1),
    isoPt(ax, ay, 2.32, 2.36, 1),
    isoPt(ax, ay, 0.68, 2.36, 1),
  ];
  fillPixelPoly(
    ctx,
    sand,
    (x, y) => ((x + y) % 5 === 0 ? '#d97706' : '#eab308'),
    '#78350f'
  );

  // Central wooden jousting tilt fence
  const f1 = isoPt(ax, ay, 0.9, 1.5, 2);
  const f2 = isoPt(ax, ay, 2.1, 1.5, 2);
  ctx.strokeStyle = '#5c381c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(f1[0], f1[1]);
  ctx.lineTo(f2[0], f2[1]);
  ctx.stroke();

  // Royal crimson & blue grandstands + banners
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.9, 0.58, 16, 10, 'shingle_red', 'timber');
  drawPixelGableRoof(ctx, ax, ay, 1.98, 0.12, 0.9, 0.58, 16, 10, 'shingle_blue', 'timber');
  for (const [bx, by, col] of [
    [0.2, 0.2, '#ef4444'],
    [2.75, 0.2, '#3b82f6'],
    [0.2, 2.75, '#facc15'],
    [2.75, 2.75, '#ef4444'],
  ] as [number, number, string][]) {
    const bp = isoPt(ax, ay, bx, by, 14);
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(bp[0], bp[1] - 14, 2, 14);
    ctx.fillStyle = col;
    ctx.fillRect(bp[0] + 2, bp[1] - 14, 7, 5);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCathedral(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 196);
  const ax = 106;
  const ay = 92;
  drawGroundPad(ctx, ax, ay, 3, 3, 'rgba(98,94,88,0.58)', 'rgba(72,68,64,0.48)');

  // Grand stone transept & nave hall
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.45, 2.52, 1.9, 0, 26, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.18, 0.42, 2.6, 1.96, 25, 20, 'shingle_blue', 'stone');

  // Twin towering Gothic bell spires at front corners
  const drawSpire = (gx: number, gy: number) => {
    drawPixelIsoBox(ctx, ax, ay, gx, gy, 0.82, 0.82, 24, 32, 'stone');
    const t = isoPt(ax, ay, gx, gy, 56);
    const r = isoPt(ax, ay, gx + 0.82, gy, 56);
    const b = isoPt(ax, ay, gx + 0.82, gy + 0.82, 56);
    const l = isoPt(ax, ay, gx, gy + 0.82, 56);
    const apex: [number, number] = [
      Math.round((t[0] + b[0]) * 0.5),
      Math.round((t[1] + b[1]) * 0.5 - 26),
    ];
    fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_blue', x, y, 'dark'), '#1e293b');
    fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_blue', x, y, 'light'), '#1e293b');
    ctx.fillStyle = '#facc15';
    ctx.fillRect(apex[0] - 1, apex[1] - 8, 2, 8);
    ctx.fillRect(apex[0] - 3, apex[1] - 6, 6, 2);
  };
  drawSpire(0.24, 1.48);
  drawSpire(1.48, 0.24);

  // Stained glass rose window & grand arched cathedral portal
  const rose = isoPt(ax, ay, 1.85, 2.34, 18);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(rose[0] - 6, rose[1] - 6, 12, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rose[0] - 5, rose[1] - 5, 10, 10);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(rose[0] - 2, rose[1] - 2, 4, 4);

  const door = isoPt(ax, ay, 1.85, 2.36, 0);
  drawPixelDoor(ctx, door[0] - 5, door[1] - 14, 10, 14);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeHerbary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(72,110,56,0.55)', 'rgba(56,88,44,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.64, 0, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.72, 0.68, 11, 10, 'shingle_green', 'timber');
  // Herb planter boxes in front
  const p = isoPt(ax, ay, 0.45, 0.88, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(p[0] - 6, p[1] - 3, 12, 3);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(p[0] - 5, p[1] - 5, 3, 2);
  ctx.fillStyle = '#c084fc';
  ctx.fillRect(p[0] + 1, p[1] - 5, 3, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTownHall(): BakedSprite {
  const { canvas, ctx } = makeCanvas(148, 162);
  const ax = 74;
  const ay = 86;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,96,86,0.55)', 'rgba(84,78,70,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.14, 1.76, 1.68, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 1.68, 1.6, 16, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.16, 1.72, 1.64, 31, 18, 'shingle_red', 'timber');
  // Central clock / bell tower
  drawPixelIsoBox(ctx, ax, ay, 0.62, 0.62, 0.72, 0.72, 34, 22, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.58, 0.58, 0.8, 0.8, 55, 14, 'shingle_blue', 'stone');
  // Clock face & golden banner
  const clk = isoPt(ax, ay, 0.98, 1.35, 45);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(clk[0] - 3, clk[1] - 3, 6, 6);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(clk[0], clk[1] - 2, 1, 2);
  ctx.fillRect(clk[0], clk[1], 2, 1);

  const door = isoPt(ax, ay, 1.0, 1.82, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 12, 8, 11);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFireTower(): BakedSprite {
  const { canvas, ctx } = makeCanvas(86, 118);
  const ax = 43;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(116,112,104,0.6)', 'rgba(84,80,74,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.56, 0.56, 0, 22, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 0.52, 0.52, 22, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.60, 0.60, 36, 13, 'shingle_red', 'stone');

  const bell = isoPt(ax, ay, 0.44, 0.72, 28);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(bell[0] - 1, bell[1] - 4, 2, 3);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(bell[0] - 2, bell[1] - 1, 4, 3);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(bell[0] - 1, bell[1] - 1, 2, 1);

  const pool = isoPt(ax, ay, 0.74, 0.78, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(pool[0] - 8, pool[1] - 4, 16, 8);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(pool[0] - 7, pool[1] - 3, 14, 6);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(pool[0] - 6, pool[1] - 2, 12, 4);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(pool[0] - 4, pool[1] - 2, 6, 1);
  ctx.fillRect(pool[0] - 1, pool[1], 4, 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeRepairWorkshop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(86, 114);
  const ax = 43;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(116,96,72,0.58)', 'rgba(84,72,56,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.62, 0.56, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.58, 0.52, 12, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.66, 0.60, 24, 13, 'shingle_orange', 'timber');

  const door = isoPt(ax, ay, 0.38, 0.68, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 9, 6, 9);

  const stack = isoPt(ax, ay, 0.78, 0.54, 0);
  ctx.fillStyle = '#5c3a1e';
  ctx.fillRect(stack[0] - 5, stack[1] - 4, 10, 4);
  ctx.fillStyle = '#d4a36a';
  ctx.fillRect(stack[0] - 4, stack[1] - 5, 8, 2);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(stack[0] - 3, stack[1] - 6, 6, 1);

  const lad = isoPt(ax, ay, 0.72, 0.24, 0);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(lad[0], lad[1] - 16, 1, 16);
  ctx.fillRect(lad[0] + 4, lad[1] - 16, 1, 16);
  ctx.fillStyle = '#b45309';
  for (let ry = 2; ry <= 14; ry += 3) {
    ctx.fillRect(lad[0] + 1, lad[1] - ry, 3, 1);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeLaborCamp(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(104,86,62,0.55)', 'rgba(82,66,46,0.45)');
  // Timber bunkhouse / canvas tent shelter
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.18, 0.68, 0.64, 0, 10, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 0.76, 0.72, 9, 12, 'thatch', 'wood');
  const door = isoPt(ax, ay, 0.5, 0.82, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 7, 4, 7);
  // Warm campfire pit outside
  const fire = isoPt(ax, ay, 0.82, 0.76, 0);
  ctx.fillStyle = '#292524';
  ctx.fillRect(fire[0] - 3, fire[1] - 2, 6, 3);
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(fire[0] - 2, fire[1] - 4, 4, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeInfirmary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(108,104,96,0.55)', 'rgba(88,84,78,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.62, 1.54, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.54, 1.46, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.62, 1.54, 24, 16, 'shingle_blue', 'timber');
  // Red medical cross emblem above doorway
  const door = isoPt(ax, ay, 0.96, 1.68, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  const sign = isoPt(ax, ay, 0.96, 1.68, 18);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(sign[0] - 4, sign[1] - 4, 8, 8);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(sign[0] - 1, sign[1] - 3, 2, 6);
  ctx.fillRect(sign[0] - 3, sign[1] - 1, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTradingPost(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 140);
  const ax = 70;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(134,108,74,0.6)', 'rgba(106,84,56,0.5)');
  // Staging office on back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.12, 1.05, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.16, 1.09, 15, 13, 'shingle_blue', 'timber');
  // Striped market awning + covered merchant wagon & cargo crates!
  const wagon = isoPt(ax, ay, 1.45, 1.38, 0);
  // Wagon wheels
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wagon[0] - 9, wagon[1] - 5, 4, 4);
  ctx.fillRect(wagon[0] + 5, wagon[1] - 5, 4, 4);
  // Wagon wood bed & cream canvas cover
  ctx.fillStyle = '#78350f';
  ctx.fillRect(wagon[0] - 10, wagon[1] - 9, 20, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(wagon[0] - 9, wagon[1] - 17, 18, 9);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(wagon[0] + 2, wagon[1] - 17, 7, 9);
  // Cargo crates near door
  const crates = isoPt(ax, ay, 0.65, 1.56, 0);
  ctx.fillStyle = '#a16207';
  ctx.fillRect(crates[0] - 6, crates[1] - 6, 6, 6);
  ctx.fillRect(crates[0] + 1, crates[1] - 5, 5, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBathhouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#6d655b', '#4d4740');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.48, 1.38, 0, 15, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.56, 1.46, 14, 10, 'shingle_blue', 'stone');
  const ch = isoPt(ax, ay, 0.55, 0.55, 22);
  drawPixelChimney(ctx, ch[0], ch[1], 11);
  const door = isoPt(ax, ay, 0.72, 1.54, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 9, 5, 9);
  const w1 = isoPt(ax, ay, 1.2, 1.54, 7);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  // Steaming pool basin outside front-right
  const pool = isoPt(ax, ay, 1.48, 1.44, 0);
  ctx.fillStyle = '#475569';
  ctx.fillRect(pool[0] - 8, pool[1] - 5, 16, 7);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(pool[0] - 7, pool[1] - 4, 14, 5);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(pool[0] - 4, pool[1] - 8, 2, 3);
  ctx.fillRect(pool[0] + 2, pool[1] - 9, 2, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeGranary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#695339', '#4d3c27');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.22, 1.46, 1.46, 0, 6, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.22, 1.46, 1.46, 6, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 21, 16, 'shingle_orange', 'wood');
  const door = isoPt(ax, ay, 0.92, 1.68, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 7, 10);
  const w1 = isoPt(ax, ay, 0.92, 1.68, 14);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, false);
  // Wheat sacks outside
  const p = isoPt(ax, ay, 1.65, 1.15, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(p[0] - 5, p[1] - 6, 10, 6);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(p[0] - 4, p[1] - 5, 8, 5);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(p[0] - 2, p[1] - 6, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCellar(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#554d45', '#3d3731');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.46, 1.46, 0, 11, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.54, 1.54, 10, 12, 'shingle_green', 'stone');
  // Stone archway cellar door + wine barrel beside entrance
  const p = isoPt(ax, ay, 0.9, 1.68, 0);
  drawPixelDoor(ctx, p[0] - 4, p[1] - 9, 8, 9);
  const b = isoPt(ax, ay, 1.52, 1.45, 0);
  ctx.fillStyle = '#29170b';
  ctx.fillRect(b[0] - 3, b[1] - 6, 6, 6);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(b[0] - 2, b[1] - 5, 4, 4);
  ctx.fillStyle = '#475569';
  ctx.fillRect(b[0] - 2, b[1] - 4, 4, 1);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTreasuryVault(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5a5652', '#3f3b37');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 0, 22, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.6, 1.6, 21, 9, 'shingle_blue', 'stone');
  // Iron vault gate & golden crown crest
  const p = isoPt(ax, ay, 0.92, 1.72, 0);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(p[0] - 6, p[1] - 12, 12, 12);
  ctx.fillStyle = '#475569';
  ctx.fillRect(p[0] - 5, p[1] - 11, 10, 11);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(p[0] - 3, p[1] - 10, 1, 9);
  ctx.fillRect(p[0] + 2, p[1] - 10, 1, 9);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p[0] - 3, p[1] - 16, 6, 3);
  ctx.fillRect(p[0] - 1, p[1] - 18, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeExchequer(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#62584c', '#453d34');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.56, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.52, 1.52, 10, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.62, 1.62, 23, 14, 'shingle_red', 'stone');
  const door = isoPt(ax, ay, 0.94, 1.72, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  const w1 = isoPt(ax, ay, 0.56, 1.72, 14);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  const w2 = isoPt(ax, ay, 1.24, 1.72, 14);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);
  const p = isoPt(ax, ay, 0.9, 0.9, 36);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(p[0] - 1, p[1] - 12, 2, 12);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p[0] + 1, p[1] - 12, 8, 5);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(p[0] + 1, p[1] - 10, 8, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}
