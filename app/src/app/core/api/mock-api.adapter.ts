import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { computeTotals } from '../../domain/totals';
import { competitionRanks } from '../../domain/placings';
import {
  ActivityEntry,
  ApiErrorBody,
  Config,
  ConflictReason,
  ErrorCode,
  Fruit,
  GameRow,
  RoundData,
  RoundEffect,
  ScoredStatus,
  Standings,
  Tally,
  TallyGame,
  TribeStanding,
} from '../types';
import { ApiAdapter } from './api-adapter';
import { MockState, createSeedState } from './mock-seed';

const STORAGE_KEY = 'ssk.mock-state';
const TOKEN_HOURS = 24;
const MAX_WRONG_PINS = 10;
const ACTIONS_PER_DAY = 3;
const PASS = '(pass)';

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
 * An in-browser stand-in for the Apps Script backend, following contract v1.
 * State is kept in sessionStorage, so a page reload keeps test writes; clear site data to reset.
 *
 * Mock-only sign in: users "grace" and "sam" accept any 4-digit PIN (the real check is on the server;
 * no PIN is stored here). "demo-locked" is locked and "demo-inactive" is FORBIDDEN.
 * To try WRONG_PIN, start the PIN with 9 (mock rule only).
 */
@Injectable()
export class MockApiAdapter implements ApiAdapter {
  private state: MockState = this.load();

  /** Clear all mock data and start from the seed again (for tests). */
  reset(): void {
    this.state = createSeedState();
    this.save();
  }

  async post(body: Record<string, unknown>): Promise<string> {
    await delay(environment.mockLatencyMs);
    const requestId = typeof body['requestId'] === 'string' ? body['requestId'] : '';
    const replayed = requestId ? this.state.replies[requestId] : undefined;
    if (replayed) {
      const parsed = JSON.parse(replayed) as Record<string, unknown>;
      return JSON.stringify({ ...parsed, replayed: true });
    }
    const reply = this.handle(body);
    if (requestId && WRITES.has(String(body['action']))) {
      this.state.replies[requestId] = reply;
      this.save();
    }
    return reply;
  }

