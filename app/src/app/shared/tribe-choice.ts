import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TribeColorPipe } from './tribe-color.pipe';

export interface TribeOption {
  tribeId: string;
  name: string;
  /** Small second line ("Seed total 490", "Not yet this round"). */
  sub?: string;
}

/**
 * A 2-column grid of tribe buttons; the chosen one is filled with the tribe colour (aria-pressed).
 * Used for "Which tribe?" (Adjust points), "Who is playing?" and card targets.
 */
@Component({
  selector: 'app-tribe-choice',
  imports: [TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" [attr.aria-label]="label()" [class.compact]="compact()">
      @for (o of options(); track o.tribeId) {
        <button
          type="button"
          [attr.aria-pressed]="o.tribeId === selected()"
          [style.--tc]="o.tribeId | tribeColor"
          [style.--tc-ink]="o.tribeId | tribeColor: 'ink'"
          [disabled]="disabled()"
          (click)="picked.emit(o.tribeId)"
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
  `,
})
export class TribeChoice {
  /** Accessible name of the group ("Which tribe?"). */
  readonly label = input.required<string>();
  readonly options = input.required<TribeOption[]>();
  readonly selected = input<string | null>(null);
  readonly compact = input(false);
  readonly disabled = input(false);
  readonly picked = output<string>();
}
