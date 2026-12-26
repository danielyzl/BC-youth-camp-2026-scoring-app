import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_ADAPTER } from './core/api/api-adapter';
import { MockApiAdapter } from './core/api/mock-api.adapter';
import { AuthService } from './core/auth.service';
import { routes } from './app.routes';

/** Phase 1 check: every route renders with mock data. */
describe('routes on the mock adapter', () => {
  let harness: RouterTestingHarness;

  async function textOf(url: string, expected: string, timeoutMs = 4000): Promise<string> {
    await harness.navigateByUrl(url);
    const start = Date.now();
    let text = '';
    while (Date.now() - start < timeoutMs) {
      harness.detectChanges();
      text = (harness.routeNativeElement as HTMLElement).textContent ?? '';
      if (text.includes(expected)) return text;
      await new Promise((r) => setTimeout(r, 50));
    }
    return text;
  }

  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    const mock = new MockApiAdapter();
    mock.latencyMs = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(),
        { provide: API_ADAPTER, useValue: mock },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('shows Welcome without signing in', async () => {
    expect(await textOf('/', 'Game master sign in')).toContain('Mark 4:20');
  });

  it('sends every other route, the Board too, to Sign in when signed out', async () => {
    for (const url of ['/scores', '/fruits', '/cards', '/games', '/tally', '/board']) {
      await harness.navigateByUrl(url);
      expect(TestBed.inject(AuthService).signedIn()).toBe(false);
      expect((harness.routeNativeElement as HTMLElement).textContent).toContain('Game master sign in');
    }
  });

  it('renders every game master route after sign in', async () => {
    TestBed.inject(AuthService).setSession({
      token: `mock.grace.${Date.now() + 3600_000}`,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { username: 'grace', displayName: 'Grace' },
    });
    expect(await textOf('/scores', 'Spiritual Fervour')).toContain('Adjust points');
    expect(await textOf('/fruits', 'Peach')).toContain('Seeds are always awarded on Scores');
    expect(await textOf('/cards', 'Fruitful Exchange')).toContain('Not yet this round');
    expect(await textOf('/tally', 'Firm Foundation')).toContain('523');
    expect(await textOf('/games', 'Coming soon')).toContain('Coming soon');
    const board = await textOf('/board', 'Just in');
    expect(board).toContain('585');
    expect(board).toContain('Live off');
  }, 20_000);
});
