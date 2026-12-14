import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ScoredStatus } from '../core/types';

/** Scored / Partly scored / Not scored yet. `detail` adds e.g. "3 of 9 stations". */
@Component({
  selector: 'app-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [class]="status()">{{ text() }}</span>`,
  styles: `
    .pill {
      height: 28px;
      padding: 0 12px;
      border-radius: 14px;
      display: inline-flex;
      align-items: center;
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
      background: var(--surface);
      color: var(--ink);
      border: 2px solid var(--ink);
    }
    .full {
      background: var(--ink);
      color: var(--on-dark);
    }
    .none {
      border: 1.5px dashed var(--dashed);
    }
  `,
})
export class StatusPill {
  readonly status = input.required<ScoredStatus>();
  readonly detail = input<string>('');

  protected readonly text = computed(() => {
    switch (this.status()) {
      case 'full':
        return 'Scored';
      case 'partial':
        return this.detail() ? `Partly scored: ${this.detail()}` : 'Partly scored';
      default:
        return 'Not scored yet';
    }
  });
}
