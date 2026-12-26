import { FloatingText } from './types';
import { LogCategory } from './MessageLog';

export interface TerrainDirtyPayload {
  gx?: number;
  gy?: number;
  minimapOnly?: boolean;
}

export interface GameEvents {
  'hud:update': void;
  'floating:spawn': { gx: number; gy: number; text: string; color: string };
  'log:message': {
    message: string;
    category?: LogCategory;
    gx?: number;
    gy?: number;
  };
  'alert:critical': {
    message: string;
    gx?: number;
    gy?: number;
  };
  'sound:play': 'click' | 'build' | 'demolish' | 'coin' | 'alert';
  'terrain:dirty': TerrainDirtyPayload | undefined;
  'selection:changed': { buildingId: string | null; townieId: string | null };
  'state:loaded': void;
  'projectile:spawn': { fromGx: number; fromGy: number; toGx: number; toGy: number; color?: string };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = fn as Listener<unknown>;
    set.add(wrapped);
    return () => {
      set!.delete(wrapped);
    };
  }

  emit<K extends keyof GameEvents>(
    event: K,
    ...args: GameEvents[K] extends void
      ? []
      : undefined extends GameEvents[K]
        ? [payload?: GameEvents[K]]
        : [GameEvents[K]]
  ): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    const payload = args[0];
    for (const fn of [...set]) {
      fn(payload);
    }
  }
}

export type { FloatingText };
