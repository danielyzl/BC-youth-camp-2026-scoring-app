import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { computeTotals } from '../../domain/totals';
import { competitionRanks } from '../../domain/placings';
import { signedSeeds } from '../../shared/format';
import { cardIdOf } from '../cards';
import { FRUITS, PHOTOSYNTHESIS_COST, fruitChange, suggestEffects, toEffects } from '../../domain/card-play';
import {
  ACTIONS,
  ActivityEntry,
  ApiErrorBody,
  CardDay,
  CardEffect,
  CardPlay,
  Config,
  ConflictReason,
  ErrorCode,
  Fruit,
  GameRow,
  LiveData,
  LivePlay,
  ScoredStatus,
  Standings,
  Tally,
  TallyGame,
  TribeStanding,
  WRITE_ACTIONS,
} from '../types';
import { ApiAdapter } from './api-adapter';
import { MockEvent, MockPlay, MockState, createSeedState } from './mock-seed';

const STORAGE_KEY = 'ssk.mock-state.v11';
const MAX_WRONG_PINS = 10;
const LIVE_BATCH = 10;

/** Thrown inside a handler; turned into { ok: false, error }. */
class MockFail extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.message);
  }
}

function fail(code: ErrorCode, message: string, extra: Partial<ApiErrorBody> = {}): never {
  throw new MockFail({ code, message, ...extra });
}

function conflict(reason: ConflictReason, message: string): never {
  fail('CONFLICT', message, { reason });
}

/**
 * An in-browser stand-in for the Apps Script backend, following contract v1 plus the PROPOSED v1.1
 * changes (brief section 8). State is kept in sessionStorage, so a page reload keeps test writes;
 * clear site data to reset.
 *
 * Mock-only sign in: users "grace" and "sam" accept any 4-digit PIN (the real check is on the server;
 * no PIN is stored here). "demo-locked" is locked and "demo-inactive" is FORBIDDEN.
 * To try WRONG_PIN, start the PIN with 9 (mock rule only).
 *
 * Dev helper: `simulatePlay()` sends a random card play, so Live mode and the Board overlay can be
 * tried without the backend. In a mock build it is also on `window.sskMock.simulatePlay()`.
 */
@Injectable()
export class MockApiAdapter implements ApiAdapter {
  private state: MockState = this.load();
  /** Fake network delay in ms. Tests set 0. */
  latencyMs = environment.mockLatencyMs;

  constructor() {
    if (typeof window !== 'undefined') {
      (window as unknown as { sskMock?: unknown }).sskMock = { simulatePlay: () => this.simulatePlay() };
    }
  }

  /** Clear all mock data and start from the seed again (for tests). */
  reset(): void {
    this.state = createSeedState();
    this.save();
  }

  async post(body: Record<string, unknown>): Promise<string> {
    await delay(this.latencyMs);
    const requestId = typeof body['requestId'] === 'string' ? body['requestId'] : '';
    const replayed = requestId ? this.state.replies[requestId] : undefined;
    if (replayed) {
      const parsed = JSON.parse(replayed) as Record<string, unknown>;
      return JSON.stringify({ ...parsed, replayed: true });
    }
    const reply = this.handle(body);
    // Only successful writes are kept for replay: a refused one (e.g. SESSION_EXPIRED) can be sent again.
    if (requestId && WRITE_ACTIONS.has(String(body['action'])) && reply.startsWith('{"ok":true')) {
      this.state.replies[requestId] = reply;
      this.save();
    }
    return reply;
  }

