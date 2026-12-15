import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { ActivityEntry, ActivityType, Tally, TribeStanding } from '../../core/types';
import { signedSeeds } from '../../domain/adjust';
import { ordinal } from '../../domain/placings';
import { fruitLine } from '../../shared/fruit-line';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

type View = 'totals' | 'activity';
type Filter = 'all' | 'seeds' | 'fruits' | 'cards' | 'adjust';

/** Which activity types each filter chip shows. Reversals show under All. */
const FILTER_TYPES: Record<Exclude<Filter, 'all'>, ActivityType> = {
  seeds: 'award',
  fruits: 'fruit',
  cards: 'card',
  adjust: 'adjustment',
};

interface BreakdownLine {
  label: string;
  sub: string;
  seeds: string;
  strong?: boolean;
}

/**
 * PHASE 1 SKELETON plus the v1.1 pieces: ranked totals with a tap-to-open breakdown (including the
 * Adjustments line) and Activity with the All / Seeds / Fruits / Cards / Adjust filter.
 * Phase 3 adds groups, per-award undo and the full layout.
 */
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
          <p class="note">
            Tribe total = games, daily points, card changes and adjustments, plus the fruit bonus. Tap a tribe to see how
            it adds up.
          </p>
          <ol class="rows">
            @for (t of d.tribes; track t.tribeId) {
              <li>
                <button type="button" class="row" [attr.aria-expanded]="open() === t.tribeId"
                  [attr.aria-controls]="'breakdown-' + t.tribeId" (click)="toggle(t.tribeId)">
                  <span class="line">
                    <span class="place">{{ ordinal(t.rank) }}@if (tied(t.rank)) {<small>tied</small>}</span>
                    <span class="name">{{ t.name }}<small>{{ fruit(t) }}</small></span>
                    <span class="total">{{ t.total }}</span>
                  </span>
                  <span class="track"><span class="fill" [style.background]="t.tribeId | tribeColor" [style.width.%]="pct(t.total)"></span></span>
                </button>
                @if (open() === t.tribeId) {
                  <ul class="breakdown" [id]="'breakdown-' + t.tribeId">
                    @for (l of breakdown(t); track l.label) {
                      <li [class.strong]="l.strong">
                        <span class="b-label">{{ l.label }}@if (l.sub) {<small>{{ l.sub }}</small>}</span>
                        <span class="b-seeds">{{ l.seeds }}</span>
                      </li>
                    }
                  </ul>
                }
              </li>
            }
          </ol>
        } @else {
          <div class="chips" role="group" aria-label="Show activity">
            @for (f of filters; track f.value) {
              <button type="button" class="btn-pill" [attr.aria-pressed]="filter() === f.value" (click)="filter.set(f.value)">
                {{ f.label }}
              </button>
            }
          </div>
          <ul class="activity">
            @for (a of activity(); track a.refId + a.at) {
              <li>
                <span class="title">{{ a.label }}@if (a.voided) { (undone)}</span>
                @if (a.comment) {
                  <span class="detail">{{ a.comment }}</span>
                }
                <span class="note">{{ time(a.at) }}, entered by {{ a.by }}</span>
              </li>
            } @empty {
              <li class="note">Nothing here yet.</li>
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
    .rows > li {
      border-top: 1px solid var(--divider);
    }
    .row {
      width: 100%;
      display: block;
      padding: 10px 0;
      border: none;
      background: transparent;
      text-align: left;
    }
    .breakdown {
      list-style: none;
      margin: 0 0 12px;
      padding: 4px 14px;
      border-radius: var(--radius-control);
      background: var(--surface);
      border: 1px solid var(--divider);
    }
    .breakdown li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 6px 0;
      font-size: 15px;
    }
    .breakdown li + li {
      border-top: 1px solid var(--divider);
    }
    .breakdown .strong {
      font-weight: 800;
    }
    .b-label {
      display: flex;
      flex-direction: column;
    }
    .b-seeds {
      font-weight: 700;
      white-space: nowrap;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .detail {
      font-size: 15px;
      color: var(--hint);
    }
    .line {
      display: flex;
      width: 100%;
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
  protected readonly filters: SegmentOption<Filter>[] = [
    { value: 'all', label: 'All' },
    { value: 'seeds', label: 'Seeds' },
    { value: 'fruits', label: 'Fruits' },
    { value: 'cards', label: 'Cards' },
    { value: 'adjust', label: 'Adjust' },
  ];
  protected readonly filter = signal<Filter>('all');
  /** The tribe whose breakdown is open. */
  protected readonly open = signal<string | null>(null);
  protected readonly activity = computed<ActivityEntry[]>(() => {
    const all = this.data()?.activity ?? [];
    const f = this.filter();
    return f === 'all' ? all : all.filter((a) => a.type === FILTER_TYPES[f]);
  });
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

  protected toggle(tribeId: string): void {
    this.open.update((v) => (v === tribeId ? null : tribeId));
  }

  /** Where a tribe's seeds came from: each game, daily, cards, adjustments, subtotal, fruit bonus, finale. */
  protected breakdown(t: TribeStanding): BreakdownLine[] {
    const games = (this.data()?.games ?? [])
      .filter((g) => g.category === 'game' && g.scored !== 'none')
      .map((g) => ({ label: g.name, sub: `Day ${g.day}`, seeds: String(g.tribePts[t.tribeId] ?? 0) }));
    const pct = Math.round((t.multiplier - 1) * 100);
    const fruits = fruitLine({ ...t, fruitBonus: 0 }).replace(/ \(\+0\)$/, '');
    return [
      ...games,
      { label: 'Daily points', sub: '', seeds: String(t.daily) },
      { label: 'Card changes', sub: 'Plays that have been sent', seeds: signedSeeds(t.cards) },
      { label: 'Adjustments', sub: 'One-off additions or subtractions', seeds: signedSeeds(t.adjustments ?? 0) },
      { label: 'Before fruit bonus', sub: 'Games + daily + cards + adjustments', seeds: String(t.subtotal), strong: true },
      {
        label: 'Fruit bonus',
        sub: pct ? `+${pct}% from ${fruits}` : 'No fruits yet',
        seeds: `+${t.fruitBonus}`,
      },
      { label: 'Finale', sub: '', seeds: String(t.finale) },
      { label: 'Total', sub: '', seeds: String(t.total), strong: true },
    ];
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
