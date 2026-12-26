// Card play rules (brief section 4: physical cards, flexible play, no pass; v1.2 fruit cards).
// The suggested seed changes are placeholders; the game master can edit every seed number.
// Percentage bases (DECIDED): Bird Is Hungry uses the subtotal before the fruit bonus (`totals`);
// Good / Better / Best Soil and Small Wither use what the tribe earned today (`todaySeeds`).

import { cardArt, cardIdOf, isDefensive } from '../core/cards';
import { CardEffect, CardPlay, Fruit, TribeId } from '../core/types';

export interface SuggestedLine {
  tribeId: TribeId;
  seeds: number;
}

/** A fruit that changes hands: +1 or -1 of one fruit for one tribe. Not editable. */
export interface FruitMove {
  tribeId: TribeId;
  fruit: Fruit;
  delta: number;
}

export type FruitCounts = Record<Fruit, number>;

/** The fruits chosen in "Which fruit do you take?" / "Which fruit do you give?". */
export interface FruitPicks {
  take?: Fruit | null;
  give?: Fruit | null;
}

/** Which rule made the suggestion; the screen turns it into a note. */
export type SuggestionRule =
  | 'steal_percent' // Bird Is Hungry: target loses a share, the player gains it
  | 'from_each_other' // Storms
  | 'percent_of_own' // Good / Better / Best Soil
  | 'both_gain' // Rains of Blessings
  | 'restore_lost' // Living Waters
  | 'seeds_to_fruit' // Photosynthesis: 50 seeds for an orange
  | 'cut_percent' // Small Wither
  | 'fruit_steal' // Thorn Trap
  | 'fruit_swap' // Fruitful Exchange
  | 'needs_fruit' // a fruit is needed first
  | 'recorded_only' // nothing to suggest
  | 'needs_target' // a target is needed first
  | 'block_attack' // Shield of Faith: give back what the attack took, off the attacker
  | 'pass_attack_on'; // Reap What You Sow: give back what the attack took, off the chosen tribe

export interface Suggestion {
  lines: SuggestedLine[];
  rule: SuggestionRule;
  /** Fruit changes (v1.2 fruit cards and responses to them). */
  fruits?: FruitMove[];
  /** For the percentage rules: the percentage used (5, 10, 15, 50). */
  percent?: number;
  /** Living Waters: the seeds lost to attacks today that the percentage is taken of. */
  base?: number;
}

// Placeholder amounts (brief section 4), all editable on the screen.
const SOIL: Record<string, number> = { goodsoil: 0.05, bettersoil: 0.1, bestsoil: 0.15 };
const BIRD_SHARE = 0.05;
const STORMS_EACH = 30;
const RAINS_EACH = 50;
const LIVING_WATERS_SHARE = 0.5;
const WITHER_SHARE = 0.1;
/** Photosynthesis: seeds it costs (also the minimum the tribe must have) and the fruit it gives. */
export const PHOTOSYNTHESIS_COST = 50;
/** The camp doc: "Convert 50 seeds into Orange fruit". */
export const PHOTOSYNTHESIS_FRUIT: Fruit = 'orange';
/** Highest fruit first, as the pickers list them. */
export const FRUITS: readonly Fruit[] = ['peach', 'strawberry', 'orange'];

/** One function for rounding a percentage of seeds, so the rule can change in one place. */
export function percentOf(seeds: number, share: number): number {
  return Math.round(seeds * share);
}

export function isAttackCard(card: string): boolean {
  return cardArt(card)?.kind === 'attack';
}

/**
 * Seeds `tribeId` lost to attacks among `plays` (Living Waters' base): the sum of its negative
 * effects from attack plays that are not undone. Pass today's plays.
 */
export function seedsLostToAttacks(plays: readonly CardPlay[], tribeId: TribeId): number {
  return plays
    .filter((p) => isLive(p) && !isResponse(p) && isAttackCard(p.card))
    .flatMap((p) => p.effects)
    .filter((e) => e.tribeId === tribeId && e.seeds < 0)
    .reduce((sum, e) => sum - e.seeds, 0);
}

