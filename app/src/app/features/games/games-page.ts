import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Placeholder tab (brief section 15: the Games tab is still open). */
@Component({
  selector: 'app-games-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <h1 class="page-title">Games</h1>
      <div class="soon">
        <p class="big">Coming soon</p>
        <p class="note">This tab is not designed yet.</p>
      </div>
    </div>
  `,
  styles: `
    .soon {
      padding: 32px 16px;
      border-radius: var(--radius-panel);
      border: 1.5px dashed var(--dashed);
      text-align: center;
    }
    .big {
      font-size: 22px;
      font-weight: 800;
    }
  `,
})
export class GamesPage {}
