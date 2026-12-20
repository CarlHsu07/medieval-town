import { DepositType, ResourceType } from '../../core/types';
import {
  BakedSprite,
  hash2d,
  makeCanvas,
  fillPixelPoly,
} from './SpritePrimitives';

export function bakeTree(isPine: boolean, scaleTier: number, winter = false): BakedSprite {
  const { canvas, ctx } = makeCanvas(44, 52);
  const ax = 22;
  const ay = 40;

  // Tier 0: Felled tree stump (treeHealth <= 15)
  if (scaleTier === 0) {
    // Contact shadow & sawdust chips
    ctx.fillStyle = 'rgba(18,32,14,0.38)';
    ctx.fillRect(ax - 5, ay + 1, 11, 3);
    ctx.fillStyle = '#d4a76a';
    ctx.fillRect(ax - 7, ay + 1, 2, 1);
    ctx.fillRect(ax + 6, ay, 2, 1);
    ctx.fillRect(ax + 4, ay + 3, 2, 1);
    // Cut brown stump with root flares
    ctx.fillStyle = '#2b180b';
    ctx.fillRect(ax - 5, ay - 4, 10, 6);
    ctx.fillRect(ax - 6, ay, 2, 2);
    ctx.fillRect(ax + 4, ay, 2, 2);
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(ax - 4, ay - 3, 4, 4);
    ctx.fillStyle = '#4e2e18';
    ctx.fillRect(ax, ay - 3, 4, 4);
    // Pale cut wood-ring top (or snow-dusted in winter)
    ctx.fillStyle = winter ? '#e2e8f0' : '#e5c185';
    ctx.fillRect(ax - 4, ay - 5, 8, 2);
    ctx.fillStyle = winter ? '#94a3b8' : '#b8884f';
    ctx.fillRect(ax - 1, ay - 5, 2, 1);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  // Tier 1: Small regenerating sapling (treeHealth 16..49)
  if (scaleTier === 1) {
    ctx.fillStyle = 'rgba(18,32,14,0.32)';
    ctx.fillRect(ax - 4, ay, 8, 2);
    ctx.fillStyle = '#5c3a1e';
    ctx.fillRect(ax - 1, ay - 7, 2, 8);
    // Fresh bright-green sprout leaves (or frosted in winter)
    ctx.fillStyle = winter ? '#475569' : '#1f4d1c';
    ctx.fillRect(ax - 4, ay - 13, 8, 7);
    ctx.fillStyle = winter ? '#cbd5e1' : '#65a30d';
    ctx.fillRect(ax - 3, ay - 12, 6, 5);
    ctx.fillStyle = winter ? '#f8fafc' : '#a3e635';
    ctx.fillRect(ax - 2, ay - 12, 3, 2);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  const scale = scaleTier === 2 ? 0.74 : 1.0;

  // Dithered ground shadow
  for (let y = -4; y <= 4; y++) {
    for (let x = -11; x <= 11; x++) {
      if ((x * x) / (11 * 11 * scale * scale) + (y * y) / (4.5 * 4.5 * scale * scale) <= 1) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = 'rgba(18,32,14,0.4)';
          ctx.fillRect(ax + x + 2, ay + y + 1, 1, 1);
        }
      }
    }
  }

  // Pixel bark trunk
  const tw = Math.max(2, Math.round(4 * scale));
  const th = Math.round(12 * scale);
  for (let py = 0; py < th; py++) {
    for (let px = -Math.floor(tw / 2); px < Math.ceil(tw / 2); px++) {
      ctx.fillStyle = px < 0 ? '#734b2b' : '#52341c';
      ctx.fillRect(ax + px, ay - py, 1, 1);
    }
  }

  if (isPine) {
    const tiers = [
      { y: -9, r: 12, h: 12 },
      { y: -17, r: 9.5, h: 11 },
      { y: -24, r: 6.5, h: 10 },
    ];
    for (const t of tiers) {
      const topY = Math.round(ay + (t.y - t.h) * scale);
      const botY = Math.round(ay + t.y * scale);
      const halfW = Math.round(t.r * scale);
      const midY = Math.round((topY + botY) * 0.55);
      fillPixelPoly(
        ctx,
        [
          [ax, topY],
          [ax + halfW, botY],
          [ax - halfW, botY],
        ],
        (x, y) => {
          const n = hash2d(x, y);
          const lit = x < ax + 1;
          if (winter && (y < midY || (y < midY + 2 && n > 0.45))) {
            return lit ? '#f8fafc' : '#cbd5e1';
          }
          if (lit) return n > 0.55 ? '#4c8c42' : '#3d7535';
          return n > 0.6 ? '#33662c' : '#264d21';
        },
        winter ? '#334155' : '#1b3617'
      );
    }
  } else {
    // Oak canopy with 4-tone dithered clusters (snow-dusted top in winter)
    const blobs = [
      { cx: -5, cy: -17, r: 8 },
      { cx: 6, cy: -16, r: 7.5 },
      { cx: 0, cy: -22, r: 9 },
    ];
    for (const b of blobs) {
      const bcx = Math.round(ax + b.cx * scale);
      const bcy = Math.round(ay + b.cy * scale);
      const r = Math.round(b.r * scale);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r * r) continue;
          const x = bcx + dx;
          const y = bcy + dy;
          if (d2 >= (r - 1.1) * (r - 1.1)) {
            ctx.fillStyle = winter ? '#475569' : '#1d3819';
          } else {
            const n = hash2d(x, y);
            const sun = dx + dy < -1;
            if (winter) {
              if (dy < -1 || (dy < 2 && n > 0.4)) {
                ctx.fillStyle = sun ? '#f8fafc' : '#dbeafe';
              } else {
                ctx.fillStyle = n > 0.5 ? '#64748b' : '#475569';
              }
            } else {
              if (sun) ctx.fillStyle = n > 0.5 ? '#61a34b' : '#4f8c3d';
              else ctx.fillStyle = n > 0.55 ? '#3e7532' : '#2e5925';
            }
          }
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeTownie(tunicColor: string, stepFrame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(18, 26);
  const ax = 9;
  const ay = 22;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(ax - 4, ay, 8, 2);
  ctx.fillRect(ax - 3, ay - 1, 6, 1);

  const bob = stepFrame === 1 ? -1 : 0;

  // Legs / boots
  ctx.fillStyle = '#3b2414';
  if (stepFrame === 0) {
    ctx.fillRect(ax - 2, ay - 3, 2, 3);
    ctx.fillRect(ax + 1, ay - 3, 2, 3);
  } else {
    ctx.fillRect(ax - 3, ay - 3, 2, 3);
    ctx.fillRect(ax + 2, ay - 4, 2, 3);
  }

  // Tunic body with 1px dark outline & belt
  ctx.fillStyle = '#24140a';
  ctx.fillRect(ax - 4, ay - 11 + bob, 8, 9);
  ctx.fillStyle = tunicColor;
  ctx.fillRect(ax - 3, ay - 10 + bob, 6, 7);
  // Leather belt
  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(ax - 3, ay - 6 + bob, 6, 1);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(ax, ay - 6 + bob, 1, 1);

  // Head + hair/cap
  ctx.fillStyle = '#24140a';
  ctx.fillRect(ax - 3, ay - 16 + bob, 6, 6);
  ctx.fillStyle = '#f2cfa9';
  ctx.fillRect(ax - 2, ay - 14 + bob, 4, 3);
  ctx.fillStyle = '#5c3b20';
  ctx.fillRect(ax - 2, ay - 15 + bob, 4, 2);

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeDepositVein(variant: number, deposit: DepositType = 'stone'): BakedSprite {
  const { canvas, ctx } = makeCanvas(56, 44);
  const ax = 28;
  const ay = 28;

  if (deposit === 'clay') {
    // Terraced muddy terracotta riverbank clay mound & excavation pit
    for (let y = -7; y <= 6; y++) {
      for (let x = -16; x <= 16; x++) {
        const d = (x * x) / 256 + (y * y) / 36;
        if (d <= 1) {
          const n = hash2d(x + variant * 7, y);
          if (d > 0.85) ctx.fillStyle = '#451a03';
          else if (y < -1 && x < 2) ctx.fillStyle = n > 0.5 ? '#d97706' : '#c2410c';
          else ctx.fillStyle = n > 0.5 ? '#9a3412' : '#7c2d12';
          ctx.fillRect(ax + x, ay + y, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(ax - 7, ay - 3, 5, 2);
    ctx.fillRect(ax + 1, ay - 2, 4, 2);
    return { canvas, anchorX: ax, anchorY: ay };
  }

  // Dithered shadow
  for (let y = -5; y <= 5; y++) {
    for (let x = -16; x <= 16; x++) {
      if ((x * x) / 256 + (y * y) / 25 <= 1 && (x + y) % 2 === 0) {
        ctx.fillStyle = 'rgba(20,24,28,0.42)';
        ctx.fillRect(ax + x + 2, ay + y + 2, 1, 1);
      }
    }
  }

  const rocks =
    variant % 2 === 0
      ? [
          [
            [ax - 13, ay + 2],
            [ax - 6, ay - 12],
            [ax + 5, ay - 10],
            [ax + 12, ay + 1],
            [ax + 2, ay + 5],
          ],
          [
            [ax - 4, ay + 3],
            [ax + 3, ay - 6],
            [ax + 14, ay - 2],
            [ax + 11, ay + 5],
          ],
        ]
      : [
          [
            [ax - 12, ay + 1],
            [ax - 2, ay - 14],
            [ax + 10, ay - 7],
            [ax + 13, ay + 3],
            [ax - 1, ay + 5],
          ],
        ];

  for (const poly of rocks) {
    fillPixelPoly(
      ctx,
      poly as [number, number][],
      (x, y) => {
        const n = hash2d(x, y);
        if (deposit === 'iron' && n > 0.8) {
          return x < ax ? '#ea580c' : '#9a3412';
        }
        if (deposit === 'gold' && n > 0.82) {
          return x < ax ? '#fef08a' : '#eab308';
        }
        if (deposit === 'iron') {
          return x < ax ? (n > 0.6 ? '#78716c' : '#57534e') : '#3f3f46';
        }
        if (deposit === 'gold') {
          return x < ax ? (n > 0.65 ? '#94a3b8' : '#64748b') : '#334155';
        }
        if (x < ax) return n > 0.72 ? '#cbd5e1' : n > 0.3 ? '#94a3b8' : '#7c8a99';
        return n > 0.65 ? '#64748b' : '#475569';
      },
      '#1e293b'
    );
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeWildlife(species: 'deer' | 'boar', frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(18, 18);
  const ax = 9;
  const ay = 14;
  const bob = frame === 1 ? -1 : 0;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(ax - 4, ay, 8, 2);

  if (species === 'deer') {
    // Slender legs
    ctx.fillStyle = '#5c381c';
    ctx.fillRect(ax - 3, ay - 3, 1, 3);
    ctx.fillRect(ax + 2, ay - 3 - (frame % 2), 1, 3);
    // Russet body + white tail
    ctx.fillStyle = '#24140a';
    ctx.fillRect(ax - 4, ay - 7 + bob, 8, 5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(ax - 3, ay - 6 + bob, 6, 3);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(ax - 4, ay - 6 + bob, 1, 2);
    // Neck, head & tiny antlers
    ctx.fillStyle = '#92400e';
    ctx.fillRect(ax + 2, ay - 10 + bob, 3, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(ax + 3, ay - 10 + bob, 2, 2);
    ctx.fillStyle = '#e5c185';
    ctx.fillRect(ax + 2, ay - 12 + bob, 1, 2);
    ctx.fillRect(ax + 4, ay - 12 + bob, 1, 2);
  } else {
    // Wild boar: stocky dark brown body + snout + ivory tusks
    ctx.fillStyle = '#27272a';
    ctx.fillRect(ax - 3, ay - 2, 2, 2);
    ctx.fillRect(ax + 2, ay - 2 - (frame % 2), 2, 2);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(ax - 5, ay - 6 + bob, 10, 5);
    ctx.fillStyle = '#574336';
    ctx.fillRect(ax - 4, ay - 5 + bob, 8, 3);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(ax + 4, ay - 4 + bob, 2, 1);
  }
  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeCarryBundle(res: ResourceType): BakedSprite {
  const { canvas, ctx } = makeCanvas(14, 10);
  const ax = 7;
  const ay = 8;

  ctx.fillStyle = '#24140a';
  ctx.fillRect(2, 2, 10, 6);

  if (res === 'water') {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'log') {
    ctx.fillStyle = '#784824';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#c4935a';
    ctx.fillRect(3, 4, 2, 2);
  } else if (res === 'plank') {
    ctx.fillStyle = '#e5c185';
    ctx.fillRect(3, 3, 8, 2);
    ctx.fillStyle = '#c99b59';
    ctx.fillRect(3, 5, 8, 2);
  } else if (res === 'stone') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 3, 4, 2);
  } else if (res === 'charcoal') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 3, 3, 2);
  } else if (res === 'iron_ore') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 3, 4, 2);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(7, 5, 2, 1);
  } else if (res === 'tools') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 3, 8, 2);
    ctx.fillStyle = '#855a32';
    ctx.fillRect(6, 5, 2, 2);
  } else if (res === 'wheat') {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(4, 3, 3, 2);
    ctx.fillStyle = '#854d0e';
    ctx.fillRect(6, 3, 2, 4);
  } else if (res === 'flour') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(3, 6, 8, 1);
  } else if (res === 'fish') {
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(3, 3, 7, 4);
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(4, 4, 4, 2);
  } else if (res === 'raw_meat') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(4, 4, 4, 2);
  } else if (res === 'cured_meat') {
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(4, 4, 5, 2);
  } else if (res === 'smoked_fish') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(3, 4, 7, 3);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(10, 3, 2, 5);
  } else if (res === 'ale') {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(3, 3, 8, 1);
  } else if (res === 'wool') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5, 5, 4, 2);
  } else if (res === 'fabric') {
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#5eead4';
    ctx.fillRect(3, 3, 8, 2);
  } else if (res === 'clothes') {
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(6, 3, 2, 4);
  } else if (res === 'hide') {
    ctx.fillStyle = '#c28e5c';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#a16c3e';
    ctx.fillRect(5, 4, 4, 2);
  } else if (res === 'leather' || res === 'boots') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'clay' || res === 'pottery') {
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'iron_ingot' || res === 'iron_goods' || res === 'sword' || res === 'armor') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'gold_ore' || res === 'gold_bar' || res === 'jewelry') {
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'herbs') {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#86efac';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'pig') {
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillRect(4, 3, 5, 2);
  } else if (res === 'sausage') {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(4, 4, 5, 1);
  } else if (res === 'furniture') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(4, 3, 6, 2);
  } else if (res === 'arrows') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(8, 3, 3, 2);
  } else {
    ctx.fillStyle = '#c87d32';
    ctx.fillRect(3, 3, 8, 4);
    ctx.fillStyle = '#f5c069';
    ctx.fillRect(4, 3, 6, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

export function bakeFireFlame(frame: number): BakedSprite {
  const { canvas, ctx } = makeCanvas(28, 32);
  const ax = 14;
  const ay = 28;
  const shift = frame % 2 === 0 ? -1 : 1;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(ax - 7, ay - 12, 14, 11);
  ctx.fillRect(ax - 5 + shift, ay - 19, 10, 8);
  ctx.fillRect(ax - 2 - shift, ay - 24, 5, 6);

  ctx.fillStyle = '#f97316';
  ctx.fillRect(ax - 5, ay - 10, 10, 9);
  ctx.fillRect(ax - 3 + shift, ay - 16, 6, 7);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(ax - 3, ay - 7, 6, 6);
  ctx.fillRect(ax - 1, ay - 12, 3, 5);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(ax - 1, ay - 5, 2, 3);

  return { canvas, anchorX: ax, anchorY: ay };
}