/** The fruits a tribe holds (at least one), highest first. */
export function heldFruits(fruitByTribe: Record<TribeId, FruitCounts>, tribeId: TribeId | null): Fruit[] {
  const held = tribeId ? fruitByTribe[tribeId] : undefined;
  return FRUITS.filter((f) => (held?.[f] ?? 0) > 0);
}

/**
 * The fruits the pickers offer. Thorn Trap: take = the target's fruits. Fruitful Exchange: take = the
 * target's fruits, give = the player's fruits. Other cards: none. Empty until a target is chosen.
 */
export function fruitOptions(
  card: string,
  playerId: TribeId,
  targetId: TribeId | null,
  fruitByTribe: Record<TribeId, FruitCounts>,
): { take: Fruit[]; give: Fruit[] } {
  const id = cardIdOf(card);
  if ((id !== 'thorn' && id !== 'fruitful') || !targetId) return { take: [], give: [] };
  return {
    take: heldFruits(fruitByTribe, targetId),
    give: id === 'fruitful' ? heldFruits(fruitByTribe, playerId) : [],
  };
}

/** The picked fruit if it is offered, else the only one offered, else null. */
export function chosenFruit(options: readonly Fruit[], picked: Fruit | null | undefined): Fruit | null {
  if (picked && options.includes(picked)) return picked;
  return options.length === 1 ? options[0] : null;
}

/**
 * Why a fruit card cannot be sent, in the words the screen shows, or null.
 * Thorn Trap / Fruitful Exchange: the target (or, to swap, the player) holds no fruit.
 * Photosynthesis: the tribe has fewer than 50 seeds before the fruit bonus.
 */
export function fruitBlockMessage(
  card: string,
  playerId: TribeId,
  targetId: TribeId | null,
  fruitByTribe: Record<TribeId, FruitCounts>,
  totals: Record<TribeId, number>,
  nameOf: (tribeId: TribeId) => string,
): string | null {
  const id = cardIdOf(card);
  if (id === 'photosynthesis' && (totals[playerId] ?? 0) < PHOTOSYNTHESIS_COST) {
    return `${nameOf(playerId)} needs at least ${PHOTOSYNTHESIS_COST} seeds for Photosynthesis. This play cannot be sent.`;
  }
  if ((id === 'thorn' || id === 'fruitful') && targetId) {
    const opts = fruitOptions(card, playerId, targetId, fruitByTribe);
    if (!opts.take.length) {
      return `${nameOf(targetId)} has no fruit to ${id === 'thorn' ? 'steal' : 'swap'}. This play cannot be sent.`;
    }
    if (id === 'fruitful' && !opts.give.length) return `${nameOf(playerId)} has no fruit to give. This play cannot be sent.`;
  }
  return null;
}

/** The first fruit a tribe would lose but does not hold (moves added up per tribe and fruit), or null. */
export function missingFruit(moves: readonly FruitMove[], fruitByTribe: Record<TribeId, FruitCounts>): FruitMove | null {
  const net = new Map<string, FruitMove>();
  for (const m of moves) {
    const key = `${m.tribeId}|${m.fruit}`;
    const prev = net.get(key);
    net.set(key, { ...m, delta: (prev?.delta ?? 0) + m.delta });
  }
  for (const m of net.values()) {
    if (m.delta < 0 && (fruitByTribe[m.tribeId]?.[m.fruit] ?? 0) < -m.delta) return m;
  }
  return null;
}

/**
 * Suggested changes for a play (not a response; see suggestResponse).
 * - `totals`: every tribe's subtotal before the fruit bonus (its keys are the tribes, for Storms).
 * - `todaySeeds`: what each tribe earned today (Soil, Small Wither).
 * - `fruitByTribe` and `picks`: for Thorn Trap and Fruitful Exchange.
 * - `todaysPlays`: for Living Waters.
 */
