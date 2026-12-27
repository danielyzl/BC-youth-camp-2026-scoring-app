import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { GamesPage, PICTIONARY_WORDS } from './games-page';

describe('GamesPage (Pictionary word deck)', () => {
  beforeEach(() => localStorage.clear());

  function create() {
    const fixture = TestBed.createComponent(GamesPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (sel: string) => (el.querySelector(sel) as HTMLElement).textContent?.trim();
    const tap = (sel: string) => {
      (el.querySelector(sel) as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, text, tap };
  }

  it('starts on word 1 with score 0/8', () => {
    const { text } = create();
    expect(text('.word')).toBe(PICTIONARY_WORDS[0]);
    expect(text('.score')).toBe('Score 0/8');
  });

  it('moves forward, back and wraps around', () => {
    const { text, tap } = create();
    tap('.half.right');
    expect(text('.word')).toBe(PICTIONARY_WORDS[1]);
    tap('.half.left');
    tap('.half.left');
    expect(text('.word')).toBe(PICTIONARY_WORDS[7]);
  });

  it('marks and unmarks a word, and the score follows', () => {
    const { text, tap, el } = create();
    tap('.mark');
    expect(text('.score')).toBe('Score 1/8');
    expect(el.querySelectorAll('.dot.filled').length).toBe(1);
    tap('.mark');
    expect(text('.score')).toBe('Score 0/8');
  });

  it('jumps to a word from its dot', () => {
    const { text, el, fixture } = create();
    (el.querySelectorAll('.dot')[4] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('.word')).toBe(PICTIONARY_WORDS[4]);
  });

  it('keeps marks after a reload', () => {
    const first = create();
    first.tap('.mark');
    TestBed.flushEffects();
    first.fixture.destroy();
    TestBed.resetTestingModule();
    const second = create();
    expect(second.text('.score')).toBe('Score 1/8');
  });

  it('clears only after the reset is confirmed', () => {
    const { text, tap } = create();
    tap('.mark');
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    tap('.reset');
    expect(text('.score')).toBe('Score 1/8');
    confirmSpy.mockReturnValue(true);
    tap('.reset');
    expect(text('.score')).toBe('Score 0/8');
    confirmSpy.mockRestore();
  });
});
