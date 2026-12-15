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
  templateUrl: './fruits-page.html',
  styleUrl: './fruits-page.scss',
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
