import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { describeError } from '../core/api/api-error';

/**
 * Loading, error and empty states for a screen section.
 * Shows nothing when state is 'ready'.
 */
@Component({
  selector: 'app-load-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') {
        <div class="box" role="status" aria-live="polite">
          <span class="spinner" aria-hidden="true"></span>
          <span>{{ loadingText() }}</span>
        </div>
      }
      @case ('error') {
        <div class="box error" role="alert">
          <span>{{ message() }}</span>
          <button type="button" class="btn-secondary" (click)="retry.emit()">Try again</button>
        </div>
      }
      @case ('empty') {
        <div class="box empty">{{ emptyText() }}</div>
      }
    }
  `,
  styles: `
    .box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 24px 16px;
      border-radius: var(--radius-panel);
      border: 1.5px dashed var(--dashed);
      text-align: center;
      font-size: 16px;
      color: var(--hint);
    }
    .error {
      border: 2px solid var(--error);
      color: var(--error);
      font-weight: 600;
      background: var(--surface);
    }
    .spinner {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 3px solid var(--track);
      border-top-color: var(--ink);
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation: none;
        border-top-color: var(--dashed);
      }
    }
  `,
})
export class LoadState {
  readonly state = input.required<'idle' | 'loading' | 'ready' | 'error' | 'empty'>();
  readonly error = input<unknown>(null);
  /** What was being loaded, for the error text ("Loading the scores"). */
  readonly what = input('Loading');
  readonly loadingText = input('Loading…');
  readonly emptyText = input('Nothing here yet.');
  readonly retry = output<void>();

  protected readonly message = computed(() => describeError(this.error(), this.what()));
}
