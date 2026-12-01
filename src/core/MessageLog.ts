export type LogCategory = 'info' | 'economy' | 'production' | 'alert';

export interface TownLogEntry {
  id: number;
  day: number;
  category: LogCategory;
  icon: string;
  message: string;
  gx?: number;
  gy?: number;
}

const MAX_LOG_ENTRIES = 80;

export class MessageLog {
  private entries: TownLogEntry[] = [];
  private nextId = 1;

  push(
    day: number,
    category: LogCategory,
    message: string,
    coords?: { gx: number; gy: number }
  ): TownLogEntry {
    const icon =
      category === 'alert'
        ? '🚨'
        : category === 'economy'
          ? '💰'
          : category === 'production'
            ? '⚒️'
            : '📜';

    const entry: TownLogEntry = {
      id: this.nextId++,
      day,
      category,
      icon,
      message,
      gx: coords?.gx,
      gy: coords?.gy,
    };

    this.entries.unshift(entry);
    if (this.entries.length > MAX_LOG_ENTRIES) {
      this.entries.length = MAX_LOG_ENTRIES;
    }
    return entry;
  }

  getLatest(): TownLogEntry | null {
    return this.entries[0] ?? null;
  }

  getAll(filter: LogCategory | 'all' = 'all'): TownLogEntry[] {
    if (filter === 'all') return this.entries;
    return this.entries.filter((e) => e.category === filter);
  }

  clear(): void {
    this.entries = [];
  }
}
