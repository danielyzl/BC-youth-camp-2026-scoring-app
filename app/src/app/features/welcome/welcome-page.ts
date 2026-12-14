import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VerseBlock } from '../../shared/verse-block';

/** Cream splash: logo, theme verse, one sign-in button. No scores or other data here. */
@Component({
  selector: 'app-welcome-page',
  imports: [RouterLink, VerseBlock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="welcome">
      <img src="camp-logo.png" alt="Rooted and Refresh camp logo" width="300" height="331" />
      <app-verse-block size="large" />
      <a class="btn-primary" routerLink="/sign-in">Game master sign in</a>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--cream);
    }
    .welcome {
      max-width: 430px;
      min-height: 100dvh;
      margin: 0 auto;
      padding: 48px 28px 36px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 28px;
    }
    img {
      width: min(300px, 100%);
      height: auto;
      object-fit: contain;
    }
    .btn-primary {
      margin-top: auto;
    }
  `,
})
export class WelcomePage {}
