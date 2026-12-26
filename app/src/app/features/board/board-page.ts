import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { API_ADAPTER } from '../../core/api/api-adapter';
import { MockApiAdapter } from '../../core/api/mock-api.adapter';
import { ConfigStore } from '../../core/config.store';
import { StandingsStore } from '../../core/standings.store';
import { rankBars } from '../../domain/placings';
import { LoadState } from '../../shared/load-state';
import { mediaSignal, WIDE_QUERY } from '../../shared/media';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { TribeStanding } from '../../core/types';
import { FRUIT_ORDER } from '../../domain/fruits';
import { clockTime, fruitLine } from '../../shared/format';
import { VersionTag } from '../../shared/version-tag';
import { CardOverlay } from './card-overlay';
import { LivePoller } from './live-poller';

/** With Live off, the Board still refreshes the standings this often (also picks up hand edits in the Sheet). */
export const SLOW_REFRESH_MS = 10 * 60_000;

/** The Just in banner shows a new event for this long after it happened, then fades out. */
export const JUST_IN_MS = 60_000;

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
 * With Live off, the standings refresh every 10 minutes (skipped while the tab is hidden), and Refresh any time.
 */
@Component({
  selector: 'app-board-page',
  imports: [CardOverlay, LoadState, TribeColorPipe, VersionTag],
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
  protected readonly defs = this.store.cardDefs;
  protected readonly rounds = computed(() => this.store.config()?.cardRoundsPerDay ?? 3);
  private readonly updated = computed(() => {
    const at = this.data()?.serverTime;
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

  /** Just in: a new event's label, shown until it is JUST_IN_MS old (the label stays while it fades). */
  protected readonly justInLabel = signal('');
  protected readonly justInShown = signal(false);

  private wakeLock: WakeLockSentinelLike | null = null;

  constructor() {
    void this.refresh();
    // Card names, kinds and rounds for the overlay (falls back to cards.json if this fails).
    void this.store.ensure();
    const sub = this.live.changed$.subscribe(() => void this.refresh());
    // Just in: only events that come in while the Board is open. Whatever was latest when it opened is
    // the past and never shows. A new event shows until it is JUST_IN_MS old, by the server's clock
    // (serverTime - at, so a wrong laptop clock does not matter; one stamped after serverTime counts as brand new).
    let openedAt: number | null = null;
    effect((onCleanup) => {
      const d = this.data();
      if (!d) return;
      const ev = d.latestEvent;
      openedAt ??= ev.eventId;
      const isNew = ev.eventId > openedAt && !!ev.label && !!ev.at;
      const left = isNew ? JUST_IN_MS - Math.max(0, Date.parse(d.serverTime) - Date.parse(ev.at!)) : 0;
      if (!(left > 0)) {
        this.justInShown.set(false);
        return;
      }
      this.justInLabel.set(ev.label!);
      this.justInShown.set(true);
      const timer = setTimeout(() => this.justInShown.set(false), left);
      onCleanup(() => clearTimeout(timer));
    });
    // Slow timer: only while Live is off (Live mode does its own refreshing).
    effect((onCleanup) => {
      if (this.live.on()) return;
      const timer = setInterval(() => {
        if (!document.hidden) void this.refresh();
      }, SLOW_REFRESH_MS);
      onCleanup(() => clearInterval(timer));
    });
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

  /** Screen-reader text for the fruit chips: "1 peach, 1 strawberry (+39)". */
  protected readonly fruitLabel = fruitLine;

  /** One chip per fruit, in the usual order, zeros included (shown dimmed). */
  protected fruitChips(t: TribeStanding): { fruit: string; icon: string; count: number }[] {
    const counts = { peach: t.peaches, strawberry: t.strawberries, orange: t.oranges };
    return FRUIT_ORDER.map((f) => ({ fruit: f, icon: FRUIT_ICONS[f], count: counts[f] }));
  }
}

const FRUIT_ICONS = { peach: '🍑', strawberry: '🍓', orange: '🍊' } as const;
