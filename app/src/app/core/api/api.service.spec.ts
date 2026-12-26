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
      user: { username: 'grace', displayName: 'Grace' },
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

  it('retries BUSY only once', async () => {
    replies = ['{"ok":false,"error":{"code":"BUSY","message":"busy"}}', '{"ok":false,"error":{"code":"BUSY","message":"busy"}}'];
    const p = TestBed.inject(ApiService).setDay(1, 'req-b');
    const check = expect(p).rejects.toMatchObject({ code: 'BUSY' });
    await vi.runAllTimersAsync();
    await check;
    expect(sent.map((b) => b['requestId'])).toEqual(['req-b', 'req-b']);
  });

  it('gives up after 3 tries with RECONNECTING for non-JSON replies', async () => {
    replies = ['<html>', '<html>', '<html>'];
    const p = TestBed.inject(ApiService).setDay(1, 'req-3');
    const check = expect(p).rejects.toMatchObject({ code: 'RECONNECTING' });
    await vi.runAllTimersAsync();
    await check;
    expect(sent.length).toBe(3);
  });

  it('signs out and says access was removed on FORBIDDEN', async () => {
    replies = ['{"ok":false,"error":{"code":"FORBIDDEN","message":"Access was removed"}}'];
    await expect(TestBed.inject(ApiService).getStandings()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const auth = TestBed.inject(AuthService);
    expect(auth.signedIn()).toBe(false);
    expect(auth.expiredNotice()?.reason).toBe('forbidden');
  });

  it('keeps the session on a FORBIDDEN sign-in (account off or no PIN yet)', async () => {
    replies = ['{"ok":false,"error":{"code":"FORBIDDEN","message":"This account has no PIN yet"}}'];
    await expect(TestBed.inject(ApiService).signIn(' Gr ace ', '0123', 'r')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(sent[0]).toMatchObject({ action: 'signIn', username: 'grace', pin: '0123' });
    expect(sent[0]['token']).toBeUndefined();
    expect(TestBed.inject(AuthService).expiredNotice()).toBeNull();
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
    await api.undoLast({ kind: 'adjustment', adjustmentId: 'ADJ1' }, 'r1');
    await api.undoLast({ kind: 'award', awardId: 'AW1' }, 'r2');
    await api.undoLast({ kind: 'play' }, 'r3');
    await api.undoLast({ kind: 'fruit', awardId: 'FR4', adjustmentId: 'ignored' }, 'r4');
    expect(sent[0]).toMatchObject({ action: 'undoLast', kind: 'adjustment', adjustmentId: 'ADJ1' });
    expect(sent[1]).toMatchObject({ kind: 'award', awardId: 'AW1' });
    expect(sent[2]).toEqual({ action: 'undoLast', kind: 'play', requestId: 'r3', token: 'tok' });
    expect(sent[3]).toEqual({ action: 'undoLast', kind: 'fruit', awardId: 'FR4', requestId: 'r4', token: 'tok' });
  });

  it('sends fruit awards as one list', async () => {
    await TestBed.inject(ApiService).awardFruits(
      { gameId: 'D4_FINALE', awards: [{ tribeId: 'T1', fruit: 'peach', count: 1 }], note: 'Cheers & Energy' },
      'r5',
    );
    expect(sent[0]).toEqual({
      action: 'awardFruits', gameId: 'D4_FINALE', awards: [{ tribeId: 'T1', fruit: 'peach', count: 1 }],
      note: 'Cheers & Energy', requestId: 'r5', token: 'tok',
    });
  });

  it('does not retry getLive itself (Live mode backs off on its own)', async () => {
    replies = ['<html>'];
    await expect(TestBed.inject(ApiService).getLive(5)).rejects.toMatchObject({ code: 'RECONNECTING' });
    expect(sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ action: 'getLive', sinceEventId: 5 });
  });
});
