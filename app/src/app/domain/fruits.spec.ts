import { CHEER_DAYS, FRUIT_REASONS, cheerDayOfGame, cheerGameId, isReason, oneAwardProblem, reasonNote, reasonOf } from './fruits';

describe('fruits (camp doc rules, ad hoc form)', () => {
  it('has a cheer reason for Days 1 to 3 only, with no fruit picked (it depends on the place)', () => {
    expect(CHEER_DAYS).toEqual([1, 2, 3]);
    expect(FRUIT_REASONS.filter((r) => r.cheerDay).map((r) => r.id)).toEqual(['cheers1', 'cheers2', 'cheers3']);
    expect(reasonOf('cheers2')).toEqual(jasmineLike({ fruit: null, cheerDay: 2, label: 'Cheers: Day 2' }));
  });

  it('finds the cheer row only when the server has it', () => {
    expect(cheerGameId(2, ['D1_MASS', 'D2_CHEER'])).toBe('D2_CHEER');
    expect(cheerGameId(3, ['D1_MASS', 'D2_CHEER'])).toBeUndefined();
  });

  it('knows which Points rows are cheers that give fruit', () => {
    expect(cheerDayOfGame('D1_CHEER')).toBe(1);
    expect(cheerDayOfGame('D3_CHEER')).toBe(3);
    expect(cheerDayOfGame('D4_CHEER')).toBeNull();
    expect(cheerDayOfGame('D2_DIRTY')).toBeNull();
  });

  it('picks the fruit the doc names, and none where it leaves it open', () => {
    expect(reasonOf('workshop').fruit).toBe('peach');
    expect(reasonOf('service2').fruit).toBe('orange');
    expect(isReason('discipline')).toBe(false);
    expect(reasonOf('nope')).toBe(FRUIT_REASONS[0]);
    expect(isReason('cheers1')).toBe(true);
    expect(isReason('cheers4')).toBe(false);
  });

  it('saves the reason as the note, and Other needs words', () => {
    expect(reasonNote('workshop', '')).toBe('Spiritual engagement: Day 2 workshop');
    expect(reasonNote('cheers1', '')).toBe('Cheers: Day 1');
    expect(reasonNote('other', '  helped clean up ')).toBe('Other: helped clean up');
    expect(oneAwardProblem('other', 'T1', 'peach', 'ok')).toBe('Say what it is for');
    expect(oneAwardProblem('other', 'T1', 'peach', 'helped')).toBeNull();
    expect(oneAwardProblem('workshop', null, 'peach')).toBe('Choose a tribe');
    expect(oneAwardProblem('cheers1', 'T1', null)).toBe('Choose a fruit');
  });
});

function jasmineLike(o: object) {
  return expect.objectContaining(o);
}
