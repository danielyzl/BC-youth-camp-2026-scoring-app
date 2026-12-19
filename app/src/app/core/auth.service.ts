import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SignInData } from './types';

const STORAGE_KEY = 'ssk.session';

export interface Session {
  token: string;
  expiresAt: string; // ISO, from the server (5 days after sign in for everyone)
  username: string;
  displayName: string;
}

/** Why the user was sent to Sign in: the session ran out, or the server removed access (FORBIDDEN). */
export type ExpiredReason = 'expired' | 'forbidden';

/** Where to go back to after a forced sign in, who was signed in, and why. */
export interface ExpiredNotice {
  username: string;
  returnUrl: string;
  reason: ExpiredReason;
}

/**
 * Holds the sign-in token and its expiry. It never calls the backend itself
 * (ApiService does), so the two services do not depend on each other in a loop.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);
  private readonly session = signal<Session | null>(this.load());

  readonly user = computed(() => this.session());
  readonly signedIn = computed(() => this.session() !== null);
  /** When the token runs out, from the sign-in reply. Never hard-coded. */
  readonly expiresAt = computed(() => {
    const s = this.session();
    return s ? new Date(s.expiresAt) : null;
  });
  /** Set when a write failed with SESSION_EXPIRED; read by the sign-in page. */
  readonly expiredNotice = signal<ExpiredNotice | null>(null);

  /** The token, or null when there is none or it has run out. */
  token(): string | null {
    const s = this.session();
    if (!s) return null;
    if (this.isExpired(s)) {
      this.clear();
      return null;
    }
    return s.token;
  }

  /** True when a session exists and has not run out (checked now, not cached). */
  isValid(): boolean {
    return this.token() !== null;
  }

  setSession(data: SignInData): void {
    const s: Session = {
      token: data.token,
      expiresAt: data.expiresAt,
      username: data.user.username,
      displayName: data.user.displayName,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    this.session.set(s);
    this.expiredNotice.set(null);
  }

  /** Sign out: clears the token. Drafts are kept until they are sent or discarded. */
  clear(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
  }

  /**
   * The server said SESSION_EXPIRED (or the token ran out locally before a write), or FORBIDDEN
   * (Users active = FALSE or the session was revoked: reason 'forbidden').
   * Go to Sign in with the notice and the username filled in; the screen's draft stays in DraftStore.
   */
  expire(reason: ExpiredReason = 'expired'): void {
    const username = this.session()?.username ?? this.expiredNotice()?.username ?? '';
    const returnUrl = this.router.url.startsWith('/sign-in') ? '/scores' : this.router.url;
    this.clear();
    this.expiredNotice.set({ username, returnUrl, reason });
    void this.router.navigate(['/sign-in'], { queryParams: { expired: 1, returnUrl } });
  }

  private isExpired(s: Session): boolean {
    return Date.parse(s.expiresAt) <= Date.now();
  }

  private load(): Session | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      if (!s.token || this.isExpired(s)) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return s;
    } catch {
      return null;
    }
  }
}
