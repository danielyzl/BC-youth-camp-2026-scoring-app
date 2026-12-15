import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** The wide (projector / desktop) layout starts here. */
export const WIDE_QUERY = '(min-width: 900px)';

/** A signal that follows a media query. Call in an injection context. */
export function mediaSignal(query: string): Signal<boolean> {
  if (typeof window === 'undefined' || !window.matchMedia) return signal(false);
  const mql = window.matchMedia(query);
  const value = signal(mql.matches);
  const onChange = (e: MediaQueryListEvent) => value.set(e.matches);
  mql.addEventListener?.('change', onChange);
  inject(DestroyRef).onDestroy(() => mql.removeEventListener?.('change', onChange));
  return value.asReadonly();
}
