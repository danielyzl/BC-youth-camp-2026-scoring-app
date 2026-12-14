import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** A two-or-more way switch ("4 tribes / 8 groups", "Seed totals / Activity"). State is announced with aria-pressed. */
@Component({
  selector: 'app-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" [attr.aria-label]="label()">
      @for (o of options(); track o.value) {
        <button type="button" [attr.aria-pressed]="o.value === value()" (click)="value.set(o.value)">
          {{ o.label }}
        </button>
      }
    </div>
  `,
  styles: `
    div {
      display: flex;
      height: 48px;
      border: 2px solid var(--ink);
      border-radius: var(--radius-control);
      overflow: hidden;
    }
    button {
      flex: 1;
      border: none;
      background: transparent;
      color: var(--ink);
      font-size: 16px;
      font-weight: 700;
    }
    button[aria-pressed='true'] {
      background: var(--ink);
      color: var(--on-dark);
    }
    button:focus-visible {
      outline-offset: -5px;
      outline-color: var(--surface);
    }
    button[aria-pressed='false']:focus-visible {
      outline-color: var(--ink);
    }
  `,
})
export class Segmented<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<SegmentOption<T>[]>();
  readonly value = model.required<T>();
}
