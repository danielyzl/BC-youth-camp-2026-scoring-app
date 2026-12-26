import { justInTribe } from './board-page';

const TRIBES = [
  { tribeId: 'T1', name: 'Living Water' },
  { tribeId: 'T2', name: 'Spiritual Fervour' },
  { tribeId: 'T3', name: 'Firm Foundation' },
  { tribeId: 'T4', name: 'Mighty Wind' },
];

describe('justInTribe (Just in banner colour)', () => {
  it('a card play takes the colour of the tribe that played', () => {
    expect(justInTribe('Mighty Wind played Bird Is Hungry on Firm Foundation', 'card', TRIBES)).toBe('T4');
  });

  it('another event naming one tribe takes that tribe', () => {
    expect(justInTribe('Fruits: Living Water +1 peach', 'fruit', TRIBES)).toBe('T1');
  });

  it('no colour when the label names no tribe or several', () => {
    expect(justInTribe('Scored Dirty Game', 'award', TRIBES)).toBeNull();
    expect(justInTribe('Fruits: Living Water peach, Mighty Wind strawberry', 'fruit', TRIBES)).toBeNull();
  });
});
