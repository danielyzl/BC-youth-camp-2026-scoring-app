import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { Tally } from '../../core/types';
import { ordinal } from '../../domain/placings';
import { fruitLine } from '../../shared/fruit-line';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

type View = 'totals' | 'activity';

/** PHASE 1 SKELETON: ranked totals and a plain activity list from getTally. Phase 3 adds breakdowns, groups, filters and undo. */
@Component({
  selector: 'app-tally-page',
  imports: [LoadState, Segmented, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <h1 class="page-title">Tally</h1>
      <app-segmented label="Show" [options]="views" [(value)]="view" />
      <app-load-state [state]="state()" [error]="error()" what="Loading the tally" (retry)="load()" />

      @if (data(); as d) {
        @if (view() === 'totals') {
          <ol class="rows">
            @for (t of d.tribes; track t.tribeId) {
              <li>
                <div class="line">
                  <span class="place">{{ ordinal(t.rank) }}@if (tied(t.rank)) {<small>tied</small>}</span>
                  <span class="name">{{ t.name }}<small>{{ fruit(t) }}</small></span>
                  <span class="total">{{ t.total }}</span>
                </div>
                <span class="track"><span class="fill" [style.background]="t.tribeId | tribeColor" [style.width.%]="pct(t.total)"></span></span>
              </li>
            }
          </ol>
        } @else {
          <ul class="activity">
            @for (a of d.activity; track a.refId + a.at) {
              <li>
                <span class="title">{{ a.label }}</span>
                <span class="note">{{ time(a.at) }}, {{ a.by }}</span>
              </li>
            } @empty {
              <li class="note">No activity yet.</li>
            }
          </ul>
        }
      }
    </div>
  `,
  styles: `
    .rows,
    .activity {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .rows li {
      border-top: 1px solid var(--divider);
      padding: 10px 0;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 8px;
    }
    .place {
      width: 48px;
      display: flex;
      flex-direction: column;
      font-size: 22px;
      font-weight: 800;
    }
    small {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    .name {
      flex: 1;
      display: flex;
      flex-direction: column;
      font-size: 18px;
      font-weight: 700;
    }
    .name small {
      font-size: 13px;
      font-weight: 400;
    }
    .total {
      font-size: 28px;
      font-weight: 800;
    }
    .track {
      display: block;
      height: 12px;
      border-radius: 6px;
      background: var(--track);
    }
    .fill {
      display: block;
      height: 12px;
      border-radius: 6px;
    }
    .activity li {
      border-top: 1px solid var(--divider);
      padding: 10px 0;
      display: flex;
      flex-direction: column;
    }
    .title {
      font-weight: 700;
    }
  `,
})
export class TallyPage {
  private readonly api = inject(ApiService);

  protected readonly views: SegmentOption<View>[] = [
    { value: 'totals', label: 'Seed totals' },
    { value: 'activity', label: 'Activity' },
  ];
  protected readonly view = signal<View>('totals');
  protected readonly data = signal<Tally | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);
  protected readonly state = computed(() =>
    this.loading() ? 'loading' : this.error() ? 'error' : 'ready',
  );
  private readonly max = computed(() => Math.max(1, ...(this.data()?.tribes.map((t) => t.total) ?? [1])));
  protected readonly ordinal = ordinal;
  protected readonly fruit = fruitLine;

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(await this.api.getTally());
    } catch (err) {
      this.error.set(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected pct(total: number): number {
    return Math.max(2, Math.round((total / this.max()) * 100));
  }

  protected tied(rank: number): boolean {
    return (this.data()?.tribes.filter((t) => t.rank === rank).length ?? 0) > 1;
  }

  protected time(iso: string): string {
    return new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  }
}