  async getStandings(): Promise<string> {
    await delay(environment.mockLatencyMs);
    return JSON.stringify({ ok: true, data: this.standings() });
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
    if (action === 'signIn') return this.signIn(b);
    const user = this.checkToken(b['token']);
    switch (action) {
      case 'signOut':
        return {};
      case 'getConfig':
        return this.config();
      case 'getTally':
        return this.tally(Number(b['activityLimit'] ?? 50));
      case 'setDay': {
        const day = Number(b['day']);
        if (![1, 2, 3, 4].includes(day)) fail('VALIDATION', 'Day must be 1 to 4.');
        this.state.day = day;
        this.save();
        return { day };
      }
      case 'awardSeeds':
        return this.awardSeeds(b, user);
      case 'awardFruits':
        return this.awardFruits(b, user);
      case 'undoLast':
        return this.undoLast(b, user);
      case 'getHands': {
        const day = Number(b['day'] ?? this.state.day);
        return { hands: this.state.hands.filter((h) => h.day === day) };
      }
      case 'drawHand':
        return this.drawHand(b, user);
      case 'overwriteCard':
        return this.overwriteCard(b, user);
      case 'getRound':
        return this.round();
      case 'chooseCard':
        return this.chooseCard(b, user);
      case 'submitRound':
        return this.submitRound(b, user);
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
    const expiresAt = new Date(Date.now() + TOKEN_HOURS * 3600_000).toISOString();
    // Stateless mock token, so it survives a reload of the mock state.
    const token = `mock.${user.username}.${Date.parse(expiresAt)}`;
    return { token, expiresAt, username: user.username, displayName: user.displayName };
  }

  private checkToken(token: unknown): string {
    const parts = typeof token === 'string' ? token.split('.') : [];
    const ok = parts.length === 3 && parts[0] === 'mock' && Number(parts[2]) > Date.now();
    if (!ok) fail('SESSION_EXPIRED', 'Your session ended. Sign in again.');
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
      rockyGroundFactor: s.rockyGroundFactor,
      cardDefs: s.cardDefs,
      activeFlags: s.flags
        .filter((f) => f.status === 'Active')
        .map(({ flagId, tribeId, type, sourcePlayId }) => ({ flagId, tribeId, type, sourcePlayId })),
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

    const rows = s.tribes.map((t) => {
      const cards = s.effects.filter((e) => !e.voided && e.tribeId === t.tribeId).reduce((a, e) => a + e.seeds, 0);
      const count = (f: Fruit) =>
        s.fruits.filter((r) => r.tribeId === t.tribeId && r.fruit === f).reduce((a, r) => a + r.count, 0);
      const fruits = { grape: count('grape'), apple: count('apple'), watermelon: count('watermelon') };
      const totals = computeTotals(
        { games: games[t.tribeId] ?? 0, daily: daily[t.tribeId] ?? 0, cards, finale: finale[t.tribeId] ?? 0, fruits },
        s.fruitRates,
      );
      return {
        tribeId: t.tribeId,
        name: t.name,
        games: games[t.tribeId] ?? 0,
        daily: daily[t.tribeId] ?? 0,
        cards,
        subtotal: totals.subtotal,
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

  private standings(): Standings {
    const latest = this.sortedActivity()[0] ?? null;
    return {
      updatedAt: new Date().toISOString(),
      day: this.state.day,
      tribes: this.standingsRows(),
      latestEvent: latest ? { type: latest.type, at: latest.at, by: latest.by, label: latest.label } : null,
    };
  }

  private sortedActivity(): ActivityEntry[] {
    return [...this.state.activity].sort((a, b) => b.at.localeCompare(a.at));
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

  // ---- Writes: seeds and fruit ----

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

    const consume = Array.isArray(b['consumeFlags']) ? (b['consumeFlags'] as string[]) : [];
    const awardId = this.id('AW');
    const at = now();
    for (const flagId of consume) {
      const f = s.flags.find((x) => x.flagId === flagId && x.status === 'Active');
      if (f) {
        f.status = 'Used';
        f.usedByAwardId = awardId;
      }
    }
    s.awards.push({ awardId, gameId, results: results.map((r) => ({ ...r })), consumeFlags: consume, by: user, at, voided: false });
    s.activity.push({ type: 'award', at, by: user, label: `Seeds awarded for ${row.name}`, refId: awardId });
    this.save();
    return {
      awardId,
      gameId,
      mode: row.mode,
      tribeTotals: Object.fromEntries(this.standingsRows().map((t) => [t.tribeId, t.total])),
      game: { ...row, scored: this.scored(gameId) },
    };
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
    s.activity.push({ type: 'fruit', at, by: user, label: `${what} awarded to ${tribe.name} for ${row.name}`, refId: awardId });
    this.save();
    return { awardId };
  }

  private undoLast(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const kind = String(b['kind'] ?? '');
    const at = now();
    if (kind === 'award') {
      const wanted = b['awardId'] ? String(b['awardId']) : null;
      const live = s.awards.filter((a) => !a.voided);
      const target = wanted ? live.find((a) => a.awardId === wanted) : live.sort((x, y) => y.at.localeCompare(x.at))[0];
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      target.voided = true;
      for (const f of s.flags.filter((x) => x.usedByAwardId === target.awardId)) {
        f.status = 'Active';
        delete f.usedByAwardId;
      }
      const name = s.games.find((g) => g.gameId === target.gameId)?.name ?? target.gameId;
      s.activity.push({ type: 'reversal', at, by: user, label: `Award undone: ${name}`, refId: target.awardId });
      this.save();
      return { undone: { kind: 'award', id: target.awardId } };
    }
    if (kind === 'fruit') {
      const reversed = new Set(s.fruits.filter((r) => r.reversalOf).map((r) => r.reversalOf));
      const target = [...s.fruits]
        .filter((r) => !r.reversalOf && !reversed.has(r.awardId))
        .sort((x, y) => y.at.localeCompare(x.at))[0];
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      const awardId = this.id('FR');
      s.fruits.push({ ...target, awardId, count: -target.count, by: user, at, reversalOf: target.awardId });
      const tribe = s.tribes.find((t) => t.tribeId === target.tribeId)?.name ?? target.tribeId;
      s.activity.push({ type: 'reversal', at, by: user, label: `Fruit award undone: ${cap(target.fruit)} for ${tribe}`, refId: awardId });
      this.save();
      return { undone: { kind: 'fruit', id: target.awardId } };
    }
    if (kind === 'round') {
      const target = [...s.rounds]
        .filter((r) => r.status === 'Submitted')
        .sort((x, y) => (y.submittedAt ?? '').localeCompare(x.submittedAt ?? ''))[0];
      if (!target) conflict('NOTHING_TO_UNDO', 'There is nothing to undo.');
      const plays = s.plays.filter((p) => p.day === target.day && p.round === target.round);
      const playIds = new Set(plays.map((p) => p.playId));
      const flags = s.flags.filter((f) => playIds.has(f.sourcePlayId));
      if (flags.some((f) => f.status === 'Used')) {
        conflict('FLAG_ALREADY_USED', 'A Rocky Ground flag from this round was already used. Undo that award first.');
      }
      target.status = 'Voided';
      plays.forEach((p) => (p.status = 'Voided'));
      s.effects.filter((e) => playIds.has(e.playId)).forEach((e) => (e.voided = true));
      flags.forEach((f) => (f.status = 'Voided'));
      const refId = `D${target.day}R${target.round}`;
      s.activity.push({ type: 'reversal', at, by: user, label: `Card round ${target.round} undone, Day ${target.day}`, refId });
      this.save();
      return { undone: { kind: 'round', id: refId } };
    }
    return fail('VALIDATION', 'Unknown undo kind.');
  }

  // ---- Writes: cards ----

  private drawHand(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const tribeId = String(b['tribeId'] ?? '');
    const day = Number(b['day'] ?? s.day);
    if (!s.tribes.some((t) => t.tribeId === tribeId)) fail('VALIDATION', 'Unknown tribe.');
    if (s.hands.some((h) => h.day === day && h.tribeId === tribeId)) {
      conflict('ALREADY_DRAWN', 'This tribe already has cards for today.');
    }
    const deck = s.cardDefs.filter((c) => c.inDeck).map((c) => c.card);
    const picked: string[] = [];
    while (picked.length < 3 && deck.length) picked.push(deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    const at = now();
    picked.forEach((card, i) => s.hands.push({ day, tribeId, slot: i + 1, card, changedBy: '', changedAt: at }));
    void user;
    this.save();
    return { hand: picked.map((card, i) => ({ slot: i + 1, card })) };
  }

  private overwriteCard(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const tribeId = String(b['tribeId'] ?? '');
    const day = Number(b['day'] ?? s.day);
    const slot = Number(b['slot']);
    const card = String(b['card'] ?? '');
    if (!s.cardDefs.some((c) => c.card === card)) fail('VALIDATION', 'Unknown card.');
    const row = s.hands.find((h) => h.day === day && h.tribeId === tribeId && h.slot === slot);
    if (!row) fail('VALIDATION', 'That tribe has no card in this slot. Draw first.');
    if (this.slotPlayed(tribeId, day, slot)) conflict('CARD_ALREADY_PLAYED', 'This card was already played.');
    row.card = card;
    row.changedBy = user;
    row.changedAt = now();
    this.save();
    return row;
  }

  private slotPlayed(tribeId: string, day: number, slot: number): boolean {
    return this.state.plays.some(
      (p) => p.tribeId === tribeId && p.day === day && p.slot === slot && p.status === 'Applied',
    );
  }

  private openRound() {
    const s = this.state;
    let open = s.rounds.find((r) => r.day === s.day && r.status === 'Open');
    if (!open) {
      const n = Math.max(0, ...s.rounds.filter((r) => r.day === s.day).map((r) => r.round)) + 1;
      open = { round: n, day: s.day, status: 'Open' };
      s.rounds.push(open);
      this.save();
    }
    return open;
  }

  private round(): RoundData {
    const s = this.state;
    const open = this.openRound();
    const plays = s.plays
      .filter((p) => p.day === open.day && p.round === open.round && p.status !== 'Voided')
      .map(({ day: _d, round: _r, ...p }) => p);
    const ready = Object.fromEntries(s.tribes.map((t) => [t.tribeId, plays.some((p) => p.tribeId === t.tribeId)]));
    return {
      round: { round: open.round, day: open.day, status: 'Open' },
      plays,
      ready,
      allReady: Object.values(ready).every(Boolean),
    };
  }

  private chooseCard(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const tribeId = String(b['tribeId'] ?? '');
    if (!s.tribes.some((t) => t.tribeId === tribeId)) fail('VALIDATION', 'Unknown tribe.');
    const open = this.openRound();
    const hand = s.hands.filter((h) => h.day === open.day && h.tribeId === tribeId);
    if (!hand.length) fail('VALIDATION', 'This tribe has not drawn cards today.');
    const idx = s.plays.findIndex(
      (p) => p.day === open.day && p.round === open.round && p.tribeId === tribeId && p.status === 'Pending',
    );
    if (b['clear']) {
      if (idx >= 0) s.plays.splice(idx, 1);
      this.save();
      return null;
    }
    let slot: number | null = null;
    let card = PASS;
    let target: string | null = null;
    if (!b['pass']) {
      slot = Number(b['slot']);
      card = String(b['card'] ?? '');
      const inHand = hand.find((h) => h.slot === slot && h.card === card);
      if (!inHand) fail('VALIDATION', 'That card is not in this tribe’s hand today.');
      if (this.slotPlayed(tribeId, open.day, slot)) conflict('CARD_ALREADY_PLAYED', 'This card was already played.');
      const used = s.plays.filter(
        (p) => p.tribeId === tribeId && p.day === open.day && p.status === 'Applied' && p.card !== PASS,
      ).length;
      if (used >= ACTIONS_PER_DAY) conflict('ACTION_LIMIT', 'This tribe has used its 3 actions today.');
      const def = s.cardDefs.find((c) => c.card === card);
      if (def && (def.targetType === 'pick' || def.targetType === 'other')) {
        target = String(b['targetTribeId'] ?? '');
        if (!s.tribes.some((t) => t.tribeId === target)) fail('VALIDATION', 'Choose a tribe.');
        if (def.targetType === 'other' && target === tribeId) fail('VALIDATION', 'Choose another tribe.');
      }
    }
    const row = {
      playId: idx >= 0 ? s.plays[idx].playId : this.id('PL'),
      day: open.day,
      round: open.round,
      tribeId,
      slot,
      card,
      targetTribeId: target,
      status: 'Pending' as const,
      enteredBy: user,
      enteredAt: now(),
    };
    if (idx >= 0) s.plays[idx] = row;
    else s.plays.push(row);
    this.save();
    const { day: _d, round: _r, ...play } = row;
    return play;
  }

  private submitRound(b: Record<string, unknown>, user: string) {
    const s = this.state;
    const open = this.openRound();
    if (Number(b['round']) !== open.round) conflict('ROUND_CLOSED', 'This round is already closed. Reload the round.');
    const data = this.round();
    if (!data.allReady) fail('NOT_READY', 'Every tribe needs a card or a pass first.');
    const effects = Array.isArray(b['effects']) ? (b['effects'] as RoundEffect[]) : [];
    const at = now();
    for (const e of effects) {
      s.effects.push({ ...e, round: open.round, day: open.day, voided: false });
      if (e.flag === 'halve_next_award' && !e.blockedBy) {
        s.flags.push({ flagId: this.id('FL'), tribeId: e.tribeId, type: e.flag, sourcePlayId: e.playId, status: 'Active' });
      }
    }
    s.plays
      .filter((p) => p.day === open.day && p.round === open.round && p.status === 'Pending')
      .forEach((p) => (p.status = 'Applied'));
    open.status = 'Submitted';
    open.submittedBy = user;
    open.submittedAt = at;
    const refId = `D${open.day}R${open.round}`;
    s.activity.push({ type: 'round', at, by: user, label: `Card round ${open.round} submitted, Day ${open.day}`, refId });
    this.save();
    return {
      round: { round: open.round, day: open.day, status: 'Submitted', submittedBy: user, submittedAt: at },
      tribes: this.standingsRows(),
    };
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

const WRITES = new Set([
  'setDay', 'awardSeeds', 'awardFruits', 'undoLast', 'drawHand', 'overwriteCard', 'chooseCard', 'submitRound',
]);

function now(): string {
  return new Date().toISOString();
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}
