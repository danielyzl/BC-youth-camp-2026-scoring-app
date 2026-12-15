import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api/api.service';
import { AuthService } from './auth.service';
import { ConfigStore } from './config.store';
import { StandingsStore } from './standings.store';

/**
 * Sign out: tell the server (best effort, signOut is optional), then forget the token here.
 * Drafts stay in DraftStore until they are sent or discarded (brief section 9).
 */
@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly config = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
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
    this.standings.clear();
    await this.router.navigateByUrl('/sign-in');
  }
}
