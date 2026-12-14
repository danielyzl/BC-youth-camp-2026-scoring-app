import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { Standings } from '../../core/types';
import { LoadState } from '../../shared/load-state';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { fruitLine } from '../../shared/fruit-line';

/**
 * PHASE 1 SKELETON of the public Board: getStandings once on open and on Refresh only.
 * No polling or timers. Phase 2 builds the projector and phone layouts.
 */
@Component({
  selector: 'app-board-page',
  imports: [DatePipe, LoadState, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="board">
      <header>
        <img src="camp-logo.png" alt="Camp logo" height="64" />
        <h1>Seeds so far</h1>
      </header>

      @if (data(); as d) {
        <ol class="rows">
          @for (t of d.tribes; track t.tribeId) {
            <li>
              <div class="line">
                <span class="rank">{{ t.rank }}@if (tied(t.rank)) {<small>tied</small>}</span>
                <span class="name">{{ t.name }}<small>{{ fruit(t) }}</small></span>
                <span class="total">{{ t.total }}</span>
              </div>
              <div class="bar" [style.background]="t.tribeId | tribeColor" [style.width.%]="pct(t.total)"></div>
            </li>
          }
        </ol>
        <div class="just-in"><strong>Just in</strong><span>{{ d.latestEvent?.label ?? 'Nothing yet' }}</span></div>
      }

      <app-load-state [state]="loadState()" [error]="error()" what="Loading the scores" (retry)="refresh()" />

      <div class="foot">
        <span>@if (data(); as d) {Updated {{ d.updatedAt | date: 'HH:mm' }}}</span>
        <button type="button" class="btn-pill" [disabled]="loading()" (click)="refresh()">
          {{ loading() ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--cream);
    }
    .board {
      max-width: 560px;
      margin: 0 auto;
      padding: 24px 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    header {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    header img {
      height: 64px;
      width: auto;
    }
    h1 {
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .line {
      display: flex;
      align-items: flex-end;
      gap: 12px;
      margin-bottom: 8px;
    }
    .rank {
      width: 44px;
      display: flex;
      flex-direction: column;
      font-size: 34px;
      line-height: 1;
      font-weight: 800;
    }
    small {
      font-size: 13px;
      font-weight: 600;
      color: var(--hint);
    }
    .name {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 22px;
      line-height: 1.1;
      font-weight: 800;
    }
    .name small {
      font-size: 14px;
    }
    .total {
      font-size: 44px;
      line-height: 0.95;
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .bar {
      height: 22px;
      border-radius: 0 11px 11px 0;
    }
    .just-in {
      min-height: 52px;
      padding: 8px 16px;
      border-radius: var(--radius-control);
      background: var(--ink);
      color: var(--on-dark);
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 17px;
      font-weight: 600;
    }
    .just-in strong {
      font-weight: 800;
      white-space: nowrap;
    }
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 14px;
      font-weight: 600;
      color: var(--hint);
    }
  `,
})
export class BoardPage {
  private readonly api = inject(ApiService);

  protected readonly data = signal<Standings | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);
  protected readonly loadState = computed(() =>
    this.loading() && !this.data() ? 'loading' : this.error() ? 'error' : 'ready',
  );
  private readonly max = computed(() => Math.max(1, ...(this.data()?.tribes.map((t) => t.total) ?? [1])));

  constructor() {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(await this.api.getStandings());
    } catch (err) {
      this.error.set(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected pct(total: number): number {
    return Math.max(2, Math.round((total / this.max()) * 100));
  }

  protected tied(rank: number): boolean {
    return (this.data()?.tribes.filter((t) => t.rank === rank).length ?? 0) > 1;
  }

  protected readonly fruit = fruitLine;
}
