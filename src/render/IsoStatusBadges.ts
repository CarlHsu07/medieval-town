import { BuildingInstance, isWallBuildingType, TownieInstance } from '../core/types';
import { BUILDINGS } from '../simulation/ResourceDef';
import { hasAllSiteMaterials } from '../simulation/BuildingSystem';

function drawPillBg(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  border: string,
  bg = 'rgba(26, 16, 10, 0.88)'
): void {
  const x = Math.round(cx - w * 0.5);
  const y = Math.round(cy - h * 0.5);
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h * 0.5);
  ctx.fill();
  ctx.stroke();
}

export function drawConstructionOverlay(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number,
  fullLod: boolean
): void {
  const barW = 42;
  const bx = Math.round(ax - barW * 0.5);
  const by = Math.round(ay - 28);
  const ready = hasAllSiteMaterials(b);
  ctx.fillStyle = '#1f140c';
  ctx.fillRect(bx, by, barW, 6);
  ctx.fillStyle = ready ? '#38bdf8' : '#fbbf24';
  ctx.fillRect(bx + 1, by + 1, Math.round((barW - 2) * b.constructionProgress), 4);

  if (!fullLod) return;

  const py = by - 9;
  if (ready) {
    drawPillBg(ctx, ax, py, 38, 13, '#38bdf8');
    // Tiny hammer vector icon
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(ax - 14, py - 2.5, 4, 2.2);
    ctx.fillRect(ax - 12.6, py - 0.5, 1.4, 4);
    ctx.font = 'bold 8.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.floor(b.constructionProgress * 100)}%`, ax - 7.5, py + 0.5);
  } else {
    drawPillBg(ctx, ax, py, 36, 13, '#fbbf24');
    // Tiny cargo crate vector icon
    ctx.fillStyle = '#d97706';
    ctx.fillRect(ax - 13.5, py - 3, 6, 6);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(ax - 13.5, py - 3, 6, 6);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 8.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('待料', ax - 5, py + 0.5);
  }
}

export function drawFireStatusBar(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number,
  fullLod: boolean
): void {
  const barW = 38;
  const bx = Math.round(ax - barW * 0.5);
  const by = Math.round(ay - 38);
  ctx.fillStyle = '#1f140c';
  ctx.fillRect(bx, by, barW, 6);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(
    bx + 1,
    by + 1,
    Math.round(((barW - 2) * Math.min(100, b.fireProgress ?? 0)) / 100),
    4
  );
  if (!fullLod) return;

  const py = by - 9;
  drawPillBg(ctx, ax, py, 38, 13, '#ef4444', 'rgba(69, 10, 10, 0.92)');
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(ax - 11, py + 3);
  ctx.lineTo(ax - 13.5, py);
  ctx.lineTo(ax - 11, py - 4);
  ctx.lineTo(ax - 8.5, py);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fecaca';
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('失火', ax - 5.5, py + 0.5);
}

