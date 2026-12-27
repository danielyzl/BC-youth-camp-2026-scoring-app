import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';

/** Night 1 One-Stroke Pictionary: same 8 words, same order, for every tribe. */
export const PICTIONARY_WORDS: readonly string[] = [
  'Umbrella',
  'Elephant',
  'Wheat',
  'Windmill',
  'Submarine',
  'Bubble tea',
  'Skateboarding',
  'Taking a selfie',
];

const STORAGE_KEY = 'games.pictionary.v1';

interface SavedState {
  index: number;
  answered: boolean[];
}

function loadState(count: number): SavedState {
  const empty: SavedState = { index: 0, answered: Array(count).fill(false) };
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const answered = Array.isArray(parsed.answered) && parsed.answered.length === count ? parsed.answered.map((a) => a === true) : empty.answered;
    const index = typeof parsed.index === 'number' && parsed.index >= 0 && parsed.index < count ? Math.floor(parsed.index) : 0;
    return { index, answered };
  } catch {
    return empty;
  }
}

/**
 * Games tab: a tap-through word deck for game masters. Kept on this phone only (localStorage); nothing goes to the backend.
 */
@Component({
  selector: 'app-games-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './games-page.html',
  styleUrl: './games-page.scss',
})
export class GamesPage {
  readonly words = PICTIONARY_WORDS;
  private readonly start = loadState(PICTIONARY_WORDS.length);

  readonly index = signal(this.start.index);
  readonly answered = signal<boolean[]>(this.start.answered);

  readonly word = computed(() => this.words[this.index()]);
  readonly score = computed(() => this.answered().filter(Boolean).length);
  readonly isAnswered = computed(() => this.answered()[this.index()]);

  constructor() {
    effect(() => {
      const state: SavedState = { index: this.index(), answered: this.answered() };
      try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Storage full or blocked: the deck still works for this visit.
      }
    });
  }

  next(): void {
    this.index.update((i) => (i + 1) % this.words.length);
  }

  prev(): void {
    this.index.update((i) => (i - 1 + this.words.length) % this.words.length);
  }

  goTo(i: number): void {
    if (i >= 0 && i < this.words.length) this.index.set(i);
  }

  toggleAnswered(): void {
    const i = this.index();
    this.answered.update((list) => list.map((a, n) => (n === i ? !a : a)));
  }

  reset(): void {
    if (!globalThis.confirm?.('Clear all marks and start again from word 1?')) return;
    this.answered.set(Array(this.words.length).fill(false));
    this.index.set(0);
  }
}
