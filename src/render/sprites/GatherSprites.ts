import {
  BakedSprite,
  hash2d,
  makeCanvas,
  fillPixelPoly,
  isoPt,
  drawPixelIsoBox,
  drawPixelGableRoof,
  drawGroundPad,
  drawPixelDoor,
} from './SpritePrimitives';

export function bakeWoodcutter(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(88,68,42,0.5)', 'rgba(70,52,32,0.35)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.68, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 12, 11, 'shingle_green', 'wood');

  // Stacked logs beside cabin
  const st = isoPt(ax, ay, 0.25, 0.88, 0);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#2b180b';
    ctx.fillRect(st[0] - 6 + i * 3, st[1] - 3, 4, 4);
    ctx.fillStyle = '#c4935a';
    ctx.fillRect(st[0] - 5 + i * 3, st[1] - 2, 2, 2);
  }
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(st[0] - 4, st[1] - 6, 4, 4);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(st[0] - 3, st[1] - 5, 2, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSawmill(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  // Sawdust-covered timber yard
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(158,126,74,0.62)', 'rgba(128,98,54,0.52)');

  // Open-sided saw shed: back wood wall + sturdy corner posts (distinct from closed houses)
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 1.32, 0, 18, 'wood');
  const post1 = isoPt(ax, ay, 1.48, 0.22, 0);
  const post2 = isoPt(ax, ay, 1.48, 1.42, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(post1[0] - 2, post1[1] - 18, 4, 18);
  ctx.fillRect(post2[0] - 2, post2[1] - 18, 4, 18);

  // Log on cutting trestle + metallic saw wheel under open roof
  const saw = isoPt(ax, ay, 1.05, 0.92, 0);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(saw[0] - 10, saw[1] - 5, 20, 4);
  ctx.fillStyle = '#c4935a';
  ctx.fillRect(saw[0] - 9, saw[1] - 4, 18, 2);
  // Circular steel sawblade
  ctx.fillStyle = '#475569';
  ctx.fillRect(saw[0] - 3, saw[1] - 11, 7, 7);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(saw[0] - 2, saw[1] - 10, 5, 5);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(saw[0], saw[1] - 8, 1, 1);

  // Wide overhanging timber shed roof
  drawPixelGableRoof(ctx, ax, ay, 0.1, 0.1, 1.45, 1.4, 17, 11, 'shingle_brown', 'wood');

  // Fresh golden stacked planks in front yard
  const pl = isoPt(ax, ay, 1.45, 1.62, 0);
  for (let layer = 0; layer < 4; layer++) {
    ctx.fillStyle = '#3b2412';
    ctx.fillRect(pl[0] - 12, pl[1] - 4 - layer * 3, 20, 4);
    ctx.fillStyle = layer % 2 === 0 ? '#f0cf8c' : '#d4a76a';
    ctx.fillRect(pl[0] - 11, pl[1] - 3 - layer * 3, 18, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  // Plowed fertile earth diamond
  const earth = [
    isoPt(ax, ay, 0.04, 0.04),
    isoPt(ax, ay, 1.96, 0.04),
    isoPt(ax, ay, 1.96, 1.96),
    isoPt(ax, ay, 0.04, 1.96),
  ];
  fillPixelPoly(
    ctx,
    earth,
    (x, y) => ((x + y * 2) % 4 === 0 ? '#5c4323' : (x + y) % 2 === 0 ? '#785a32' : '#6b4f2b'),
    '#3d2b15'
  );

  // Dense fine micro-pixel golden wheat stalks across field
  for (let gy = 0.22; gy <= 1.82; gy += 0.22) {
    for (let gx = 0.22; gx <= 1.82; gx += 0.22) {
      if (gx < 1.05 && gy < 1.05) continue; // reserve for barn
      const pt = isoPt(ax, ay, gx, gy, 0);
      const h = 6 + Math.floor(hash2d(Math.round(gx * 10), Math.round(gy * 10)) * 3);
      ctx.fillStyle = '#a17316';
      ctx.fillRect(pt[0], pt[1] - h + 2, 1, h - 2);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(pt[0], pt[1] - h, 2, 3);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(pt[0], pt[1] - h, 1, 1);
    }
  }

  // Cozy thatched barn in back corner
  drawPixelIsoBox(ctx, ax, ay, 0.12, 0.12, 0.88, 0.88, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.1, 0.1, 0.92, 0.92, 14, 12, 'thatch', 'wood');
  const door = isoPt(ax, ay, 0.55, 1.0, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 9, 5, 8);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeQuarry(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(105,108,112,0.6)', 'rgba(84,88,92,0.5)');
  // Timber quarry office shed
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.95, 0.95, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.99, 0.99, 14, 11, 'shingle_brown', 'wood');

  // Stacked cut stone blocks in yard
  drawPixelIsoBox(ctx, ax, ay, 1.15, 0.35, 0.62, 0.55, 0, 7, 'stone', '#cbd5e1');
  drawPixelIsoBox(ctx, ax, ay, 1.25, 1.15, 0.55, 0.55, 0, 6, 'stone', '#cbd5e1');

  // Wooden crane hoist
  const cr = isoPt(ax, ay, 0.55, 1.45, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(cr[0] - 1, cr[1] - 26, 3, 26);
  ctx.fillRect(cr[0], cr[1] - 26, 16, 2);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(cr[0] + 13, cr[1] - 24, 1, 14);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(cr[0] + 10, cr[1] - 11, 7, 5);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFisherman(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;

  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(98,78,52,0.58)', 'rgba(78,60,38,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.68, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.72, 11, 10, 'shingle_blue', 'wood');

  // Fish barrel & fishing pole
  const b = isoPt(ax, ay, 0.72, 0.86, 0);
  ctx.fillStyle = '#2b180b';
  ctx.fillRect(b[0] - 4, b[1] - 6, 7, 6);
  ctx.fillStyle = '#855a32';
  ctx.fillRect(b[0] - 3, b[1] - 5, 5, 4);
  ctx.fillStyle = '#60a5fa';
  ctx.fillRect(b[0] - 2, b[1] - 6, 3, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSheepFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#629440', '#588738');
  // Wooden pasture fence perimeter
  const corners = [
    isoPt(ax, ay, 0.08, 0.08),
    isoPt(ax, ay, 1.92, 0.08),
    isoPt(ax, ay, 1.92, 1.92),
    isoPt(ax, ay, 0.08, 1.92),
  ];
  ctx.strokeStyle = '#5c3c21';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1]);
  ctx.lineTo(corners[1][0], corners[1][1]);
  ctx.lineTo(corners[2][0], corners[2][1]);
  ctx.lineTo(corners[3][0], corners[3][1]);
  ctx.closePath();
  ctx.stroke();

  // Shepherd barn
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.85, 0.85, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.89, 0.89, 13, 11, 'shingle_orange', 'wood');

  // Tiny fluffy pixel sheep in pasture
  const sheepPts = [
    isoPt(ax, ay, 1.35, 0.65),
    isoPt(ax, ay, 0.65, 1.45),
    isoPt(ax, ay, 1.4, 1.4),
  ];
  for (const s of sheepPts) {
    ctx.fillStyle = '#24140a';
    ctx.fillRect(s[0] - 4, s[1] - 5, 8, 5);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(s[0] - 3, s[1] - 4, 6, 3);
    ctx.fillStyle = '#334155';
    ctx.fillRect(s[0] + 2, s[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeIronMine(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(84,88,94,0.62)', 'rgba(66,70,76,0.52)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.05, 1.0, 0, 16, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.09, 1.04, 15, 12, 'shingle_brown', 'stone');
  // Dark mine shaft portal + ore cart
  const portal = isoPt(ax, ay, 0.68, 1.18, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(portal[0] - 5, portal[1] - 10, 10, 10);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(portal[0] - 6, portal[1] - 11, 12, 2);

  const cart = isoPt(ax, ay, 1.42, 1.42, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(cart[0] - 6, cart[1] - 6, 11, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(cart[0] - 4, cart[1] - 8, 7, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeHunterLodge(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(84,70,46,0.52)', 'rgba(64,52,34,0.42)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.68, 0.64, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.72, 11, 11, 'shingle_green', 'wood');
  // Trophy antlers above door + drying hide rack
  const door = isoPt(ax, ay, 0.5, 0.8, 0);
  drawPixelDoor(ctx, door[0] - 2, door[1] - 8, 4, 7);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(door[0] - 4, door[1] - 11, 2, 2);
  ctx.fillRect(door[0] + 2, door[1] - 11, 2, 2);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(door[0] - 1, door[1] - 10, 2, 1);

  const rack = isoPt(ax, ay, 0.86, 0.68, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(rack[0] - 4, rack[1] - 8, 8, 8);
  ctx.fillStyle = '#c28e5c';
  ctx.fillRect(rack[0] - 3, rack[1] - 7, 6, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeHerbGarden(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5a4326', '#4a361e');
  // Small shed in back corner
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.78, 0.78, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.82, 0.82, 11, 10, 'shingle_green', 'wood');
  // Medicinal herb rows (emerald & lavender spots)
  for (let gy = 0.28; gy <= 1.78; gy += 0.26) {
    for (let gx = 0.28; gx <= 1.78; gx += 0.26) {
      if (gx < 1.0 && gy < 1.0) continue;
      const pt = isoPt(ax, ay, gx, gy, 0);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(pt[0] - 2, pt[1] - 4, 4, 4);
      ctx.fillStyle = (Math.round(gx * 10 + gy * 10) % 2 === 0) ? '#4ade80' : '#c084fc';
      ctx.fillRect(pt[0] - 1, pt[1] - 5, 2, 2);
    }
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakePigFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#785a36', '#5e4528');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.9, 0.86, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.94, 0.9, 12, 11, 'thatch', 'wood');
  // Mud wallow & 2 cute pink pigs
  const mud = isoPt(ax, ay, 1.35, 1.35, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(mud[0] - 10, mud[1] - 4, 20, 8);
  for (const [px, py] of [
    [1.15, 1.25],
    [1.52, 1.48],
  ]) {
    const p = isoPt(ax, ay, px, py, 0);
    ctx.fillStyle = '#9d174d';
    ctx.fillRect(p[0] - 4, p[1] - 5, 8, 5);
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(p[0] - 3, p[1] - 4, 6, 3);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillRect(p[0] + 2, p[1] - 3, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeClayPit(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#7c3a1a', '#632c12');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.88, 0.88, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 0.92, 0.92, 13, 10, 'shingle_orange', 'wood');
  // Terracotta clay mounds & buckets
  const mound = isoPt(ax, ay, 1.42, 1.22, 0);
  ctx.fillStyle = '#9a3412';
  ctx.fillRect(mound[0] - 9, mound[1] - 7, 18, 7);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(mound[0] - 6, mound[1] - 9, 12, 4);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeGoldMine(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(84,82,78,0.6)', 'rgba(64,62,58,0.5)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.1, 1.05, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.14, 1.09, 17, 12, 'shingle_blue', 'timber');
  // Dark mine entrance & cart of gleaming gold ore
  const ent = isoPt(ax, ay, 0.7, 1.21, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ent[0] - 6, ent[1] - 11, 12, 11);
  const cart = isoPt(ax, ay, 1.46, 1.44, 0);
  ctx.fillStyle = '#475569';
  ctx.fillRect(cart[0] - 6, cart[1] - 6, 12, 6);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(cart[0] - 4, cart[1] - 8, 8, 3);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(cart[0] - 2, cart[1] - 8, 3, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeVineyard(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5f4627', '#4b361d');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 11, 10, 'shingle_orange', 'wood');
  // Trellis posts & purple grape clusters
  for (let row = 0.35; row <= 1.75; row += 0.38) {
    for (let col = 0.32; col <= 1.72; col += 0.28) {
      if (col < 0.95 && row < 0.95) continue;
      const pt = isoPt(ax, ay, col, row, 0);
      ctx.fillStyle = '#5c3c21';
      ctx.fillRect(pt[0] - 1, pt[1] - 8, 2, 8);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(pt[0] - 3, pt[1] - 9, 6, 4);
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(pt[0] - 2, pt[1] - 6, 3, 3);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(pt[0], pt[1] - 5, 2, 2);
    }
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeApiary(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#5e8c3c', '#4c7530');
  // 3 skep beehives
  for (const [hx, hy] of [[0.3, 0.3], [0.65, 0.35], [0.45, 0.68]]) {
    const p = isoPt(ax, ay, hx, hy, 0);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(p[0] - 4, p[1] - 7, 8, 7);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p[0] - 3, p[1] - 6, 6, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(p[0] - 2, p[1] - 8, 4, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeDairyFarm(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#5e913b', '#4e7a31');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.92, 0.88, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.96, 0.92, 14, 11, 'thatch', 'wood');
  // Spotted cows in pasture
  for (const [cx, cy] of [[1.35, 0.65], [0.65, 1.45], [1.45, 1.42]]) {
    const p = isoPt(ax, ay, cx, cy, 0);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(p[0] - 5, p[1] - 6, 10, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(p[0] - 4, p[1] - 5, 8, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(p[0] - 2, p[1] - 5, 3, 2);
    ctx.fillRect(p[0] + 2, p[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCompostYard(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#5d4a35', '#423324');
  // Timber compost bin + dark fertile heap
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 8, 'wood');
  const p = isoPt(ax, ay, 0.5, 0.5, 8);
  ctx.fillStyle = '#3f2e1e';
  ctx.fillRect(p[0] - 8, p[1] - 4, 16, 6);
  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(p[0] - 5, p[1] - 5, 6, 3);
  ctx.fillRect(p[0] + 1, p[1] - 4, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}
