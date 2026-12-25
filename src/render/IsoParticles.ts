import {
  DAYS_PER_SEASON,
  FloatingText,
  GameState,
  isHousingBuildingType,
  ProjectileFx,
  SmokeParticle,
} from '../core/types';
import { gridCenterToWorld } from '../world/IsoMath';

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
}

export class IsoParticles {
  private floatingTexts: FloatingText[] = [];
  private smokeParticles: SmokeParticle[] = [];
  private weatherParticles: WeatherParticle[] = [];
  private projectiles: ProjectileFx[] = [];
  private nextFloatId = 1;
  private nextProjId = 1;

  clearAll(): void {
    this.floatingTexts = [];
    this.smokeParticles = [];
    this.weatherParticles = [];
    this.projectiles = [];
  }

  clearSmokeAndWeather(): void {
    this.smokeParticles = [];
    this.weatherParticles = [];
  }

  clearWeather(): void {
    this.weatherParticles = [];
  }

  spawnProjectile(
    fromGx: number,
    fromGy: number,
    toGx: number,
    toGy: number,
    color: string,
    powerSaver: boolean
  ): void {
    if (powerSaver && this.projectiles.length >= 16) return;
    this.projectiles.push({
      id: this.nextProjId++,
      fromGx,
      fromGy,
      toGx,
      toGy,
      progress: 0,
      color,
    });
  }

  spawnFloatingText(gx: number, gy: number, text: string, color: string): void {
    this.floatingTexts.push({
      id: this.nextFloatId++,
      gx,
      gy,
      text,
      color,
      age: 0,
      maxAge: 2.0,
    });
  }

