import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TribeColorPipe } from './tribe-color.pipe';

export interface ChoiceOption {
  /** What `picked` sends back. */
  id: string;
  name: string;
  /** Small second line ("Seed total 490", "Not yet this round", "Living Water holds 2"). */
  sub?: string;
  /** A tribe tile: its border and, when chosen, its fill take the tribe colour. Without it the tile is neutral. */
  tribeId?: string;
}

/**
 * A 2-column grid of pick-one tiles (aria-pressed). Tribe tiles are tribe coloured; other tiles (fruits)
 * are white with an ink border when chosen.
 * Used for "Which tribe?" (Adjust points), "Who is playing?", card targets and the fruit pickers.
 */
@Component({
  selector: 'app-choice-tiles',
  imports: [TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" [attr.aria-label]="label()" [class.compact]="compact()">
      @for (o of options(); track o.id) {
        <button
          type="button"
          [class.neutral]="!o.tribeId"
          [attr.aria-pressed]="o.id === selected()"
          [style.--tc]="o.tribeId ? (o.tribeId | tribeColor) : null"
          [style.--tc-ink]="o.tribeId ? (o.tribeId | tribeColor: 'ink') : null"
          [disabled]="disabled()"
          (click)="picked.emit(o.id)"
        >
          <span class="name">{{ o.name }}</span>
          @if (o.sub) {
            <span class="sub">{{ o.sub }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    div {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    button {
      min-height: 72px;
      border-radius: 16px;
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: flex-start;
      text-align: left;
      border: 3px solid var(--tc);
      background: var(--surface);
      color: var(--ink);
    }
    .compact button {
      min-height: 52px;
      border-radius: 14px;
      padding: 6px 14px;
    }
    button[aria-pressed='true'] {
      background: var(--tc);
      color: var(--tc-ink);
    }
    button.neutral {
      border: 1.5px solid var(--divider);
    }
    button.neutral[aria-pressed='true'] {
      border: 3px solid var(--ink);
      background: var(--surface);
      color: var(--ink);
    }
    button:disabled {
      opacity: 0.6;
    }
    .name {
      font-size: 17px;
      line-height: 1.15;
      font-weight: 700;
    }
    .compact .name {
      font-size: 16px;
    }
    .sub {
      font-size: 13px;
      line-height: 1.25;
      font-weight: 500;
    }
    .neutral .sub {
      color: var(--muted);
    }
  `,
})
export class ChoiceTiles {
  /** Accessible name of the group ("Which tribe?"). */
  readonly label = input.required<string>();
  readonly options = input.required<ChoiceOption[]>();
  readonly selected = input<string | null>(null);
  readonly compact = input(false);
  readonly disabled = input(false);
  readonly picked = output<string>();
}
