import { APP_VERSION } from './version';

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  notes?: string;
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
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
        // If a waiting SW exists for the SAME already-loaded version, activate it quietly.
        if (reg.waiting) {
          this.checkForUpdates().then((info) => {
            if (!info.hasUpdate && reg.waiting) {
              reg.waiting.postMessage('SKIP_WAITING');
            }
          });
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              // Verify against version.json so already-updated pages don't show false banners
              this.checkForUpdates();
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
      const remoteVer = data.version ?? APP_VERSION;
      const isNewer = compareVersions(remoteVer, APP_VERSION) > 0;

      this.latestInfo = {
        hasUpdate: isNewer,
        currentVersion: APP_VERSION,
        latestVersion: remoteVer,
        notes: data.notes,
      };
      this.notify();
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
      if (this.swReg?.waiting && 'serviceWorker' in navigator) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            navigator.serviceWorker.removeEventListener('controllerchange', finish);
            resolve();
          };
          navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
          window.setTimeout(finish, 1500);
          this.swReg?.waiting?.postMessage('SKIP_WAITING');
        });
      }
    } catch {
      // ignore and reload cleanly
    }
    location.reload();
  }
}