  update(
    state: GameState,
    dt: number,
    canvasW: number,
    canvasH: number,
    lod: 'full' | 'medium' | 'overview',
    powerSaver: boolean,
    seasonFxEnabled: boolean
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      this.projectiles[i].progress += dt * 4.5;
      if (this.projectiles[i].progress >= 1) {
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      this.floatingTexts[i].age += dt;
      if (this.floatingTexts[i].age >= this.floatingTexts[i].maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }

    if (
      lod === 'full' &&
      !powerSaver &&
      Math.random() < dt * 4.5 &&
      this.smokeParticles.length < 40 &&
      state.buildings.length > 0
    ) {
      for (let probe = 0; probe < 5; probe++) {
        const b = state.buildings[Math.floor(Math.random() * state.buildings.length)];
        if ((b.type === 'bakery' && b.isWorking) || isHousingBuildingType(b.type)) {
          this.smokeParticles.push({
            gx: b.x + 0.7,
            gy: b.y + 0.5,
            offsetX: (Math.random() - 0.5) * 3,
            offsetY: -42,
            vx: 4 + Math.random() * 4,
            vy: -15 - Math.random() * 5,
            age: 0,
            maxAge: 1.8 + Math.random() * 0.6,
            size: 3,
          });
          break;
        }
      }
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.age += dt;
      p.offsetX += p.vx * dt;
      p.offsetY += p.vy * dt;
      if (p.age >= p.maxAge) {
        this.smokeParticles.splice(i, 1);
      }
    }

    if (!powerSaver && seasonFxEnabled && canvasW > 0 && canvasH > 0) {
      const dayInSeason = ((Math.max(1, state.day) - 1) % DAYS_PER_SEASON) + 1;
      const isLateTransition = dayInSeason >= DAYS_PER_SEASON;
      const effectiveSeason = isLateTransition
        ? state.season === 'spring'
          ? 'summer'
          : state.season === 'summer'
            ? 'autumn'
            : state.season === 'autumn'
              ? 'winter'
              : 'spring'
        : state.season;

      const targetCount = effectiveSeason === 'winter' ? 32 : 18;
      if (this.weatherParticles.length < targetCount && Math.random() < dt * 10) {
        const palette =
          effectiveSeason === 'spring'
            ? ['#fbcfe8', '#fda4af', '#f9a8d4']
            : effectiveSeason === 'summer'
              ? ['#fef08a', '#fde047', '#fef9c3']
              : effectiveSeason === 'autumn'
                ? ['#fb923c', '#f59e0b', '#dc2626']
                : ['#f8fafc', '#e2e8f0', '#dbeafe'];
        const isFloatUp = effectiveSeason === 'summer';
        this.weatherParticles.push({
          x: Math.random() * canvasW,
          y: isFloatUp ? canvasH * (0.25 + Math.random() * 0.7) : -8,
          vx: (Math.random() - 0.35) * (effectiveSeason === 'autumn' ? 28 : 16),
          vy: isFloatUp
            ? -(6 + Math.random() * 10)
            : effectiveSeason === 'winter'
              ? 24 + Math.random() * 18
              : 18 + Math.random() * 14,
          size: effectiveSeason === 'winter' ? (Math.random() < 0.5 ? 2 : 3) : 3,
          alpha: effectiveSeason === 'summer' ? 0.55 : 0.68,
          phase: Math.random() * Math.PI * 2,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }

      for (let i = this.weatherParticles.length - 1; i >= 0; i--) {
        const wp = this.weatherParticles[i];
        wp.phase += dt * 2.4;
        wp.x += (wp.vx + Math.sin(wp.phase) * 8) * dt;
        wp.y += wp.vy * dt;
        if (wp.y > canvasH + 10 || wp.y < -20 || wp.x < -20 || wp.x > canvasW + 20) {
          this.weatherParticles.splice(i, 1);
        }
      }
    }
  }

  drawWorldSpace(ctx: CanvasRenderingContext2D, lod: 'full' | 'medium' | 'overview'): void {
    if (lod === 'full') {
      for (const p of this.smokeParticles) {
        const pos = gridCenterToWorld(p.gx, p.gy);
        const life = 1 - p.age / p.maxAge;
        const sz = Math.max(2, Math.round(p.size * (1 + p.age * 0.5)));
        ctx.fillStyle = `rgba(240, 236, 228, ${life * 0.5})`;
        ctx.fillRect(
          Math.round(pos.x + p.offsetX - sz * 0.5),
          Math.round(pos.y + p.offsetY - sz * 0.5),
          sz,
          sz
        );
      }
    }

    for (const pr of this.projectiles) {
      const p0 = gridCenterToWorld(pr.fromGx - 0.5, pr.fromGy - 0.5);
      const p1 = gridCenterToWorld(pr.toGx - 0.5, pr.toGy - 0.5);
      const t = pr.progress;
      const arc = Math.sin(t * Math.PI) * 18;
      const cx = p0.x + (p1.x - p0.x) * t;
      const cy = p0.y - 14 + (p1.y - 10 - (p0.y - 14)) * t - arc;
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.fillRect(Math.round(cx) - 2, Math.round(cy) - 2, 4, 4);
      ctx.restore();
    }

    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const pos = gridCenterToWorld(ft.gx, ft.gy);
      const progress = ft.age / ft.maxAge;
      const rise = Math.round(progress * 32);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * progress);
      ctx.fillStyle = 'rgba(20, 12, 6, 0.85)';
      ctx.fillText(ft.text, Math.round(pos.x) + 1, Math.round(pos.y) - 26 - rise + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(pos.x), Math.round(pos.y) - 26 - rise);
      ctx.restore();
    }
  }

  drawScreenSpace(
    ctx: CanvasRenderingContext2D,
    powerSaver: boolean,
    seasonFxEnabled: boolean
  ): void {
    if (!powerSaver && seasonFxEnabled && this.weatherParticles.length > 0) {
      for (const wp of this.weatherParticles) {
        ctx.save();
        ctx.globalAlpha = wp.alpha;
        ctx.fillStyle = wp.color;
        ctx.fillRect(Math.round(wp.x), Math.round(wp.y), wp.size, wp.size);
        ctx.restore();
      }
    }
  }
}
