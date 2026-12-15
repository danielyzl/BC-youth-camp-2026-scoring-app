import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NavTabs } from './nav-tabs';

/** The fixed 5-tab bar. Hidden on Welcome, Sign in and Board (see app.ts); the Board has PullTabMenu instead. */
@Component({
  selector: 'app-bottom-bar',
  imports: [NavTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-nav-tabs />`,
  styles: `
    :host {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 10;
      background: var(--surface);
      border-top: 1px solid var(--divider);
      padding-bottom: env(safe-area-inset-bottom);
    }
    app-nav-tabs {
      max-width: 560px;
      margin: 0 auto;
    }
  `,
})
export class BottomBar {}
