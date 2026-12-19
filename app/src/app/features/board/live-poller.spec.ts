import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { LiveData, LiveEvent } from '../../core/types';
import { LIVE_MAX_MS, LivePoller } from './live-poller';

describe('LivePoller', () => {
  let calls: (number | undefined)[];
  let replies: (LiveData | Error)[];
  let hidden: boolean;
  let poller: LivePoller;
  let events: LiveEvent[];
  let changes: number;

  const ev = (eventId: number, ageMs = 1000): LiveEvent => ({
    eventId,
    type: 'card',
    at: new Date(Date.now() - ageMs).toISOString(),
    by: 'grace',
    label: `play ${eventId}`,
    play: { playId: `PL${eventId}`, tribeId: 'T1', card: 'Storms', cardId: 'storms', round: 1, targetTribeId: null, respondsToPlayId: null, enteredBy: 'grace', enteredAt: '', status: 'Applied', effects: [] },
  });

  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    replies = [];
    hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const api = {
      getLive: async (since?: number) => {
        calls.push(since);
        const r = replies.shift() ?? { eventId: 10, events: [], truncated: false };
        if (r instanceof Error) throw r;
        return r;
      },
    };
    TestBed.configureTestingModule({ providers: [LivePoller, { provide: ApiService, useValue: api }] });
    poller = TestBed.inject(LivePoller);
    events = [];
    changes = 0;
    poller.events$.subscribe((e) => events.push(e));
    poller.changed$.subscribe(() => changes++);
  });

  afterEach(() => {
    poller.stop();
    delete (document as unknown as Record<string, unknown>)['hidden'];
    vi.useRealTimers();
  });

  it('runs no timers while off', () => {
    expect(vi.getTimerCount()).toBe(0);
    expect(poller.status()).toBe('off');
  });

  it('starts with no sinceEventId, then checks every 6 seconds from the latest id', async () => {
    replies = [{ eventId: 10, events: [], truncated: false }, { eventId: 10, events: [], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([undefined]);
    await vi.advanceTimersByTimeAsync(5_999);
    expect(calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual([undefined, 10]);
  });

  it('never replays what happened before Live was switched on', async () => {
    replies = [{ eventId: 12, events: [ev(11), ev(12)], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([]);
    expect(changes).toBe(0);
  });

  it('sends new events, once each, and asks for one standings refresh', async () => {
    replies = [{ eventId: 10, events: [], truncated: false }, { eventId: 12, events: [ev(12), ev(11)], truncated: false }, { eventId: 12, events: [], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(events.map((e) => e.eventId)).toEqual([11, 12]);
    expect(changes).toBe(1);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(calls).toEqual([undefined, 10, 12]);
    expect(events.length).toBe(2);
  });

  it('ignores events older than 60 seconds but still refreshes', async () => {
    replies = [{ eventId: 10, events: [], truncated: false }, { eventId: 11, events: [ev(11, 61_000)], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(events).toEqual([]);
    expect(changes).toBe(1);
  });

  it('backs off 6, 12, then 30 seconds and says Reconnecting', async () => {
    const down = new ApiError({ code: 'NETWORK', message: 'down' });
    replies = [{ eventId: 10, events: [], truncated: false }, down, down, down, down];
    poller.start();
    await vi.advanceTimersByTimeAsync(6_000); // check 2 fails
    expect(poller.status()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(6_000); // after 6 s: check 3 fails
    expect(calls.length).toBe(3);
    await vi.advanceTimersByTimeAsync(11_999);
    expect(calls.length).toBe(3);
    await vi.advanceTimersByTimeAsync(1); // after 12 s: check 4 fails
    expect(calls.length).toBe(4);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(calls.length).toBe(4);
    await vi.advanceTimersByTimeAsync(1); // after 30 s: check 5 fails
    expect(calls.length).toBe(5);
    await vi.advanceTimersByTimeAsync(30_000); // stays at 30 s; this one works
    expect(poller.status()).toBe('live');
  });

  it('switches itself off after 15 minutes', async () => {
    poller.start();
    await vi.advanceTimersByTimeAsync(LIVE_MAX_MS - 1);
    expect(poller.on()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(poller.on()).toBe(false);
    const n = calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.length).toBe(n);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses while the tab is hidden and checks once when it comes back', async () => {
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.length).toBe(1);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(calls.length).toBe(3);
  });

  it('stops on SESSION_EXPIRED', async () => {
    replies = [new ApiError({ code: 'SESSION_EXPIRED', message: 'ended' })];
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.on()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not replay when switched off and on again', async () => {
    replies = [{ eventId: 10, events: [], truncated: false }, { eventId: 11, events: [ev(11)], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(events.length).toBe(1);
    poller.stop();
    replies = [{ eventId: 13, events: [ev(12), ev(13)], truncated: false }];
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.at(-1)).toBeUndefined();
    expect(events.length).toBe(1);
  });
});
