import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api/api.service';
import { CardDef, Config, FruitRates } from './types';
import { sortForTiles } from './tribe-style';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * getConfig, loaded once after sign in and on demand (a Reload or after a write).
 * Tribe and group names always come from here, never from constants.
 */
@Injectable({ providedIn: 'root' })
export class ConfigStore {
  private readonly api = inject(ApiService);

  readonly config = signal<Config | null>(null);
  readonly state = signal<LoadState>('idle');
  readonly error = signal<unknown>(null);

  readonly day = computed(() => this.config()?.currentDay ?? null);
  readonly tribes = computed(() => this.config()?.tribes ?? []);
  /** Tribes in tile order (colour aesthetics), for tile grids. */
  readonly tribesForTiles = computed(() => sortForTiles(this.tribes(), (t) => t.tribeId));
  readonly groups = computed(() => this.config()?.groups ?? []);
  readonly games = computed(() => this.config()?.games ?? []);
  /** The 13 cards (getConfig.cards). */
  readonly cardDefs = computed<CardDef[]>(() => this.config()?.cards ?? []);
  /** Fruit bonus per fruit as fractions (0.05 = 5%), from getConfig.fruits; null until loaded. */
  readonly fruitRates = computed<FruitRates | null>(() => {
    const list = this.config()?.fruits;
    if (!list) return null;
    const rates: FruitRates = { peach: 0, strawberry: 0, orange: 0 };
    for (const f of list) rates[f.fruit] = f.bonusPerFruit;
    return rates;
  });

  tribeName(tribeId: string): string {
    return this.tribes().find((t) => t.tribeId === tribeId)?.name ?? tribeId;
  }

  /** Load if not loaded yet. */
  ensure(): Promise<void> {
    return this.config() ? Promise.resolve() : this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    this.error.set(null);
    try {
      this.config.set(await this.api.getConfig());
      this.state.set('ready');
    } catch (err) {
      this.error.set(err);
      this.state.set('error');
    }
  }

  clear(): void {
    this.config.set(null);
    this.state.set('idle');
  }
}
