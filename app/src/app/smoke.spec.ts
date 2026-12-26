import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { API_ADAPTER } from './core/api/api-adapter';
import { ApiService } from './core/api/api.service';
import { MockApiAdapter } from './core/api/mock-api.adapter';
import { routes } from './app.routes';
import { DEFAULT_CARD_VALUES } from './domain/card-play';

/**
 * Smoke test on the mock adapter, through the real screens:
 * sign in (from the Board), adjust points and undo, play cards in any order across rounds
 * including a response, the three fruit cards with undo, and a Live overlay on the Board.
 */
describe('smoke: v1.1 flows on the mock', () => {
  let harness: RouterTestingHarness;
  let mock: MockApiAdapter;

  const root = () => harness.routeNativeElement as HTMLElement;
  const text = () => root().textContent ?? '';

  async function until(check: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      harness.detectChanges();
      if (check()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Timed out waiting for: ${what}\n---\n${text().slice(0, 1500)}`);
  }
  const untilText = (t: string) => until(() => text().includes(t), t);

  function button(label: string, scope: ParentNode = root()): HTMLButtonElement {
    const all = Array.from(scope.querySelectorAll('button'));
    const b = all.find((x) => (x.textContent ?? '').replace(/\s+/g, ' ').trim() === label)
      ?? all.find((x) => (x.textContent ?? '').includes(label));
    if (!b) throw new Error(`No button "${label}"`);
    return b;
  }
  async function tap(label: string, scope?: ParentNode): Promise<void> {
    const b = button(label, scope);
    expect(b.disabled, `"${label}" is enabled`).toBe(false);
    b.click();
    harness.detectChanges();
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((r) => setTimeout(r, 0));
  }
  function type(selector: string, value: string): void {
    const el = root().querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }
  const q = (selector: string) => root().querySelector(selector) as HTMLElement;

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    mock = new MockApiAdapter();
    mock.latencyMs = 0;
    mock.reset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(),
        { provide: API_ADAPTER, useValue: mock },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => vi.useRealTimers());

  it('runs sign in, adjust and undo, cards, and a Live overlay', async () => {
    // ---- Sign in from the Board (the Board is not public) ----
    await harness.navigateByUrl('/board');
    await untilText('Game master sign in');
    type('#username', 'grace');
    type('#pin', '1234');
    (q('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await untilText('Live off');
    expect(text()).toContain('585');

    // ---- Scores > Other > Adjust points ----
    await harness.navigateByUrl('/scores');
    await untilText('Spiritual Fervour');
    const select = q('#game') as HTMLSelectElement;
    select.value = 'adjust';
    select.dispatchEvent(new Event('change'));
    await untilText('Which tribe?');
    expect(button('Choose a tribe').disabled).toBe(true);
    await until(() => text().includes('Seed total'), 'subtotals');
    await tap('Living Water', q('app-adjust-points'));
    type('#adj-amt', '20');
    expect(text()).toContain('Living Water seed total: 542 to 562');
    expect(button('Add a reason').disabled).toBe(true);
    type('#adj-note', 'Helped pack up the hall');
    await tap('Apply adjustment');
    await untilText('Saved: Living Water +20 seeds.');
    await until(() => text().includes('Helped pack up the hall'), 'recent adjustment');
    expect((await TestBed.inject(ApiService).getStandings()).tribes.find((t) => t.tribeId === 'T1')?.adjustments).toBe(20);
    await tap('Undo last adjustment');
    await untilText('No adjustments yet.');
    expect((await TestBed.inject(ApiService).getStandings()).tribes.find((t) => t.tribeId === 'T1')?.subtotal).toBe(542);

    // ---- Cards: any order, rounds by hand, a response, undo ----
    await harness.navigateByUrl('/cards');
    await untilText('Round 1 of 3');
    expect(text()).toContain('0 of 4 tribes have played');
    expect(text()).not.toMatch(/Draw|Submit round|pass/i);

    await tap('Living Water', q('section.top'));
    await tap('Bird Is Hungry', q('.card-list'));
    expect(button('Choose a tribe first').disabled).toBe(true);
    await tap('Firm Foundation', q('.panel'));
    await untilText('Seed changes');
    await tap('Send this play');
    await untilText('Sent: Living Water played Bird Is Hungry.');
    await untilText('1 of 4 tribes have played');
    // The next tribe that has not played is selected.
    expect(text()).toContain('Spiritual Fervour plays');

    await tap('Round 2', q('.pills'));
    await untilText('Round 2 of 3');
    await tap('Firm Foundation', q('section.top'));
    await tap('Shield of Faith', q('.card-list'));
    await untilText('Which attack is it answering?');
    expect(text()).toContain('Round 1: Living Water played Bird Is Hungry on Firm Foundation');
    await tap('Send this play');
    await untilText('Sent: Firm Foundation responded with Shield of Faith.');
    // A response does not count as the tribe's play for the round.
    await untilText('0 of 4 tribes have played');
    let s = await TestBed.inject(ApiService).getStandings();
    expect(s.tribes.find((t) => t.tribeId === 'T1')?.subtotal).toBe(542);
    expect(s.tribes.find((t) => t.tribeId === 'T3')?.subtotal).toBe(475);

    // Back to round 1, a tribe plays out of order; then undo it.
    await tap('Round 1', q('.pills'));
    await untilText('Round 1 of 3');
    const tribe = async (id: string) => (await TestBed.inject(ApiService).getStandings()).tribes.find((t) => t.tribeId === id)!;
    const before = await tribe('T4');
    await tap('Mighty Wind', q('section.top'));
    await tap('Photosynthesis', q('.card-list'));
    await untilText('Seed and fruit changes');
    await tap('Send this play');
    await untilText('Sent: Mighty Wind played Photosynthesis.');
    await untilText('2 of 4 tribes have played');
    // 25 seeds for a peach (the default; the mock's cards have no amounts): the fruit count and the bonus change.
    let mw = await tribe('T4');
    expect(mw.peaches).toBe(before.peaches + 1);
    expect(mw.subtotal).toBe(before.subtotal - DEFAULT_CARD_VALUES.photosynthesis);
    expect(mw.fruitBonus).not.toBe(before.fruitBonus);
    await tap('Undo last play');
    await untilText('Undone: the last play.');
    await untilText('1 of 4 tribes have played');
    mw = await tribe('T4');
    expect(mw.cards).toBe(0);
    expect(mw.peaches).toBe(before.peaches);

    // Thorn Trap: Firm Foundation only holds peaches, so the peach is chosen without a tap.
    await tap('Mighty Wind', q('section.top'));
    await tap('Thorn Trap', q('.card-list'));
    await untilText('Choose a tribe first');
    await tap('Firm Foundation', q('.panel'));
    await untilText('Which fruit does Firm Foundation lose?');
    await tap('Send this play');
    await untilText('Sent: Mighty Wind played Thorn Trap.');
    expect((await tribe('T3')).peaches).toBe(1);
    expect((await tribe('T4')).peaches).toBe(1);
    await tap('Undo last play');
    await untilText('Undone: the last play.');
    expect((await tribe('T3')).peaches).toBe(2);

    // Fruitful Exchange: Mighty Wind gives its orange (the only one) and takes Living Water's strawberry.
    await tap('Mighty Wind', q('section.top'));
    await tap('Fruitful Exchange', q('.card-list'));
    await tap('Living Water', q('.panel'));
    await untilText('Which fruit do you give?');
    await untilText('Choose a fruit first');
    await tap('Strawberry', q('.panel'));
    await tap('Send this play');
    await untilText('Sent: Mighty Wind played Fruitful Exchange.');
    mw = await tribe('T4');
    const lw = await tribe('T1');
    expect([mw.strawberries, mw.oranges]).toEqual([1, 0]);
    expect([lw.strawberries, lw.oranges]).toEqual([0, 1]);
    await tap('Undo last play');
    await untilText('Undone: the last play.');
    expect((await tribe('T4')).oranges).toBe(1);

    // ---- Board: Live on, a simulated play shows once ----
    await harness.navigateByUrl('/board');
    await untilText('Live off');
    vi.useFakeTimers();
    await tap('Live off');
    await vi.advanceTimersByTimeAsync(0);
    harness.detectChanges();
    expect(text()).toMatch(/Live, (checking )?every 6 seconds/);
    expect(q('[role="dialog"]')).toBeNull();
    mock.simulatePlay();
    await vi.advanceTimersByTimeAsync(6_000);
    harness.detectChanges();
    const dialog = q('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-label')).toMatch(/^Card played: /);
    expect(text()).toContain('Round 1 of 3');
    // Off and on again: nothing is replayed.
    dialog.click();
    await vi.advanceTimersByTimeAsync(1_000);
    await tap('Live on');
    await tap('Live off');
    await vi.advanceTimersByTimeAsync(6_000);
    harness.detectChanges();
    expect(q('[role="dialog"]')).toBeNull();
    await tap('Live on');
  }, 30_000);
  it('awards fruit ad hoc: a Day 2 cheer peach, then a Service 2 orange, with undo', async () => {
    await harness.navigateByUrl('/board');
    await untilText('Game master sign in');
    type('#username', 'grace');
    type('#pin', '1234');
    (q('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await untilText('Live off');
    const api = TestBed.inject(ApiService);
    const tribe = async (id: string) => (await api.getStandings()).tribes.find((t) => t.tribeId === id)!;
    const tiles = (n: number) => root().querySelectorAll('app-choice-tiles')[n] as HTMLElement;
    const t1 = await tribe('T1');

    // ---- Cheers, Day 2 (from a cheer row's link): no fruit picked, the place decides ----
    await harness.navigateByUrl('/fruits?reason=cheers2');
    await untilText('1st place a peach and 2nd a strawberry');
    expect((q('#fr-reason') as HTMLSelectElement).value).toBe('cheers2');
    await tap('Living Water', tiles(0));
    expect(button('Choose a fruit').disabled).toBe(true);
    await tap('Peach', tiles(1));
    await tap('Award fruit');
    await untilText('Saved: 1 peach for Living Water (Cheers: Day 2).');
    expect((await tribe('T1')).peaches).toBe(t1.peaches + 1);

    // ---- Service 2 picks the orange for you ----
    const reason = q('#fr-reason') as HTMLSelectElement;
    reason.value = 'service2';
    reason.dispatchEvent(new Event('change'));
    await untilText('3 oranges during Service 2');
    await tap('Firm Foundation', tiles(0));
    await tap('Award fruit');
    await untilText('Saved: 1 orange for Firm Foundation (Spiritual engagement: Day 2 Service 2).');
    const t3 = await tribe('T3');
    await tap('Undo last fruit award');
    await untilText('Undone:');
    expect((await tribe('T3')).oranges).toBe(t3.oranges - 1);
  });
});