export function suggestEffects(
  card: string,
  playerId: TribeId,
  targetId: TribeId | null,
  totals: Record<TribeId, number>,
  todaySeeds: Record<TribeId, number>,
  fruitByTribe: Record<TribeId, FruitCounts>,
  todaysPlays: readonly CardPlay[] = [],
  picks: FruitPicks = {},
): Suggestion {
  const id = cardIdOf(card);
  const others = Object.keys(totals).filter((t) => t !== playerId);
  const seedsOf = (t: TribeId) => totals[t] ?? 0;
  const todayOf = (t: TribeId) => todaySeeds[t] ?? 0;

  switch (id) {
    case 'bird': {
      if (!targetId) return { lines: [], rule: 'needs_target' };
      const n = percentOf(seedsOf(targetId), BIRD_SHARE);
      return {
        lines: [
          { tribeId: playerId, seeds: n },
          { tribeId: targetId, seeds: -n },
        ],
        rule: 'steal_percent',
        percent: BIRD_SHARE * 100,
      };
    }
    case 'storms':
      return {
        lines: [
          { tribeId: playerId, seeds: STORMS_EACH * others.length },
          ...others.map((t) => ({ tribeId: t, seeds: -STORMS_EACH })),
        ],
        rule: 'from_each_other',
      };
    case 'rains':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return {
        lines: [
          { tribeId: playerId, seeds: RAINS_EACH },
          { tribeId: targetId, seeds: RAINS_EACH },
        ],
        rule: 'both_gain',
      };
    case 'goodsoil':
    case 'bettersoil':
    case 'bestsoil':
      return {
        lines: [{ tribeId: playerId, seeds: percentOf(todayOf(playerId), SOIL[id]) }],
        rule: 'percent_of_own',
        percent: Math.round(SOIL[id] * 100),
        base: todayOf(playerId),
      };
    case 'livingwater': {
      const lost = seedsLostToAttacks(todaysPlays, playerId);
      return {
        lines: [{ tribeId: playerId, seeds: percentOf(lost, LIVING_WATERS_SHARE) }],
        rule: 'restore_lost',
        percent: LIVING_WATERS_SHARE * 100,
        base: lost,
      };
    }
    case 'photosynthesis':
      return {
        lines: [{ tribeId: playerId, seeds: -PHOTOSYNTHESIS_COST }],
        fruits: [{ tribeId: playerId, fruit: PHOTOSYNTHESIS_FRUIT, delta: 1 }],
        rule: 'seeds_to_fruit',
      };
    case 'wither':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return {
        lines: [{ tribeId: targetId, seeds: -percentOf(todayOf(targetId), WITHER_SHARE) }],
        rule: 'cut_percent',
        percent: WITHER_SHARE * 100,
        base: todayOf(targetId),
      };
    case 'thorn':
    case 'fruitful': {
      if (!targetId) return { lines: [], rule: 'needs_target' };
      const opts = fruitOptions(card, playerId, targetId, fruitByTribe);
      const take = chosenFruit(opts.take, picks.take);
      if (id === 'thorn') {
        if (!take) return { lines: [], rule: 'needs_fruit' };
        return {
          lines: [],
          fruits: [
            { tribeId: targetId, fruit: take, delta: -1 },
            { tribeId: playerId, fruit: take, delta: 1 },
          ],
          rule: 'fruit_steal',
        };
      }
      const give = chosenFruit(opts.give, picks.give);
      if (!take || !give) return { lines: [], rule: 'needs_fruit' };
      return {
        lines: [],
        fruits: [
          { tribeId: playerId, fruit: give, delta: -1 },
          { tribeId: targetId, fruit: give, delta: 1 },
          { tribeId: targetId, fruit: take, delta: -1 },
          { tribeId: playerId, fruit: take, delta: 1 },
        ],
        rule: 'fruit_swap',
      };
    }
    default:
      return { lines: [], rule: 'recorded_only' };
  }
}

/** The parts of a play that suggestResponse reads (a CardPlay fits). */
export interface AnsweredPlay {
  tribeId: TribeId;
  card: string;
  targetTribeId: TribeId | null;
  effects: { tribeId: TribeId; seeds: number; fruit?: Fruit; fruitDelta?: number }[];
}

/**
 * Suggested changes for a defensive card (`shield` or `reap`) answering `original`.
 * The responder gets back what the attack took (seeds, and fruit: decided 2026-12-17). The same
 * comes off the attacker (Shield of Faith) or the chosen tribe (Reap What You Sow, "receives the
 * same attack"). Nothing taken: recorded only.
 */
