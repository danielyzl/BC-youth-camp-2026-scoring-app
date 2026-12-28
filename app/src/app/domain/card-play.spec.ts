import { CardPlay } from '../core/types';
import { isDefensive } from '../core/cards';
import {
  FruitCounts,
  FruitPicks,
  chosenFruit,
  DEFAULT_CARD_VALUES,
  cardValuesFrom,
  fruitBlockMessage,
  fruitOptions,
  missingFruit,
  nextTribe,
  roundSummary,
  seedsLostToAttacks,
  suggestEffects,
  suggestResponse,
  toEffects,
  unansweredAttacks,
} from './card-play';

// Subtotals before the fruit bonus, seeds earned today, and fruit held.
const TOTALS = { T1: 490, T2: 370, T3: 408, T4: 380 };
const TODAY = { T1: 200, T2: 120, T3: 90, T4: 0 };
const NONE: FruitCounts = { peach: 0, strawberry: 0, orange: 0 };
const FRUIT: Record<string, FruitCounts> = {
  T1: { peach: 2, strawberry: 1, orange: 0 },
  T2: { peach: 0, strawberry: 1, orange: 0 },
  T3: NONE,
  T4: { peach: 0, strawberry: 0, orange: 3 },
};
const NAMES: Record<string, string> = { T1: 'Living Water', T2: 'Spiritual Fervour', T3: 'Firm Foundation', T4: 'Mighty Wind' };
const nameOf = (id: string) => NAMES[id];

function sug(card: string, player: string, target: string | null, plays: CardPlay[] = [], picks: FruitPicks = {}) {
  return suggestEffects(card, player, target, TOTALS, TODAY, FRUIT, plays, picks);
}

let n = 0;
function play(p: Partial<CardPlay> & Pick<CardPlay, 'tribeId' | 'card' | 'round'>): CardPlay {
  n++;
  return {
    playId: `PL${n}`,
    cardId: '',
    targetTribeId: null,
    respondsToPlayId: null,
    enteredBy: 'grace',
    enteredAt: `2026-12-28T17:${String(n).padStart(2, '0')}:00Z`,
    status: 'Applied',
    effects: [],
    ...p,
  };
}

