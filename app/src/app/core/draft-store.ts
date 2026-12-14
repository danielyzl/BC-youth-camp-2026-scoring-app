import { Injectable } from '@angular/core';

const PREFIX = 'ssk.draft.';

/**
 * Keeps unsent entries (for example the half-entered Scores order and seeds) in sessionStorage,
 * keyed by screen, so a forced re-sign-in loses nothing. Cleared only when the entry is sent or discarded.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {
  get<T>(screen: string): T | null {
    try {
      const raw = sessionStorage.getItem(PREFIX + screen);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  set<T>(screen: string, draft: T): void {
    sessionStorage.setItem(PREFIX + screen, JSON.stringify(draft));
  }

  clear(screen: string): void {
    sessionStorage.removeItem(PREFIX + screen);
  }
}
