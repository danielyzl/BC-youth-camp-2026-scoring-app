import { CardPlay } from '../core/types';
import { isDefensive } from '../core/cards';
import { nextTribe, roundSummary, suggestEffects, suggestResponse, unansweredAttacks } from './card-play';

// Subtotals before the fruit bonus.
const TOTALS = { T1: 490, T2: 370, T3: 408, T4: 380 };

let n = 0;
function play(p: Partial<CardPlay> & Pick<CardPlay, 'tribeId' | 'card' | 'round'>): CardPlay {
  n++;
  return {
    playId: `PL${n}`,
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
    const s = suggestEffects('Bird Is Hungry', 'T1', 'T3', TOTALS);
    expect(s.lines).toEqual([
      { tribeId: 'T1', seeds: 20 },
      { tribeId: 'T3', seeds: -20 },
    ]);
  });

  it('Storms takes 5 from each other tribe', () => {
    const s = suggestEffects('Storms', 'T3', null, TOTALS);
    expect(s.lines).toEqual([
      { tribeId: 'T3', seeds: 15 },
      { tribeId: 'T1', seeds: -5 },
      { tribeId: 'T2', seeds: -5 },
      { tribeId: 'T4', seeds: -5 },
    ]);
  });

  it('Soil cards give 5, 10 and 15% of the player subtotal', () => {
    expect(suggestEffects('Good Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 19 }]);
    expect(suggestEffects('Better Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 37 }]);
    expect(suggestEffects('Best Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 56 }]);
  });

  it('Small Harvest and Shared Blessings are fixed', () => {
    expect(suggestEffects('Small Harvest', 'T4', null, TOTALS).lines).toEqual([{ tribeId: 'T4', seeds: 10 }]);
    expect(suggestEffects('Shared Blessings', 'T4', 'T1', TOTALS).lines).toEqual([
      { tribeId: 'T4', seeds: 8 },
      { tribeId: 'T1', seeds: 8 },
    ]);
  });

  it('Rocky Ground moves no seeds and flags the target', () => {
    expect(suggestEffects('Rocky Ground', 'T2', 'T4', TOTALS)).toMatchObject({
      lines: [{ tribeId: 'T4', seeds: 0, flag: 'halve_next_award' }],
      rule: 'halve_next_award',
    });
  });

  it('records other attacks with 0 and other power cards with nothing', () => {
    expect(suggestEffects('Thorn Trap', 'T2', 'T4', TOTALS)).toEqual({
      lines: [{ tribeId: 'T4', seeds: 0 }],
      rule: 'attack_recorded_only',
    });
    expect(suggestEffects('Sunlight', 'T2', null, TOTALS)).toEqual({ lines: [], rule: 'recorded_only' });
  });

  it('waits for a target when the card needs one', () => {
    expect(suggestEffects('Bird Is Hungry', 'T1', null, TOTALS).rule).toBe('needs_target');
  });

  it('accepts card ids as well as names', () => {
    expect(suggestEffects('smallharvest', 'T4', null, TOTALS).lines).toEqual([{ tribeId: 'T4', seeds: 10 }]);
  });
});

describe('suggestResponse', () => {
  it('gives back what the attack took and takes it off the attacker', () => {
    const bird = play({ tribeId: 'T1', card: 'Bird Is Hungry', round: 1, targetTribeId: 'T3',
      effects: [{ tribeId: 'T1', seeds: 20, suggestedSeeds: 20 }, { tribeId: 'T3', seeds: -20, suggestedSeeds: -20 }] });
    expect(suggestResponse(bird, 'T3')).toEqual({
      lines: [
        { tribeId: 'T3', seeds: 20 },
        { tribeId: 'T1', seeds: -20 },
      ],
      rule: 'reverse_attack',
    });
  });

  it('cancels a Rocky Ground halving aimed at the responder', () => {
    const rocky = play({ tribeId: 'T2', card: 'Rocky Ground', round: 1, targetTribeId: 'T4',
      effects: [{ tribeId: 'T4', seeds: 0, suggestedSeeds: 0, flag: 'halve_next_award' }] });
    expect(suggestResponse(rocky, 'T4')).toMatchObject({
      lines: [{ tribeId: 'T4', seeds: 0, flag: 'cancel_halve_next_award' }],
    });
  });

  it('records only when the responder lost nothing', () => {
    const thorn = play({ tribeId: 'T2', card: 'Thorn Trap', round: 1, targetTribeId: 'T4',
      effects: [{ tribeId: 'T4', seeds: 0, suggestedSeeds: 0 }] });
    expect(suggestResponse(thorn, 'T4')).toEqual({ lines: [], rule: 'recorded_only' });
  });
});

describe('roundSummary', () => {
  it('lists per tribe what it played in the round, without responses or voided plays', () => {
    const a = play({ tribeId: 'T1', card: 'Small Harvest', round: 2 });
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
    const other = play({ tribeId: 'T2', card: 'Rocky Ground', round: 2, targetTribeId: 'T4' });
    const power = play({ tribeId: 'T2', card: 'Small Harvest', round: 2 });
    expect(unansweredAttacks([storms, bird, other, power], 'T1').map((p) => p.card)).toEqual(['Bird Is Hungry', 'Storms']);

    const shield = play({ tribeId: 'T1', card: 'Shield of Faith', round: 2, respondsToPlayId: bird.playId });
    expect(unansweredAttacks([storms, bird, other, power, shield], 'T1').map((p) => p.card)).toEqual(['Storms']);
  });

  it('knows the four defensive cards', () => {
    expect(['Living Water', 'Shield of Faith', 'Deep Roots', 'Reap What You Sow'].every(isDefensive)).toBe(true);
    expect(isDefensive('Good Soil')).toBe(false);
  });
});