describe('suggestEffects', () => {
  it('Bird Is Hungry takes 5% of the target subtotal for the player', () => {
    expect(sug('Bird Is Hungry', 'T1', 'T3')).toEqual({
      lines: [
        { tribeId: 'T1', seeds: 20 },
        { tribeId: 'T3', seeds: -20 },
      ],
      rule: 'steal_percent',
      percent: 5,
    });
  });

  it('Storms takes 20 from each other tribe for the player', () => {
    expect(sug('Storms', 'T3', null).lines).toEqual([
      { tribeId: 'T3', seeds: 60 },
      { tribeId: 'T1', seeds: -20 },
      { tribeId: 'T2', seeds: -20 },
      { tribeId: 'T4', seeds: -20 },
    ]);
  });

  it('Rains of Blessings gives the player and the chosen tribe 50 each', () => {
    expect(sug('Rains of Blessings', 'T4', 'T1').lines).toEqual([
      { tribeId: 'T4', seeds: 50 },
      { tribeId: 'T1', seeds: 50 },
    ]);
    // The server's name carries the tag.
    expect(sug('Rains of Blessings (+50)', 'T4', 'T1').rule).toBe('both_gain');
  });

  it('Soil cards give 5, 10 and 15% of what the player earned today', () => {
    expect(sug('Good Soil', 'T2', null).lines).toEqual([{ tribeId: 'T2', seeds: 6 }]);
    expect(sug('Better Soil', 'T2', null).lines).toEqual([{ tribeId: 'T2', seeds: 12 }]);
    expect(sug('Best Soil', 'T2', null).lines).toEqual([{ tribeId: 'T2', seeds: 18 }]);
    expect(sug('Best Soil', 'T4', null).lines).toEqual([{ tribeId: 'T4', seeds: 0 }]);
  });

  it('Living Waters gives back all that attacks took today', () => {
    const today = [
      play({ tribeId: 'T2', card: 'Bird Is Hungry', round: 1, targetTribeId: 'T1',
        effects: [{ tribeId: 'T2', seeds: 25, suggestedSeeds: 25 }, { tribeId: 'T1', seeds: -25, suggestedSeeds: -25 }] }),
      play({ tribeId: 'T3', card: 'Storms', round: 2,
        effects: [{ tribeId: 'T3', seeds: 45, suggestedSeeds: 45 }, { tribeId: 'T1', seeds: -15, suggestedSeeds: -15 }] }),
      // Not counted: undone, or not an attack.
      play({ tribeId: 'T4', card: 'Small Wither', round: 2, status: 'Voided',
        effects: [{ tribeId: 'T1', seeds: -49, suggestedSeeds: -49 }] }),
      play({ tribeId: 'T1', card: 'Photosynthesis', round: 1, effects: [{ tribeId: 'T1', seeds: -20, suggestedSeeds: -20 }] }),
    ];
    expect(seedsLostToAttacks(today, 'T1')).toBe(40);
    expect(sug('Living Waters', 'T1', null, today)).toEqual({
      lines: [{ tribeId: 'T1', seeds: 40 }],
      rule: 'restore_lost',
      percent: 100,
      base: 40,
    });
    expect(sug('Living Waters', 'T4', null, today).lines).toEqual([{ tribeId: 'T4', seeds: 0 }]);
  });

  it('Photosynthesis turns 25 seeds into 1 peach', () => {
    const s = sug('Photosynthesis', 'T2', null);
    expect(s.lines).toEqual([{ tribeId: 'T2', seeds: -25 }]);
    expect(s.fruits).toEqual([{ tribeId: 'T2', fruit: 'peach', delta: 1 }]);
  });

  it('Small Wither takes 15% of what the target earned today, to nobody', () => {
    expect(sug('Small Wither', 'T2', 'T1').lines).toEqual([{ tribeId: 'T1', seeds: -30 }]);
  });

  it('uses the Sheet card values when given, the defaults for blank or wrong cells', () => {
    const v = cardValuesFrom([
      { cardId: 'storms', amount: 25 },
      { cardId: 'photosynthesis', amount: 40, fruit: 'strawberry' },
      { cardId: 'wither', amount: null },
      { cardId: 'livingwater', amount: -5 },
      { cardId: 'shield', amount: 99 },
    ]);
    expect(v).toEqual({ ...DEFAULT_CARD_VALUES, storms: 25, photosynthesis: 40, photosynthesisFruit: 'strawberry' });
    expect(cardValuesFrom(undefined)).toEqual(DEFAULT_CARD_VALUES);
    expect(cardValuesFrom([{ cardId: 'photosynthesis', fruit: 'grape' }]).photosynthesisFruit).toBe('peach');
    const s = suggestEffects('Storms', 'T3', null, TOTALS, TODAY, FRUIT, [], {}, v);
    expect(s.lines[0]).toEqual({ tribeId: 'T3', seeds: 75 });
    expect(suggestEffects('Photosynthesis', 'T2', null, TOTALS, TODAY, FRUIT, [], {}, v).fruits).toEqual([
      { tribeId: 'T2', fruit: 'strawberry', delta: 1 },
    ]);
    expect(fruitBlockMessage('Photosynthesis', 'T2', null, FRUIT, { ...TOTALS, T2: 39 }, nameOf, v)).toContain('at least 40 seeds');
  });

  it('Thorn Trap moves the chosen fruit from the target to the player, no seeds', () => {
    expect(sug('Thorn Trap', 'T2', 'T1').rule).toBe('needs_fruit');
    expect(sug('Thorn Trap', 'T2', 'T1', [], { take: 'strawberry' })).toEqual({
      lines: [],
      fruits: [
        { tribeId: 'T1', fruit: 'strawberry', delta: -1 },
        { tribeId: 'T2', fruit: 'strawberry', delta: 1 },
      ],
      rule: 'fruit_steal',
    });
    // Only one fruit to take: chosen without a tap.
    expect(sug('Thorn Trap', 'T1', 'T4').fruits?.[0]).toEqual({ tribeId: 'T4', fruit: 'orange', delta: -1 });
  });

  it('Fruitful Exchange gives one fruit and takes one', () => {
    expect(sug('Fruitful Exchange', 'T1', 'T4', [], { give: 'peach' }).fruits).toEqual([
      { tribeId: 'T1', fruit: 'peach', delta: -1 },
      { tribeId: 'T4', fruit: 'peach', delta: 1 },
      { tribeId: 'T4', fruit: 'orange', delta: -1 },
      { tribeId: 'T1', fruit: 'orange', delta: 1 },
    ]);
    expect(sug('Fruitful Exchange', 'T1', 'T4').rule).toBe('needs_fruit');
  });

  it('waits for a target when the card needs one', () => {
    for (const card of ['Bird Is Hungry', 'Rains of Blessings', 'Small Wither', 'Thorn Trap']) {
      expect(sug(card, 'T1', null).rule).toBe('needs_target');
    }
  });

  it('accepts card ids, and names with the tag after them', () => {
    expect(sug('photosynthesis', 'T4', null).lines).toEqual([{ tribeId: 'T4', seeds: -25 }]);
    expect(sug('Good Soil (+5%)', 'T2', null).lines).toEqual([{ tribeId: 'T2', seeds: 6 }]);
  });
});

