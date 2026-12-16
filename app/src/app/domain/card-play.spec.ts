import { CardPlay } from '../core/types';
import { isDefensive } from '../core/cards';
import { nextTribe, roundSummary, seedsLostToAttacks, suggestEffects, suggestResponse, unansweredAttacks } from './card-play';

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
    expect(suggestEffects('Bird Is Hungry', 'T1', 'T3', TOTALS)).toEqual({
      lines: [
        { tribeId: 'T1', seeds: 20 },
        { tribeId: 'T3', seeds: -20 },
      ],
      rule: 'steal_percent',
      percent: 5,
    });
  });

  it('Storms takes 15 from each other tribe for the player', () => {
    expect(suggestEffects('Storms', 'T3', null, TOTALS).lines).toEqual([
      { tribeId: 'T3', seeds: 45 },
      { tribeId: 'T1', seeds: -15 },
      { tribeId: 'T2', seeds: -15 },
      { tribeId: 'T4', seeds: -15 },
    ]);
  });

  it('Rains of Blessings gives the player and the chosen tribe 8 each', () => {
    expect(suggestEffects('Rains of Blessings', 'T4', 'T1', TOTALS).lines).toEqual([
      { tribeId: 'T4', seeds: 8 },
      { tribeId: 'T1', seeds: 8 },
    ]);
  });

  it('Soil cards give 5, 10 and 15% of the player subtotal', () => {
    expect(suggestEffects('Good Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 19 }]);
    expect(suggestEffects('Better Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 37 }]);
    expect(suggestEffects('Best Soil', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 56 }]);
  });

  it('Living Waters gives back half of what attacks took today', () => {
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
    expect(suggestEffects('Living Waters', 'T1', null, TOTALS, today)).toEqual({
      lines: [{ tribeId: 'T1', seeds: 20 }],
      rule: 'restore_lost',
      percent: 50,
      base: 40,
    });
    expect(suggestEffects('Living Waters', 'T4', null, TOTALS, today).lines).toEqual([{ tribeId: 'T4', seeds: 0 }]);
  });

  it('Photosynthesis costs the player 20 seeds', () => {
    expect(suggestEffects('Photosynthesis', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: -20 }]);
  });

  it('Small Wither takes 10% of the target subtotal, to nobody', () => {
    expect(suggestEffects('Small Wither', 'T2', 'T1', TOTALS).lines).toEqual([{ tribeId: 'T1', seeds: -49 }]);
  });

  it('records Thorn Trap and Fruitful Exchange with no seed change', () => {
    for (const card of ['Thorn Trap', 'Fruitful Exchange']) {
      expect(suggestEffects(card, 'T2', 'T4', TOTALS)).toEqual({ lines: [{ tribeId: 'T4', seeds: 0 }], rule: 'fruit_only' });
    }
  });

  it('waits for a target when the card needs one', () => {
    for (const card of ['Bird Is Hungry', 'Rains of Blessings', 'Small Wither', 'Thorn Trap']) {
      expect(suggestEffects(card, 'T1', null, TOTALS).rule).toBe('needs_target');
    }
  });

  it('accepts card ids, and names with the tag after them', () => {
    expect(suggestEffects('photosynthesis', 'T4', null, TOTALS).lines).toEqual([{ tribeId: 'T4', seeds: -20 }]);
    expect(suggestEffects('Good Soil (+5%)', 'T2', null, TOTALS).lines).toEqual([{ tribeId: 'T2', seeds: 19 }]);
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
