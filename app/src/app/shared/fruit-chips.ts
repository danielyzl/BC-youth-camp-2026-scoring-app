import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Fruit, TribeStanding } from '../core/types';
import { FRUIT_ORDER } from '../domain/fruits';
import { fruitLine } from './format';

export const FRUIT_ICONS: Record<Fruit, string> = { peach: '🍑', strawberry: '🍓', orange: '🍊' };

/**
 * A tribe's fruits as icons with counts (🍑 2 🍓 1 🍊 0), zeros dimmed, then the fruit bonus (+43) once it has any.
 * Screen readers hear the fruit line instead ("2 peaches, 1 strawberry (+43)"). Size it with font-size on the element.
 * Used on the Board and the Tally.
 */
@Component({
  selector: 'app-fruit-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="visually-hidden">{{ label() }}</span>
    @for (f of chips(); track f.fruit) {
      <span class="chip" [class.none]="!f.count" aria-hidden="true">{{ f.icon }}<b>{{ f.count }}</b></span>
    }
    @if (tribe().fruitBonus) {
      <span class="bonus" aria-hidden="true">+{{ tribe().fruitBonus }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25em 0.65em;
      font-weight: 700;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 0.15em;
    }
    .chip b {
      font-weight: 800;
    }
    .chip.none {
      opacity: 0.35;
      filter: grayscale(1);
    }
    .bonus {
      font-size: 0.88em;
      color: var(--hint);
    }
  `,
})
export class FruitChips {
  readonly tribe = input.required<Pick<TribeStanding, 'peaches' | 'strawberries' | 'oranges' | 'fruitBonus'>>();

  protected readonly label = computed(() => fruitLine(this.tribe()));
  protected readonly chips = computed(() => {
    const t = this.tribe();
    const counts: Record<Fruit, number> = { peach: t.peaches, strawberry: t.strawberries, orange: t.oranges };
    return FRUIT_ORDER.map((f) => ({ fruit: f, icon: FRUIT_ICONS[f], count: counts[f] }));
  });
}
