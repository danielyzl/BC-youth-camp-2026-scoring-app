import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api/api.service';
import { Standings } from './types';

/**
 * getStandings, shared by every screen that shows or uses the totals (Board, Cards, Adjust points),
 * so they show one copy. Each screen calls refresh() when it opens and after a write; calls made at the
 * same time share one request. Cleared on sign in and sign out.
 */
@Injectable({ providedIn: 'root' })
export class StandingsStore {
  private readonly api = inject(ApiService);
  private pending: Promise<void> | null = null;

  readonly standings = signal<Standings | null>(null);
  readonly loading = signal(false);
  /** The last refresh's error, or null. */
  readonly error = signal<unknown>(null);

  /** Each tribe's seeds before the fruit bonus (the base for card percentages and the adjust preview). */
  readonly subtotals = computed<Record<string, number>>(() =>
    Object.fromEntries((this.standings()?.tribes ?? []).map((t) => [t.tribeId, t.subtotal])),
  );

  /** Load fresh standings. Never throws: a failure is in error(), and the last good copy stays. */
  refresh(): Promise<void> {
    this.pending ??= this.load().finally(() => (this.pending = null));
    return this.pending;
  }

  clear(): void {
    this.standings.set(null);
    this.error.set(null);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.standings.set(await this.api.getStandings());
    } catch (err) {
      this.error.set(err);
    } finally {
      this.loading.set(false);
    }
  }
}
