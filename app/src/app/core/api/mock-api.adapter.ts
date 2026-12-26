import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { computeTotals } from '../../domain/totals';
import { competitionRanks } from '../../domain/placings';
import { FRUITS, cardValuesFrom, suggestEffects, toEffects } from '../../domain/card-play';
import { FRUIT_PLURALS } from '../../domain/fruits';
import {
  ACTIONS,
  ApiErrorBody,
  CardDay,
  CardEffect,
  CardPlay,
  Config,
  ConflictReason,
  ErrorCode,
  EventType,
  FeedData,
  Fruit,
  FruitRates,
  GameRow,
  LatestEvent,
  LeaderboardRow,
  LiveData,
  ScoredStatus,
  Standings,
  Tally,
  TallyGame,
  TribeStanding,
  TribeTotals,
  WRITE_ACTIONS,
} from '../types';
import { ApiAdapter } from './api-adapter';
import { normalizeUsername } from './api.service';
import { MockEvent, MockLedgerRow, MockPlayRow, MockState, SEED_SCRIPT, createEmptyState } from './mock-seed';

const STORAGE_KEY = 'ssk.mock-state.v15';
const MAX_LIVE_EVENTS = 10;

/** Thrown inside a handler; turned into { ok: false, error }. */
class MockFail extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.message);
  }
}

function fail(code: ErrorCode, message: string, extra: Partial<ApiErrorBody> = {}): never {
  throw new MockFail({ code, message, ...extra });
}

function bad(message: string): never {
  fail('VALIDATION', message);
}

function conflict(reason: ConflictReason, message: string, extra: Partial<ApiErrorBody> = {}): never {
  fail('CONFLICT', message, { reason, ...extra });
}

/** What the next request should get instead of a real answer (dev helper, see failNext). */
type Failure = 'BUSY' | 'FORBIDDEN' | 'SESSION_EXPIRED' | 'SERVER' | 'html' | 'network';

/**
 * An in-browser stand-in for the Apps Script backend, following contract v1.4 (Backend/CONTRACT.md) and
 * Backend/Code.gs: one Ledger of seed and fruit rows, undo voids rows, an overwrite supersedes rows,
 * the same events, labels, replies and conflicts. State is kept in sessionStorage, so a page reload keeps
 * test writes; clear site data to reset.
 *
 * Mock-only sign in: users "grace" and "sam" accept any PIN of 4-12 characters (the real check is on the
 * server; no PIN is stored here). "demo-locked" is LOCKED, "demo-inactive" and "demo-nopin" are FORBIDDEN.
 * To try WRONG_PIN, start the PIN with 9 (mock rule only).
 *
 * Dev helpers, also on `window.sskMock` in a mock build:
 * - `simulatePlay()` sends a random card play, so Live mode and the Board overlay can be tried;
 * - `failNext('BUSY' | 'FORBIDDEN' | 'SESSION_EXPIRED' | 'SERVER' | 'html' | 'network', times = 1)` makes the
 *   next requests fail that way, to try the error handling ('html' is a non-JSON reply).
 */
