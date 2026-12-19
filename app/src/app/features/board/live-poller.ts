import { DOCUMENT, Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { LiveEvent } from '../../core/types';

/** How often Live mode checks for new events. */
export const LIVE_INTERVAL_MS = 6_000;
/** Pauses after 1, 2, 3+ failed checks in a row. */
export const LIVE_BACKOFF_MS: readonly number[] = [6_000, 12_000, 30_000];
/** Live mode switches itself off after this long. */
export const LIVE_MAX_MS = 15 * 60_000;
/** Events older than this are not shown in the overlay. */
export const LIVE_MAX_AGE_MS = 60_000;
/**
 * With no new events, refresh the standings this often anyway: edits an organizer makes by hand in the
 * Sheet create no events (contract v1.4, section 4).
 */
export const LIVE_STANDINGS_MS = 60_000;

export type LiveStatus = 'off' | 'live' | 'reconnecting';

/**
 * The Board's opt-in Live mode (brief 6.7 and section 8 "v1.1 changes", part 4).
 * - start(): one getLive with no sinceEventId gives the latest event id, so nothing old is replayed.
 * - Then getLive { sinceEventId } every 6 s. New events go out on events$ (only ones under 60 s old),
 *   and changed$ fires once per batch so the Board calls getStandings once, and at least every 60 s
 *   (hand edits make no events).
 * - `truncated` (more than 10 missed, or the Sheet was reset and sinceEventId is ahead of the server):
 *   changed$ fires, and polling continues from the reply's eventId, even if it went down.
 * - Failures back off 6, 12, then 30 s with status "reconnecting".
 * - Pauses while the tab is hidden; makes one call when it comes back.
 * - Switches off after 15 minutes, and on SESSION_EXPIRED / FORBIDDEN (ApiService has gone to Sign in).
 * Provided per Board page; no timers run while Live is off.
 */
@Injectable()
export class LivePoller implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly doc = inject(DOCUMENT);

  readonly status = signal<LiveStatus>('off');
  readonly on = computed(() => this.status() !== 'off');
  /** New events that arrived while Live is on, oldest first. */
  readonly events$ = new Subject<LiveEvent>();
  /** Something new arrived: refresh the standings once. */
  readonly changed$ = new Subject<void>();

  private since: number | undefined;
  private failures = 0;
  /** When changed$ last fired (or Live started: the Board has just loaded the standings). */
  private lastChanged = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private offTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  /** Bumped on start and stop, so a reply from an older run is ignored. */
  private run = 0;

  private readonly onVisibility = () => {
    if (!this.on()) return;
    this.clearTimer();
    // Back: make one call now (unless one is on its way); it schedules the next.
    if (!this.doc.hidden && !this.inFlight) void this.tick();
  };

  start(): void {
    if (this.on()) return;
    this.run++;
    this.since = undefined;
    this.failures = 0;
    this.lastChanged = Date.now();
    this.status.set('live');
    this.offTimer = setTimeout(() => this.stop(), LIVE_MAX_MS);
    this.doc.addEventListener('visibilitychange', this.onVisibility);
    if (!this.doc.hidden) void this.tick();
  }

  stop(): void {
    this.run++;
    this.status.set('off');
    this.clearTimer();
    if (this.offTimer !== null) clearTimeout(this.offTimer);
    this.offTimer = null;
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
    this.since = undefined;
    this.inFlight = false;
  }

  toggle(): void {
    if (this.on()) this.stop();
    else this.start();
  }

  ngOnDestroy(): void {
    this.stop();
    this.events$.complete();
    this.changed$.complete();
  }

  private async tick(): Promise<void> {
    const run = this.run;
    this.timer = null;
    this.inFlight = true;
    try {
      const data = await this.api.getLive(this.since);
      if (run !== this.run) return;
      this.failures = 0;
      this.status.set('live');
      const now = Date.now();
      if (this.since !== undefined && (data.events.length || data.truncated)) {
        const since = this.since;
        this.lastChanged = now;
        this.changed$.next();
        for (const e of [...data.events].sort((a, b) => a.eventId - b.eventId)) {
          if (e.eventId > since && now - Date.parse(e.at) <= LIVE_MAX_AGE_MS) this.events$.next(e);
        }
      } else if (now - this.lastChanged >= LIVE_STANDINGS_MS) {
        this.lastChanged = now;
        this.changed$.next();
      }
      // Normally the id only grows. On truncated, continue from the server's id even if it is lower:
      // the Sheet was reset (Camp menu, Reset camp data) and the old ids no longer exist.
      this.since = data.truncated ? data.eventId : Math.max(this.since ?? data.eventId, data.eventId);
    } catch (err) {
      if (run !== this.run) return;
      if (err instanceof ApiError && (err.code === 'SESSION_EXPIRED' || err.code === 'FORBIDDEN')) {
        this.stop();
        return;
      }
      this.failures++;
      this.status.set('reconnecting');
    } finally {
      if (run === this.run) this.inFlight = false;
    }
    this.schedule(
      this.failures ? LIVE_BACKOFF_MS[Math.min(this.failures, LIVE_BACKOFF_MS.length) - 1] : LIVE_INTERVAL_MS,
    );
  }

  private schedule(ms: number): void {
    if (!this.on() || this.doc.hidden) return;
    this.clearTimer();
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
