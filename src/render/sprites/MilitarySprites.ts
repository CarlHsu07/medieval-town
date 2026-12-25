import { RaiderClass, SoldierClass } from '../../core/types';
import {
  BakedSprite,
  drawGroundPad,
  drawPixelDoor,
  drawPixelGableRoof,
  drawPixelIsoBox,
  isoPt,
  makeCanvas,
} from './SpritePrimitives';

function drawPalisadeStake(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  sx: number,
  sy: number
): void {
  const p = isoPt(ax, ay, sx, sy, 12);
  ctx.fillStyle = '#3b2410';
  ctx.fillRect(p[0] - 2, p[1] - 6, 4, 6);
  ctx.fillStyle = '#a16c3e';
  ctx.fillRect(p[0] - 1, p[1] - 5, 2, 5);
  ctx.fillStyle = '#e5c185';
  ctx.fillRect(p[0], p[1] - 7, 1, 2);
}

/**
 * 4-bit cardinal neighbor mask: N (y-1)=1, E (x+1)=2, S (y+1)=4, W (x-1)=8
 */
export function bakePalisade(mask = 0): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 68);
  const ax = 36;
  const ay = 30;
  drawGroundPad(ctx, ax, ay, 1, 1, 'rgba(92,70,44,0.45)', 'rgba(68,50,30,0.4)');

  if (mask & 1) {
    drawPixelIsoBox(ctx, ax, ay, 0.24, 0.0, 0.52, 0.26, 0, 12, 'wood', '#78502b');
    drawPalisadeStake(ctx, ax, ay, 0.36, 0.08);
    drawPalisadeStake(ctx, ax, ay, 0.64, 0.08);
  }
  if (mask & 8) {
    drawPixelIsoBox(ctx, ax, ay, 0.0, 0.24, 0.26, 0.52, 0, 12, 'wood', '#78502b');
    drawPalisadeStake(ctx, ax, ay, 0.08, 0.36);
    drawPalisadeStake(ctx, ax, ay, 0.08, 0.64);
  }

  const cOff = mask === 0 ? 0.14 : 0.18;
  const cSize = mask === 0 ? 0.72 : 0.64;
  drawPixelIsoBox(ctx, ax, ay, cOff, cOff, cSize, cSize, 0, 12, 'wood', '#78502b');
  if (mask === 0) {
    const stakePts: Array<[number, number]> = [
      [0.2, 0.2], [0.5, 0.2], [0.8, 0.2],
      [0.2, 0.5], [0.8, 0.5],
      [0.2, 0.8], [0.5, 0.8], [0.8, 0.8],
    ];
    for (const [sx, sy] of stakePts) drawPalisadeStake(ctx, ax, ay, sx, sy);
  } else {
    drawPalisadeStake(ctx, ax, ay, 0.3, 0.3);
    drawPalisadeStake(ctx, ax, ay, 0.7, 0.3);
    drawPalisadeStake(ctx, ax, ay, 0.3, 0.7);
    drawPalisadeStake(ctx, ax, ay, 0.7, 0.7);
  }

  if (mask & 2) {
    drawPixelIsoBox(ctx, ax, ay, 0.74, 0.24, 0.26, 0.52, 0, 12, 'wood', '#78502b');
    drawPalisadeStake(ctx, ax, ay, 0.92, 0.36);
    drawPalisadeStake(ctx, ax, ay, 0.92, 0.64);
  }
  if (mask & 4) {
    drawPixelIsoBox(ctx, ax, ay, 0.24, 0.74, 0.52, 0.26, 0, 12, 'wood', '#78502b');
    drawPalisadeStake(ctx, ax, ay, 0.36, 0.92);
    drawPalisadeStake(ctx, ax, ay, 0.64, 0.92);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * 4-bit cardinal neighbor mask: N (y-1)=1, E (x+1)=2, S (y+1)=4, W (x-1)=8
 */
export function bakeStoneWall(mask = 0): BakedSprite {
  const { canvas, ctx } = makeCanvas(72, 74);
  const ax = 36;
  const ay = 34;
  drawGroundPad(ctx, ax, ay, 1, 1, '#58534d', '#44403b');

  if (mask & 1) {
    drawPixelIsoBox(ctx, ax, ay, 0.16, 0.0, 0.68, 0.26, 0, 19, 'stone', '#a8a29e');
  }
  if (mask & 8) {
    drawPixelIsoBox(ctx, ax, ay, 0.0, 0.16, 0.26, 0.68, 0, 19, 'stone', '#a8a29e');
  }

  const cOff = mask === 0 ? 0.08 : 0.12;
  const cSize = mask === 0 ? 0.84 : 0.76;
  drawPixelIsoBox(ctx, ax, ay, cOff, cOff, cSize, cSize, 0, 19, 'stone', '#a8a29e');

  if (mask & 2) {
    drawPixelIsoBox(ctx, ax, ay, 0.74, 0.16, 0.26, 0.68, 0, 19, 'stone', '#a8a29e');
  }
  if (mask & 4) {
    drawPixelIsoBox(ctx, ax, ay, 0.16, 0.74, 0.68, 0.26, 0, 19, 'stone', '#a8a29e');
  }

  // Battlement merlons: keep exposed edges crisp and avoid crowding straight seams
  if (mask === 0) {
    for (const [mx, my] of [[0.1, 0.1], [0.68, 0.1], [0.1, 0.68], [0.68, 0.68]]) {
      drawPixelIsoBox(ctx, ax, ay, mx, my, 0.22, 0.22, 19, 5, 'stone', '#d6d3d1');
    }
  } else {
    if (!(mask & 1) && !(mask & 8)) {
      drawPixelIsoBox(ctx, ax, ay, 0.12, 0.12, 0.22, 0.22, 19, 5, 'stone', '#d6d3d1');
    }
    if (!(mask & 1) && !(mask & 2)) {
      drawPixelIsoBox(ctx, ax, ay, 0.66, 0.12, 0.22, 0.22, 19, 5, 'stone', '#d6d3d1');
    }
    if (!(mask & 4) && !(mask & 8)) {
      drawPixelIsoBox(ctx, ax, ay, 0.12, 0.66, 0.22, 0.22, 19, 5, 'stone', '#d6d3d1');
    }
    if (!(mask & 4) && !(mask & 2)) {
      drawPixelIsoBox(ctx, ax, ay, 0.66, 0.66, 0.22, 0.22, 19, 5, 'stone', '#d6d3d1');
    }
    // Straight wall side crenellation accents
    if ((mask & 1) && (mask & 4) && !(mask & 2) && !(mask & 8)) {
      drawPixelIsoBox(ctx, ax, ay, 0.14, 0.36, 0.18, 0.28, 19, 4, 'stone', '#d6d3d1');
      drawPixelIsoBox(ctx, ax, ay, 0.68, 0.36, 0.18, 0.28, 19, 4, 'stone', '#d6d3d1');
    } else if ((mask & 2) && (mask & 8) && !(mask & 1) && !(mask & 4)) {
      drawPixelIsoBox(ctx, ax, ay, 0.36, 0.14, 0.28, 0.18, 19, 4, 'stone', '#d6d3d1');
      drawPixelIsoBox(ctx, ax, ay, 0.36, 0.68, 0.28, 0.18, 19, 4, 'stone', '#d6d3d1');
    }
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeGatehouse(): BakedSprite {
  const { canvas, ctx } = makeCanvas(76, 82);
  const ax = 38;
  const ay = 38;
  drawGroundPad(ctx, ax, ay, 1, 1, '#645e56', '#4a453f');
  // Twin flanking gate pillars + overhead lintel
  drawPixelIsoBox(ctx, ax, ay, 0.08, 0.08, 0.28, 0.84, 0, 23, 'stone', '#a8a29e');
  drawPixelIsoBox(ctx, ax, ay, 0.64, 0.08, 0.28, 0.84, 0, 23, 'stone', '#a8a29e');
  drawPixelIsoBox(ctx, ax, ay, 0.08, 0.08, 0.84, 0.84, 15, 9, 'stone', '#cbd5e1');
  // Iron portcullis grate visible in archway
  const arch = isoPt(ax, ay, 0.5, 0.92, 0);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(arch[0] - 5, arch[1] - 13, 10, 13);
  ctx.fillStyle = '#94a3b8';
  for (let gx = -3; gx <= 3; gx += 2) {
    ctx.fillRect(arch[0] + gx, arch[1] - 13, 1, 10);
  }
  ctx.fillRect(arch[0] - 4, arch[1] - 9, 8, 1);
  ctx.fillRect(arch[0] - 4, arch[1] - 5, 8, 1);
  // Small red banner over gate
  const top = isoPt(ax, ay, 0.5, 0.5, 24);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(top[0] - 3, top[1] - 5, 6, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(top[0] - 1, top[1] - 4, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeBarracks(): BakedSprite {
  const { canvas, ctx } = makeCanvas(212, 196);
  const ax = 106;
  const ay = 90;
  drawGroundPad(ctx, ax, ay, 3, 3, '#6b5c49', '#524536');
  // Main stone-and-timber garrison keep (left-back half)
  drawPixelIsoBox(ctx, ax, ay, 0.2, 0.2, 1.55, 2.5, 0, 22, 'stone', '#a8a29e');
  drawPixelGableRoof(ctx, ax, ay, 0.16, 0.16, 1.62, 2.58, 22, 16, 'shingle_red', 'stone');
  // Front-right fortified wing + courtyard wall
  drawPixelIsoBox(ctx, ax, ay, 1.75, 0.25, 0.98, 1.2, 0, 17, 'timber', '#9a8c76');
  drawPixelGableRoof(ctx, ax, ay, 1.72, 0.22, 1.04, 1.26, 17, 11, 'shingle_blue', 'timber');
  // Courtyard wooden fencing & archery targets
  drawPixelIsoBox(ctx, ax, ay, 1.8, 2.55, 0.9, 0.18, 0, 7, 'wood');
  drawPixelIsoBox(ctx, ax, ay, 2.58, 1.5, 0.18, 1.15, 0, 7, 'wood');

  const door = isoPt(ax, ay, 1.75, 1.85, 0);
  drawPixelDoor(ctx, door[0] - 4, door[1] - 12, 8, 11);

  // Archery target in training yard
  const tgt = isoPt(ax, ay, 2.25, 2.05, 0);
  ctx.fillStyle = '#5c381c';
  ctx.fillRect(tgt[0] - 1, tgt[1] - 6, 2, 6);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(tgt[0] - 3, tgt[1] - 11, 6, 6);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(tgt[0] - 2, tgt[1] - 10, 4, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(tgt[0] - 1, tgt[1] - 9, 2, 2);

  // Guild war banner on roof peak
  const banner = isoPt(ax, ay, 0.95, 1.45, 38);
  ctx.fillStyle = '#472d18';
  ctx.fillRect(banner[0] - 1, banner[1] - 12, 2, 12);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(banner[0] + 1, banner[1] - 12, 8, 5);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(banner[0] + 3, banner[1] - 10, 3, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWatchtower(): BakedSprite {
  const { canvas, ctx } = makeCanvas(140, 152);
  const ax = 70;
  const ay = 78;
  drawGroundPad(ctx, ax, ay, 2, 2, '#62594e', '#474038');
  // Sturdy stone base & tall keep tower
  drawPixelIsoBox(ctx, ax, ay, 0.25, 0.25, 1.5, 1.5, 0, 14, 'stone', '#94a3b8');
  drawPixelIsoBox(ctx, ax, ay, 0.38, 0.38, 1.24, 1.24, 14, 24, 'stone', '#cbd5e1');
  // Timber lookout gallery + pointed blue-slate roof
  drawPixelIsoBox(ctx, ax, ay, 0.28, 0.28, 1.44, 1.44, 36, 9, 'timber', '#9a8c76');
  drawPixelGableRoof(ctx, ax, ay, 0.24, 0.24, 1.52, 1.52, 45, 16, 'shingle_blue', 'timber');
  const door = isoPt(ax, ay, 0.95, 1.72, 0);
  drawPixelDoor(ctx, door[0] - 3, door[1] - 9, 6, 9);
  // Pennant flag on tower spire
  const top = isoPt(ax, ay, 1.0, 1.0, 61);
  ctx.fillStyle = '#334155';
  ctx.fillRect(top[0], top[1] - 9, 1, 9);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(top[0] + 1, top[1] - 9, 6, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(top[0] + 2, top[1] - 8, 2, 2);
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeSoldierSprite(cls: SoldierClass, frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(28, 34);
  const ax = 14;
  const ay = 28;
  const leg = frame === 0 ? -1 : 1;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(ax - 5, ay - 2, 10, 3);

  // Boots
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(ax - 3, ay - 5 + (leg > 0 ? -1 : 0), 2, 4);
  ctx.fillRect(ax + 1, ay - 5 + (leg < 0 ? -1 : 0), 2, 4);

  const tunic =
    cls === 'archer' ? '#2e6f40' : cls === 'swordsman' ? '#1d4ed8' : '#64748b';
  const trim =
    cls === 'archer' ? '#a3e635' : cls === 'swordsman' ? '#93c5fd' : '#eab308';

  // Torso / armor
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ax - 4, ay - 14, 8, 10);
  ctx.fillStyle = tunic;
  ctx.fillRect(ax - 3, ay - 13, 6, 8);
  ctx.fillStyle = trim;
  ctx.fillRect(ax - 3, ay - 10, 6, 2);

  // Head + helm / hood
  ctx.fillStyle = '#f1c27d';
  ctx.fillRect(ax - 2, ay - 18, 4, 4);
  if (cls === 'archer') {
    ctx.fillStyle = '#166534';
    ctx.fillRect(ax - 3, ay - 21, 6, 4);
    // Longbow on right
    ctx.fillStyle = '#92400e';
    ctx.fillRect(ax + 4, ay - 18, 1, 10);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(ax + 3, ay - 17, 1, 8);
  } else if (cls === 'swordsman') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(ax - 3, ay - 21, 6, 3);
    // Shield + sword
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(ax - 6, ay - 14, 3, 6);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(ax - 5, ay - 12, 1, 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(ax + 4, ay - 17, 1, 8);
  } else {
    // Heavy guard: full helm + crimson plume + tower shield
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(ax - 3, ay - 21, 6, 4);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(ax - 2, ay - 24, 4, 3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(ax - 6, ay - 15, 3, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(ax - 5, ay - 13, 1, 4);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(ax + 4, ay - 18, 2, 9);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeRaiderSprite(cls: RaiderClass, frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(28, 34);
  const ax = 14;
  const ay = 28;
  const leg = frame === 0 ? -1 : 1;

  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(ax - 5, ay - 2, 10, 3);

  ctx.fillStyle = '#1c1917';
  ctx.fillRect(ax - 3, ay - 5 + (leg > 0 ? -1 : 0), 2, 4);
  ctx.fillRect(ax + 1, ay - 5 + (leg < 0 ? -1 : 0), 2, 4);

  const coat =
    cls === 'raider_chief'
      ? '#7f1d1d'
      : cls === 'raider_sapper'
        ? '#92400e'
        : cls === 'raider_axe'
          ? '#991b1b'
          : '#57534e';
  ctx.fillStyle = '#09090b';
  ctx.fillRect(ax - 4, ay - 14, 8, 10);
  ctx.fillStyle = coat;
  ctx.fillRect(ax - 3, ay - 13, 6, 8);

  // Face + bandit hood/horns/sapper helmet
  ctx.fillStyle = '#d6a374';
  ctx.fillRect(ax - 2, ay - 18, 4, 4);
  ctx.fillStyle =
    cls === 'raider_chief' ? '#18181b' : cls === 'raider_sapper' ? '#52525b' : '#450a0a';
  ctx.fillRect(ax - 3, ay - 21, 6, 3);
  if (cls === 'raider_chief') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(ax - 4, ay - 23, 1, 3);
    ctx.fillRect(ax + 3, ay - 23, 1, 3);
  }
  if (cls === 'raider_sapper') {
    // Powder keg with glowing orange spark fuse
    ctx.fillStyle = '#451a03';
    ctx.fillRect(ax + 3, ay - 13, 5, 6);
    ctx.fillStyle = '#a16207';
    ctx.fillRect(ax + 3, ay - 11, 5, 1);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(ax + 5, ay - 16, 2, 2);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(ax + 5, ay - 17, 1, 1);
  } else {
    // Axe / blade
    ctx.fillStyle = '#78350f';
    ctx.fillRect(ax + 4, ay - 17, 1, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(ax + 4, ay - 18, 3, 3);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}
