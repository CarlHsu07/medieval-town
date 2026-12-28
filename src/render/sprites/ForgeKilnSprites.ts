import { BuildingLevel } from '../../core/types';
import { BakedSprite, makeHdCanvas } from './SpritePrimitives';
import {
  drawArcheryTarget,
  drawBarrelCluster,
  drawDomeKiln,
  drawGuildSign,
  drawHdBox,
  drawHdChimney,
  drawHdDoor,
  drawHdGableRoof,
  drawHdGroundPad,
  drawHdWindow,
  drawLeanToCanopy,
  drawPennantBanner,
  drawSteppedGableRoof,
  drawStripedAwning,
  drawWoodPile,
  poly,
  pt,
} from './ArchitecturalForms';

export function bakeBlacksmith(working: boolean, level: BuildingLevel = 1): BakedSprite {
  const hd = makeHdCanvas(160, 160, 80, 82);
  const { ctx, ax, ay } = hd;
  const isCobble = level >= 2;
  drawHdGroundPad(
    ctx,
    ax,
    ay,
    2,
    2,
    isCobble ? '#91877d' : '#857766',
    isCobble ? '#6e655d' : '#635748',
    undefined,
    isCobble
  );

  // Main forge house scales up in material & height across Lv.1 -> Lv.2 -> Lv.3
  if (level === 1) {
    drawHdBox(ctx, ax, ay, 0.16, 0.16, 0.9, 0.78, 0, 16, 'wood');
    drawHdGableRoof(ctx, ax, ay, 0.16, 0.16, 0.9, 0.78, 16, 11, 'brown', 'wood', 'x');
    drawHdChimney(ctx, ax, ay, 0.24, 0.2, 23, 11, false, working);
    drawHdDoor(ctx, ax, ay, 0.56, 0.94, 0, 7.5, 11, 'left', false, false);
  } else if (level === 2) {
    drawHdBox(ctx, ax, ay, 0.14, 0.14, 0.94, 0.8, 0, 21, 'stone');
    drawHdGableRoof(ctx, ax, ay, 0.14, 0.14, 0.94, 0.8, 21, 13, 'slate', 'stone', 'x');
    drawHdChimney(ctx, ax, ay, 0.24, 0.2, 30, 14, true, working);
    drawHdDoor(ctx, ax, ay, 0.56, 0.94, 0, 8, 12, 'left', true, true);
  } else {
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.98, 0.84, 0, 12, 'dark_stone');
    drawHdBox(ctx, ax, ay, 0.12, 0.12, 0.98, 0.84, 12, 13, 'brick');
    drawHdGableRoof(ctx, ax, ay, 0.12, 0.12, 0.98, 0.84, 25, 15, 'slate', 'brick', 'x');
    drawHdChimney(ctx, ax, ay, 0.22, 0.2, 36, 15, true, working);
    drawHdChimney(ctx, ax, ay, 0.86, 0.2, 36, 13, true, working);
    drawHdDoor(ctx, ax, ay, 0.56, 0.96, 0, 8.5, 12.5, 'left', true, true);
    const [fx, fy] = pt(ax, ay, 0.6, 0.54, 40);
    drawPennantBanner(ctx, fx, fy, 12, '#991b1b', '#facc15');
  }

  // Open smithy forge canopy showing glowing hearth & anvil
  drawLeanToCanopy(
    ctx,
    ax,
    ay,
    1.0,
    0.34,
    0.86,
    0.96,
    0,
    level === 3 ? 20 : 18,
    level === 1 ? 'brown' : 'slate',
    () => {
      const [fx, fy] = pt(ax, ay, 1.32, 0.68, 0);
      ctx.fillStyle = '#5c5550';
      ctx.strokeStyle = '#23150b';
      ctx.lineWidth = 0.85;
      ctx.fillRect(fx - 10, fy - 12, 20, 12);
      ctx.strokeRect(fx - 10, fy - 12, 20, 12);
      ctx.fillStyle = working ? '#ff6a1a' : '#261a14';
      ctx.beginPath();
      ctx.arc(fx, fy - 6, 5, Math.PI, 0);
      ctx.lineTo(fx + 5, fy - 2);
      ctx.lineTo(fx - 5, fy - 2);
      ctx.closePath();
      ctx.fill();
      if (working) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(fx, fy - 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const [ax2, ay2] = pt(ax, ay, 1.5, 1.08, 0);
      ctx.fillStyle = '#6c4220';
      ctx.fillRect(ax2 - 4, ay2 - 5, 8, 6);
      ctx.strokeRect(ax2 - 4, ay2 - 5, 8, 6);
      ctx.fillStyle = '#334155';
      poly(ctx, [
        [ax2 - 8, ay2 - 9],
        [ax2 + 7, ay2 - 9],
        [ax2 + 4, ay2 - 5],
        [ax2 - 5, ay2 - 5],
      ]);
      ctx.fill();
      ctx.stroke();
    }
  );

  const [bx, by] = pt(ax, ay, 0.64, 1.48, 0);
  drawBarrelCluster(ctx, bx, by, level === 1 ? 1 : 2);
  if (level >= 2) {
    const [gx, gy] = pt(ax, ay, 0.18, 1.15, 16);
    drawGuildSign(ctx, gx, gy, '#e2e8f0', 'anvil');
  }

  return hd.finish();
}

