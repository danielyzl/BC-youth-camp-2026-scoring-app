import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { API_ADAPTER } from '../../core/api/api-adapter';
import { MockApiAdapter } from '../../core/api/mock-api.adapter';
import { ConfigStore } from '../../core/config.store';
import { StandingsStore } from '../../core/standings.store';
import { rankBars } from '../../domain/placings';
import { LoadState } from '../../shared/load-state';
import { mediaSignal, WIDE_QUERY } from '../../shared/media';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { clockTime } from '../../shared/format';
import { FruitChips } from '../../shared/fruit-chips';
import { VersionTag } from '../../shared/version-tag';
import { CardOverlay } from './card-overlay';
import { LivePoller } from './live-poller';

/** With Live off, the Board still refreshes the standings this often (also picks up hand edits in the Sheet). */
export const SLOW_REFRESH_MS = 10 * 60_000;

/**
 * The tribe a Just in label is about, for the banner colour: for a card play the tribe that played (named first),
 * otherwise the one tribe the label names. Null when it names none or several (game results, Day 4 fruits).
 */
export function justInTribe(
  label: string,
  type: string | null,
  tribes: readonly { tribeId: string; name: string }[],
): string | null {
  const named = tribes
    .map((t) => ({ id: t.tribeId, at: label.indexOf(t.name) }))
    .filter((t) => t.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (type === 'card') return named[0]?.id ?? null;
  return named.length === 1 ? named[0].id : null;
}

/** A bar that moves more than this many points (of the full width) only animates its length, with no faded strip. */
export const BIG_BAR_CHANGE = 30;

/** The faded strip over the part of a bar that changed: up shows the new length, down the old one. */
interface Ghost {
  pct: number;
  up: boolean;
  key: number;
}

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
  imports: [CardOverlay, FruitChips, LoadState, TribeColorPipe, VersionTag],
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
  /** Digits in the longest Seeds or Total figure, so the figure columns line up without spare space. */
  protected readonly figureDigits = computed(() =>
    Math.max(1, ...this.rows().flatMap((t) => [String(t.subtotal).length, String(t.total).length])),
  );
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

  /** Bars: the faded strip per tribe while its bar moves after a change in its total. */
  protected readonly ghosts = signal<Record<string, Ghost>>({});
  private ghostKey = 0;

  /** Just in: a new event's label, shown until it is JUST_IN_MS old (the label stays while it fades). */
  protected readonly justInLabel = signal('');
  protected readonly justInShown = signal(false);
  /** The tribe the banner is coloured for, or null for the usual dark banner. */
  protected readonly justInTribeId = signal<string | null>(null);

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
      this.justInTribeId.set(justInTribe(ev.label!, ev.type, d.tribes));
      this.justInShown.set(true);
      const timer = setTimeout(() => this.justInShown.set(false), left);
      onCleanup(() => clearTimeout(timer));
    });
    // Bars: when a tribe's total changes, its bar animates to the new length (CSS), and a faded strip shows the
    // part that changed: the gain ahead of the growing bar, or the loss behind the shrinking one. A big change
    // (over BIG_BAR_CHANGE points) only animates the length. Bars that move only because the leader changed get no strip.
    const before = new Map<string, { total: number; pct: number }>();
    effect(() => {
      const rows = this.rows();
      const next = { ...untracked(this.ghosts) };
      for (const t of rows) {
        const old = before.get(t.tribeId);
        if (old && old.total !== t.total) {
          if (Math.abs(t.pct - old.pct) > BIG_BAR_CHANGE) delete next[t.tribeId];
          else next[t.tribeId] = { pct: Math.max(t.pct, old.pct), up: t.total > old.total, key: ++this.ghostKey };
        }
        before.set(t.tribeId, { total: t.total, pct: t.pct });
      }
      this.ghosts.set(next);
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

  /** The strip's fade has ended: remove it (unless a newer change replaced it). */
  protected clearGhost(tribeId: string, key: number): void {
    this.ghosts.update((g) => {
      if (g[tribeId]?.key !== key) return g;
      const { [tribeId]: _, ...rest } = g;
      return rest;
    });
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
}
