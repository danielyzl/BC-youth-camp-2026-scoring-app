import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { API_ADAPTER } from '../../core/api/api-adapter';
import { ApiService } from '../../core/api/api.service';
import { MockApiAdapter } from '../../core/api/mock-api.adapter';
import { ConfigStore } from '../../core/config.store';
import { Standings } from '../../core/types';
import { LoadState } from '../../shared/load-state';
import { mediaSignal, WIDE_QUERY } from '../../shared/media';
import { PullTabMenu } from '../../shared/pull-tab-menu';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { fruitLine } from '../../shared/fruit-line';
import { CardOverlay } from './card-overlay';
import { LivePoller } from './live-poller';

/** Minimal Screen Wake Lock types (not in every TS lib yet). */
interface WakeLockSentinelLike {
  release(): Promise<void>;
}
interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

/**
 * The Board (signed in since v1.1). PHASE 1 layout (phase 2 builds the projector and phone layouts),
 * plus the v1.1 pieces: Refresh, the opt-in Live mode with the card played overlay, and the pull-tab menu.
 * With Live off there are no timers: only Refresh updates the numbers.
 */
@Component({
  selector: 'app-board-page',
  imports: [CardOverlay, LoadState, PullTabMenu, TribeColorPipe],
  providers: [LivePoller],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="board" [class.wide]="wide()">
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
        <span class="status" role="status" aria-live="polite">{{ statusText() }}</span>
        <button type="button" class="btn-pill live" [attr.aria-pressed]="live.on()" (click)="live.toggle()">
          <span class="dot" aria-hidden="true"></span>{{ live.on() ? 'Live on' : 'Live off' }}
        </button>
        <button type="button" class="btn-pill" [disabled]="loading()" (click)="refresh()">
          {{ loading() ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>

      @if (mock) {
        <button type="button" class="btn-link dev" (click)="simulatePlay()">Simulate a card play (mock only)</button>
      }
    </div>

    <app-card-overlay [events]="live.events$" [names]="names()" [defs]="defs()" [rounds]="rounds()" [wide]="wide()" />
    <app-pull-tab-menu />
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
      /* 34 px (phone) / 40 px (projector) at the bottom so the pull tab never covers content. */
      padding: 24px 20px calc(34px + env(safe-area-inset-bottom));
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
    .board.wide {
      padding-bottom: calc(40px + env(safe-area-inset-bottom));
    }
    .foot {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
      color: var(--hint);
    }
    .status {
      flex: 1;
      min-width: 0;
      line-height: 1.2;
    }
    .wide .status {
      font-size: 18px;
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 5px;
      background: var(--dashed);
    }
    .live[aria-pressed='true'] .dot {
      background: #8fd19e;
    }
    .dev {
      align-self: center;
      font-size: 13px;
      color: var(--muted);
    }
  `,
})
export class BoardPage {
  private readonly api = inject(ApiService);
  private readonly store = inject(ConfigStore);
  private readonly adapter = inject(API_ADAPTER);
  protected readonly live = inject(LivePoller);
  protected readonly wide = mediaSignal(WIDE_QUERY);
  /** Dev only: the mock adapter can simulate a card play. */
  protected readonly mock = this.adapter instanceof MockApiAdapter;

  protected readonly data = signal<Standings | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);
  protected readonly loadState = computed(() =>
    this.loading() && !this.data() ? 'loading' : this.error() ? 'error' : 'ready',
  );
  private readonly max = computed(() => Math.max(1, ...(this.data()?.tribes.map((t) => t.total) ?? [1])));

  protected readonly names = computed(() =>
    Object.fromEntries((this.data()?.tribes ?? []).map((t) => [t.tribeId, t.name])),
  );
  protected readonly defs = computed(() => this.store.config()?.cardDefs ?? []);
  protected readonly rounds = computed(() => this.store.config()?.cardRoundsPerDay ?? 3);
  private readonly updated = computed(() => {
    const at = this.data()?.updatedAt;
    return at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  });
  protected readonly statusText = computed(() => {
    switch (this.live.status()) {
      case 'reconnecting':
        return 'Reconnecting';
      case 'live':
        return this.wide() ? 'Live, checking every 6 seconds' : 'Live, every 6 seconds';
      default:
        return this.updated() ? `Updated ${this.updated()}` : '';
    }
  });

  private wakeLock: WakeLockSentinelLike | null = null;

  constructor() {
    void this.refresh();
    // Card names, kinds and rounds for the overlay (falls back to cards.json if this fails).
    void this.store.ensure();
    const sub = this.live.changed$.subscribe(() => void this.refresh());
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      void this.releaseWakeLock();
    });
    // Projector: keep the screen on while Live is on.
    effect(() => {
      if (this.live.on() && this.wide()) void this.requestWakeLock();
      else void this.releaseWakeLock();
    });
    // The browser drops a wake lock when the tab is hidden: take it again on return.
    const onVisible = () => {
      if (!document.hidden && this.live.on() && this.wide()) void this.requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
  }

  protected simulatePlay(): void {
    if (this.adapter instanceof MockApiAdapter) this.adapter.simulatePlay();
  }

  private async requestWakeLock(): Promise<void> {
    const wl = (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
    if (!wl || this.wakeLock) return;
    try {
      this.wakeLock = await wl.request('screen');
    } catch {
      // Not allowed (battery saver, no user gesture): Live still works.
    }
  }

  private async releaseWakeLock(): Promise<void> {
    const lock = this.wakeLock;
    this.wakeLock = null;
    try {
      await lock?.release();
    } catch {
      /* already released */
    }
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
