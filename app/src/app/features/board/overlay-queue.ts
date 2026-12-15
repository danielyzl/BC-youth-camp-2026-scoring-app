import { signal } from '@angular/core';

/** How long a card play stays on screen (about 10 s, decided), unless tapped. */
export const OVERLAY_HOLD_MS = 10_000;
/** The fade out before the next one. */
export const OVERLAY_FADE_MS = 400;

/**
 * Shows items one after another: each for OVERLAY_HOLD_MS (or until dismissed), then a short fade.
 * Items that arrive together wait their turn.
 */
export class OverlayQueue<T> {
  readonly current = signal<T | null>(null);
  /** True during the fade out. */
  readonly leaving = signal(false);
  private waiting: T[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  get pending(): number {
    return this.waiting.length;
  }

  push(item: T): void {
    this.waiting.push(item);
    if (this.current() === null) this.showNext();
  }

  /** Tap or Escape: fade the current one and move on. */
  dismiss(): void {
    if (this.current() === null || this.leaving()) return;
    this.clearTimer();
    this.leaving.set(true);
    this.timer = setTimeout(() => {
      this.leaving.set(false);
      this.current.set(null);
      this.showNext();
    }, OVERLAY_FADE_MS);
  }

  clear(): void {
    this.clearTimer();
    this.waiting = [];
    this.leaving.set(false);
    this.current.set(null);
  }

  private showNext(): void {
    const next = this.waiting.shift();
    if (next === undefined) return;
    this.current.set(next);
    this.timer = setTimeout(() => this.dismiss(), OVERLAY_HOLD_MS);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