  /**
   * Dev helper: a random tribe plays a random card that moves seeds, in the current round, as user "demo".
   * Returns the play row.
   */
  simulatePlay(): CardPlay {
    const s = this.state;
    const tribes = s.tribes.map((t) => t.tribeId);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
    const tribeId = pick(tribes);
    const card = pick(['Bird Is Hungry', 'Storms', 'Small Wither', 'Good Soil', 'Rains of Blessings', 'Photosynthesis']);
    const target = pick(tribes.filter((t) => t !== tribeId));
    const rows = this.standingsRows();
    const totals = Object.fromEntries(rows.map((t) => [t.tribeId, t.subtotal]));
    const today = Object.fromEntries(rows.map((t) => [t.tribeId, t.todaySeeds ?? 0]));
    const fruit = Object.fromEntries(rows.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    const def = s.cardDefs.find((d) => d.card === card);
    const needsTarget = def?.targetType === 'pick' || def?.targetType === 'other';
    const sug = suggestEffects(card, tribeId, needsTarget ? target : null, totals, today, fruit);
    return this.playCard(
      {
        tribeId,
        card,
        targetTribeId: needsTarget ? target : undefined,
        effects: toEffects(sug.lines.map((l) => ({ ...l, suggestedSeeds: l.seeds })), sug.fruits),
      },
      'demo',
    );
  }

  // ---------------------------------------------------------------------------

  private handle(body: Record<string, unknown>): string {
    try {
      const data = this.dispatch(String(body['action'] ?? ''), body);
      return JSON.stringify({ ok: true, data });
    } catch (err) {
      if (err instanceof MockFail) return JSON.stringify({ ok: false, error: err.body });
      return JSON.stringify({ ok: false, error: { code: 'SERVER', message: String(err) } });
    }
  }

  private dispatch(action: string, b: Record<string, unknown>): unknown {
    if (action === ACTIONS.signIn) return this.signIn(b);
    const user = this.checkToken(b['token']);
    switch (action) {
      case ACTIONS.signOut:
        return {};
      case ACTIONS.getConfig:
        return this.config();
      case ACTIONS.getStandings:
        return this.standings();
      case ACTIONS.getTally:
        return this.tally(Number(b['activityLimit'] ?? 50));
      case ACTIONS.setDay: {
        const day = Number(b['day']);
        if (![1, 2, 3, 4].includes(day)) fail('VALIDATION', 'Day must be 1 to 4.');
        this.state.day = day;
        this.save();
        return { day };
      }
      case ACTIONS.awardSeeds:
        return this.awardSeeds(b, user);
      case ACTIONS.awardFruits:
        return this.awardFruits(b, user);
      case ACTIONS.undoLast:
        return this.undoLast(b, user);
      case ACTIONS.adjustPoints:
        return this.adjustPoints(b, user);
      case ACTIONS.getCardDay:
        return this.cardDay(Number(b['day'] ?? this.state.day));
      case ACTIONS.setCardRound:
        return this.setCardRound(b);
      case ACTIONS.playCard:
        return this.playCard(b, user);
      case ACTIONS.getLive:
        return this.live(b['sinceEventId']);
      default:
        return fail('VALIDATION', `Unknown action: ${action}`);
    }
  }

  // ---- Sign in ----

  private signIn(b: Record<string, unknown>) {
    const username = String(b['username'] ?? '').trim().toLowerCase();
    const pin = String(b['pin'] ?? '');
    const user = this.state.users.find((u) => u.username === username);
    if (!user) fail('UNKNOWN_USER', 'That username is not on the list. Check the spelling.');
    if (!user.active) fail('FORBIDDEN', 'This account is not active. Ask an organizer.');
    if (user.wrongPins >= MAX_WRONG_PINS) fail('LOCKED', 'This account is locked. Ask an organizer to unlock it.');
    if (!/^\d{4}$/.test(pin)) fail('VALIDATION', 'The PIN has 4 digits.');
    if (pin.startsWith('9')) {
      user.wrongPins++;
      this.save();
      const triesLeft = MAX_WRONG_PINS - user.wrongPins;
      if (triesLeft <= 0) fail('LOCKED', 'This account is locked. Ask an organizer to unlock it.');
      fail('WRONG_PIN', 'Wrong PIN.', { triesLeft });
    }
    user.wrongPins = 0;
    this.save();
    const expiresAt = new Date(Date.now() + this.state.tokenHours * 3600_000).toISOString();
    // Stateless mock token, so it survives a reload of the mock state.
    const token = `mock.${user.username}.${Date.parse(expiresAt)}`;
    return { token, expiresAt, username: user.username, displayName: user.displayName };
  }

  private checkToken(token: unknown): string {
    const parts = typeof token === 'string' ? token.split('.') : [];
    const ok = parts.length === 3 && parts[0] === 'mock' && Number(parts[2]) > Date.now();
    if (!ok) fail('SESSION_EXPIRED', 'Your session ended. Sign in again.');
    const user = this.state.users.find((u) => u.username === parts[1]);
    if (user && !user.active) fail('FORBIDDEN', 'This account is not active. Ask an organizer.');
    return parts[1];
  }

  // ---- Reads ----

  private config(): Config {
    const s = this.state;
    return {
      day: s.day,
      tribes: s.tribes,
      groups: s.groups,
      games: s.games.map((g) => ({ ...g, scored: this.scored(g.gameId) })),
      presets: s.presets,
      fruitRates: s.fruitRates,
      cardDefs: s.cardDefs,
      cardRoundsPerDay: s.cardRoundsPerDay,
      tokenHours: s.tokenHours,
    };
  }

  private activeAward(gameId: string) {
    return this.state.awards.find((a) => a.gameId === gameId && !a.voided);
  }

  private scored(gameId: string): ScoredStatus {
    const row = this.state.games.find((g) => g.gameId === gameId);
    if (row?.rowType === 'container') {
      const stations = this.state.games.filter((g) => g.parentId === gameId);
      const done = stations.filter((g) => this.activeAward(g.gameId)).length;
      return done === 0 ? 'none' : done === stations.length ? 'full' : 'partial';
    }
    return this.activeAward(gameId) ? 'full' : 'none';
  }

  /** Seeds per tribe for one game row (group results summed into their tribe). */
  private tribePts(gameId: string): Record<string, number> {
    const pts: Record<string, number> = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, 0]));
    const row = this.state.games.find((g) => g.gameId === gameId);
    const ids = row?.rowType === 'container'
      ? this.state.games.filter((g) => g.parentId === gameId).map((g) => g.gameId)
      : [gameId];
    for (const id of ids) {
      for (const r of this.activeAward(id)?.results ?? []) {
        const tribeId = this.tribeOf(r.entityId);
        pts[tribeId] = (pts[tribeId] ?? 0) + r.seeds;
      }
    }
    return pts;
  }

  private tribeOf(entityId: string): string {
    return this.state.groups.find((g) => g.groupId === entityId)?.tribeId ?? entityId;
  }

  private standingsRows(): TribeStanding[] {
    const s = this.state;
    const sumBy = (category: GameRow['category']) => {
      const out: Record<string, number> = {};
      for (const g of s.games.filter((x) => x.category === category && x.rowType === 'game')) {
        for (const [t, v] of Object.entries(this.tribePts(g.gameId))) out[t] = (out[t] ?? 0) + v;
      }
      return out;
    };
    const games = sumBy('game');
    const daily = sumBy('daily');
    const finale = sumBy('finale');
    const today = this.todaySeeds();

    const rows = s.tribes.map((t) => {
      const cards = s.plays
        .filter((p) => p.status === 'Applied')
        .flatMap((p) => p.effects)
        .filter((e) => e.tribeId === t.tribeId)
        .reduce((a, e) => a + e.seeds, 0);
      const adjustments = s.adjustments
        .filter((a) => !a.voided && a.tribeId === t.tribeId)
        .reduce((a, x) => a + x.delta, 0);
      const fruits = this.fruitCounts(t.tribeId);
      const totals = computeTotals(
        {
          games: games[t.tribeId] ?? 0,
          daily: daily[t.tribeId] ?? 0,
          cards,
          adjustments,
          finale: finale[t.tribeId] ?? 0,
          fruits,
        },
        s.fruitRates,
      );
      return {
        tribeId: t.tribeId,
        name: t.name,
        games: games[t.tribeId] ?? 0,
        daily: daily[t.tribeId] ?? 0,
        cards,
        adjustments,
        subtotal: totals.subtotal,
        todaySeeds: today[t.tribeId] ?? 0,
        grapes: fruits.grape,
        apples: fruits.apple,
        watermelons: fruits.watermelon,
        multiplier: totals.multiplier,
        fruitBonus: totals.bonus,
        finale: finale[t.tribeId] ?? 0,
        total: totals.total,
        rank: 0,
        position: 0,
        gap: 0,
      };
    });
    const ranks = competitionRanks(rows.map((r) => r.total));
    rows.forEach((r, i) => (r.rank = ranks[i]));
    rows.sort((a, b) => a.rank - b.rank || a.tribeId.localeCompare(b.tribeId));
    const leader = rows[0]?.total ?? 0;
    // gap: seeds behind the leader (the backend's exact meaning may differ).
    rows.forEach((r, i) => ((r.position = i + 1), (r.gap = leader - r.total)));
    return rows;
  }

  /** A tribe's fruit: fruit awards plus fruit changes from applied card plays (v1.2). */
  private fruitCounts(tribeId: string): Record<Fruit, number> {
    const s = this.state;
    const out = { grape: 0, apple: 0, watermelon: 0 } as Record<Fruit, number>;
    for (const r of s.fruits.filter((x) => x.tribeId === tribeId)) out[r.fruit] += r.count;
    for (const p of s.plays.filter((x) => x.status === 'Applied')) {
      for (const e of p.effects) if (e.tribeId === tribeId && e.fruit && e.fruitDelta) out[e.fruit] += e.fruitDelta;
    }
    return out;
  }

  /** v1.2 todaySeeds: game seeds and daily points from today's (camp day) games, per tribe. */
  private todaySeeds(): Record<string, number> {
    const s = this.state;
    const out: Record<string, number> = Object.fromEntries(s.tribes.map((t) => [t.tribeId, 0]));
    for (const g of s.games.filter((x) => x.day === s.day && x.rowType === 'game' && (x.category === 'game' || x.category === 'daily'))) {
      for (const [t, v] of Object.entries(this.tribePts(g.gameId))) out[t] = (out[t] ?? 0) + v;
    }
    return out;
  }

  private standings(): Standings {
    const latest = this.state.activity[this.state.activity.length - 1] ?? null;
    return {
      updatedAt: new Date().toISOString(),
      day: this.state.day,
      tribes: this.standingsRows(),
      latestEvent: latest
        ? { eventId: latest.eventId, type: latest.type, at: latest.at, by: latest.by, label: latest.label }
        : null,
    };
  }

  /** Activity newest first, without the mock-only fields. */
  private sortedActivity(): ActivityEntry[] {
    return [...this.state.activity]
      .sort((a, b) => b.eventId - a.eventId)
      .map(({ eventId: _e, play: _p, ...entry }) => entry);
  }

  private tally(limit: number): Tally {
    const s = this.state;
    const games: TallyGame[] = s.games
      .filter((g) => g.parentId === null)
      .sort((a, b) => a.day - b.day || a.sort - b.sort)
      .map((g) => {
        const award = this.activeAward(g.gameId);
        let groupPts: Record<string, number> | null = null;
        if (g.mode === 'group' && award) {
          groupPts = Object.fromEntries(award.results.map((r) => [r.entityId, r.seeds]));
        }
        return {
          gameId: g.gameId,
          name: g.name,
          day: g.day,
          category: g.category,
          mode: g.mode,
          scored: this.scored(g.gameId),
          tribePts: this.tribePts(g.gameId),
          groupPts,
          awardedBy: award?.by ?? '',
          awardedAt: award?.at ?? '',
        };
      });
    return {
      updatedAt: new Date().toISOString(),
      day: s.day,
      tribes: this.standingsRows(),
      games,
      activity: this.sortedActivity().slice(0, limit),
    };
  }

  private cardDay(day: number): CardDay {
    const s = this.state;
    return {
      day,
      round: s.cardRound[day] ?? 1,
      rounds: s.cardRoundsPerDay,
      plays: s.plays.filter((p) => p.day === day).map(({ day: _d, ...p }) => p),
      todaySeeds: this.todaySeeds(),
    };
  }

  private live(since: unknown): LiveData {
    const latest = this.state.eventCounter;
    if (since === undefined || since === null || since === '') return { eventId: latest, events: [] };
    const after = Number(since);
    const events = this.state.activity
      .filter((e) => e.eventId > after)
      .sort((a, b) => a.eventId - b.eventId)
      .slice(-LIVE_BATCH)
      .map(({ refId: _r, day: _d, tribeId: _t, delta: _x, comment: _c, voided: _v, ...e }) => e);
    return { eventId: latest, events };
  }

  // ---- Writes: seeds, fruit, adjustments ----

  /** Append to the activity log and bump the live-feed counter. */
  private log(entry: ActivityEntry, play?: LivePlay): MockEvent {
    const e: MockEvent = { ...entry, eventId: ++this.state.eventCounter, ...(play ? { play } : {}) };
    this.state.activity.push(e);
    return e;
  }

  private awardSeeds(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const gameId = String(b['gameId'] ?? '');
    const row = s.games.find((g) => g.gameId === gameId);
    if (!row) fail('VALIDATION', 'Unknown game.');
    if (row.rowType === 'container') fail('VALIDATION', 'Choose a station to score.');
    const results = Array.isArray(b['results']) ? (b['results'] as { entityId: string; seeds: number }[]) : [];
    const needed = row.mode === 'group' ? s.groups.map((g) => g.groupId) : s.tribes.map((t) => t.tribeId);
    const got = results.map((r) => r.entityId).sort();
    if (got.join() !== [...needed].sort().join()) {
      fail('VALIDATION', `Send a result for all ${needed.length} ${row.mode === 'group' ? 'groups' : 'tribes'}.`);
    }
    if (results.some((r) => !Number.isInteger(r.seeds) || r.seeds < 0)) {
      fail('VALIDATION', 'Seeds must be whole numbers, 0 or more.');
    }
    if (this.activeAward(gameId)) conflict('ALREADY_SCORED', 'Already scored. Undo that award first.');

    const awardId = this.id('AW');
    const at = now();
    s.awards.push({ awardId, gameId, results: results.map((r) => ({ ...r })), by: user, at, voided: false });
    this.log({ type: 'award', at, by: user, label: `Seeds awarded for ${row.name}`, refId: awardId, day: s.day });
    this.save();
    return {
      awardId,
      gameId,
      mode: row.mode,
      tribeTotals: this.tribeTotals(),
      game: { ...row, scored: this.scored(gameId) },
    };
  }

  private tribeTotals(): Record<string, number> {
    return Object.fromEntries(this.standingsRows().map((t) => [t.tribeId, t.total]));
  }

  private awardFruits(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const gameId = String(b['gameId'] ?? '');
    const tribeId = String(b['tribeId'] ?? '');
    const fruit = String(b['fruit'] ?? '') as Fruit;
    const count = Number(b['count']);
    const row = s.games.find((g) => g.gameId === gameId);
    const tribe = s.tribes.find((t) => t.tribeId === tribeId);
    if (!row) fail('VALIDATION', 'Unknown game.');
    if (!tribe) fail('VALIDATION', 'Unknown tribe.');
    if (!['grape', 'apple', 'watermelon'].includes(fruit)) fail('VALIDATION', 'Unknown fruit.');
    if (!Number.isInteger(count) || count < 1) fail('VALIDATION', 'Count must be 1 or more.');
    const awardId = this.id('FR');
    const at = now();
    s.fruits.push({ awardId, gameId, tribeId, fruit, count, note: String(b['note'] ?? ''), by: user, at });
    const what = count === 1 ? cap(fruit) : `${count} ${fruit}s`;
    this.log({ type: 'fruit', at, by: user, label: `${what} awarded to ${tribe.name} for ${row.name}`, refId: awardId, day: s.day });
    this.save();
    return { awardId };
  }

  private adjustPoints(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const tribeId = String(b['tribeId'] ?? '');
    const delta = Number(b['delta']);
    const comment = String(b['comment'] ?? '').trim();
    const tribe = s.tribes.find((t) => t.tribeId === tribeId);
    if (!tribe) fail('VALIDATION', 'Unknown tribe.');
    if (!Number.isInteger(delta) || delta === 0) fail('VALIDATION', 'The adjustment must be a whole number, not 0.');
    if (comment.length < 3 || comment.length > 200) fail('VALIDATION', 'The reason needs 3 to 200 characters.');
    const adjustmentId = this.id('AD');
    const at = now();
    s.adjustments.push({ adjustmentId, day: s.day, tribeId, delta, comment, by: user, at, voided: false });
    this.log({
      type: 'adjustment', at, by: user, label: `Adjustment: ${tribe.name} ${signedSeeds(delta)}`, refId: adjustmentId,
      day: s.day, tribeId, delta, comment,
    });
    this.save();
    return { adjustmentId, tribeId, delta, tribeTotals: this.tribeTotals() };
  }

  /** "Last" means the latest entry written (row order), as in the sheet; not the latest timestamp. */
  private undoLast(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const kind = String(b['kind'] ?? '');
    const at = now();
    const reversal = (label: string, refId: string) =>
      this.log({ type: 'reversal', at, by: user, label, refId, day: s.day });

    if (kind === 'award') {
      const wanted = b['awardId'] ? String(b['awardId']) : null;
      const live = s.awards.filter((a) => !a.voided);
      const target = wanted ? live.find((a) => a.awardId === wanted) : live.at(-1);
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      target.voided = true;
      const entry = s.activity.find((e) => e.type === 'award' && e.refId === target.awardId);
      if (entry) entry.voided = true;
      const name = s.games.find((g) => g.gameId === target.gameId)?.name ?? target.gameId;
      reversal(`Award undone: ${name}`, target.awardId);
      this.save();
      return { undone: { kind: 'award', id: target.awardId } };
    }
    if (kind === 'fruit') {
      const reversed = new Set(s.fruits.filter((r) => r.reversalOf).map((r) => r.reversalOf));
      const target = s.fruits.filter((r) => !r.reversalOf && !reversed.has(r.awardId)).at(-1);
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      const awardId = this.id('FR');
      s.fruits.push({ ...target, awardId, count: -target.count, by: user, at, reversalOf: target.awardId });
      const entry = s.activity.find((e) => e.type === 'fruit' && e.refId === target.awardId);
      if (entry) entry.voided = true;
      const tribe = s.tribes.find((t) => t.tribeId === target.tribeId)?.name ?? target.tribeId;
      reversal(`Fruit award undone: ${cap(target.fruit)} for ${tribe}`, awardId);
      this.save();
      return { undone: { kind: 'fruit', id: target.awardId } };
    }
    if (kind === 'adjustment') {
      const wanted = b['adjustmentId'] ? String(b['adjustmentId']) : null;
      const live = s.adjustments.filter((a) => !a.voided);
      const target = wanted ? live.find((a) => a.adjustmentId === wanted) : live.at(-1);
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      target.voided = true;
      const entry = s.activity.find((e) => e.type === 'adjustment' && e.refId === target.adjustmentId);
      if (entry) entry.voided = true;
      const tribe = s.tribes.find((t) => t.tribeId === target.tribeId)?.name ?? target.tribeId;
      reversal(`Adjustment undone: ${tribe} ${signedSeeds(target.delta)}`, target.adjustmentId);
      this.save();
      return { undone: { kind: 'adjustment', id: target.adjustmentId } };
    }
    if (kind === 'play') {
      const target = s.plays.filter((p) => p.status === 'Applied').at(-1);
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      // Voiding the play takes back its seed and fruit changes (both are counted from applied plays).
      target.status = 'Voided';
      const entry = s.activity.find((e) => e.type === 'card' && e.refId === target.playId);
      if (entry) entry.voided = true;
      reversal(`Card play undone: ${entry?.label ?? target.card}`, target.playId);
      this.save();
      return { undone: { kind: 'play', id: target.playId } };
    }
    return fail('VALIDATION', 'Unknown undo kind.');
  }

  // ---- Writes: cards ----

  private setCardRound(b: Record<string, unknown>) {
    const s = this.state;
    const round = Number(b['round']);
    const day = Number(b['day'] ?? s.day);
    if (!Number.isInteger(round) || round < 1 || round > s.cardRoundsPerDay) {
      fail('VALIDATION', `Round must be 1 to ${s.cardRoundsPerDay}.`);
    }
    s.cardRound[day] = round;
    this.save();
    return { round };
  }

  private playCard(b: Record<string, unknown>, user: string): CardPlay {
    const s = this.state;
    const tribeId = String(b['tribeId'] ?? '');
    const card = String(b['card'] ?? '');
    const tribe = s.tribes.find((t) => t.tribeId === tribeId);
    const def = s.cardDefs.find((d) => d.card === card);
    if (!tribe) fail('VALIDATION', 'Unknown tribe.');
    if (!def) fail('VALIDATION', 'Unknown card.');
    const respondsTo = b['respondsToPlayId'] ? String(b['respondsToPlayId']) : null;
    let original: MockPlay | undefined;
    if (respondsTo) {
      original = s.plays.find((p) => p.playId === respondsTo && p.day === s.day && p.status === 'Applied');
      if (!original) fail('VALIDATION', 'That attack is not in today’s plays.');
    }
    let target: string | null = b['targetTribeId'] ? String(b['targetTribeId']) : null;
    if (!respondsTo && (def.targetType === 'pick' || def.targetType === 'other')) {
      if (!target || !s.tribes.some((t) => t.tribeId === target)) fail('VALIDATION', 'Choose a tribe.');
      if (target === tribeId) fail('VALIDATION', 'Choose another tribe.');
    } else if (!respondsTo) {
      target = null;
    }
    const rawEffects = Array.isArray(b['effects']) ? (b['effects'] as CardEffect[]) : [];
    if (rawEffects.some((e) => !s.tribes.some((t) => t.tribeId === e.tribeId) || !Number.isInteger(e.seeds))) {
      fail('VALIDATION', 'Seed changes must be whole numbers for known tribes.');
    }
    if (rawEffects.some((e) => e.fruit !== undefined && (!FRUITS.includes(e.fruit) || !Number.isInteger(e.fruitDelta)))) {
      fail('VALIDATION', 'A fruit change needs a known fruit and a whole number.');
    }
    const effects: CardEffect[] = rawEffects.map((e) => {
      const out: CardEffect = { tribeId: e.tribeId, seeds: e.seeds, suggestedSeeds: Number(e.suggestedSeeds ?? e.seeds) };
      if (e.fruit && e.fruitDelta) Object.assign(out, { fruit: e.fruit, fruitDelta: e.fruitDelta });
      return out;
    });
    const tribeName = (id: string) => s.tribes.find((t) => t.tribeId === id)?.name ?? id;
    // v1.2 server checks (the app blocks these first): a tribe cannot lose fruit it does not hold,
    // and Photosynthesis needs at least 20 seeds before the fruit bonus.
    if (cardIdOf(card) === 'photosynthesis') {
      const subtotal = this.standingsRows().find((t) => t.tribeId === tribeId)?.subtotal ?? 0;
      if (subtotal < PHOTOSYNTHESIS_COST) {
        conflict('NOT_ENOUGH_SEEDS', `${tribe.name} needs at least ${PHOTOSYNTHESIS_COST} seeds for Photosynthesis.`);
      }
    }
    for (const e of effects.filter((x) => x.fruit && (x.fruitDelta ?? 0) < 0)) {
      const lose = -effects
        .filter((x) => x.tribeId === e.tribeId && x.fruit === e.fruit && (x.fruitDelta ?? 0) < 0)
        .reduce((a, x) => a + (x.fruitDelta ?? 0), 0);
      if (this.fruitCounts(e.tribeId)[e.fruit as Fruit] < lose) {
        conflict('NO_FRUIT', `${tribeName(e.tribeId)} has no ${e.fruit} to lose.`);
      }
    }

    const playId = this.id('PL');
    const at = now();
    const row: MockPlay = {
      playId,
      day: s.day,
      round: s.cardRound[s.day] ?? 1,
      tribeId,
      card,
      targetTribeId: target,
      respondsToPlayId: respondsTo,
      enteredBy: user,
      enteredAt: at,
      status: 'Applied',
      effects,
    };
    s.plays.push(row);
    const name = (id: string | null) => s.tribes.find((t) => t.tribeId === id)?.name ?? '';
    const fruitText = effects
      .filter((e) => e.fruit && e.fruitDelta)
      .map((e) => `${name(e.tribeId)} ${fruitChange(e.fruitDelta as number, e.fruit as Fruit)}`)
      .join(', ');
    const label =
      (respondsTo
        ? `${tribe.name} responded with ${card}`
        : `${tribe.name} played ${card}${def.targetType === 'all' ? ' on all other tribes' : target ? ` on ${name(target)}` : ''}`) +
      (fruitText ? ` (${fruitText})` : '');
    const livePlay: LivePlay = {
      playId,
      tribeId,
      card,
      targetTribeId: target,
      blockedBy: null,
      effects: effects.map(({ tribeId: t, seeds, fruit, fruitDelta }) => ({ tribeId: t, seeds, ...(fruit ? { fruit, fruitDelta } : {}) })),
      round: row.round,
      respondsToPlayId: respondsTo,
    };
    this.log({ type: 'card', at, by: user, label, refId: playId, day: s.day }, livePlay);
    this.save();
    const { day: _d, ...play } = row;
    return play;
  }

  // ---- Storage ----

  private id(prefix: string): string {
    return `${prefix}${this.state.nextId++}`;
  }

  private load(): MockState {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as MockState;
    } catch {
      /* fall through to the seed */
    }
    return createSeedState();
  }

  private save(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage full or blocked: keep going in memory */
    }
  }
}

function now(): string {
  return new Date().toISOString();
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}
