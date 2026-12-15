import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../auth.service';
import { API_ADAPTER, ApiAdapter } from './api-adapter';
import { ApiError } from './api-error';
import { ApiService } from './api.service';

describe('ApiService', () => {
  let sent: Record<string, unknown>[];
  let replies: (string | Error)[];

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sent = [];
    replies = [];
    const adapter: ApiAdapter = {
      post: async (body) => {
        sent.push(body);
        const r = replies.shift() ?? '{"ok":true,"data":{}}';
        if (r instanceof Error) throw r;
        return r;
      },
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), { provide: API_ADAPTER, useValue: adapter }],
    });
    TestBed.inject(AuthService).setSession({
      token: 'tok',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      username: 'grace',
      displayName: 'Grace',
    });
  });

  afterEach(() => vi.useRealTimers());

  it('puts action, token and requestId in the body', async () => {
    await TestBed.inject(ApiService).setDay(2, 'req-1');
    expect(sent[0]).toEqual({ action: 'setDay', day: 2, requestId: 'req-1', token: 'tok' });
  });

  it('retries BUSY and non-JSON replies with the same requestId', async () => {
    replies = ['{"ok":false,"error":{"code":"BUSY","message":"busy"}}', '<html>oops</html>', '{"ok":true,"data":{"day":3}}'];
    const p = TestBed.inject(ApiService).setDay(3, 'req-2');
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ day: 3 });
    expect(sent.map((b) => b['requestId'])).toEqual(['req-2', 'req-2', 'req-2']);
  });

  it('gives up after 3 tries with SERVER for non-JSON replies', async () => {
    replies = ['<html>', '<html>', '<html>'];
    const p = TestBed.inject(ApiService).setDay(1, 'req-3');
    const check = expect(p).rejects.toMatchObject({ code: 'SERVER' });
    await vi.runAllTimersAsync();
    await check;
    expect(sent.length).toBe(3);
  });

  it('does not retry other errors', async () => {
    replies = ['{"ok":false,"error":{"code":"CONFLICT","reason":"ALREADY_SCORED","message":"x"}}'];
    await expect(TestBed.inject(ApiService).setDay(1, 'r')).rejects.toBeInstanceOf(ApiError);
    expect(sent.length).toBe(1);
  });

  it('clears the session on SESSION_EXPIRED', async () => {
    replies = ['{"ok":false,"error":{"code":"SESSION_EXPIRED","message":"x"}}'];
    await expect(TestBed.inject(ApiService).getConfig()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    const auth = TestBed.inject(AuthService);
    expect(auth.signedIn()).toBe(false);
    expect(auth.expiredNotice()?.username).toBe('grace');
  });

  it('reads the standings with a POST and the token (no public GET since v1.1)', async () => {
    await TestBed.inject(ApiService).getStandings();
    expect(sent[0]).toMatchObject({ action: 'getStandings', token: 'tok' });
  });

  it('names the undo target by kind', async () => {
    const api = TestBed.inject(ApiService);
    await api.undoLast('adjustment', 'r1', 'AD1');
    await api.undoLast('award', 'r2', 'AW1');
    await api.undoLast('play', 'r3');
    expect(sent[0]).toMatchObject({ action: 'undoLast', kind: 'adjustment', adjustmentId: 'AD1' });
    expect(sent[1]).toMatchObject({ kind: 'award', awardId: 'AW1' });
    expect(sent[2]).toEqual({ action: 'undoLast', kind: 'play', requestId: 'r3', token: 'tok' });
  });

  it('does not retry getLive itself (Live mode backs off on its own)', async () => {
    replies = ['<html>'];
    await expect(TestBed.inject(ApiService).getLive(5)).rejects.toMatchObject({ code: 'SERVER' });
    expect(sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ action: 'getLive', sinceEventId: 5 });
  });
});
