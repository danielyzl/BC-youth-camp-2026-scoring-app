import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api/api.service';
import { AuthService } from './auth.service';
import { ConfigStore } from './config.store';

/**
 * Sign out: tell the server (best effort, signOut is optional), then forget the token here.
 * Drafts stay in DraftStore until they are sent or discarded (brief section 9).
 */
@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly config = inject(ConfigStore);
  private readonly router = inject(Router);

  async signOut(): Promise<void> {
    if (this.auth.isValid()) {
      try {
        await this.api.signOut();
      } catch {
        // Offline or already ended: the token is dropped here anyway.
      }
    }
    this.auth.clear();
    this.auth.expiredNotice.set(null);
    this.config.clear();
    await this.router.navigateByUrl('/sign-in');
  }
}

/** "Tue 1 Jan, 21:30": when a sign-in runs out. */
export function signOutWhen(date: Date): string {
  const day = date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

/** "5 days" or "36 hours", from getConfig.tokenHours. */
export function tokenLife(hours: number): string {
  if (hours % 24 === 0) {
    const d = hours / 24;
    return `${d} day${d === 1 ? '' : 's'}`;
  }
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}