export function drawBuildingOperationalBadges(
  ctx: CanvasRenderingContext2D,
  b: BuildingInstance,
  ax: number,
  ay: number,
  lod: 'full' | 'medium' | 'overview'
): void {
  const fullLod = lod === 'full';
  const cond = b.condition ?? 100;

  if (b.isDamaged) {
    if (lod !== 'overview') {
      const py = ay - 32;
      const pct = Math.floor(b.repairProgress ?? 0);
      drawPillBg(ctx, ax, py, pct > 0 ? 40 : 48, 13, '#fb923c', 'rgba(124, 45, 18, 0.92)');
      if (fullLod) {
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.moveTo(ax - 16, py - 3.5);
        ctx.lineTo(ax - 12.5, py + 3);
        ctx.lineTo(ax - 19.5, py + 3);
        ctx.closePath();
        ctx.fill();
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(pct > 0 ? `${pct}%` : '受損待修', ax - 10, py + 0.5);
      }
    }
    return;
  }

  if (b.isUpgrading) {
    const barW = 44;
    const bx = Math.round(ax - barW * 0.5);
    const by = Math.round(ay - 38);
    const ready = hasAllSiteMaterials(b);
    ctx.fillStyle = '#1f140c';
    ctx.fillRect(bx, by, barW, 6);
    ctx.fillStyle = ready ? '#a855f7' : '#fbbf24';
    ctx.fillRect(bx + 1, by + 1, Math.round((barW - 2) * (b.upgradeProgress ?? 0)), 4);
    if (fullLod) {
      const py = by - 9;
      drawPillBg(ctx, ax, py, 40, 13, ready ? '#c084fc' : '#fbbf24');
      ctx.strokeStyle = ready ? '#e9d5ff' : '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax - 14, py + 1.5);
      ctx.lineTo(ax - 11, py - 2);
      ctx.lineTo(ax - 8, py + 1.5);
      ctx.stroke();
      ctx.fillStyle = ready ? '#e9d5ff' : '#fef08a';
      ctx.font = 'bold 8.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        ready ? `${Math.floor((b.upgradeProgress ?? 0) * 100)}%` : '待料',
        ax - 5.5,
        py + 0.5
      );
    }
    return;
  }

  if (!fullLod) return;

  if ((b.level ?? 1) > 1) {
    const lvl = b.level ?? 2;
    const stars = lvl >= 3 ? '★★' : '★';
    const bx = Math.round(ax + 24);
    const by = Math.round(ay - 30);
    drawPillBg(
      ctx,
      bx,
      by,
      lvl >= 3 ? 34 : 28,
      12,
      lvl >= 3 ? '#facc15' : '#ca8a04',
      lvl >= 3 ? 'rgba(92, 45, 12, 0.92)' : 'rgba(36, 22, 10, 0.88)'
    );
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${stars}Lv${lvl}`, bx, by + 0.5);
  }

  if (cond < 45) {
    const cx = Math.round(ax - 15);
    const cy = Math.round(ay - 32);
    const critical = cond < 20;
    drawPillBg(
      ctx,
      cx,
      cy,
      28,
      12,
      critical ? '#ef4444' : '#f59e0b',
      critical ? 'rgba(153, 27, 27, 0.92)' : 'rgba(146, 64, 14, 0.92)'
    );
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(critical ? '危舊' : '老化', cx, cy + 0.5);
  }

  if ((b.targetWorkers ?? 1) === 0 && BUILDINGS[b.type].workersNeeded > 0) {
    const py = Math.round(ay - 32);
    drawPillBg(ctx, ax, py, 16, 13, '#f87171', 'rgba(120, 30, 30, 0.9)');
    ctx.fillStyle = '#fecaca';
    ctx.fillRect(ax - 3.2, py - 3.2, 2.2, 6.4);
    ctx.fillRect(ax + 1, py - 3.2, 2.2, 6.4);
  }

  if (isWallBuildingType(b.type) && b.wallMaxHp && (b.wallHp ?? b.wallMaxHp) < b.wallMaxHp) {
    const barW = 24;
    const bx = Math.round(ax - barW * 0.5);
    const by = Math.round(ay - 24);
    ctx.fillStyle = '#1f140c';
    ctx.fillRect(bx, by, barW, 4);
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(
      bx + 1,
      by + 1,
      Math.round(((barW - 2) * Math.max(0, b.wallHp ?? 0)) / b.wallMaxHp),
      2
    );
  }

  if (b.isWorking && b.productionProgress > 0) {
    const barW = 34;
    const bx = Math.round(ax - barW * 0.5);
    const by = Math.round(ay - 34);
    ctx.fillStyle = 'rgba(20, 14, 8, 0.78)';
    ctx.fillRect(bx, by, barW, 4);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(bx + 1, by + 1, Math.round((barW - 2) * Math.min(1, b.productionProgress)), 2);
  }
}

export function drawTownieOverheadBadge(
  ctx: CanvasRenderingContext2D,
  t: TownieInstance,
  px: number,
  py: number
): void {
  if (t.isSick) {
    const cy = py - 22;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(px, cy, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(px - 1, cy - 3, 2, 6);
    ctx.fillRect(px - 3, cy - 1, 6, 2);
    ctx.restore();
  } else if (t.state === 'LEISURING') {
    const cy = py - 22;
    ctx.save();
    ctx.fillStyle = 'rgba(42, 24, 12, 0.88)';
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(px, cy, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px - 2, cy - 1.5, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2, cy - 2.8, 4, 1.5);
    ctx.restore();
  }
}