describe('suggestResponse', () => {
  const bird = play({ tribeId: 'T1', card: 'Bird Is Hungry', round: 1, targetTribeId: 'T3',
    effects: [{ tribeId: 'T1', seeds: 20, suggestedSeeds: 20 }, { tribeId: 'T3', seeds: -20, suggestedSeeds: -20 }] });

  it('Shield of Faith gives back what the attack took, off the attacker', () => {
    expect(suggestResponse('Shield of Faith', bird, 'T3', null)).toEqual({
      lines: [
        { tribeId: 'T3', seeds: 20 },
        { tribeId: 'T1', seeds: -20 },
      ],
      rule: 'block_attack',
    });
  });

  it('Shield of Faith on Small Wither gives the target its seeds back and takes nothing off the attacker', () => {
    const wither = play({ tribeId: 'T4', card: 'Small Wither', round: 1, targetTribeId: 'T1',
      effects: [{ tribeId: 'T1', seeds: -59, suggestedSeeds: -59 }] });
    expect(suggestResponse('Shield of Faith', wither, 'T1', null)).toEqual({
      lines: [{ tribeId: 'T1', seeds: 59 }],
      rule: 'block_attack',
    });
  });

  it("Shield of Faith on Storms takes back only the shielded tribe's share", () => {
    const storms = play({ tribeId: 'T3', card: 'Storms', round: 1,
      effects: [
        { tribeId: 'T3', seeds: 60, suggestedSeeds: 60 },
        { tribeId: 'T1', seeds: -20, suggestedSeeds: -20 },
        { tribeId: 'T2', seeds: -20, suggestedSeeds: -20 },
        { tribeId: 'T4', seeds: -20, suggestedSeeds: -20 },
      ] });
    expect(suggestResponse('Shield of Faith', storms, 'T2', null).lines).toEqual([
      { tribeId: 'T2', seeds: 20 },
      { tribeId: 'T3', seeds: -20 },
    ]);
  });

  it('Reap What You Sow gives it back and the chosen tribe loses the same', () => {
    expect(suggestResponse('Reap What You Sow', bird, 'T3', 'T4')).toEqual({
      lines: [
        { tribeId: 'T3', seeds: 20 },
        { tribeId: 'T4', seeds: -20 },
      ],
      rule: 'pass_attack_on',
    });
    expect(suggestResponse('Reap What You Sow', bird, 'T3', null).rule).toBe('needs_target');
  });

  it('records only when the responder lost nothing', () => {
    const thorn = play({ tribeId: 'T2', card: 'Thorn Trap', round: 1, targetTribeId: 'T4',
      effects: [{ tribeId: 'T4', seeds: 0, suggestedSeeds: 0 }] });
    expect(suggestResponse('Shield of Faith', thorn, 'T4', null)).toEqual({ lines: [], rule: 'recorded_only' });
  });
});