@Injectable()
export class MockApiAdapter implements ApiAdapter {
  private state: MockState = this.load();
  /** Fake network delay in ms. Tests set 0. */
  latencyMs = environment.mockLatencyMs;
  /** Set while the seed script runs: the time and user its writes are stamped with. */
  private clock: { at: string; by: string } | null = null;
  private failures: Failure[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      (window as unknown as { sskMock?: unknown }).sskMock = {
        simulatePlay: () => this.simulatePlay(),
        failNext: (f: Failure, times = 1) => this.failNext(f, times),
      };
    }
  }

  /** Clear all mock data and start from the seed again (for tests). */
  reset(): void {
    this.state = this.seeded();
    this.failures = [];
    this.save();
  }

  /** Dev helper: the next `times` requests fail with this. */
  failNext(failure: Failure, times = 1): void {
    for (let i = 0; i < times; i++) this.failures.push(failure);
  }

  async post(body: Record<string, unknown>): Promise<string> {
    await delay(this.latencyMs);
    const failure = this.failures.shift();
    if (failure === 'network') throw new TypeError('Failed to fetch (mock)');
    if (failure === 'html') return '<!DOCTYPE html><html><body>Service unavailable (mock)</body></html>';
    if (failure) {
      const message = { BUSY: 'The server is busy, try again', FORBIDDEN: 'Access was removed. Ask an organizer', SESSION_EXPIRED: 'Sign in again', SERVER: 'Unexpected server error' }[failure];
      const extra = failure === 'FORBIDDEN' ? { reason: 'ACCESS_REMOVED' } : {};
      return JSON.stringify({ ok: false, error: { code: failure, message, ...extra } });
    }
    return this.handle(body);
  }

  /**
   * Dev helper: a random tribe plays a random card that moves seeds, in the current round, as user "demo".
   * Returns the play row.
   */
  simulatePlay(): CardPlay {
    const tribes = this.state.tribes.map((t) => t.tribeId);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
    const tribeId = pick(tribes);
    const card = pick(['Bird Is Hungry', 'Storms', 'Small Wither', 'Good Soil', 'Rains of Blessings (+50)']);
    const target = pick(tribes.filter((t) => t !== tribeId));
    const rows = this.standingsRows();
    const totals = Object.fromEntries(rows.map((t) => [t.tribeId, t.subtotal]));
    const today = Object.fromEntries(rows.map((t) => [t.tribeId, t.todaySeeds]));
    const fruit = Object.fromEntries(rows.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    const def = this.state.cards.find((d) => d.card === card);
    const needsTarget = def?.targetType === 'pick' || def?.targetType === 'other';
    const sug = suggestEffects(card, tribeId, needsTarget ? target : null, totals, today, fruit, [], {}, cardValuesFrom(this.state.cards));
    const effects = toEffects(sug.lines.map((l) => ({ ...l, suggestedSeeds: l.seeds })), sug.fruits);
    const play = this.playCard({ tribeId, card, targetTribeId: needsTarget ? target : undefined, effects }, 'demo');
    this.save();
    return play;
  }

  // ---------------------------------------------------------------------------

  private handle(body: Record<string, unknown>): string {
    const action = String(body['action'] ?? '');
    try {
      return JSON.stringify(this.route(action, body));
    } catch (err) {
      if (err instanceof MockFail) return JSON.stringify({ ok: false, error: err.body });
      return JSON.stringify({ ok: false, error: { code: 'SERVER', message: 'Unexpected server error' } });
    }
  }

  /** Like Code.gs doPost + route_ + withWrite_: auth, requestId replay, then the action. */
  private route(action: string, b: Record<string, unknown>): { ok: true; data: unknown; replayed?: true } {
    if (action === ACTIONS.signIn) return { ok: true, data: this.signIn(b) };
    const user = this.checkToken(b['token']);
    if (action === ACTIONS.signOut) return { ok: true, data: { signedOut: true, username: user } };
    if (!WRITE_ACTIONS.has(action)) return { ok: true, data: this.read(action, b) };
    const rid = b['requestId'];
    if (typeof rid !== 'string' || rid.length < 4 || rid.length > 80) bad('requestId is required (4-80 characters)');
    const kept = this.state.replies[rid];
    if (kept) return { ok: true, data: { ...(JSON.parse(kept) as object), replayed: true }, replayed: true };
    const data = this.write(action, b, user);
    this.state.replies[rid] = JSON.stringify(data);
    this.save();
    return { ok: true, data };
  }

  private read(action: string, b: Record<string, unknown>): unknown {
    switch (action) {
      case ACTIONS.getConfig:
        return this.config(b);
      case ACTIONS.getStandings:
        return this.standings();
      case ACTIONS.getTally:
        return this.tally(b);
      case ACTIONS.getCardDay:
        return this.cardDay(this.dayArg(b));
      case ACTIONS.getLive:
        return this.live(b);
      case ACTIONS.getFeed:
        return this.feed(b);
      default:
        return bad(`unknown action: ${action}`);
    }
  }

  private write(action: string, b: Record<string, unknown>, user: string): unknown {
    switch (action) {
      case ACTIONS.setDay:
        return this.setDay(b, user);
      case ACTIONS.awardSeeds:
        return this.awardSeeds(b, user);
      case ACTIONS.awardFruits:
        return this.awardFruits(b, user);
      case ACTIONS.adjustPoints:
        return this.adjustPoints(b, user);
      case ACTIONS.setCardRound:
        return this.setCardRound(b, user);
      case ACTIONS.playCard:
        return this.playCard(b, user);
      case ACTIONS.undoLast:
        return this.undoLast(b, user);
      default:
        return bad(`unknown action: ${action}`);
    }
  }

  // ---- Sign in ----

  private signIn(b: Record<string, unknown>) {
    // Change request 7: whitespace and case are ignored on both sides.
    const username = normalizeUsername(String(b['username'] ?? ''));
    if (!username || username.length > 40) bad('username must be 1-40 characters');
    const pin = typeof b['pin'] === 'string' ? b['pin'] : '';
    if (pin.length < 4 || pin.length > 12) bad('pin must be 4-12 characters');
    const user = this.state.users.find((u) => normalizeUsername(u.username) === username);
    if (!user) fail('UNKNOWN_USER', 'Unknown user');
    if (!user.active) fail('FORBIDDEN', 'This account is switched off', { reason: 'SWITCHED_OFF' });
    if (user.locked) fail('LOCKED', 'This account is locked. Ask an organizer to unlock it');
    if (!user.hasPin) fail('FORBIDDEN', 'This account has no PIN yet. Ask an organizer', { reason: 'NO_PIN' });
    if (pin.startsWith('9')) {
      user.failedAttempts++;
      if (user.failedAttempts >= this.state.maxPinTries) {
        user.locked = true;
        this.save();
        fail('LOCKED', 'Too many wrong PINs. This account is locked');
      }
      this.save();
      fail('WRONG_PIN', 'Wrong PIN', { triesLeft: this.state.maxPinTries - user.failedAttempts });
    }
    user.failedAttempts = 0;
    this.save();
    const expiresAt = new Date(Date.now() + this.state.tokenHours * 3600_000).toISOString();
    // Stateless mock token, so it survives a reload of the mock state.
    const token = `mock.${user.username}.${Date.parse(expiresAt)}`;
    return { token, expiresAt, user: { username: user.username, displayName: user.displayName } };
  }

  private checkToken(token: unknown): string {
    if (this.clock) return this.clock.by;
    const parts = typeof token === 'string' ? token.split('.') : [];
    const user = this.state.users.find((u) => u.username === parts[1]);
    if (parts.length !== 3 || parts[0] !== 'mock' || !user) fail('SESSION_EXPIRED', 'Sign in again');
    if (!user.active) fail('FORBIDDEN', 'Access was removed. Ask an organizer', { reason: 'ACCESS_REMOVED' });
    if (!(Number(parts[2]) > Date.now())) fail('SESSION_EXPIRED', 'Sign in again');
    return user.username;
  }

  // ---- Helpers ----

  private now(): string {
    return this.clock?.at ?? new Date().toISOString();
  }

  private latestEventId(): number {
    return this.state.events.at(-1)?.eventId ?? 0;
  }

  /** Batch ids like Code.gs: the prefix plus the id the coming event will get. */
  private batchId(prefix: string): string {
    return prefix + (this.latestEventId() + 1);
  }

  private addEvent(type: EventType, label: string, by: string, refId: string, detail: unknown, day = this.state.day): void {
    this.state.events.push({ eventId: this.latestEventId() + 1, at: this.now(), by, type, label, refId, day, detail });
  }

  private ledgerAdd(rows: Partial<MockLedgerRow>[], by: string, batchId: string): void {
    for (const r of rows) {
      this.state.ledger.push({
        entryId: `L${this.state.nextRow++}`,
        at: this.now(),
        day: r.day ?? this.state.day,
        category: r.category ?? 'game',
        gameId: r.gameId ?? '',
        batchId,
        tribeId: r.tribeId ?? '',
        groupId: r.groupId ?? '',
        seeds: r.seeds ?? 0,
        fruit: r.fruit ?? '',
        fruitCount: r.fruitCount ?? 0,
        status: 'Active',
        by,
        note: r.note ?? '',
        suggestedSeeds: r.suggestedSeeds ?? null,
        supersedes: r.supersedes ?? [],
      });
    }
  }

  private active(): MockLedgerRow[] {
    return this.state.ledger.filter((r) => r.status !== 'Voided');
  }

  private tribeName(id: string): string {
    return this.state.tribes.find((t) => t.tribeId === id)?.name ?? id;
  }

  private mustTribe(id: unknown, field: string): string {
    if (typeof id !== 'string' || !this.state.tribes.some((t) => t.tribeId === id)) bad(`${field} is not a known tribe`);
    return id;
  }

  private int(v: unknown, field: string, opts: { min?: number; max?: number; nonZero?: boolean } = {}): number {
    if (typeof v !== 'number' || !Number.isInteger(v)) bad(`${field} must be a whole number`);
    if (opts.nonZero && v === 0) bad(`${field} must not be 0`);
    if (opts.min !== undefined && v < opts.min) bad(`${field} must be at least ${opts.min}`);
    if (opts.max !== undefined && v > opts.max) bad(`${field} must be at most ${opts.max}`);
    return v;
  }

  private dayArg(b: Record<string, unknown>): number {
    return b['day'] === undefined || b['day'] === null ? this.state.day : this.int(b['day'], 'day', { min: 1, max: 4 });
  }

  private rates(): FruitRates {
    const r: FruitRates = { peach: 0, strawberry: 0, orange: 0 };
    for (const f of this.state.fruits) r[f.fruit] = f.bonusPerFruit;
    return r;
  }

  private gameRow(gameId: string): Omit<GameRow, 'scored'> | undefined {
    return this.state.games.find((g) => g.gameId === gameId);
  }

  // ---- Points (the per-game view) and Standings ----

  /**
   * Seeds per tribe or group for one game row, null where nothing is entered. Like the Sheet, only the mode's
   * own columns are filled (tribe or group), and a container's are always blank.
   */
  private inputs(gameId: string): Record<string, number | null> {
    const row = this.gameRow(gameId);
    const out: Record<string, number | null> = {};
    for (const t of this.state.tribes) out[t.tribeId] = null;
    for (const g of this.state.groups) out[g.groupId] = null;
    if (!row || row.rowType === 'container') return out;
    for (const r of this.active().filter((x) => x.gameId === gameId && x.category !== 'fruit')) {
      const key = row.mode === 'group' ? r.groupId : r.tribeId;
      if (key) out[key] = (out[key] ?? 0) + r.seeds;
    }
    return out;
  }

  /** Seeds per tribe (`T1_pts`...): a group game adds its two groups, a container adds its stations. */
  private points(gameId: string): Record<string, number> {
    const row = this.gameRow(gameId);
    const ids = row?.rowType === 'container'
      ? this.state.games.filter((g) => g.parentId === gameId).map((g) => g.gameId)
      : [gameId];
    const out: Record<string, number> = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, 0]));
    for (const r of this.active().filter((x) => ids.includes(x.gameId) && x.category !== 'fruit')) {
      out[r.tribeId] = (out[r.tribeId] ?? 0) + r.seeds;
    }
    return out;
  }

  private scored(gameId: string): ScoredStatus {
    const row = this.gameRow(gameId);
    if (!row) return 'none';
    // A container's comes from its stations: full when all are scored, partial when some are.
    if (row.rowType === 'container') {
      const stations = this.state.games.filter((g) => g.parentId === gameId).map((g) => this.scored(g.gameId));
      if (!stations.length) return 'none';
      if (stations.every((x) => x === 'full')) return 'full';
      return stations.some((x) => x !== 'none') ? 'partial' : 'none';
    }
    const live = this.active().filter((r) => r.gameId === gameId && r.category !== 'fruit');
    const needed = row.mode === 'group' ? this.state.groups.map((g) => g.groupId) : this.state.tribes.map((t) => t.tribeId);
    const have = needed.filter((id) => live.some((r) => (row.mode === 'group' ? r.groupId : r.tribeId) === id)).length;
    return have === 0 ? 'none' : have === needed.length ? 'full' : 'partial';
  }

  private fruitCounts(tribeId: string): Record<Fruit, number> {
    const out: Record<Fruit, number> = { peach: 0, strawberry: 0, orange: 0 };
    for (const r of this.active().filter((x) => x.tribeId === tribeId && x.fruit)) {
      out[r.fruit.toLowerCase() as Fruit] += r.fruitCount;
    }
    return out;
  }

  private todaySeeds(day: number): Record<string, number> {
    const out: Record<string, number> = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, 0]));
    for (const r of this.active().filter((x) => x.day === day && (x.category === 'game' || x.category === 'daily'))) {
      out[r.tribeId] = (out[r.tribeId] ?? 0) + r.seeds;
    }
    return out;
  }

  /** Tribes in tribe-number order, plus the leaderboard (ties: more game seeds, then the lower tribe number). */
  private standingsData(): { day: number; tribes: TribeStanding[]; leaderboard: LeaderboardRow[] } {
    const s = this.state;
    const sum = (tribeId: string, cat: MockLedgerRow['category']) =>
      this.active().filter((r) => r.tribeId === tribeId && r.category === cat).reduce((a, r) => a + r.seeds, 0);
    const today = this.todaySeeds(s.day);
    const rows: TribeStanding[] = s.tribes.map((t) => {
      const fruits = this.fruitCounts(t.tribeId);
      const parts = {
        games: sum(t.tribeId, 'game'),
        daily: sum(t.tribeId, 'daily'),
        cards: sum(t.tribeId, 'card'),
        adjustments: sum(t.tribeId, 'adjustment'),
        finale: sum(t.tribeId, 'finale'),
      };
      const totals = computeTotals({ ...parts, fruits }, this.rates());
      return {
        tribeId: t.tribeId,
        name: t.name,
        ...parts,
        subtotal: totals.subtotal,
        todaySeeds: today[t.tribeId] ?? 0,
        peaches: fruits.peach,
        strawberries: fruits.strawberry,
        oranges: fruits.orange,
        multiplier: Math.round(totals.multiplier * 10000) / 10000,
        fruitBonus: totals.bonus,
        total: totals.total,
        rank: 0,
        gapToLeader: 0,
      };
    });
    const ranks = competitionRanks(rows.map((r) => r.total));
    rows.forEach((r, i) => (r.rank = ranks[i]));
    const order = [...rows].sort((a, b) => b.total - a.total || b.games - a.games || a.tribeId.localeCompare(b.tribeId));
    const leader = order[0]?.total ?? 0;
    rows.forEach((r) => (r.gapToLeader = leader - r.total));
    const leaderboard = order.map((r, i) => ({ position: i + 1, tribeId: r.tribeId, name: r.name, total: r.total, gapToLeader: r.gapToLeader }));
    return { day: s.day, tribes: rows, leaderboard };
  }

  private standingsRows(): TribeStanding[] {
    return this.standingsData().tribes;
  }

  private totalsOf(tribeId: string): TribeTotals {
    const r = this.standingsRows().find((t) => t.tribeId === tribeId) as TribeStanding;
    return {
      games: r.games, daily: r.daily, cards: r.cards, adjustments: r.adjustments, subtotal: r.subtotal,
      fruitBonus: r.fruitBonus, finale: r.finale, total: r.total,
    };
  }

  private latestEvent(): LatestEvent {
    const e = this.state.events.at(-1);
    return e
      ? { eventId: e.eventId, type: e.type, label: e.label, at: e.at, by: e.by }
      : { eventId: 0, type: null, label: null, at: null, by: null };
  }

  // ---- Reads ----

  private config(b: Record<string, unknown>): Config {
    const s = this.state;
    const user = s.users.find((u) => u.username === this.checkToken(b['token']));
    return {
      eventName: s.eventName,
      currentDay: s.day,
      days: [1, 2, 3, 4],
      tokenHours: s.tokenHours,
      cardRoundsPerDay: s.cardRoundsPerDay,
      tribes: s.tribes,
      groups: s.groups,
      games: s.games.map((g) => ({ ...g, scored: this.scored(g.gameId) })),
      presets: s.presets,
      fruits: s.fruits,
      cards: s.cards,
      user: { username: user?.username ?? '', displayName: user?.displayName ?? '' },
      serverTime: this.now(),
    };
  }

  private standings(): Standings {
    const d = this.standingsData();
    return { ...d, latestEvent: this.latestEvent(), serverTime: this.now() };
  }

  private tally(b: Record<string, unknown>): Tally {
    const only = b['day'] === undefined || b['day'] === null ? null : this.int(b['day'], 'day', { min: 1, max: 4 });
    const games: TallyGame[] = this.state.games
      .filter((g) => only === null || g.day === only)
      .map((g) => ({
        gameId: g.gameId,
        day: g.day,
        category: g.category,
        parentId: g.parentId,
        rowType: g.rowType,
        mode: g.mode,
        name: g.name,
        scored: this.scored(g.gameId),
        points: this.points(g.gameId),
        inputs: this.inputs(g.gameId),
      }));
    const d = this.standingsData();
    return { day: d.day, games, tribes: d.tribes, leaderboard: d.leaderboard, latestEvent: this.latestEvent() };
  }

  private playRow(p: MockPlayRow): CardPlay {
    const def = this.state.cards.find((d) => d.card.toLowerCase() === p.card.toLowerCase());
    return {
      playId: p.playId,
      round: p.round,
      tribeId: p.tribeId,
      card: p.card,
      cardId: def?.cardId ?? '',
      targetTribeId: p.targetTribeId,
      respondsToPlayId: p.respondsToPlayId,
      enteredBy: p.by,
      enteredAt: p.at,
      status: p.status,
      effects: this.state.ledger
        .filter((e) => e.category === 'card' && e.batchId === p.playId)
        .map((e) => {
          const o: CardEffect = { tribeId: e.tribeId, seeds: e.seeds, suggestedSeeds: e.suggestedSeeds ?? e.seeds };
          if (e.fruit) Object.assign(o, { fruit: e.fruit.toLowerCase(), fruitDelta: e.fruitCount });
          return o;
        }),
    };
  }

  private cardDay(day: number): CardDay {
    const s = this.state;
    const today = this.todaySeeds(day);
    return {
      day,
      round: s.cardRound[day] ?? 1,
      rounds: s.cardRoundsPerDay,
      tribes: this.standingsRows().map((r) => ({
        tribeId: r.tribeId, subtotal: r.subtotal, todaySeeds: today[r.tribeId] ?? 0,
        peaches: r.peaches, strawberries: r.strawberries, oranges: r.oranges,
      })),
      plays: s.plays.filter((p) => p.day === day).map((p) => this.playRow(p)),
    };
  }

  private live(b: Record<string, unknown>): LiveData {
    const latest = this.latestEventId();
    if (b['sinceEventId'] === undefined || b['sinceEventId'] === null) return { eventId: latest, events: [], truncated: false };
    const since = this.int(b['sinceEventId'], 'sinceEventId', { min: 0 });
    let evs = this.state.events
      .filter((e) => e.eventId > since)
      .map((e) => ({
        eventId: e.eventId, type: e.type, at: e.at, by: e.by, label: e.label,
        ...(e.type === 'card' ? { play: e.detail as CardPlay } : {}),
      }));
    const truncated = evs.length > MAX_LIVE_EVENTS;
    if (truncated) evs = evs.slice(-MAX_LIVE_EVENTS);
    return { eventId: latest, events: evs, truncated };
  }

  private feed(b: Record<string, unknown>): FeedData {
    const limit = b['limit'] === undefined ? 30 : this.int(b['limit'], 'limit', { min: 1, max: 100 });
    let rows = this.state.events;
    if (b['beforeEventId'] !== undefined && b['beforeEventId'] !== null) {
      const before = this.int(b['beforeEventId'], 'beforeEventId', { min: 1 });
      rows = rows.filter((e) => e.eventId < before);
    }
    // types is applied before the limit.
    if (b['types'] !== undefined && b['types'] !== null) {
      if (!Array.isArray(b['types'])) bad('types must be an array of event types');
      const types = (b['types'] as unknown[]).map(String);
      rows = rows.filter((e) => types.includes(e.type));
    }
    return {
      eventId: this.latestEventId(),
      events: rows.slice(-limit).reverse().map((e) => ({
        eventId: e.eventId, type: e.type, at: e.at, by: e.by, label: e.label,
        day: typeof e.day === 'number' ? e.day : null,
        voided: this.isVoided(e),
        detail: e.detail ?? null,
      })),
    };
  }

  /** An award, fruit award or adjustment with no Active Ledger row left, or a Voided play. False for other types. */
  private isVoided(e: MockEvent): boolean {
    if (e.type === 'award' || e.type === 'fruit' || e.type === 'adjustment') {
      return !this.state.ledger.some((r) => r.batchId === e.refId && r.status !== 'Voided');
    }
    if (e.type === 'card') return this.state.plays.find((p) => p.playId === e.refId)?.status === 'Voided';
    return false;
  }

  // ---- Writes ----

  private setDay(b: Record<string, unknown>, user: string) {
    const day = this.int(b['day'], 'day', { min: 1, max: 4 });
    this.state.day = day;
    this.addEvent('day', `Day ${day} started`, user, '', { day });
    return { day };
  }

  private setCardRound(b: Record<string, unknown>, user: string) {
    const day = this.dayArg(b);
    const round = this.int(b['round'], 'round', { min: 1, max: this.state.cardRoundsPerDay });
    this.state.cardRound[day] = round;
    this.addEvent('round', `Card round ${round} (day ${day})`, user, '', { day, round });
    return { day, round };
  }

  private awardSeeds(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const gameId = typeof b['gameId'] === 'string' ? b['gameId'] : bad('gameId must be 1-40 characters');
    if (!Array.isArray(b['results']) || !b['results'].length) bad('results must be a non-empty list');
    const game = this.gameRow(gameId);
    if (!game) bad('gameId is not a known game');
    if (game.rowType === 'container') bad('gameId is a container, score one of its stations');
    const mode = game.mode;
    const valid = mode === 'group' ? s.groups.map((g) => g.groupId) : s.tribes.map((t) => t.tribeId);
    const live = this.active().filter((r) => r.gameId === gameId);
    const keyOf = (r: MockLedgerRow) => (mode === 'group' ? r.groupId : r.tribeId);
    const seen = new Set<string>();
    const results: { entityId: string; seeds: number }[] = [];
    const hitsOf: Record<string, MockLedgerRow[]> = {};
    (b['results'] as { entityId?: unknown; seeds?: unknown }[]).forEach((x, i) => {
      const f = `results[${i}]`;
      if (!x || typeof x.entityId !== 'string' || !valid.includes(x.entityId)) {
        bad(`${f}.entityId must be one of ${valid.join(', ')} for a ${mode}-scored game`);
      }
      if (seen.has(x.entityId)) bad(`${f}.entityId is repeated`);
      seen.add(x.entityId);
      const seeds = this.int(x.seeds, `${f}.seeds`);
      results.push({ entityId: x.entityId, seeds });
      const hits = live.filter((r) => keyOf(r) === x.entityId);
      hitsOf[x.entityId] = hits;
      if (hits.length && b['overwrite'] !== true) {
        conflict('ALREADY_SCORED', `${x.entityId} already has points for this game`, {
          gameId, entityId: x.entityId, current: hits.reduce((a, r) => a + r.seeds, 0),
        });
      }
    });
    const rows = results.map((x) => {
      const hits = hitsOf[x.entityId];
      hits.forEach((r) => (r.status = 'Voided'));
      const row: Partial<MockLedgerRow> = {
        day: game.day, category: game.category, gameId, seeds: x.seeds, supersedes: hits.map((r) => r.entryId),
      };
      if (mode === 'group') {
        row.groupId = x.entityId;
        row.tribeId = s.groups.find((g) => g.groupId === x.entityId)?.tribeId;
      } else {
        row.tribeId = x.entityId;
      }
      return row;
    });
    const awardId = this.batchId('AW');
    this.ledgerAdd(rows, user, awardId);
    this.addEvent('award', `Scored ${game.name}`, user, awardId, { awardId, gameId, results }, game.day);
    return { awardId, gameId, mode, results, gamePoints: this.points(gameId), scored: this.scored(gameId) };
  }

  private awardFruits(b: Record<string, unknown>, user: string) {
    if (!Array.isArray(b['awards']) || !b['awards'].length) bad('awards must be a non-empty list');
    const gameId = b['gameId'] ? String(b['gameId']) : '';
    const game = gameId ? this.gameRow(gameId) : undefined;
    if (gameId && !game) bad('gameId is not a known game');
    const note = b['note'] ? String(b['note']) : '';
    if (note.length > 200) bad('note must be 1-200 characters');
    const counts = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    const list = (b['awards'] as { tribeId?: unknown; fruit?: unknown; count?: unknown }[]).map((a, i) => {
      const f = `awards[${i}]`;
      const tribeId = this.mustTribe(a?.tribeId, `${f}.tribeId`);
      const fruit = String(a.fruit ?? '').toLowerCase() as Fruit;
      if (!FRUITS.includes(fruit)) bad(`${f}.fruit must be peach, strawberry or orange`);
      const count = this.int(a.count, `${f}.count`, { nonZero: true });
      counts[tribeId][fruit] += count;
      if (counts[tribeId][fruit] < 0) {
        conflict('NO_FRUIT', `${this.tribeName(tribeId)} does not have that many ${FRUIT_PLURALS[fruit]}`, { tribeId, fruit });
      }
      return { tribeId, fruit, count };
    });
    const awardId = this.batchId('FR');
    const day = game ? game.day : this.state.day;
    this.ledgerAdd(
      list.map((a) => ({ day, category: 'fruit' as const, gameId, tribeId: a.tribeId, fruit: cap(a.fruit), fruitCount: a.count, note })),
      user,
      awardId,
    );
    const label = 'Fruits: ' + list.map((a) => `${this.tribeName(a.tribeId)} ${a.count > 0 ? '+' : ''}${a.count} ${a.fruit}`).join(', ');
    this.addEvent('fruit', label, user, awardId, { awardId, gameId, awards: list }, day);
    const tribes = Object.fromEntries(
      this.standingsRows().map((r) => [r.tribeId, {
        peaches: r.peaches, strawberries: r.strawberries, oranges: r.oranges, multiplier: r.multiplier, fruitBonus: r.fruitBonus, total: r.total,
      }]),
    );
    return { awardId, gameId, awards: list, tribes };
  }

  private adjustPoints(b: Record<string, unknown>, user: string) {
    const tribeId = this.mustTribe(b['tribeId'], 'tribeId');
    const delta = this.int(b['delta'], 'delta', { nonZero: true });
    const comment = typeof b['comment'] === 'string' ? b['comment'].trim() : '';
    if (comment.length < 3 || comment.length > 200) bad('comment must be 3-200 characters');
    const adjustmentId = this.batchId('ADJ');
    this.ledgerAdd([{ category: 'adjustment', tribeId, seeds: delta, note: comment }], user, adjustmentId);
    this.addEvent('adjustment', `Adjustment: ${this.tribeName(tribeId)} ${delta > 0 ? '+' : ''}${delta}`, user, adjustmentId,
      { adjustmentId, tribeId, delta, comment });
    return { adjustmentId, tribeId, delta, totals: this.totalsOf(tribeId) };
  }

  private playCard(b: Record<string, unknown>, user: string): CardPlay {
    const s = this.state;
    const tribeId = this.mustTribe(b['tribeId'], 'tribeId');
    const ref = String(b['card'] ?? '').toLowerCase();
    const def = s.cards.find((d) => d.card.toLowerCase() === ref || d.cardId.toLowerCase() === ref);
    if (!def) bad('card is not a known card');
    const day = this.dayArg(b);
    let target: string | null = null;
    if (def.targetType === 'none' || def.targetType === 'all') {
      if (b['targetTribeId'] !== undefined && b['targetTribeId'] !== null) bad(`targetTribeId is not allowed for ${def.card}`);
    } else {
      target = this.mustTribe(b['targetTribeId'], 'targetTribeId');
      if (target === tribeId) bad('targetTribeId must be a different tribe');
    }
    let resp: MockPlayRow | undefined;
    if (b['respondsToPlayId'] !== undefined && b['respondsToPlayId'] !== null) {
      resp = s.plays.find((p) => p.playId === String(b['respondsToPlayId']));
      if (!resp || resp.status !== 'Applied' || resp.day !== day) bad('respondsToPlayId must be a non-voided play of the same day');
    }
    if (!Array.isArray(b['effects'])) bad('effects must be a list');
    const counts = Object.fromEntries(s.tribes.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    const spend: Record<string, number> = {};
    const effects: CardEffect[] = (b['effects'] as Record<string, unknown>[]).map((e, i) => {
      const f = `effects[${i}]`;
      if (!e || typeof e !== 'object') bad(`${f} must be an object`);
      const et = this.mustTribe(e['tribeId'], `${f}.tribeId`);
      const seeds = this.int(e['seeds'], `${f}.seeds`);
      const sug = e['suggestedSeeds'] === undefined || e['suggestedSeeds'] === null ? seeds : this.int(e['suggestedSeeds'], `${f}.suggestedSeeds`);
      const o: CardEffect = { tribeId: et, seeds, suggestedSeeds: sug };
      const hasF = e['fruit'] !== undefined && e['fruit'] !== null && e['fruit'] !== '';
      const hasD = e['fruitDelta'] !== undefined && e['fruitDelta'] !== null;
      if (hasF !== hasD) bad(`${f} needs both fruit and fruitDelta`);
      if (hasF) {
        const fruit = String(e['fruit']).toLowerCase() as Fruit;
        if (!FRUITS.includes(fruit)) bad(`${f}.fruit must be peach, strawberry or orange`);
        o.fruit = fruit;
        o.fruitDelta = this.int(e['fruitDelta'], `${f}.fruitDelta`, { nonZero: true });
        counts[et][fruit] += o.fruitDelta;
        if (o.fruitDelta > 0 && seeds < 0) spend[et] = (spend[et] ?? 0) - seeds;
      }
      return o;
    });
    for (const o of effects) {
      if (o.fruit && counts[o.tribeId][o.fruit] < 0) {
        conflict('NO_FRUIT', `${this.tribeName(o.tribeId)} does not have that ${o.fruit}`, { tribeId: o.tribeId, fruit: o.fruit });
      }
    }
    for (const [sid, needed] of Object.entries(spend)) {
      const sub = this.standingsRows().find((t) => t.tribeId === sid)?.subtotal ?? 0;
      if (sub < needed) {
        conflict('NOT_ENOUGH_SEEDS', `${this.tribeName(sid)} needs ${needed} seeds but has ${sub}`, { tribeId: sid, needed, subtotal: sub });
      }
    }
    const row: MockPlayRow = {
      playId: `P${s.nextRow++}`,
      round: s.cardRound[day] ?? 1,
      at: this.now(),
      day,
      tribeId,
      card: def.card,
      targetTribeId: target,
      status: 'Applied',
      by: user,
      respondsToPlayId: resp?.playId ?? null,
    };
    s.plays.push(row);
    if (effects.length) {
      this.ledgerAdd(
        effects.map((o) => ({
          day, category: 'card' as const, tribeId: o.tribeId, seeds: o.seeds, suggestedSeeds: o.suggestedSeeds,
          fruit: o.fruit ? cap(o.fruit) : '', fruitCount: o.fruit ? o.fruitDelta : 0,
        })),
        user,
        row.playId,
      );
    }
    const play = this.playRow(row);
    const label = resp
      ? `${this.tribeName(tribeId)} responded with ${def.card}`
      : `${this.tribeName(tribeId)} played ${def.card}${target ? ` on ${this.tribeName(target)}` : ''}`;
    this.addEvent('card', label, user, row.playId, play, day);
    return play;
  }

  // ---- Undo ----

  private undoLast(b: Record<string, unknown>, user: string) {
    switch (b['kind']) {
      case 'award':
        return this.undoAward(b, user);
      case 'fruit':
        return this.undoFruit(b, user);
      case 'adjustment':
        return this.undoAdjustment(b, user);
      case 'play':
        return this.undoPlay(b, user);
      default:
        return bad('kind must be award, fruit, adjustment or play');
    }
  }

  /** The batch to undo: the named one, or the newest with a live row. */
  private pickBatch(prefix: string, named: unknown): MockLedgerRow[] {
    const batches = new Map<string, MockLedgerRow[]>();
    for (const r of this.state.ledger) {
      if (!r.batchId.startsWith(prefix)) continue;
      batches.set(r.batchId, [...(batches.get(r.batchId) ?? []), r]);
    }
    if (named) {
      const rows = batches.get(String(named));
      if (!rows) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
      return rows;
    }
    const ids = [...batches.keys()].reverse();
    const id = ids.find((k) => batches.get(k)?.some((r) => r.status !== 'Voided'));
    if (!id) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
    return batches.get(id) as MockLedgerRow[];
  }

  private undoAward(b: Record<string, unknown>, user: string) {
    const rows = this.pickBatch('AW', b['awardId']);
    const target = rows[0].batchId;
    const ids = rows.map((r) => r.entryId);
    const later = this.active().find((r) => r.supersedes.some((x) => ids.includes(x)));
    if (later) conflict('LATER_AWARD_EXISTS', 'A later award replaced this one, undo that one first', { awardId: later.batchId });
    const live = rows.filter((r) => r.status !== 'Voided');
    if (!live.length) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
    const gameId = rows[0].gameId;
    for (const r of live) {
      r.status = 'Voided';
      for (const old of this.state.ledger.filter((o) => r.supersedes.includes(o.entryId))) old.status = 'Active';
    }
    this.addEvent('undo', `Undid scoring of ${this.gameRow(gameId)?.name ?? gameId}`, user, target, { kind: 'award', awardId: target });
    return { kind: 'award', awardId: target, gameId, voided: true };
  }

  private undoFruit(b: Record<string, unknown>, user: string) {
    const rows = this.pickBatch('FR', b['awardId']);
    const target = rows[0].batchId;
    const live = rows.filter((r) => r.status !== 'Voided');
    if (!live.length) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
    const counts = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    for (const r of live) {
      const f = r.fruit.toLowerCase() as Fruit;
      counts[r.tribeId][f] -= r.fruitCount;
      if (counts[r.tribeId][f] < 0) {
        conflict('NO_FRUIT', `Undoing would leave ${this.tribeName(r.tribeId)} below 0 ${f}`, { tribeId: r.tribeId, fruit: f });
      }
    }
    live.forEach((r) => (r.status = 'Voided'));
    const what = live.map((r) => `${this.tribeName(r.tribeId)} ${r.fruitCount > 0 ? '+' : ''}${r.fruitCount} ${r.fruit.toLowerCase()}`).join(', ');
    this.addEvent('undo', `Undid fruit award: ${what}`, user, target, { kind: 'fruit', awardId: target });
    return { kind: 'fruit', awardId: target, voided: true };
  }

  private undoAdjustment(b: Record<string, unknown>, user: string) {
    const rows = this.pickBatch('ADJ', b['adjustmentId']);
    const target = rows[0].batchId;
    const live = rows.filter((r) => r.status !== 'Voided');
    if (!live.length) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
    const tribeId = live[0].tribeId;
    live.forEach((r) => (r.status = 'Voided'));
    this.addEvent('undo', `Undid adjustment for ${this.tribeName(tribeId)} (${live[0].seeds})`, user, target,
      { kind: 'adjustment', adjustmentId: target });
    return { kind: 'adjustment', adjustmentId: target, tribeId, voided: true, totals: this.totalsOf(tribeId) };
  }

  private undoPlay(b: Record<string, unknown>, user: string) {
    const active = this.state.plays.filter((p) => p.status === 'Applied');
    let target: MockPlayRow | undefined;
    if (b['playId']) {
      target = active.find((p) => p.playId === String(b['playId']));
      if (!target) bad('playId is not an active play');
    } else {
      target = active.at(-1);
    }
    if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo');
    // The play and every response to it (and responses to those).
    const set = [target];
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of active) {
        if (!set.includes(p) && set.some((x) => x.playId === p.respondsToPlayId)) {
          set.push(p);
          grew = true;
        }
      }
    }
    if (set.length > 1 && b['voidResponses'] !== true) {
      conflict('HAS_RESPONSES', 'This play has responses', { responseIds: set.slice(1).map((p) => p.playId) });
    }
    const ids = set.map((p) => p.playId);
    const effRows = this.active().filter((e) => e.category === 'card' && ids.includes(e.batchId));
    const counts = Object.fromEntries(this.state.tribes.map((t) => [t.tribeId, this.fruitCounts(t.tribeId)]));
    for (const e of effRows.filter((x) => x.fruit)) counts[e.tribeId][e.fruit.toLowerCase() as Fruit] -= e.fruitCount;
    for (const [tid, c] of Object.entries(counts)) {
      for (const [f, n] of Object.entries(c)) {
        if (n < 0) conflict('NO_FRUIT', `Undoing would leave ${this.tribeName(tid)} below 0 ${f}`, { tribeId: tid, fruit: f as Fruit });
      }
    }
    effRows.forEach((e) => (e.status = 'Voided'));
    set.forEach((p) => (p.status = 'Voided'));
    const label = `Undid ${this.tribeName(target.tribeId)} ${target.card}${set.length > 1 ? ` and ${set.length - 1} response(s)` : ''}`;
    this.addEvent('undo', label, user, target.playId, { kind: 'play', playIds: ids });
    return { kind: 'play', playId: target.playId, voidedPlayIds: ids, voided: true };
  }

  // ---- Storage ----

  /** The empty Sheet plus the demo history, written through the actions above. */
  private seeded(): MockState {
    this.state = createEmptyState();
    for (const step of SEED_SCRIPT) {
      this.clock = { at: step.at, by: step.by };
      try {
        this.write(step.action, step.body, step.by);
      } finally {
        this.clock = null;
      }
    }
    return this.state;
  }

  private load(): MockState {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as MockState;
    } catch {
      /* fall through to the seed */
    }
    return this.seeded();
  }

  private save(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage full or blocked: keep going in memory */
    }
  }
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}
