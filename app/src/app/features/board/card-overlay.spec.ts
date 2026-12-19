import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { LiveEvent } from '../../core/types';
import { CardOverlay } from './card-overlay';
import { OVERLAY_FADE_MS, OVERLAY_HOLD_MS, OverlayQueue } from './overlay-queue';

describe('OverlayQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows items one after another, each for about 10 seconds', () => {
    const q = new OverlayQueue<string>();
    q.push('a');
    q.push('b');
    expect(q.current()).toBe('a');
    expect(q.pending).toBe(1);
    vi.advanceTimersByTime(OVERLAY_HOLD_MS - 1);
    expect(q.current()).toBe('a');
    vi.advanceTimersByTime(1);
    expect(q.leaving()).toBe(true);
    vi.advanceTimersByTime(OVERLAY_FADE_MS);
    expect(q.current()).toBe('b');
    vi.advanceTimersByTime(OVERLAY_HOLD_MS + OVERLAY_FADE_MS);
    expect(q.current()).toBeNull();
  });

  it('moves on when dismissed', () => {
    const q = new OverlayQueue<string>();
    q.push('a');
    q.push('b');
    q.dismiss();
    q.dismiss(); // a second tap during the fade does nothing more
    vi.advanceTimersByTime(OVERLAY_FADE_MS);
    expect(q.current()).toBe('b');
  });
});

describe('CardOverlay', () => {
  const play = (n: number, extra: Partial<NonNullable<LiveEvent['play']>> = {}): LiveEvent => ({
    eventId: n,
    type: 'card',
    at: new Date().toISOString(),
    by: 'grace',
    label: '',
    play: {
      playId: `PL${n}`,
      tribeId: 'T1',
      card: 'Bird Is Hungry',
      cardId: 'bird',
      targetTribeId: 'T3',
      respondsToPlayId: null,
      enteredBy: 'grace',
      enteredAt: new Date().toISOString(),
      status: 'Applied',
      effects: [
        { tribeId: 'T1', seeds: 20, suggestedSeeds: 20 },
        { tribeId: 'T3', seeds: -20, suggestedSeeds: -20 },
      ],
      round: 2,
      ...extra,
    },
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function create() {
    const events = new Subject<LiveEvent>();
    const fixture = TestBed.createComponent(CardOverlay);
    fixture.componentRef.setInput('events', events.asObservable());
    fixture.componentRef.setInput('names', { T1: 'Living Water', T3: 'Firm Foundation' });
    fixture.detectChanges();
    return { events, fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows a card play as a labelled dialog with the round, tribe, target and seeds', () => {
    const { events, fixture, el } = create();
    events.next(play(1));
    fixture.detectChanges();
    const dialog = el.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('Card played: Living Water plays Bird Is Hungry');
    const text = dialog?.textContent ?? '';
    expect(text).toContain('Round 2 of 3');
    expect(text).toContain('Living Water plays');
    expect(text).toContain('on Firm Foundation');
    expect(text).toContain('Living Water +20 seeds, Firm Foundation −20 seeds');
  });

  it('says "responds" for a response and ignores other events', () => {
    const { events, fixture, el } = create();
    events.next({ eventId: 1, type: 'award', at: '', by: '', label: 'x' });
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    events.next(play(2, { card: 'Shield of Faith', respondsToPlayId: 'PL1', targetTribeId: null }));
    fixture.detectChanges();
    expect(el.textContent).toContain('Living Water responds');
  });

  it('queues a second play and closes on a tap', () => {
    const { events, fixture, el } = create();
    events.next(play(1));
    events.next(play(2, { tribeId: 'T3', targetTribeId: 'T1' }));
    fixture.detectChanges();
    expect(el.textContent).toContain('Living Water plays');
    (el.querySelector('[role="dialog"]') as HTMLElement).click();
    vi.advanceTimersByTime(OVERLAY_FADE_MS);
    fixture.detectChanges();
    expect(el.textContent).toContain('Firm Foundation plays');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    vi.advanceTimersByTime(OVERLAY_FADE_MS);
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });
});
