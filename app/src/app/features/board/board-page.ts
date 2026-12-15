import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { API_ADAPTER } from '../../core/api/api-adapter';
import { MockApiAdapter } from '../../core/api/mock-api.adapter';
import { ConfigStore } from '../../core/config.store';
import { StandingsStore } from '../../core/standings.store';
import { rankBars } from '../../domain/placings';
import { LoadState } from '../../shared/load-state';
import { mediaSignal, WIDE_QUERY } from '../../shared/media';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { clockTime, fruitLine } from '../../shared/format';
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
 * plus the v1.1 pieces: Refresh and the opt-in Live mode with the card played overlay.
 * The pull-tab menu is NavTabs in pullTab mode, in the shell (route data.nav).
 * With Live off there are no timers: only Refresh updates the numbers.
 */
@Component({
  selector: 'app-board-page',
  imports: [CardOverlay, LoadState, TribeColorPipe],
  providers: [LivePoller],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './board-page.html',
  styleUrl: './board-page.scss',
})
export class BoardPage {
  private readonly store = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
  private readonly adapter = inject(API_ADAPTER);
  protected readonly live = inject(LivePoller);
  protected readonly wide = mediaSignal(WIDE_QUERY);
  /** Dev only: the mock adapter can simulate a card play. */
  protected readonly mock = this.adapter instanceof MockApiAdapter;

  protected readonly data = this.standings.standings;
  protected readonly loading = this.standings.loading;
  protected readonly error = this.standings.error;
  protected readonly rows = computed(() => rankBars(this.data()?.tribes ?? []));
  protected readonly loadState = computed(() =>
    this.loading() && !this.data() ? 'loading' : this.error() ? 'error' : 'ready',
  );

  protected readonly names = computed(() =>
    Object.fromEntries((this.data()?.tribes ?? []).map((t) => [t.tribeId, t.name])),
  );
  protected readonly defs = computed(() => this.store.config()?.cardDefs ?? []);
  protected readonly rounds = computed(() => this.store.config()?.cardRoundsPerDay ?? 3);
  private readonly updated = computed(() => {
    const at = this.data()?.updatedAt;
    return at ? clockTime(at) : '';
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

  refresh(): Promise<void> {
    return this.standings.refresh();
  }

  protected readonly fruit = fruitLine;
}
