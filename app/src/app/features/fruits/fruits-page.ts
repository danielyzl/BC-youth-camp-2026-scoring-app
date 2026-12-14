import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfigStore } from '../../core/config.store';
import { Fruit } from '../../core/types';
import { LoadState } from '../../shared/load-state';

/** PHASE 1 SKELETON: back link and the fruit bonuses from getConfig. Awards, Day 4 categories and undo come in phase 6. */
@Component({
  selector: 'app-fruits-page',
  imports: [LoadState, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <a class="back" routerLink="/scores">Back to scores</a>
      <h1 class="page-title">Award fruit</h1>
      <app-load-state [state]="store.state()" [error]="store.error()" what="Loading the fruit bonuses" (retry)="store.reload()" />
      @if (store.config()) {
        <div class="panel">
          <ul>
            @for (f of fruits(); track f.fruit) {
              <li><span>{{ f.label }}</span><strong>+{{ f.pct }}%</strong></li>
            }
          </ul>
        </div>
        <p class="note">Phase 1 skeleton: One award and Day 4 categories are built in phase 6.</p>
      }
    </div>
  `,
  styles: `
    .back {
      align-self: flex-start;
      min-height: var(--tap);
      display: inline-flex;
      align-items: center;
      font-size: 15px;
      font-weight: 700;
      color: var(--ink);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      min-height: var(--tap);
      align-items: center;
      font-size: 17px;
    }
    li + li {
      border-top: 1px solid var(--divider);
    }
  `,
})
export class FruitsPage {
  protected readonly store = inject(ConfigStore);
  private readonly labels: Record<Fruit, string> = { grape: 'Grape', apple: 'Apple', watermelon: 'Watermelon' };

  protected readonly fruits = computed(() => {
    const rates = this.store.config()?.fruitRates;
    if (!rates) return [];
    return (Object.keys(this.labels) as Fruit[]).map((fruit) => ({
      fruit,
      label: this.labels[fruit],
      pct: Math.round(rates[fruit] * 1000) / 10,
    }));
  });

  constructor() {
    void this.store.ensure();
  }
}
