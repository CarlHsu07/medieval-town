import { LOGIC_DT } from './types';

export class GameLoop {
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastRenderTimestamp = 0;
  private accumulator = 0;
  private speed = 1; // 0 = paused, 1 = 1x, 2 = 2x, 3 = 3x
  private powerSaver = false;
  private smoothedFps = 60;
  private smoothedTickMs = 0;

  constructor(
    private onLogicTick: (dt: number) => void,
    private onRender: (alpha: number, realDt: number) => void
  ) {}

  getPerfStats(): { fps: number; tickMs: number } {
    return {
      fps: Math.round(this.smoothedFps),
      tickMs: Math.round(this.smoothedTickMs * 10) / 10,
    };
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(0, Math.min(3, speed));
  }

  getSpeed(): number {
    return this.speed;
  }

  setPowerSaver(enabled: boolean): void {
    this.powerSaver = enabled;
  }

  isPowerSaver(): boolean {
    return this.powerSaver;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.lastRenderTimestamp = this.lastTimestamp;

    const frame = (now: number) => {
      const rawDt = Math.min(0.1, Math.max(0, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;

      if (this.speed > 0) {
        this.accumulator += rawDt * this.speed;
        let steps = 0;
        const maxSteps = 8;
        const tickStart = performance.now();
        while (this.accumulator >= LOGIC_DT && steps < maxSteps) {
          this.onLogicTick(LOGIC_DT);
          this.accumulator -= LOGIC_DT;
          steps++;
        }
        if (steps > 0) {
          const perTick = (performance.now() - tickStart) / steps;
          this.smoothedTickMs = this.smoothedTickMs * 0.85 + perTick * 0.15;
        }
        if (steps >= maxSteps) {
          this.accumulator = 0;
        }
      }

      // In power saver mode, throttle canvas redraws to ~30fps
      const renderElapsed = now - this.lastRenderTimestamp;
      const minRenderInterval = this.powerSaver ? 32 : 0;

      if (renderElapsed >= minRenderInterval) {
        const renderDt = Math.min(0.1, renderElapsed / 1000);
        if (renderElapsed > 0) {
          const instFps = Math.min(240, 1000 / renderElapsed);
          this.smoothedFps = this.smoothedFps * 0.9 + instFps * 0.1;
        }
        this.lastRenderTimestamp = now;
        const alpha = this.speed > 0 ? Math.min(1, this.accumulator / LOGIC_DT) : 1;
        this.onRender(alpha, renderDt);
      }

      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
