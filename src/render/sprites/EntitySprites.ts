import { DepositType, ResourceType, SeasonType } from '../../core/types';
import { BakedSprite, makeHdCanvas, shadeHex } from './SpritePrimitives';
import { poly } from './ArchitecturalForms';

export function bakeTree(
  isPine: boolean,
  scaleTier: number,
  seasonOrWinter: SeasonType | boolean = 'spring',
): BakedSprite {
  const season: SeasonType =
    typeof seasonOrWinter === 'boolean' ? (seasonOrWinter ? 'winter' : 'summer') : seasonOrWinter;
  const winter = season === 'winter';
  const autumn = season === 'autumn';
  const spring = season === 'spring';
  const hd = makeHdCanvas(48, 56, 24, 43);
  const { ctx, ax, ay } = hd;

  // Tier 0: Felled tree stump
  if (scaleTier === 0) {
    ctx.fillStyle = 'rgba(18, 28, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(ax + 1, ay + 1.5, 6.5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cut brown stump with flared roots
    ctx.fillStyle = '#6c4223';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.8;
    poly(ctx, [
      [ax - 5.5, ay + 1.5],
      [ax - 4.2, ay - 4.5],
      [ax + 4.2, ay - 4.5],
      [ax + 5.5, ay + 1.5],
    ]);
    ctx.fill();
    ctx.stroke();
    // Concentric wood-ring cut top (or snow cap)
    ctx.fillStyle = winter ? '#e2e8f0' : '#e5c185';
    ctx.beginPath();
    ctx.ellipse(ax, ay - 4.5, 4.3, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!winter) {
      ctx.strokeStyle = '#a8753e';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(ax, ay - 4.5, 2.2, 1, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    return hd.finish();
  }

  // Tier 1: Regenerating young sapling
  if (scaleTier === 1) {
    ctx.fillStyle = 'rgba(18, 28, 12, 0.28)';
    ctx.beginPath();
    ctx.ellipse(ax + 1, ay + 1, 4.8, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5c3a1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay + 1);
    ctx.lineTo(ax, ay - 8);
    ctx.stroke();
    const sapBase = winter ? '#cbd5e1' : autumn ? '#d97706' : spring ? '#6ab83d' : '#53992e';
    const sapRim = winter ? '#475569' : autumn ? '#78350f' : '#1f4419';
    const sapHi = winter ? '#f8fafc' : autumn ? '#fcd34d' : spring ? '#a7e665' : '#89cc4d';
    ctx.fillStyle = sapBase;
    ctx.strokeStyle = sapRim;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(ax, ay - 10, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sapHi;
    ctx.beginPath();
    ctx.arc(ax - 1.4, ay - 11.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    return hd.finish();
  }

  const sc = scaleTier === 2 ? 0.76 : 1.0;

  // Soft cast oval ground shadow
  ctx.fillStyle = 'rgba(16, 26, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(ax + 3.5 * sc, ay + 1.5, 12.5 * sc, 5.2 * sc, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tapered textured bark trunk
  const tGrad = ctx.createLinearGradient(ax - 3 * sc, ay, ax + 3 * sc, ay);
  tGrad.addColorStop(0, '#855733');
  tGrad.addColorStop(1, '#4a2d16');
  ctx.fillStyle = tGrad;
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.85;
  poly(ctx, [
    [ax - 3.2 * sc, ay + 1],
    [ax - 2.1 * sc, ay - 13 * sc],
    [ax + 2.1 * sc, ay - 13 * sc],
    [ax + 3.2 * sc, ay + 1],
  ]);
  ctx.fill();
  ctx.stroke();

  if (isPine) {
    const tiers = [
      { y: -8, r: 13.5, h: 13 },
      { y: -16.5, r: 10.5, h: 12 },
      { y: -24, r: 7.4, h: 11 },
    ];
    const pLight = winter ? '#94a3b8' : autumn ? '#4c7435' : spring ? '#589c46' : '#48853c';
    const pMid = winter ? '#64748b' : autumn ? '#335324' : spring ? '#3c7630' : '#2f6027';
    const pDark = winter ? '#475569' : autumn ? '#1e3717' : spring ? '#254c1f' : '#1d3f18';
    for (const t of tiers) {
      const topY = ay + (t.y - t.h) * sc;
      const botY = ay + t.y * sc;
      const hw = t.r * sc;

      const pGrad = ctx.createLinearGradient(ax - hw, topY, ax + hw, botY);
      pGrad.addColorStop(0, pLight);
      pGrad.addColorStop(0.55, pMid);
      pGrad.addColorStop(1, pDark);
      poly(ctx, [
        [ax, topY],
        [ax + hw, botY],
        [ax + hw * 0.45, botY - 1.5 * sc],
        [ax, botY + 1.2 * sc],
        [ax - hw * 0.45, botY - 1.5 * sc],
        [ax - hw, botY],
      ]);
      ctx.fillStyle = pGrad;
      ctx.fill();
      ctx.strokeStyle = winter ? '#334155' : '#183014';
      ctx.lineWidth = 0.85;
      ctx.stroke();

      if (winter) {
        // Thick snow cap clinging to top half of each pine tier
        poly(ctx, [
          [ax, topY],
          [ax + hw * 0.68, topY + (botY - topY) * 0.62],
          [ax, topY + (botY - topY) * 0.48],
          [ax - hw * 0.68, topY + (botY - topY) * 0.62],
        ]);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
      }
    }
  } else {
    // Painterly multi-clustered oak canopy with full 4-season foliage!
    const clusters: [number, number, number, string, string][] = winter
      ? [
          [-6.5, -16, 8.2, '#cbd5e1', '#64748b'],
          [6.8, -15.5, 7.8, '#cbd5e1', '#475569'],
          [0, -14.5, 8.6, '#e2e8f0', '#64748b'],
          [-4.2, -22, 8.0, '#f8fafc', '#cbd5e1'],
          [4.2, -21, 7.4, '#f1f5f9', '#94a3b8'],
          [0, -25.5, 7.8, '#ffffff', '#dbeafe'],
        ]
      : autumn
        ? [
            [-6.5, -16, 8.2, '#d97706', '#92400e'],
            [6.8, -15.5, 7.8, '#c2410c', '#7c2d12'],
            [0, -14.5, 8.6, '#ea580c', '#9a3412'],
            [-4.2, -22, 8.0, '#f59e0b', '#b45309'],
            [4.2, -21, 7.4, '#dc2626', '#991b1b'],
            [0, -25.5, 7.8, '#fbbf24', '#d97706'],
          ]
        : spring
          ? [
              [-6.5, -16, 8.2, '#498c37', '#2b5922'],
              [6.8, -15.5, 7.8, '#3f7d30', '#234a1c'],
              [0, -14.5, 8.6, '#53993d', '#316325'],
              [-4.2, -22, 8.0, '#78be52', '#478436'],
              [4.2, -21, 7.4, '#66ac44', '#3b732d'],
              [0, -25.5, 7.8, '#8cd162', '#57983e'],
            ]
          : [
              [-6.5, -16, 8.2, '#34692b', '#1e4219'],
              [6.8, -15.5, 7.8, '#2d5c25', '#193814'],
              [0, -14.5, 8.6, '#3e7731', '#234a1c'],
              [-4.2, -22, 8.0, '#5a9e3f', '#35692a'],
              [4.2, -21, 7.4, '#4c8b36', '#2b5822'],
              [0, -25.5, 7.8, '#6eb34a', '#417c30'],
            ];
    const oakStroke = winter ? '#475569' : autumn ? '#5c1f0c' : '#1a3316';
    for (const [cx, cy, r, cLight, cDark] of clusters) {
      const bx = ax + cx * sc;
      const by = ay + cy * sc;
      const rr = r * sc;
      const g = ctx.createRadialGradient(bx - rr * 0.35, by - rr * 0.35, rr * 0.15, bx, by, rr);
      g.addColorStop(0, cLight);
      g.addColorStop(1, cDark);
      ctx.fillStyle = g;
      ctx.strokeStyle = oakStroke;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(bx, by, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (spring) {
      // Delicate spring blossoms dotted across the sunlit upper oak crown
      const blossoms: [number, number, number, string][] = [
        [-6.2, -21.5, 1.5, '#fbcfe8'],
        [-1.8, -26.8, 1.6, '#fdf2f8'],
        [3.4, -24.0, 1.4, '#f9a8d4'],
        [6.5, -18.2, 1.3, '#fbcfe8'],
        [-3.0, -17.4, 1.3, '#fdf2f8'],
        [1.2, -21.2, 1.2, '#f9a8d4'],
      ];
      for (const [bx, by, br, col] of blossoms) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(ax + bx * sc, ay + by * sc, br * sc, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return hd.finish();
}

export function bakeTownie(tunicColor: string, stepFrame: number): BakedSprite {
  const hd = makeHdCanvas(22, 30, 11, 25);
  const { ctx, ax, ay } = hd;
  const bob = stepFrame === 1 ? -1 : 0;

  // Soft ground shadow
  ctx.fillStyle = 'rgba(18, 12, 6, 0.32)';
  ctx.beginPath();
  ctx.ellipse(ax, ay, 4.8, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boots with stride
  ctx.fillStyle = '#3b2414';
  if (stepFrame === 0) {
    ctx.fillRect(ax - 2.8, ay - 4, 2.2, 4);
    ctx.fillRect(ax + 0.6, ay - 4, 2.2, 4);
  } else {
    ctx.fillRect(ax - 3.4, ay - 3.8, 2.2, 3.8);
    ctx.fillRect(ax + 1.4, ay - 4.8, 2.2, 3.8);
  }

  // Rounded shaded tunic + leather belt & brass buckle
  const grad = ctx.createLinearGradient(ax - 3.8, ay - 12, ax + 3.8, ay - 3);
  grad.addColorStop(0, shadeHex(tunicColor, 1.15));
  grad.addColorStop(1, shadeHex(tunicColor, 0.78));
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(ax - 3.8, ay - 12 + bob, 7.6, 8.8, 2.2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4a2e16';
  ctx.fillRect(ax - 3.4, ay - 6.8 + bob, 6.8, 1.4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(ax - 0.8, ay - 6.8 + bob, 1.6, 1.4);

  // Warm head + medieval hair/cap
  ctx.fillStyle = '#f2cfa9';
  ctx.strokeStyle = '#23150b';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(ax, ay - 15 + bob, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5c3b20';
  ctx.beginPath();
  ctx.arc(ax, ay - 15.8 + bob, 3.2, Math.PI, 0);
  ctx.fill();

  return hd.finish();
}

export function bakeDepositVein(variant: number, deposit: DepositType = 'stone'): BakedSprite {
  const hd = makeHdCanvas(60, 48, 30, 30);
  const { ctx, ax, ay } = hd;

  if (deposit === 'clay') {
    // Terraced rich reddish terracotta riverbank clay deposit
    ctx.fillStyle = 'rgba(28, 16, 8, 0.25)';
    ctx.beginPath();
    ctx.ellipse(ax + 2, ay + 2, 18, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(ax - 5, ay - 3, 2, ax, ay, 18);
    g.addColorStop(0, '#e07a47');
    g.addColorStop(0.55, '#b8502a');
    g.addColorStop(1, '#7c2d12');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(ax, ay, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Wet clay lumps & highlight sheen
    ctx.fillStyle = '#f59e6c';
    ctx.beginPath();
    ctx.ellipse(ax - 5, ay - 2, 5.5, 2.2, -0.15, 0, Math.PI * 2);
    ctx.ellipse(ax + 5, ay - 1, 4.2, 1.8, 0.15, 0, Math.PI * 2);
    ctx.fill();
    return hd.finish();
  }

  // Soft cast shadow beneath mineral rocks
  ctx.fillStyle = 'rgba(18, 22, 26, 0.34)';
  ctx.beginPath();
  ctx.ellipse(ax + 2.5, ay + 2.5, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const rockLight = deposit === 'iron' ? '#7a7571' : deposit === 'gold' ? '#9c927d' : '#b8c0c9';
  const rockDark = deposit === 'iron' ? '#434144' : deposit === 'gold' ? '#5c5344' : '#586472';

  const drawRock = (cx: number, cy: number, rx: number, ry: number): void => {
    // Left sunlit facet
    poly(ctx, [
      [cx - rx, cy + 2],
      [cx - rx * 0.45, cy - ry],
      [cx + rx * 0.15, cy - ry * 0.78],
      [cx - rx * 0.05, cy + 3.5],
    ]);
    ctx.fillStyle = rockLight;
    ctx.fill();
    // Right shaded facet
    poly(ctx, [
      [cx + rx * 0.15, cy - ry * 0.78],
      [cx + rx, cy + 1],
      [cx + rx * 0.3, cy + 4.5],
      [cx - rx * 0.05, cy + 3.5],
    ]);
    ctx.fillStyle = rockDark;
    ctx.fill();
    // Crisp rock outline
    ctx.strokeStyle = '#1e242b';
    ctx.lineWidth = 0.9;
    poly(ctx, [
      [cx - rx, cy + 2],
      [cx - rx * 0.45, cy - ry],
      [cx + rx * 0.15, cy - ry * 0.78],
      [cx + rx, cy + 1],
      [cx + rx * 0.3, cy + 4.5],
      [cx - rx * 0.05, cy + 3.5],
    ]);
    ctx.stroke();
  };

  if (variant % 2 === 0) {
    drawRock(ax - 3, ay, 12, 13);
    drawRock(ax + 7, ay + 2, 8.5, 8.5);
  } else {
    drawRock(ax + 1, ay, 13.5, 14);
    drawRock(ax - 9, ay + 2.5, 7, 7);
  }

  // Distinct ore crystalline veins for iron & gold
  if (deposit === 'iron' || deposit === 'gold') {
    const veinCol = deposit === 'gold' ? '#f59e0b' : '#d97706';
    const shineCol = deposit === 'gold' ? '#fef08a' : '#fdba74';
    const flecks: [number, number, number][] = [
      [ax - 5, ay - 5, 2.4],
      [ax + 3, ay - 3, 2.2],
      [ax + 8, ay, 1.9],
      [ax - 1, ay + 1, 2.1],
    ];
    for (const [fx, fy, r] of flecks) {
      ctx.fillStyle = veinCol;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shineCol;
      ctx.fillRect(fx - 0.8, fy - 0.9, 1.5, 1.5);
    }
  }

  return hd.finish();
}

export function bakeWildlife(species: 'deer' | 'boar', frame: number): BakedSprite {
  const hd = makeHdCanvas(24, 24, 12, 18);
  const { ctx, ax, ay } = hd;
  const bob = frame === 1 ? -0.9 : 0;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(ax, ay, 5.5, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (species === 'deer') {
    // Graceful legs
    ctx.strokeStyle = '#5c381c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ax - 3.5, ay - 4);
    ctx.lineTo(ax - 3.5, ay + 0.5);
    ctx.moveTo(ax + 2.5, ay - 4);
    ctx.lineTo(ax + 2.5 + (frame % 2), ay + 0.5);
    ctx.stroke();
    // Warm russet deer body + white tail tuft
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#23150b';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(ax, ay - 5.5 + bob, 4.8, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(ax - 4.8, ay - 6 + bob, 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Neck, head & branching antlers
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(ax + 4.5, ay - 9.5 + bob, 2.2, 1.6, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#e5c185';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(ax + 4, ay - 11 + bob);
    ctx.lineTo(ax + 2.5, ay - 14.5 + bob);
    ctx.moveTo(ax + 5, ay - 11 + bob);
    ctx.lineTo(ax + 7, ay - 14.2 + bob);
    ctx.stroke();
  } else {
    // Stocky bristled woodland boar with ivory tusks!
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ax - 3.2, ay - 3);
    ctx.lineTo(ax - 3.2, ay + 0.5);
    ctx.moveTo(ax + 2.8, ay - 3);
    ctx.lineTo(ax + 2.8 + (frame % 2), ay + 0.5);
    ctx.stroke();
    ctx.fillStyle = '#5c4638';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(ax, ay - 4.8 + bob, 5.6, 3.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Ivory tusk
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ax + 5, ay - 4 + bob);
    ctx.lineTo(ax + 7.5, ay - 5.8 + bob);
    ctx.stroke();
  }

  return hd.finish();
}

export function bakeCarryBundle(res: ResourceType): BakedSprite {
  const hd = makeHdCanvas(16, 12, 8, 9);
  const { ctx } = hd;

  let main = '#c87d32';
  let top = '#f5c069';
  if (res === 'water') {
    main = '#0284c7';
    top = '#7dd3fc';
  } else if (res === 'log') {
    main = '#784824';
    top = '#c4935a';
  } else if (res === 'plank') {
    main = '#c99b59';
    top = '#e5c185';
  } else if (res === 'stone') {
    main = '#94a3b8';
    top = '#cbd5e1';
  } else if (res === 'charcoal') {
    main = '#1e293b';
    top = '#475569';
  } else if (res === 'iron_ore') {
    main = '#475569';
    top = '#f97316';
  } else if (res === 'tools' || res === 'iron_ingot' || res === 'iron_goods' || res === 'sword' || res === 'armor') {
    main = '#475569';
    top = '#cbd5e1';
  } else if (res === 'wheat' || res === 'gold_ore' || res === 'gold_bar' || res === 'jewelry' || res === 'cheese') {
    main = '#ca8a04';
    top = '#fef08a';
  } else if (res === 'flour' || res === 'wool' || res === 'milk' || res === 'candles' || res === 'soap') {
    main = '#cbd5e1';
    top = '#f8fafc';
  } else if (res === 'fish') {
    main = '#3b82f6';
    top = '#dbeafe';
  } else if (res === 'raw_meat' || res === 'sausage' || res === 'clothes') {
    main = '#b91c1c';
    top = '#fca5a5';
  } else if (res === 'cured_meat' || res === 'smoked_fish' || res === 'ale' || res === 'furniture') {
    main = '#92400e';
    top = '#f59e0b';
  } else if (res === 'fabric') {
    main = '#0d9488';
    top = '#5eead4';
  } else if (res === 'hide' || res === 'leather' || res === 'boots') {
    main = '#78350f';
    top = '#c28e5c';
  } else if (res === 'clay' || res === 'pottery') {
    main = '#c2410c';
    top = '#fb923c';
  } else if (res === 'herbs') {
    main = '#15803d';
    top = '#86efac';
  } else if (res === 'grapes' || res === 'wine' || res === 'grape_juice') {
    main = '#6b21a8';
    top = '#c084fc';
  } else if (res === 'pig') {
    main = '#ec4899';
    top = '#fbcfe8';
  } else if (res === 'arrows') {
    main = '#78350f';
    top = '#e2e8f0';
  }

  ctx.fillStyle = main;
  ctx.strokeStyle = '#24140a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.roundRect(3, 3, 10, 6, 1.8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = top;
  ctx.fillRect(4.2, 3.8, 7.6, 2.2);

  return hd.finish();
}

export function bakeFireFlame(frame: number): BakedSprite {
  const hd = makeHdCanvas(32, 36, 16, 30);
  const { ctx, ax, ay } = hd;
  const shift = frame % 2 === 0 ? -1.4 : 1.4;

  // Radial warm fire glow
  const glow = ctx.createRadialGradient(ax, ay - 10, 2, ax, ay - 10, 16);
  glow.addColorStop(0, 'rgba(249, 115, 22, 0.55)');
  glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ax, ay - 10, 16, 0, Math.PI * 2);
  ctx.fill();

  // Outer crimson-orange tongues
  ctx.fillStyle = '#dc2626';
  poly(ctx, [
    [ax - 8, ay],
    [ax - 6, ay - 14],
    [ax - 1 + shift, ay - 26],
    [ax + 4, ay - 16],
    [ax + 7 - shift * 0.5, ay - 20],
    [ax + 8, ay],
  ]);
  ctx.fill();

  // Mid orange-gold flame
  ctx.fillStyle = '#f97316';
  poly(ctx, [
    [ax - 5.5, ay],
    [ax - 3.5, ay - 11],
    [ax + shift * 0.6, ay - 20],
    [ax + 4.5, ay - 10],
    [ax + 5.5, ay],
  ]);
  ctx.fill();

  // Bright yellow-white core
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(ax, ay - 5.5, 3.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.ellipse(ax, ay - 3.8, 1.8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  return hd.finish();
}
