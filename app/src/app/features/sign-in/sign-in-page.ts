import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, describeError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { newRequestId } from '../../core/api/request-id';
import { AuthService } from '../../core/auth.service';
import { ConfigStore } from '../../core/config.store';
import { SignOutService } from '../../core/sign-out.service';
import { StandingsStore } from '../../core/standings.store';
import { signOutWhen } from '../../shared/format';
import { VerseBlock } from '../../shared/verse-block';
import { VersionTag } from '../../shared/version-tag';

/**
 * Camp PINs are 4 digits. Kept as a string, so a leading zero stays (the server accepts 4-12 characters).
 */
export const PIN_LENGTH = 4;

/**
 * PHASE 1 SKELETON: a plain username + PIN form so the guarded screens can be reached.
 * Phase 4 replaces the PIN field with the keypad and dots, and finishes the wrong PIN, locked and
 * session-expired states.
 */
@Component({
  selector: 'app-sign-in-page',
  imports: [RouterLink, VerseBlock, VersionTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sign-in-page.html',
  styleUrl: './sign-in-page.scss',
})
export class SignInPage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly configStore = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
  private readonly router = inject(Router);
  protected readonly signOut = inject(SignOutService);

  /** Already signed in (a later visit): who, and when the sign-in runs out. */
  protected readonly current = computed(() => {
    const u = this.auth.user();
    if (!u) return null;
    const d = this.auth.expiresAt();
    return { name: u.displayName || u.username, until: d && !Number.isNaN(d.getTime()) ? signOutWhen(d) : '' };
  });

  /** Query params (bound by the router). */
  /** Undefined when the query string has none (the router binds a missing param as undefined). */
  readonly returnUrl = input<string | undefined>(undefined);
  readonly expired = input(false, { transform: (v: unknown) => v === '1' || v === 1 || v === true });
  /** Sent here because the server removed access (FORBIDDEN), not because the session ran out. */
  protected readonly forbidden = computed(() => this.auth.expiredNotice()?.reason === 'forbidden');

  /** returnUrl from the query string, kept inside the app (a path starting with one "/"). */
  protected readonly safeReturn = computed(() => {
    const url = this.returnUrl() ?? '';
    return url.startsWith('/') && !url.startsWith('//') ? url : '';
  });

  protected readonly username = signal(this.auth.expiredNotice()?.username ?? '');
  protected readonly pin = signal('');
  protected readonly error = signal('');
  protected readonly sending = signal(false);
  private readonly locked = signal(false);
  /** One id per sign-in attempt; reused if that attempt is retried. */
  private requestId = newRequestId();

  protected readonly ready = computed(() => this.pin().length === PIN_LENGTH && !this.locked());
  protected readonly missing = computed(() => {
    if (this.locked()) return 'Account locked';
    const left = PIN_LENGTH - this.pin().length;
    if (left > 0) return `${left} more digit${left === 1 ? '' : 's'}`;
    return 'Sign in';
  });

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  /** Digits only, 4 at most. The PIN is a string: leading zeros are kept, it is never turned into a number. */
  protected setPin(value: string): void {
    this.pin.set(value.replace(/\D/g, '').slice(0, PIN_LENGTH));
    if (!this.locked()) this.error.set('');
    this.requestId = newRequestId();
  }

  protected async submit(): Promise<void> {
    const username = this.username().trim();
    if (!username) {
      this.error.set('Enter your username.');
      return;
    }
    if (!this.ready() || this.sending()) return;
    this.sending.set(true);
    try {
      const data = await this.api.signIn(username, this.pin(), this.requestId);
      this.auth.setSession(data);
      this.configStore.clear();
      this.standings.clear();
      const target = this.safeReturn() || this.auth.expiredNotice()?.returnUrl || '/scores';
      try {
        await this.router.navigateByUrl(target);
      } catch (navErr) {
        // Signed in fine; the next screen failed to open. Say so, and keep the cause for the console.
        console.error('Opening the next page after sign in failed:', navErr);
        this.error.set('You are signed in, but the next page did not open. Reload the page and try again.');
      }
    } catch (err) {
      this.requestId = newRequestId();
      if (err instanceof ApiError && err.code === 'WRONG_PIN') {
        const n = err.triesLeft ?? 0;
        this.error.set(`Wrong PIN. ${n} ${n === 1 ? 'try' : 'tries'} left. Delete a digit and try again.`);
      } else if (err instanceof ApiError && err.code === 'LOCKED') {
        this.locked.set(true);
        this.error.set('This account is locked. Ask an organizer to unlock it.');
      } else if (err instanceof ApiError && err.code === 'UNKNOWN_USER') {
        this.error.set('That username is not on the list. Check the spelling.');
      } else if (err instanceof ApiError && err.code === 'FORBIDDEN') {
        // error.reason says which (never the message text).
        this.error.set(
          err.reason === 'NO_PIN'
            ? 'This account has no PIN yet. Ask an organizer to set one.'
            : err.reason === 'ACCESS_REMOVED'
              ? 'Access for this account was removed. Ask an organizer.'
              : 'This account is switched off. Ask an organizer.',
        );
      } else {
        this.error.set(describeError(err, 'Sign in'));
      }
    } finally {
      this.sending.set(false);
    }
  }
}
