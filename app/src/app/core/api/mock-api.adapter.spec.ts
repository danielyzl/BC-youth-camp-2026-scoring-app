import { toActivity } from '../feed';
import { ApiErrorBody, FeedData, Standings } from '../types';
import { MockApiAdapter } from './mock-api.adapter';

/** The mock follows Backend/Code.gs (contract v1.4): these check the rules the screens depend on. */
describe('MockApiAdapter (contract v1.4)', () => {
  let mock: MockApiAdapter;
  let token: string;
  let n = 0;

  async function call<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<{ ok: boolean; data: T; error: ApiErrorBody; replayed?: boolean }> {
    return JSON.parse(await mock.post({ action, token, requestId: `req-${++n}`, ...body }));
  }

  beforeEach(async () => {
    sessionStorage.clear();
    mock = new MockApiAdapter();
    mock.latencyMs = 0;
    mock.reset();
    const r = JSON.parse(await mock.post({ action: 'signIn', username: ' GRACE ', pin: '0123' }));
    expect(r.data.user).toEqual({ username: 'grace', displayName: 'Grace' });
    token = r.data.token;
  });

  it('replays a write sent twice with the same requestId, without doing it again', async () => {
    const body = { action: 'adjustPoints', token, requestId: 'same-id', tribeId: 'T1', delta: 5, comment: 'Helping' };
    const first = JSON.parse(await mock.post(body));
    const again = JSON.parse(await mock.post(body));
    expect(again.replayed).toBe(true);
    expect(again.data.adjustmentId).toBe(first.data.adjustmentId);
    const feed = (await call<FeedData>('getFeed', { limit: 5 })).data;
    expect(feed.events.filter((e) => e.type === 'adjustment' && e.label.includes('+5')).length).toBe(1);
  });

  it('answers ALREADY_SCORED with the entity and its seeds, and overwrites only when asked', async () => {
    const results = [{ entityId: 'T1', seeds: 50 }];
    const refused = await call('awardSeeds', { gameId: 'D2_DIRTY', results });
    expect(refused.error).toMatchObject({ code: 'CONFLICT', reason: 'ALREADY_SCORED', entityId: 'T1', current: 100 });
    const done = await call<{ awardId: string; scored: string }>('awardSeeds', { gameId: 'D2_DIRTY', results, overwrite: true });
    expect(done.data.awardId).toMatch(/^AW\d+$/);
    expect(done.data.scored).toBe('full');
  });

  it('refuses to undo an award a later overwrite replaced, and brings it back when the overwrite is undone', async () => {
    const tally = async () => (await call<{ games: { gameId: string; points: Record<string, number> }[] }>('getTally')).data.games.find((g) => g.gameId === 'D2_DIRTY');
    const over = await call<{ awardId: string }>('awardSeeds', { gameId: 'D2_DIRTY', results: [{ entityId: 'T1', seeds: 1 }], overwrite: true });
    const older = (await call<FeedData>('getFeed', { limit: 100 })).data.events.find((e) => e.label === 'Scored Dirty Games' && (e.detail as { awardId: string }).awardId !== over.data.awardId);
    const olderId = (older?.detail as { awardId: string }).awardId;
    const refused = await call('undoLast', { kind: 'award', awardId: olderId });
    expect(refused.error).toMatchObject({ reason: 'LATER_AWARD_EXISTS', awardId: over.data.awardId });
    expect((await tally())?.points['T1']).toBe(1);
    const undo = await call('undoLast', { kind: 'award', awardId: over.data.awardId });
    expect(undo.data).toMatchObject({ kind: 'award', awardId: over.data.awardId, voided: true });
    expect((await tally())?.points['T1']).toBe(100);
  });

  it('undoes a fruit award with {kind, awardId, voided} and refuses fruit below 0', async () => {
    const award = await call<{ awardId: string }>('awardFruits', { awards: [{ tribeId: 'T4', fruit: 'strawberry', count: 2 }] });
    expect(award.data.awardId).toMatch(/^FR\d+$/);
    const undo = await call('undoLast', { kind: 'fruit' });
    expect(undo.data).toEqual({ kind: 'fruit', awardId: award.data.awardId, voided: true });
    const below = await call('awardFruits', { awards: [{ tribeId: 'T4', fruit: 'peach', count: -1 }] });
    expect(below.error).toMatchObject({ reason: 'NO_FRUIT', tribeId: 'T4', fruit: 'peach' });
  });

  it('checks NOT_ENOUGH_SEEDS on the effect row (seeds spent for a fruit)', async () => {
    const r = await call('playCard', {
      tribeId: 'T1', card: 'Photosynthesis',
      effects: [{ tribeId: 'T1', seeds: -100000, suggestedSeeds: -20, fruit: 'peach', fruitDelta: 1 }],
    });
    expect(r.error).toMatchObject({ code: 'CONFLICT', reason: 'NOT_ENOUGH_SEEDS', tribeId: 'T1', needed: 100000 });
  });

  it('refuses to undo a play that has responses unless voidResponses is sent', async () => {
    const attack = await call<{ playId: string }>('playCard', {
      tribeId: 'T1', card: 'Bird Is Hungry', targetTribeId: 'T3',
      effects: [{ tribeId: 'T1', seeds: 10, suggestedSeeds: 10 }, { tribeId: 'T3', seeds: -10, suggestedSeeds: -10 }],
    });
    const resp = await call<{ playId: string }>('playCard', {
      tribeId: 'T3', card: 'Shield of Faith', respondsToPlayId: attack.data.playId,
      effects: [{ tribeId: 'T3', seeds: 10, suggestedSeeds: 10 }, { tribeId: 'T1', seeds: -10, suggestedSeeds: -10 }],
    });
    const refused = await call('undoLast', { kind: 'play', playId: attack.data.playId });
    expect(refused.error).toMatchObject({ reason: 'HAS_RESPONSES', responseIds: [resp.data.playId] });
    const done = await call('undoLast', { kind: 'play', playId: attack.data.playId, voidResponses: true });
    expect(done.data).toMatchObject({ voided: true, voidedPlayIds: [attack.data.playId, resp.data.playId] });
  });

  it('marks undone entries in the activity made from getFeed', async () => {
    const adj = await call<{ adjustmentId: string }>('adjustPoints', { tribeId: 'T2', delta: -3, comment: 'Phones out' });
    expect(adj.data.adjustmentId).toMatch(/^ADJ\d+$/);
    await call('undoLast', { kind: 'adjustment' });
    const rows = toActivity((await call<FeedData>('getFeed', { limit: 100 })).data.events);
    const entry = rows.find((a) => a.refId === adj.data.adjustmentId);
    expect(entry).toMatchObject({ type: 'adjustment', tribeId: 'T2', delta: -3, comment: 'Phones out', voided: true });
    expect(rows.find((a) => a.type === 'adjustment' && a.refId !== adj.data.adjustmentId)?.voided).toBeUndefined();
  });

  it('sends standings in the contract shape', async () => {
    const s = (await call<Standings>('getStandings')).data;
    expect(s.tribes.map((t) => t.tribeId)).toEqual(['T1', 'T2', 'T3', 'T4']);
    expect(s.leaderboard[0]).toMatchObject({ position: 1, gapToLeader: 0 });
    expect(s.latestEvent.eventId).toBeGreaterThan(0);
    for (const t of s.tribes) expect(t.total).toBe(t.subtotal + t.fruitBonus + t.finale);
  });

  it('refuses a request without a valid token with SESSION_EXPIRED', async () => {
    token = 'nope';
    expect((await call('getStandings')).error.code).toBe('SESSION_EXPIRED');
  });
});
