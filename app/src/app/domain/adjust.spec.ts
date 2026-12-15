import { adjustmentPreview, adjustmentProblem, parseAmount, signedDelta, signedSeeds } from './adjust';

describe('adjust points', () => {
  it('reads whole numbers of at least 1', () => {
    expect(parseAmount('20')).toBe(20);
    expect(parseAmount(' 7 ')).toBe(7);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('2.5')).toBeNull();
    expect(parseAmount('-3')).toBeNull();
    expect(parseAmount('1e3')).toBeNull();
  });

  it('signs the delta from the toggle', () => {
    expect(signedDelta('add', '20')).toBe(20);
    expect(signedDelta('sub', '20')).toBe(-20);
    expect(signedDelta('sub', 'x')).toBe(0);
  });

  it('gives the first missing piece, in the button words', () => {
    const ok = { tribeId: 'T1', sign: 'add' as const, amount: '20', reason: 'Helped pack up' };
    expect(adjustmentProblem(ok)).toBeNull();
    expect(adjustmentProblem({ ...ok, tribeId: null, amount: '' })).toBe('Choose a tribe');
    expect(adjustmentProblem({ ...ok, amount: '0' })).toBe('Enter how many seeds');
    expect(adjustmentProblem({ ...ok, reason: ' ab ' })).toBe('Add a reason');
    expect(adjustmentProblem({ ...ok, reason: 'abc' })).toBeNull();
    expect(adjustmentProblem({ ...ok, reason: 'x'.repeat(201) })).toContain('200');
    expect(adjustmentProblem({ ...ok, reason: 'x'.repeat(200) })).toBeNull();
  });

  it('previews the seed total before and after', () => {
    expect(adjustmentPreview('Living Water', 490, 'add', '20')).toBe('Living Water seed total: 490 to 510');
    expect(adjustmentPreview('Living Water', 490, 'sub', '20')).toBe('Living Water seed total: 490 to 470');
    expect(adjustmentPreview(null, 490, 'add', '20')).toBe('');
    expect(adjustmentPreview('Living Water', 490, 'add', '')).toBe('');
  });

  it('writes signed seeds with a real minus sign', () => {
    expect(signedSeeds(15)).toBe('+15');
    expect(signedSeeds(-10)).toBe('−10');
    expect(signedSeeds(0)).toBe('0');
  });
});
