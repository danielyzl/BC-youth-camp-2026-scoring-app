import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ConfigStore } from '../core/config.store';
import { SignOutService } from '../core/sign-out.service';
import { signOutWhen, tokenLife } from './format';

/**
 * Who is signed in, when the sign-in runs out, and Sign out.
 * A lost phone stays signed in until then, so Sign out is on every working screen.
 */
@Component({
  selector: 'app-account-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.user(); as u) {
      <div class="account">
        <p>
          Signed in as <strong>{{ u.displayName || u.username }}</strong>.
          @if (until()) {
            You will be signed out on {{ until() }}.
          }
          @if (life()) {
            <span class="life">Sign-ins last {{ life() }}.</span>
          }
        </p>
        <button type="button" class="btn-link" (click)="signOut.signOut()">Sign out</button>
      </div>
    }
  `,
  styles: `
    .account {
      max-width: 560px;
      margin: 0 auto;
      padding: 12px 20px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-top: 1px solid var(--divider);
      font-size: 14px;
      line-height: 1.35;
      color: var(--muted);
    }
    strong {
      color: var(--ink);
    }
    .life {
      white-space: nowrap;
    }
  `,
})
export class AccountLine {
  protected readonly auth = inject(AuthService);
  protected readonly signOut = inject(SignOutService);
  private readonly config = inject(ConfigStore);

  protected readonly until = computed(() => {
    const d = this.auth.expiresAt();
    return d && !Number.isNaN(d.getTime()) ? signOutWhen(d) : '';
  });
  protected readonly life = computed(() => {
    const h = this.config.config()?.tokenHours;
    return h ? tokenLife(h) : '';
  });
}