describe('fruit cards', () => {
  it('offers the fruits each side holds', () => {
    expect(fruitOptions('Thorn Trap', 'T2', 'T1', FRUIT)).toEqual({ take: ['peach', 'strawberry'], give: [] });
    expect(fruitOptions('Fruitful Exchange', 'T1', 'T4', FRUIT)).toEqual({ take: ['orange'], give: ['peach', 'strawberry'] });
    expect(fruitOptions('Fruitful Exchange', 'T1', null, FRUIT)).toEqual({ take: [], give: [] });
    expect(fruitOptions('Storms', 'T1', null, FRUIT)).toEqual({ take: [], give: [] });
  });

  it('picks the only option, or the tapped one if offered', () => {
    expect(chosenFruit(['strawberry'], null)).toBe('strawberry');
    expect(chosenFruit(['peach', 'strawberry'], null)).toBeNull();
    expect(chosenFruit(['peach', 'strawberry'], 'strawberry')).toBe('strawberry');
    expect(chosenFruit(['peach'], 'strawberry')).toBe('peach');
  });

  it('says why a fruit card cannot be sent', () => {
    const block = (card: string, p: string, t: string | null, totals = TOTALS) =>
      fruitBlockMessage(card, p, t, FRUIT, totals, nameOf);
    expect(block('Thorn Trap', 'T1', 'T3')).toBe('Firm Foundation has no fruit to steal. This play cannot be sent.');
    expect(block('Fruitful Exchange', 'T1', 'T3')).toBe('Firm Foundation has no fruit to swap. This play cannot be sent.');
    expect(block('Fruitful Exchange', 'T3', 'T1')).toBe('Firm Foundation has no fruit to give. This play cannot be sent.');
    expect(block('Thorn Trap', 'T1', 'T4')).toBeNull();
    expect(block('Thorn Trap', 'T1', null)).toBeNull();
    expect(block('Photosynthesis', 'T2', null, { ...TOTALS, T2: 24 })).toBe(
      'Spiritual Fervour needs at least 25 seeds for Photosynthesis. This play cannot be sent.',
    );
    expect(block('Photosynthesis', 'T2', null, { ...TOTALS, T2: 25 })).toBeNull();
  });

  it('finds a fruit a tribe would lose but does not hold', () => {
    expect(missingFruit([{ tribeId: 'T2', fruit: 'strawberry', delta: -1 }], FRUIT)).toBeNull();
    expect(missingFruit([{ tribeId: 'T2', fruit: 'peach', delta: -1 }], FRUIT)).toEqual({ tribeId: 'T2', fruit: 'peach', delta: -1 });
    expect(
      missingFruit([{ tribeId: 'T2', fruit: 'strawberry', delta: -1 }, { tribeId: 'T2', fruit: 'strawberry', delta: -1 }], FRUIT),
    ).toEqual({ tribeId: 'T2', fruit: 'strawberry', delta: -2 });
  });

  it('puts a fruit on the tribe seed row, else its own row', () => {
    expect(
      toEffects([{ tribeId: 'T2', seeds: -20, suggestedSeeds: -20 }], [{ tribeId: 'T2', fruit: 'peach', delta: 1 }]),
    ).toEqual([{ tribeId: 'T2', seeds: -20, suggestedSeeds: -20, fruit: 'peach', fruitDelta: 1 }]);
    expect(toEffects([], [{ tribeId: 'T1', fruit: 'strawberry', delta: -1 }, { tribeId: 'T2', fruit: 'strawberry', delta: 1 }])).toEqual([
      { tribeId: 'T1', seeds: 0, suggestedSeeds: 0, fruit: 'strawberry', fruitDelta: -1 },
      { tribeId: 'T2', seeds: 0, suggestedSeeds: 0, fruit: 'strawberry', fruitDelta: 1 },
    ]);
  });

  it('Shield of Faith gives a stolen fruit back; Reap passes the theft on', () => {
    const thorn = play({ tribeId: 'T2', card: 'Thorn Trap', round: 1, targetTribeId: 'T1',
      effects: [
        { tribeId: 'T1', seeds: 0, suggestedSeeds: 0, fruit: 'strawberry', fruitDelta: -1 },
        { tribeId: 'T2', seeds: 0, suggestedSeeds: 0, fruit: 'strawberry', fruitDelta: 1 },
      ] });
    expect(suggestResponse('Shield of Faith', thorn, 'T1', null)).toEqual({
      lines: [],
      rule: 'block_attack',
      fruits: [
        { tribeId: 'T1', fruit: 'strawberry', delta: 1 },
        { tribeId: 'T2', fruit: 'strawberry', delta: -1 },
      ],
    });
    expect(suggestResponse('Reap What You Sow', thorn, 'T1', 'T4').fruits).toEqual([
      { tribeId: 'T1', fruit: 'strawberry', delta: 1 },
      { tribeId: 'T4', fruit: 'strawberry', delta: -1 },
    ]);
  });
});

