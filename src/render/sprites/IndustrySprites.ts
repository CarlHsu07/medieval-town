import {
  BakedSprite,
  hash2d,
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

export function bakeBakery(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(110,92,66,0.52)', 'rgba(86,70,48,0.42)');
  // Compact bakery hall on back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.18, 1.24, 0, 9, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.16, 1.18, 1.24, 9, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.14, 1.22, 1.28, 21, 15, 'shingle_orange', 'timber');

  // Protruding round domed brick bread oven on front-right!
  const ovenBase = isoPt(ax, ay, 1.52, 0.96, 0);
  for (let dy = -14; dy <= 2; dy++) {
    for (let dx = -10; dx <= 10; dx++) {
      const rx = dx / 10;
      const ry = (dy + 4) / 11;
      if (dy <= 2 && rx * rx + ry * ry <= 1) {
        const edge = rx * rx + ry * ry > 0.78 || dy === 2;
        ctx.fillStyle = edge
          ? '#3d1c14'
          : (dx + dy) % 3 === 0
            ? '#8c3b2b'
            : dx < 0
              ? '#c45b43'
              : '#a64732';
        ctx.fillRect(ovenBase[0] + dx, ovenBase[1] + dy, 1, 1);
      }
    }
  }
  // Tall brick oven chimney rising out of dome
  drawPixelChimney(ctx, ovenBase[0], ovenBase[1] - 12, 16);

  // Glowing oven firebox arch
  ctx.fillStyle = '#29120c';
  ctx.fillRect(ovenBase[0] - 4, ovenBase[1] - 6, 8, 7);
  ctx.fillStyle = working ? '#fb923c' : '#1c120d';
  ctx.fillRect(ovenBase[0] - 3, ovenBase[1] - 5, 6, 6);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(ovenBase[0] - 2, ovenBase[1] - 3, 4, 3);
  }

  // Front bread display stall with golden loaves & white flour sack
  const stall = isoPt(ax, ay, 0.78, 1.66, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(stall[0] - 10, stall[1] - 6, 18, 6);
  ctx.fillStyle = '#96683c';
  ctx.fillRect(stall[0] - 9, stall[1] - 5, 16, 4);
  // Golden loaves
  ctx.fillStyle = '#eab308';
  ctx.fillRect(stall[0] - 8, stall[1] - 8, 5, 3);
  ctx.fillRect(stall[0] - 1, stall[1] - 8, 5, 3);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(stall[0] - 7, stall[1] - 8, 3, 1);
  ctx.fillRect(stall[0], stall[1] - 8, 3, 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWindmill(frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 146);
  const ax = 70;
  const ay = 78;

  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(96,82,56,0.48)', 'rgba(76,64,44,0.38)');
  // Tall stone base + timber mill tower
  drawPixelIsoBox(ctx, ax, ay, 0.4, 0.4, 1.2, 1.2, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.5, 0.5, 1.0, 1.0, 16, 22, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.46, 0.46, 1.08, 1.08, 37, 14, 'shingle_brown', 'wood');

  const door = isoPt(ax, ay, 1.0, 1.6, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 9);

  // Rotating wooden lattice sails on front-left facade
  const hub = isoPt(ax, ay, 0.65, 1.52, 34);
  const hx = hub[0];
  const hy = hub[1];
  const diag = frame % 2 === 1;
  const arms: [number, number][] = diag
    ? [
        [15, -15],
        [-15, 15],
        [15, 15],
        [-15, -15],
      ]
    : [
        [0, -21],
        [0, 21],
        [21, 0],
        [-21, 0],
      ];

  for (const [dx, dy] of arms) {
    const steps = 20;
    for (let s = 2; s <= steps; s++) {
      const px = Math.round(hx + (dx * s) / steps);
      const py = Math.round(hy + (dy * s) / steps);
      ctx.fillStyle = '#3b2412';
      ctx.fillRect(px, py, 2, 2);
      if (s > 5) {
        // Cream cloth sail lattice beside spar
        ctx.fillStyle = s % 2 === 0 ? '#f5eedc' : '#d6ccb4';
        ctx.fillRect(px + (dy >= 0 ? 2 : -2), py + (dx >= 0 ? -2 : 2), 2, 2);
      }
    }
  }
  ctx.fillStyle = '#24140a';
  ctx.fillRect(hx - 2, hy - 2, 5, 5);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(hx - 1, hy - 1, 3, 3);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCharcoalKiln(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(46,42,38,0.65)', 'rgba(32,28,26,0.55)');

  // Authentic medieval domed earthen charcoal mound (distinct dome silhouette)
  const center = isoPt(ax, ay, 0.5, 0.5, 0);
  for (let dy = -16; dy <= 5; dy++) {
    for (let dx = -15; dx <= 15; dx++) {
      const rx = dx / 15;
      const ry = (dy + 3) / 14;
      if (dy <= 4 && rx * rx + ry * ry <= 1) {
        const edge = rx * rx + ry * ry > 0.84 || dy === 4;
        const n = hash2d(center[0] + dx, center[1] + dy);
        ctx.fillStyle = edge
          ? '#18181b'
          : dx < -2
            ? n > 0.5
              ? '#52525b'
              : '#3f3f46'
            : n > 0.5
              ? '#333338'
              : '#27272a';
        ctx.fillRect(center[0] + dx, center[1] + dy, 1, 1);
      }
    }
  }
  // Top smoke vent rim
  ctx.fillStyle = '#09090b';
  ctx.fillRect(center[0] - 3, center[1] - 17, 6, 3);
  // Glowing charcoal ember slit
  ctx.fillStyle = '#09090b';
  ctx.fillRect(center[0] - 4, center[1] - 2, 8, 6);
  ctx.fillStyle = working ? '#f97316' : '#1f2937';
  ctx.fillRect(center[0] - 3, center[1] - 1, 6, 4);
  if (working) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(center[0] - 1, center[1], 2, 2);
  }
  // Small log pile beside kiln
  const lg = isoPt(ax, ay, 0.16, 0.82, 0);
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(lg[0] - 4, lg[1] - 3, 7, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBrewery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 146);
  const ax = 70;
  const ay = 76;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(92,76,54,0.52)', 'rgba(72,58,40,0.42)');

  // Lower stone brew hall
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.18, 1.24, 1.38, 0, 14, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.16, 1.28, 1.42, 13, 12, 'shingle_orange', 'timber');

  // Distinctive medieval Oast-House conical malt kiln tower!
  drawPixelIsoBox(ctx, ax, ay, 1.06, 0.22, 0.72, 0.72, 0, 22, 'stone');
  const t = isoPt(ax, ay, 1.04, 0.2, 22);
  const r = isoPt(ax, ay, 1.8, 0.2, 22);
  const b = isoPt(ax, ay, 1.8, 0.96, 22);
  const l = isoPt(ax, ay, 1.04, 0.96, 22);
  const apex: [number, number] = [Math.round((t[0] + b[0]) * 0.5), Math.round((t[1] + b[1]) * 0.5 - 24)];
  fillPixelPoly(ctx, [l, b, apex], (x, y) => textureColor('shingle_red', x, y, 'dark'), '#24110a');
  fillPixelPoly(ctx, [b, r, apex], (x, y) => textureColor('shingle_red', x, y, 'light'), '#24110a');
  // White cowl vent at top of oast cone
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(apex[0] - 2, apex[1] - 4, 4, 4);
  ctx.fillRect(apex[0] + 1, apex[1] - 4, 4, 2);

  // Gleaming copper mash vat + oak ale barrels + blue water trough in courtyard
  const vat = isoPt(ax, ay, 1.48, 1.45, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(vat[0] - 7, vat[1] - 10, 14, 10);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(vat[0] - 6, vat[1] - 9, 12, 8);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(vat[0] - 5, vat[1] - 8, 4, 6);
  // Water barrel beside vat
  const wb = isoPt(ax, ay, 0.92, 1.72, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(wb[0] - 4, wb[1] - 7, 8, 7);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(wb[0] - 3, wb[1] - 6, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWeaver(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(94,80,62,0.5)', 'rgba(74,62,46,0.4)');

  // Timber weaving workshop on back half
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.42, 0.96, 0, 17, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.46, 1.0, 16, 13, 'shingle_blue', 'timber');

  // Open courtyard fabric drying rack draped with woven cloth sheets!
  const p1 = isoPt(ax, ay, 0.42, 1.56, 0);
  const p2 = isoPt(ax, ay, 1.56, 1.56, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(p1[0] - 1, p1[1] - 14, 2, 14);
  ctx.fillRect(p2[0] - 1, p2[1] - 14, 2, 14);
  // Crossbar + hanging woven fabric sheets (teal, cream, indigo)
  ctx.fillStyle = '#5c3c21';
  ctx.fillRect(Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]) - 13, Math.abs(p2[0] - p1[0]) + 2, 2);
  const midX = Math.round((p1[0] + p2[0]) * 0.5);
  const midY = Math.round((p1[1] + p2[1]) * 0.5);
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(midX - 11, midY - 12, 6, 10);
  ctx.fillStyle = '#5eead4';
  ctx.fillRect(midX - 10, midY - 11, 2, 8);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(midX - 3, midY - 12, 6, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(midX + 1, midY - 11, 2, 8);
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(midX + 5, midY - 12, 6, 10);

  // Fluffy raw wool basket beside door
  const basket = isoPt(ax, ay, 1.64, 1.06, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(basket[0] - 4, basket[1] - 5, 8, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(basket[0] - 3, basket[1] - 7, 6, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTailor(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 136);
  const ax = 69;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,96,90,0.55)', 'rgba(84,78,72,0.45)');

  // Boutique stone ground + refined Tudor upper floor
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.16, 1.54, 1.44, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.18, 1.5, 1.4, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.14, 1.58, 1.48, 24, 17, 'shingle_red', 'timber');

  // Striped burgundy-and-cream boutique awning over shopfront
  const awT = isoPt(ax, ay, 0.4, 1.58, 11);
  const awR = isoPt(ax, ay, 1.65, 1.58, 11);
  const awB = isoPt(ax, ay, 1.65, 1.92, 7);
  const awL = isoPt(ax, ay, 0.4, 1.92, 7);
  fillPixelPoly(
    ctx,
    [awT, awR, awB, awL],
    (x) => (Math.floor(x / 3) % 2 === 0 ? '#9f1239' : '#fef3c7'),
    '#3b0a18'
  );

  // Hanging colorful tailored tunics on display rack
  const rack = isoPt(ax, ay, 1.2, 1.78, 0);
  ctx.fillStyle = '#7e22ce';
  ctx.fillRect(rack[0] - 7, rack[1] - 7, 5, 6);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(rack[0] - 5, rack[1] - 5, 1, 4);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(rack[0] + 1, rack[1] - 7, 5, 6);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(rack[0] + 3, rack[1] - 5, 1, 4);

  const w1 = isoPt(ax, ay, 0.72, 1.58, 16);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  const w2 = isoPt(ax, ay, 1.24, 1.58, 16);
  drawPixelWindow(ctx, w2[0] - 2, w2[1] - 3, true);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBlacksmith(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(66,62,60,0.65)', 'rgba(48,46,44,0.55)');

  // Open-front stone forge shelter with massive dark chimney hood
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.18, 1.05, 0, 17, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.22, 1.09, 16, 13, 'shingle_brown', 'stone');
  // Thick black iron forge chimney
  const ch = isoPt(ax, ay, 0.55, 0.45, 24);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ch[0] - 5, ch[1] - 19, 10, 20);
  ctx.fillStyle = '#334155';
  ctx.fillRect(ch[0] - 4, ch[1] - 18, 4, 18);

  // Outdoor stone hearth with glowing embers
  const hearth = isoPt(ax, ay, 0.88, 1.48, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(hearth[0] - 7, hearth[1] - 10, 14, 10);
  ctx.fillStyle = '#57534e';
  ctx.fillRect(hearth[0] - 6, hearth[1] - 9, 12, 8);
  ctx.fillStyle = working ? '#f97316' : '#292524';
  ctx.fillRect(hearth[0] - 4, hearth[1] - 7, 8, 5);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(hearth[0] - 2, hearth[1] - 6, 4, 3);
  }

  // Prominent steel anvil + blue quench barrel in front courtyard
  const anvil = isoPt(ax, ay, 1.56, 1.24, 0);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(anvil[0] - 5, anvil[1] - 6, 10, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(anvil[0] - 6, anvil[1] - 8, 12, 3);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(anvil[0] - 5, anvil[1] - 8, 10, 1);

  const quench = isoPt(ax, ay, 1.46, 1.72, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(quench[0] - 4, quench[1] - 6, 8, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(quench[0] - 3, quench[1] - 5, 6, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSmokehouse(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 142);
  const ax = 69;
  const ay = 72;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(78,64,50,0.56)', 'rgba(58,48,38,0.46)');

  // Tall stone + timber curing smokehouse tower
  drawPixelIsoBox(ctx, ax, ay, 0.22, 0.2, 1.38, 1.34, 0, 16, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.28, 0.26, 1.26, 1.22, 16, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.24, 0.22, 1.34, 1.3, 27, 16, 'shingle_brown', 'wood');
  // Tall smoking vent chimney
  const vent = isoPt(ax, ay, 0.85, 0.78, 42);
  drawPixelChimney(ctx, vent[0], vent[1], 14);

  // Smoking hearth firebox + log pile & hanging cured hams under eave
  const fire = isoPt(ax, ay, 0.86, 1.54, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(fire[0] - 5, fire[1] - 8, 10, 8);
  ctx.fillStyle = working ? '#fb923c' : '#292524';
  ctx.fillRect(fire[0] - 3, fire[1] - 6, 6, 5);

  const rack = isoPt(ax, ay, 1.54, 1.48, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(rack[0] - 7, rack[1] - 12, 14, 2);
  ctx.fillRect(rack[0] - 7, rack[1] - 12, 2, 12);
  ctx.fillRect(rack[0] + 5, rack[1] - 12, 2, 12);
  // Hanging smoked hams
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(rack[0] - 4, rack[1] - 10, 3, 5);
  ctx.fillRect(rack[0] + 1, rack[1] - 10, 3, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTannery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 134);
  const ax = 69;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(104,88,68,0.58)', 'rgba(84,70,54,0.48)');

  // Workshop shed at back-left
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.2, 0.98, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.24, 1.02, 14, 12, 'shingle_brown', 'wood');

  // Open courtyard tanning vats (stone-rimmed pits with oak-bark amber & clear water)
  const vat1 = isoPt(ax, ay, 0.56, 1.48, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(vat1[0] - 8, vat1[1] - 5, 16, 7);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(vat1[0] - 7, vat1[1] - 4, 14, 4);

  const vat2 = isoPt(ax, ay, 1.38, 1.18, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(vat2[0] - 7, vat2[1] - 5, 14, 7);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(vat2[0] - 6, vat2[1] - 4, 12, 4);

  // Stretched tanned leather frames standing in yard
  const fr = isoPt(ax, ay, 1.46, 1.66, 0);
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(fr[0] - 6, fr[1] - 11, 12, 11);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(fr[0] - 5, fr[1] - 10, 10, 8);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCobbler(): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 134);
  const ax = 69;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(98,84,68,0.52)', 'rgba(78,66,52,0.42)');

  // Artisan timber cottage with green shingle roof
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.5, 1.44, 0, 10, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.46, 1.4, 10, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.54, 1.48, 22, 16, 'shingle_green', 'timber');

  // Shopfront display bench with polished leather boots
  const bench = isoPt(ax, ay, 0.85, 1.66, 0);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(bench[0] - 8, bench[1] - 5, 16, 5);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(bench[0] - 6, bench[1] - 8, 4, 4);
  ctx.fillRect(bench[0] + 1, bench[1] - 8, 4, 4);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(bench[0] - 6, bench[1] - 8, 3, 1);
  ctx.fillRect(bench[0] + 1, bench[1] - 8, 3, 1);

  // Hanging boot shop sign
  const sign = isoPt(ax, ay, 1.72, 1.24, 14);
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(sign[0], sign[1], 7, 1);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(sign[0] + 2, sign[1] + 1, 4, 5);
  ctx.fillRect(sign[0] + 2, sign[1] + 5, 6, 2);

  const door = isoPt(ax, ay, 1.38, 1.6, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 5, 9);
  const w1 = isoPt(ax, ay, 0.72, 1.6, 15);
  drawPixelWindow(ctx, w1[0] - 2, w1[1] - 3, true);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSmelter(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 144);
  const ax = 69;
  const ay = 74;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(68,62,58,0.66)', 'rgba(48,44,40,0.56)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.18, 1.12, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.22, 1.16, 17, 13, 'shingle_brown', 'stone');
  // Blast furnace stack
  drawPixelIsoBox(ctx, ax, ay, 1.22, 0.36, 0.56, 0.56, 0, 28, 'stone');
  const ch = isoPt(ax, ay, 1.5, 0.64, 28);
  drawPixelChimney(ctx, ch[0], ch[1], 14);
  const hearth = isoPt(ax, ay, 1.5, 0.94, 0);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(hearth[0] - 5, hearth[1] - 8, 10, 8);
  ctx.fillStyle = working ? '#fb923c' : '#292524';
  ctx.fillRect(hearth[0] - 3, hearth[1] - 6, 6, 5);
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(hearth[0] - 2, hearth[1] - 5, 4, 3);
  }
  // Stacked metal ingots
  const ing = isoPt(ax, ay, 0.8, 1.56, 0);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(ing[0] - 6, ing[1] - 4, 12, 4);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(ing[0] + 2, ing[1] - 6, 5, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakePotteryKiln(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 66;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(124,84,56,0.58)', 'rgba(98,66,44,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.18, 1.1, 1.14, 0, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.16, 1.14, 1.18, 13, 12, 'shingle_orange', 'timber');
  // Domed pottery kiln on right + orange amphora pots
  const kiln = isoPt(ax, ay, 1.52, 0.85, 0);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(kiln[0] - 9, kiln[1] - 14, 18, 14);
  ctx.fillStyle = working ? '#f97316' : '#292524';
  ctx.fillRect(kiln[0] - 3, kiln[1] - 6, 6, 6);
  const pots = isoPt(ax, ay, 1.1, 1.62, 0);
  ctx.fillStyle = '#c2410c';
  ctx.fillRect(pots[0] - 6, pots[1] - 6, 5, 6);
  ctx.fillRect(pots[0] + 1, pots[1] - 5, 5, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFurnitureShop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(118,92,62,0.55)', 'rgba(94,72,48,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.5, 1.38, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.54, 1.42, 15, 14, 'shingle_brown', 'timber');
  const door = isoPt(ax, ay, 0.72, 1.54, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  // Display wooden chair & table out front
  const furn = isoPt(ax, ay, 1.45, 1.62, 0);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(furn[0] - 7, furn[1] - 7, 10, 2);
  ctx.fillRect(furn[0] - 7, furn[1] - 5, 2, 5);
  ctx.fillRect(furn[0] + 1, furn[1] - 5, 2, 5);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(furn[0] + 5, furn[1] - 9, 2, 9);
  ctx.fillRect(furn[0] + 5, furn[1] - 5, 5, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWheelwright(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(116,90,56,0.56)', 'rgba(92,70,42,0.45)');
  // Timber workshop & shingled shed roof
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 1.48, 1.24, 0, 15, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 1.54, 1.3, 14, 14, 'shingle_orange', 'wood');
  const door = isoPt(ax, ay, 0.65, 1.38, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  // Leaning spoked wooden cartwheel + handcart bed in front yard
  const wh = isoPt(ax, ay, 1.38, 1.52, 0);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wh[0] - 5, wh[1] - 9, 9, 9);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(wh[0] - 4, wh[1] - 8, 7, 7);
  ctx.fillStyle = '#451a03';
  ctx.fillRect(wh[0] - 2, wh[1] - 6, 3, 3);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(wh[0] - 1, wh[1] - 5, 1, 1);
  // Handcart handles beside wheel
  ctx.fillStyle = '#78350f';
  ctx.fillRect(wh[0] - 12, wh[1] - 5, 7, 3);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(wh[0] + 5, wh[1] - 5, 3, 5);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeGoldsmith(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(112,104,92,0.58)', 'rgba(88,82,72,0.48)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.56, 1.48, 0, 12, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.48, 1.4, 12, 13, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.56, 1.48, 24, 17, 'shingle_blue', 'timber');
  // Golden guild sign & glowing jeweler hearth
  const sign = isoPt(ax, ay, 1.0, 1.64, 14);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(sign[0] - 4, sign[1] - 4, 8, 6);
  ctx.fillStyle = working ? '#fef08a' : '#ca8a04';
  ctx.fillRect(sign[0] - 2, sign[1] - 2, 4, 2);
  const door = isoPt(ax, ay, 1.38, 1.64, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 5, 9);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFletcher(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 80);
  const ax = 38;
  const ay = 40;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(92,78,56,0.52)', 'rgba(72,60,42,0.42)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 0.66, 0.62, 0, 12, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.74, 0.7, 11, 11, 'shingle_green', 'wood');
  // Archery target beside workshop
  const tgt = isoPt(ax, ay, 0.86, 0.65, 0);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(tgt[0] - 4, tgt[1] - 10, 8, 8);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(tgt[0] - 2, tgt[1] - 8, 4, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(tgt[0] - 1, tgt[1] - 7, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeArmory(working: boolean): BakedSprite {
  const { canvas, ctx } = makeCanvas(138, 138);
  const ax = 69;
  const ay = 68;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(72,72,76,0.62)', 'rgba(54,54,58,0.52)');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.48, 1.4, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.52, 1.44, 17, 15, 'shingle_red', 'stone');
  const ch = isoPt(ax, ay, 0.45, 0.45, 25);
  drawPixelChimney(ctx, ch[0], ch[1], 14);
  // Shield & crossed swords crest on front wall + weapon rack
  const crest = isoPt(ax, ay, 0.9, 1.56, 9);
  ctx.fillStyle = working ? '#fb923c' : '#94a3b8';
  ctx.fillRect(crest[0] - 4, crest[1] - 5, 8, 8);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(crest[0] - 2, crest[1] - 3, 4, 4);
  const door = isoPt(ax, ay, 1.38, 1.56, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 10, 6, 10);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeButcher(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 134);
  const ax = 68;
  const ay = 65;
  drawGroundPad(ctx, ax, ay, 2, 2, 'rgba(108,88,68,0.55)', 'rgba(84,68,52,0.45)');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.46, 1.38, 0, 11, 'stone');
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.42, 1.34, 11, 12, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.5, 1.42, 22, 15, 'shingle_red', 'timber');
  // Butcher block & hanging sausage links
  const stall = isoPt(ax, ay, 0.95, 1.62, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(stall[0] - 8, stall[1] - 6, 16, 6);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(stall[0] - 6, stall[1] - 8, 5, 3);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(stall[0] + 1, stall[1] - 8, 5, 3);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWinery(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#69533a', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.18, 0.18, 1.32, 1.24, 0, 18, 'stone');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.4, 1.32, 17, 13, 'shingle_orange', 'wood');
  // Wine barrels outside
  for (const [bx, by] of [[1.62, 0.55], [1.62, 0.95], [1.62, 1.35]]) {
    const bp = isoPt(ax, ay, bx, by, 0);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(bp[0] - 3, bp[1] - 6, 6, 6);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(bp[0] - 2, bp[1] - 5, 4, 4);
    ctx.fillStyle = '#881337';
    ctx.fillRect(bp[0] - 1, bp[1] - 4, 2, 2);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeChandler(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#685239', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 14, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 13, 10, 'shingle_blue', 'wood');
  // Glowing candle sign
  const p = isoPt(ax, ay, 0.86, 0.55, 0);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(p[0] - 1, p[1] - 7, 3, 6);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(p[0], p[1] - 9, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCheeseDairy(): BakedSprite {
  const { canvas, ctx } = makeCanvas(136, 132);
  const ax = 68;
  const ay = 64;
  drawGroundPad(ctx, ax, ay, 2, 2, '#6c5a43', '#544533');
  drawPixelIsoBox(ctx, ax, ay, 0.16, 0.16, 1.25, 1.15, 0, 16, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.14, 0.14, 1.3, 1.2, 15, 11, 'shingle_blue', 'wood');
  // Golden cheese wheels rack outside
  for (const [qx, qy] of [[1.55, 0.7], [1.55, 1.2]]) {
    const p = isoPt(ax, ay, qx, qy, 0);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(p[0] - 3, p[1] - 5, 6, 5);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(p[0] - 2, p[1] - 4, 4, 3);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSoapWorks(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#685239', '#4f3d2a');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 14, 'timber');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 13, 10, 'shingle_blue', 'wood');
  // Soap cauldron & pale bars
  const p = isoPt(ax, ay, 0.85, 0.58, 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(p[0] - 3, p[1] - 5, 6, 5);
  ctx.fillStyle = '#fbcfe8';
  ctx.fillRect(p[0] - 2, p[1] - 6, 4, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBasketShop(): BakedSprite {
  const { canvas, ctx } = makeCanvas(80, 96);
  const ax = 40;
  const ay = 50;
  drawGroundPad(ctx, ax, ay, 1, 1, '#6b5338', '#4f3c28');
  drawPixelIsoBox(ctx, ax, ay, 0.14, 0.14, 0.72, 0.72, 0, 13, 'wood');
  drawPixelGableRoof(ctx, ax, ay, 0.12, 0.12, 0.76, 0.76, 12, 9, 'thatch', 'wood');
  // Woven baskets outside
  for (const [bx, by] of [[0.85, 0.42], [0.85, 0.72]]) {
    const p = isoPt(ax, ay, bx, by, 0);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(p[0] - 3, p[1] - 4, 6, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p[0] - 2, p[1] - 4, 4, 3);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}