export function suggestResponse(
  card: string,
  original: AnsweredPlay,
  responderId: TribeId,
  targetId: TribeId | null,
): Suggestion {
  const reap = cardIdOf(card) === 'reap';
  if (reap && !targetId) return { lines: [], rule: 'needs_target' };
  const other = reap ? (targetId as TribeId) : original.tribeId;
  const mine = original.effects.filter((e) => e.tribeId === responderId);
  const lost = mine.find((e) => e.seeds < 0);
  const lines: SuggestedLine[] = lost
    ? [
        { tribeId: responderId, seeds: -lost.seeds },
        { tribeId: other, seeds: lost.seeds },
      ]
    : [];
  const fruits: FruitMove[] = mine
    .filter((e) => e.fruit && e.fruitDelta)
    .flatMap((e) => [
      { tribeId: responderId, fruit: e.fruit as Fruit, delta: -(e.fruitDelta as number) },
      { tribeId: other, fruit: e.fruit as Fruit, delta: e.fruitDelta as number },
    ]);
  if (!lines.length && !fruits.length) return { lines: [], rule: 'recorded_only' };
  return { lines, rule: reap ? 'pass_attack_on' : 'block_attack', ...(fruits.length ? { fruits } : {}) };
}

/**
 * The effect rows to send: one per seed line, with each fruit move put on that tribe's seed row
 * when it has one without a fruit yet (Photosynthesis: seeds -50 and +1 orange on one row), else
 * on its own row with 0 seeds.
 */
export function toEffects(
  lines: readonly { tribeId: TribeId; seeds: number; suggestedSeeds: number }[],
  fruits: readonly FruitMove[] = [],
): CardEffect[] {
  const rows: CardEffect[] = lines.map((l) => ({ tribeId: l.tribeId, seeds: l.seeds, suggestedSeeds: l.suggestedSeeds }));
  for (const m of fruits) {
    const row = rows.find((r) => r.tribeId === m.tribeId && !r.fruit);
    if (row) Object.assign(row, { fruit: m.fruit, fruitDelta: m.delta });
    else rows.push({ tribeId: m.tribeId, seeds: 0, suggestedSeeds: 0, fruit: m.fruit, fruitDelta: m.delta });
  }
  return rows;
}

/** "+1 strawberry" / "−1 peach". */
export function fruitChange(delta: number, fruit: Fruit): string {
  return `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${fruit}`;
}

export function isLive(p: CardPlay): boolean {
  return p.status !== 'Voided';
}

export function isResponse(p: Pick<CardPlay, 'respondsToPlayId' | 'card'>): boolean {
  return !!p.respondsToPlayId;
}

/**
 * Per tribe, what it played in `round` (responses left out: they do not count as the tribe's play).
 * Tribes with no play have no key. A tribe can have more than one: there is no limit.
 */
export function roundSummary(plays: readonly CardPlay[], round: number): Record<TribeId, CardPlay[]> {
  const out: Record<TribeId, CardPlay[]> = {};
  for (const p of plays) {
    if (!isLive(p) || isResponse(p) || p.round !== round) continue;
    (out[p.tribeId] ??= []).push(p);
  }
  return out;
}

/** After a send: the first tribe (in tile order) that has not played this round, else the same tribe. */
export function nextTribe(order: readonly TribeId[], summary: Record<TribeId, CardPlay[]>, current: TribeId): TribeId {
  return order.find((t) => !summary[t]?.length) ?? current;
}

/**
 * Attacks that hit `tribeId` (aimed at it, or took seeds from it) and that it has not answered yet,
 * newest first. Used for "Which attack is it answering?".
 */
export function unansweredAttacks(plays: readonly CardPlay[], tribeId: TribeId): CardPlay[] {
  const live = plays.filter(isLive);
  const answered = new Set(
    live.filter((p) => p.tribeId === tribeId && p.respondsToPlayId).map((p) => p.respondsToPlayId),
  );
  return live
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p }) =>
        !isResponse(p) &&
        p.tribeId !== tribeId &&
        isAttackCard(p.card) &&
        !answered.has(p.playId) &&
        (p.targetTribeId === tribeId || p.effects.some((e) => e.tribeId === tribeId && e.seeds < 0)),
    )
    .sort((a, b) => b.p.enteredAt.localeCompare(a.p.enteredAt) || b.i - a.i)
    .map(({ p }) => p);
}

export { isDefensive };