describe('roundSummary', () => {
  it('lists per tribe what it played in the round, without responses or voided plays', () => {
    const a = play({ tribeId: 'T1', card: 'Photosynthesis', round: 2 });
    const b = play({ tribeId: 'T3', card: 'Storms', round: 2 });
    const c = play({ tribeId: 'T3', card: 'Good Soil', round: 2 });
    const r = play({ tribeId: 'T2', card: 'Shield of Faith', round: 2, respondsToPlayId: b.playId });
    const old = play({ tribeId: 'T4', card: 'Good Soil', round: 1 });
    const voided = play({ tribeId: 'T4', card: 'Best Soil', round: 2, status: 'Voided' });
    const s = roundSummary([a, b, c, r, old, voided], 2);
    expect(Object.keys(s).sort()).toEqual(['T1', 'T3']);
    expect(s['T3'].map((p) => p.card)).toEqual(['Storms', 'Good Soil']);
  });

  it('picks the first tribe that has not played, else stays', () => {
    const s = roundSummary([play({ tribeId: 'T2', card: 'Storms', round: 1 })], 1);
    expect(nextTribe(['T2', 'T1', 'T4', 'T3'], s, 'T2')).toBe('T1');
    const all = roundSummary(['T1', 'T2', 'T3', 'T4'].map((t) => play({ tribeId: t, card: 'Storms', round: 1 })), 1);
    expect(nextTribe(['T2', 'T1', 'T4', 'T3'], all, 'T4')).toBe('T4');
  });
});

describe('unansweredAttacks', () => {
  it('lists attacks that hit the tribe and are not answered, newest first', () => {
    const storms = play({ tribeId: 'T3', card: 'Storms', round: 1,
      effects: [{ tribeId: 'T3', seeds: 15, suggestedSeeds: 15 }, { tribeId: 'T1', seeds: -5, suggestedSeeds: -5 }] });
    const bird = play({ tribeId: 'T2', card: 'Bird Is Hungry', round: 2, targetTribeId: 'T1',
      effects: [{ tribeId: 'T2', seeds: 20, suggestedSeeds: 20 }, { tribeId: 'T1', seeds: -20, suggestedSeeds: -20 }] });
    const other = play({ tribeId: 'T2', card: 'Thorn Trap', round: 2, targetTribeId: 'T4' });
    const power = play({ tribeId: 'T2', card: 'Rains of Blessings', round: 2, targetTribeId: 'T1' });
    expect(unansweredAttacks([storms, bird, other, power], 'T1').map((p) => p.card)).toEqual(['Bird Is Hungry', 'Storms']);

    const shield = play({ tribeId: 'T1', card: 'Shield of Faith', round: 2, respondsToPlayId: bird.playId });
    expect(unansweredAttacks([storms, bird, other, power, shield], 'T1').map((p) => p.card)).toEqual(['Storms']);
  });

  it('knows the two defensive cards', () => {
    expect(['Shield of Faith', 'Reap What You Sow'].every(isDefensive)).toBe(true);
    expect(['Living Waters', 'Good Soil', 'Bird Is Hungry'].some(isDefensive)).toBe(false);
  });
});
