import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ordinal } from '../domain/placings';
import { TribeColorPipe } from './tribe-color.pipe';

/**
 * A tappable tribe (or group) tile. Placed tiles are filled with the tribe colour and show the place;
 * unplaced tiles are white with a solid tribe-colour border and a dash.
 */
@Component({
  selector: 'app-tribe-tile',
  imports: [TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      [class.small]="size() === 'small'"
      [class.placed]="place() !== null"
      [style.--tc]="entityId() | tribeColor"
      [style.--tc-ink]="entityId() | tribeColor: 'ink'"
      [attr.aria-label]="ariaLabel()"
      [disabled]="disabled()"
      (click)="tapped.emit()"
    >
      <span class="num">{{ place() ?? '–' }}</span>
      <span class="label">
        <span class="name">{{ name() }}</span>
        @if (sub()) {
          <span class="sub">{{ sub() }}</span>
        }
      </span>
    </button>
  `,
  styles: `
    button {
      width: 100%;
      height: 160px;
      border-radius: var(--radius-panel);
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-start;
      text-align: left;
      border: 3px solid var(--tc);
      background: var(--surface);
      color: var(--ink);
    }
    button.placed {
      background: var(--tc);
      color: var(--tc-ink);
    }
    .num {
      font-size: 76px;
      line-height: 0.9;
      font-weight: 800;
      letter-spacing: -0.04em;
    }
    .label {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .name {
      font-size: 18px;
      line-height: 1.15;
      font-weight: 700;
    }
    .sub {
      font-size: 13px;
      line-height: 1.15;
      font-weight: 500;
    }
    .small {
      height: 104px;
    }
    .small .num {
      font-size: 44px;
    }
    .small .name {
      font-size: 15px;
    }
  `,
})
export class TribeTile {
  /** Tribe id ('T1') or group id ('T1A'); picks the colour. */
  readonly entityId = input.required<string>();
  readonly name = input.required<string>();
  readonly sub = input<string>('');
  /** Place shown on the tile, or null when not placed yet. */
  readonly place = input<number | null>(null);
  readonly size = input<'large' | 'small'>('large');
  readonly disabled = input(false);
  readonly tapped = output<void>();

  protected readonly ariaLabel = computed(() => {
    const label = this.name() + (this.sub() ? `, ${this.sub()}` : '');
    const p = this.place();
    return p === null ? `${label}. Tap to place next.` : `${label}, placed ${ordinal(p)}. Tap to take it back out.`;
  });
}