export function bakeSmelter(working: boolean): BakedSprite {
  const hd = makeHdCanvas(158, 166, 79, 90);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#7d756d', '#5c554f', undefined, true);

  // Massive stepped dark-stone blast furnace chimney tower!
  drawHdBox(ctx, ax, ay, 0.24, 0.2, 1.06, 0.96, 0, 26, 'dark_stone');
  drawHdBox(ctx, ax, ay, 0.42, 0.36, 0.7, 0.64, 26, 22, 'dark_stone', '#38302a');
  drawHdBox(ctx, ax, ay, 0.56, 0.48, 0.42, 0.4, 48, 16, 'brick', '#261e1a');

  // Glowing molten furnace opening & glowing slag channel!
  const [fx, fy] = pt(ax, ay, 0.78, 1.16, 2);
  ctx.fillStyle = working ? '#ff5500' : '#1c120d';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(fx, fy - 7, 7, Math.PI, 0);
  ctx.lineTo(fx + 7, fy + 2);
  ctx.lineTo(fx - 7, fy + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (working) {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(fx, fy - 3, 3.6, 0, Math.PI * 2);
    ctx.fill();
    // Glowing orange smoke plume above tall stack
    const [tx, ty] = pt(ax, ay, 0.76, 0.68, 66);
    ctx.fillStyle = 'rgba(255, 120, 30, 0.7)';
    ctx.beginPath();
    ctx.arc(tx, ty - 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.beginPath();
    ctx.arc(tx + 3, ty - 9, 6.5, 0, Math.PI * 2);
    ctx.arc(tx + 8, ty - 16, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stacked shiny steel/iron ingots + ore bin on right courtyard
  const [ix, iy] = pt(ax, ay, 1.54, 1.24, 0);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#94a3b8' : '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.fillRect(ix - 10 + (i % 2) * 10, iy - 3 - Math.floor(i / 2) * 3.5, 9, 3.5);
    ctx.strokeRect(ix - 10 + (i % 2) * 10, iy - 3 - Math.floor(i / 2) * 3.5, 9, 3.5);
  }
  const [cx, cy] = pt(ax, ay, 1.48, 0.56, 0);
  drawWoodPile(ctx, cx, cy, false);

  return hd.finish();
}

export function bakeCharcoalKiln(working: boolean): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#6f6559', '#524940');

  // Twin unmistakable domed earthen charcoal burning mounds!
  drawDomeKiln(ctx, ax, ay, 0.36, 0.36, 0, 14, 16, '#5c5248', true, working, 4);
  drawDomeKiln(ctx, ax, ay, 0.72, 0.54, 0, 12, 14, '#4e453c', true, working, 3);

  // Black shiny charcoal heap & firewood pile in front
  const [cx, cy] = pt(ax, ay, 0.38, 0.82, 0);
  ctx.fillStyle = '#1e2024';
  ctx.strokeStyle = '#090a0c';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 9, 4.5, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (working) {
    const [sx, sy] = pt(ax, ay, 0.36, 0.36, 22);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.beginPath();
    ctx.arc(sx, sy - 3, 3.5, 0, Math.PI * 2);
    ctx.arc(sx + 4, sy - 8, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return hd.finish();
}

export function bakePotteryKiln(working: boolean): BakedSprite {
  const hd = makeHdCanvas(156, 154, 78, 78);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#c89b78', '#a67958');

  // Large iconic domed red-brick beehive pottery kiln + tall chimney!
  drawDomeKiln(ctx, ax, ay, 0.78, 0.64, 0, 26, 30, '#bf5034', true, working, 16);

  // Small open potter's wheel awning on right
  drawLeanToCanopy(ctx, ax, ay, 1.18, 0.24, 0.7, 0.7, 0, 14, 'orange', () => {
    const [wx, wy] = pt(ax, ay, 1.52, 0.62, 0);
    ctx.fillStyle = '#8b572a';
    ctx.fillRect(wx - 6, wy - 4, 12, 4);
    ctx.fillStyle = '#c95c38';
    ctx.beginPath();
    ctx.ellipse(wx, wy - 7, 3.6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Courtyard lined with gleaming terracotta amphora vases & pottery bowls!
  const pots: [number, number, number, string][] = [
    [0.44, 1.44, 4.5, '#d9653b'],
    [0.72, 1.58, 5, '#c4522b'],
    [1.04, 1.48, 4.2, '#e07a52'],
    [1.36, 1.42, 4.8, '#b84826'],
    [1.56, 1.24, 4, '#d9653b'],
  ];
  for (const [gx, gy, h, col] of pots) {
    const [px, py] = pt(ax, ay, gx, gy, 0);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#3b180c';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(px, py - h * 0.6, h * 0.68, h * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f29a72';
    ctx.fillRect(px - 2.2, py - h * 1.55, 4.4, 2);
    ctx.strokeRect(px - 2.2, py - h * 1.55, 4.4, 2);
  }

  return hd.finish();
}

export function bakeGoldsmith(working: boolean): BakedSprite {
  const hd = makeHdCanvas(156, 152, 78, 76);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#cfc4b0', '#aba08b', undefined, true);

  // Prestigious Flemish stepped-gable brick-and-stone guildhouse!
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.18, 0.96, 0, 24, 'brick');
  drawSteppedGableRoof(ctx, ax, ay, 0.16, 0.16, 1.18, 0.96, 24, 16, 'slate', 'brick');
  drawHdChimney(ctx, ax, ay, 0.28, 0.24, 35, 11, true, working);
  drawHdDoor(ctx, ax, ay, 0.58, 1.12, 0, 8.5, 12.5, 'left', true, true);
  drawHdWindow(ctx, ax, ay, 1.06, 1.12, 10, 7, 8, 'left', true, true);

  // Royal navy-blue & gold striped jewelers awning
  drawStripedAwning(ctx, ax, ay, 0.26, 1.12, 1.0, 14.5, 0.34, '#1e3a8a', '#facc15', 'left');

  // Velvet display table gleaming with golden chalices & crown in front courtyard!
  const [dx, dy] = pt(ax, ay, 1.48, 1.24, 0);
  ctx.fillStyle = '#1e3a8a';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 0.9;
  ctx.fillRect(dx - 11, dy - 6, 22, 7);
  ctx.strokeRect(dx - 11, dy - 6, 22, 7);
  // Shining golden goblet & bullion bars
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(dx - 4, dy - 9.5, 3, 0, Math.PI);
  ctx.lineTo(dx - 4, dy - 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(dx + 2, dy - 9, 6, 3);
  ctx.strokeRect(dx + 2, dy - 9, 6, 3);

  const [gx, gy] = pt(ax, ay, 0.2, 1.32, 18);
  drawGuildSign(ctx, gx, gy, '#1e3a8a', 'crown');

  return hd.finish();
}

export function bakeFletcher(): BakedSprite {
  const hd = makeHdCanvas(92, 92, 46, 52);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 1, 1, '#849956', '#65783f');

  // Forest-green roofed bowyer shed at back-left
  drawHdBox(ctx, ax, ay, 0.08, 0.08, 0.56, 0.52, 0, 16, 'wood');
  drawHdGableRoof(ctx, ax, ay, 0.08, 0.08, 0.56, 0.52, 16, 11, 'green', 'wood', 'x');
  drawHdDoor(ctx, ax, ay, 0.34, 0.6, 0, 6, 10, 'left', false);

  // Unmistakable bold bullseye archery target on tripod at front-right!
  const [tx, ty] = pt(ax, ay, 0.72, 0.7, 0);
  drawArcheryTarget(ctx, tx, ty);

  // Curved wooden longbows & white-fletched arrow barrel beside door
  const [bx, by] = pt(ax, ay, 0.28, 0.8, 0);
  drawBarrelCluster(ctx, bx, by, 1);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1;
  for (const ox of [-2, 0, 2]) {
    ctx.beginPath();
    ctx.moveTo(bx + ox, by - 3);
    ctx.lineTo(bx + ox + 1, by - 9);
    ctx.stroke();
  }

  return hd.finish();
}

export function bakeArmory(working: boolean): BakedSprite {
  const hd = makeHdCanvas(156, 152, 78, 76);
  const { ctx, ax, ay } = hd;
  drawHdGroundPad(ctx, ax, ay, 2, 2, '#8d8882', '#6b6661', undefined, true);

  // Fortified dark-stone medieval armory keep with crenellations & pitched slate roof!
  drawHdBox(ctx, ax, ay, 0.16, 0.16, 1.14, 0.94, 0, 24, 'dark_stone');
  drawHdGableRoof(ctx, ax, ay, 0.22, 0.22, 1.02, 0.82, 24, 13, 'red', 'dark_stone', 'x');
  drawHdChimney(ctx, ax, ay, 0.24, 0.24, 33, 10, false, working);
  drawHdDoor(ctx, ax, ay, 0.56, 1.1, 0, 9, 13, 'left', true, true);

  // Bold crimson & gold war banner flying from parapet
  const [fx, fy] = pt(ax, ay, 0.22, 1.04, 24);
  drawPennantBanner(ctx, fx, fy, 15, '#b91c1c', '#facc15');

  // Gleaming steel plate armor mannequin stand & shield/halberd rack in front courtyard!
  const [ax2, ay2] = pt(ax, ay, 1.48, 1.04, 0);
  // Armor stand wooden cross
  ctx.strokeStyle = '#5c381a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(ax2, ay2 + 2);
  ctx.lineTo(ax2, ay2 - 18);
  ctx.stroke();
  // Steel cuirass + pauldrons + crested helm
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.85;
  poly(ctx, [
    [ax2 - 6, ay2 - 14],
    [ax2 + 6, ay2 - 14],
    [ax2 + 4.5, ay2 - 4],
    [ax2 - 4.5, ay2 - 4],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ax2, ay2 - 17, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(ax2 - 1, ay2 - 21.5, 2, 2.5);

  // Heraldic kite shield & crossed swords displayed beside door
  const [sx, sy] = pt(ax, ay, 1.06, 1.54, 0);
  ctx.fillStyle = '#1d4ed8';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.2;
  poly(ctx, [
    [sx - 5.5, sy - 11],
    [sx + 5.5, sy - 11],
    [sx + 5.5, sy - 4],
    [sx, sy + 2],
    [sx - 5.5, sy - 4],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(sx - 1.2, sy - 9, 2.4, 7);

  const [gx, gy] = pt(ax, ay, 0.24, 1.32, 16);
  drawGuildSign(ctx, gx, gy, '#334155', 'shield');

  return hd.finish();
}
