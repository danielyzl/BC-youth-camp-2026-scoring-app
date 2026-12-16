import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TribeColorPipe } from './tribe-color.pipe';

/** One row: the tribe's colour bar, a title, an optional detail line and when/who. */
export interface ActivityItem {
  id: string;
  tribeId: string | null;
  title: string;
  detail?: string;
  meta: string;
}

let nextId = 0;

/**
 * A recent-entries list with its "Undo last…" button: "Recent adjustments" (Scores > Adjust points),
 * "Played today" (Cards), and next the Scores and Fruits recent awards.
 * - items null: the list is not shown (still loading, or failed: put an <app-load-state> inside).
 * - Content inside the tag shows under the heading; content marked `listFoot` shows under the list.
 */
@Component({
  selector: 'app-activity-list',
  imports: [TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-labelledby]="headingId">
      <div class="head">
        <h2 [id]="headingId">{{ heading() }}</h2>
        <button type="button" class="btn-link" [disabled]="busy() || disabled() || !items()?.length" (click)="undo.emit()">
          {{ busy() ? 'Undoing…' : undoLabel() }}
        </button>
      </div>
      <ng-content />
      @if (items(); as list) {
        <ul>
          @for (it of list; track it.id) {
            <li>
              <span class="swatch" [style.background]="it.tribeId | tribeColor"></span>
              <span class="what">
                <strong>{{ it.title }}</strong>
                @if (it.detail) {
                  <span>{{ it.detail }}</span>
                }
              </span>
              <span class="meta">{{ it.meta }}</span>
            </li>
          } @empty {
            <li class="empty">{{ empty() }}</li>
          }
        </ul>
      }
      <ng-content select="[listFoot]" />
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    section {
      display: flex;
      flex-direction: column;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
    }
    h2 {
      font-size: 20px;
      font-weight: 800;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 60px;
      padding: 6px 0;
      border-top: 1px solid var(--divider);
    }
    .what {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      font-size: 14px;
      line-height: 1.3;
      color: var(--muted);
    }
    .what strong {
      font-size: 16px;
      color: var(--ink);
    }
    .meta {
      font-size: 13px;
      color: var(--muted);
      text-align: right;
    }
    .empty {
      font-size: 15px;
      color: var(--muted);
    }
  `,
})
export class ActivityList {
  readonly heading = input.required<string>();
  /** "Undo last adjustment", "Undo last play". */
  readonly undoLabel = input.required<string>();
  readonly items = input<ActivityItem[] | null>(null);
  readonly empty = input('Nothing yet.');
  /** The undo is being sent: shows "Undoing…". */
  readonly busy = input(false);
  /** Another write on the screen is busy. */
  readonly disabled = input(false);
  readonly undo = output<void>();

  protected readonly headingId = `activity-list-${++nextId}`;
}
