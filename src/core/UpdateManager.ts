import { APP_VERSION } from './version';

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  notes?: string;
}

export class UpdateManager {
  private swReg: ServiceWorkerRegistration | null = null;
  private latestInfo: UpdateCheckResult = {
    hasUpdate: false,
    currentVersion: APP_VERSION,
    latestVersion: APP_VERSION,
  };
  private listeners = new Set<(info: UpdateCheckResult) => void>();

  initServiceWorker(): void {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        this.swReg = reg;
        if (reg.waiting) {
          this.markUpdateAvailable(APP_VERSION, '已下載新版本，點擊立即更新套用');
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              this.markUpdateAvailable(APP_VERSION, '新版本已準備就緒，點擊立即更新');
            }
          });
        });
      })
      .catch(() => {});
  }

  onUpdateStatus(fn: (info: UpdateCheckResult) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getLatestInfo(): UpdateCheckResult {
    return this.latestInfo;
  }

  private notify(): void {
    for (const fn of this.listeners) fn(this.latestInfo);
  }

  private markUpdateAvailable(latestVersion: string, notes?: string): void {
    this.latestInfo = {
      hasUpdate: true,
      currentVersion: APP_VERSION,
      latestVersion,
      notes,
    };
    this.notify();
  }

  async checkForUpdates(): Promise<UpdateCheckResult> {
    if (!location.protocol.startsWith('http')) {
      return this.latestInfo;
    }
    try {
      if (this.swReg) {
        await this.swReg.update().catch(() => {});
      }
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return this.latestInfo;
      const data = (await res.json()) as { version?: string; notes?: string };
      if (data.version && data.version !== APP_VERSION) {
        this.markUpdateAvailable(data.version, data.notes);
      } else {
        this.latestInfo = {
          hasUpdate: Boolean(this.swReg?.waiting),
          currentVersion: APP_VERSION,
          latestVersion: data.version ?? APP_VERSION,
          notes: data.notes,
        };
        this.notify();
      }
    } catch {
      // Offline or blocked: keep current state
    }
    return this.latestInfo;
  }

  async applyUpdate(): Promise<void> {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (this.swReg?.waiting) {
        this.swReg.waiting.postMessage('SKIP_WAITING');
      }
    } catch {
      // ignore
    }
    location.reload();
  }
}
