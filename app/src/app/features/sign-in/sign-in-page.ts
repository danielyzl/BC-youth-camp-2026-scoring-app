import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, describeError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { newRequestId } from '../../core/api/request-id';
import { AuthService } from '../../core/auth.service';
import { ConfigStore } from '../../core/config.store';
import { VerseBlock } from '../../shared/verse-block';

/**
 * PHASE 1 SKELETON: a plain username + PIN form so the guarded screens can be reached.
 * Phase 4 replaces the PIN field with the keypad and dots, and finishes the wrong PIN, locked and
 * session-expired states.
 */
@Component({
  selector: 'app-sign-in-page',
  imports: [VerseBlock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="gate" (submit)="$event.preventDefault(); submit()">
      <div class="stripes" aria-hidden="true">
        <span style="background: var(--tribe-T2)"></span>
        <span style="background: var(--tribe-T1)"></span>
        <span style="background: var(--tribe-T4)"></span>
        <span style="background: var(--tribe-T3)"></span>
      </div>

      @if (expired()) {
        <div class="notice" role="alert">
          <strong>Your session ended</strong>
          <span>Sign in again to carry on. What you were entering is kept, so nothing is lost.</span>
        </div>
      }

      <div class="head">
        <h1>Game master sign in</h1>
        <p>Your name goes on every score and card you change.</p>
      </div>

      <div class="field">
        <label for="username">Username</label>
        <input id="username" name="username" type="text" autocomplete="username" autocapitalize="none"
          spellcheck="false" placeholder="Your username" [value]="username()" (input)="username.set(inputValue($event))" />
      </div>

      <div class="field">
        <label for="pin">PIN</label>
        <input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password"
          maxlength="4" placeholder="4 digits" [class.wrong]="!!error()" [value]="pin()"
          (input)="setPin(inputValue($event))" />
        <div class="error" role="status" aria-live="polite">{{ error() }}</div>
      </div>

      <button type="submit" class="btn-primary" [disabled]="!ready() || sending()">
        {{ sending() ? 'Signing in…' : missing() }}
      </button>

      <app-verse-block />
    </form>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--cream);
    }
    .gate {
      max-width: 430px;
      margin: 0 auto;
      padding: 32px 24px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .stripes {
      display: flex;
      gap: 8px;
    }
    .stripes span {
      width: 28px;
      height: 14px;
      border-radius: 7px;
    }
    .notice {
      padding: 12px 14px;
      border-radius: var(--radius-control);
      border: 2px solid var(--ink);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 14px;
      line-height: 1.35;
      color: var(--hint);
    }
    .notice strong {
      font-size: 16px;
      font-weight: 800;
      color: var(--ink);
    }
    .head {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    h1 {
      font-size: 34px;
      line-height: 1.05;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .head p {
      color: var(--hint);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    label {
      font-weight: 700;
    }
    input {
      height: 52px;
      padding: 0 16px;
      border-radius: 12px;
      border: 1.5px solid var(--dashed);
      background: var(--surface);
      font-size: 18px;
      font-weight: 600;
    }
    input.wrong {
      border: 2.5px solid var(--error);
    }
    .error {
      min-height: 20px;
      font-size: 15px;
      font-weight: 600;
      color: var(--error);
    }
  `,
})
export class SignInPage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly configStore = inject(ConfigStore);
  private readonly router = inject(Router);

  /** Query params (bound by the router). */
  readonly returnUrl = input<string>('');
  readonly expired = input(false, { transform: (v: unknown) => v === '1' || v === 1 || v === true });

  protected readonly username = signal(this.auth.expiredNotice()?.username ?? '');
  protected readonly pin = signal('');
  protected readonly error = signal('');
  protected readonly sending = signal(false);
  private readonly locked = signal(false);
  /** One id per sign-in attempt; reused if that attempt is retried. */
  private requestId = newRequestId();

  protected readonly ready = computed(() => this.pin().length === 4 && !this.locked());
  protected readonly missing = computed(() => {
    if (this.locked()) return 'Account locked';
    const left = 4 - this.pin().length;
    if (left > 0) return `${left} more digit${left === 1 ? '' : 's'}`;
    return 'Sign in';
  });

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected setPin(value: string): void {
    this.pin.set(value.replace(/\D/g, '').slice(0, 4));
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
      const target = this.returnUrl() || this.auth.expiredNotice()?.returnUrl || '/scores';
      await this.router.navigateByUrl(target);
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
      } else {
        this.error.set(describeError(err, 'Sign in'));
      }
    } finally {
      this.sending.set(false);
    }
  }
}
