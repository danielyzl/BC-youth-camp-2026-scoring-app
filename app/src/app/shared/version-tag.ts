import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The app version. Bump it with each release so the label shows which build is live. */
export const APP_VERSION = '1.1.2';

/** Small version label, right-aligned at the bottom of a page (Sign in, Board). */
@Component({
  selector: 'app-version-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `v{{ version }}`,
  styles: `
    :host {
      display: block;
      text-align: right;
      font-size: 11px;
      font-weight: 600;
      color: var(--hint);
      opacity: 0.8;
    }
  `,
})
export class VersionTag {
  protected readonly version = APP_VERSION;
}
