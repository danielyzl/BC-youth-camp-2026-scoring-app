import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { ActivityEntry, ActivityType, Tally, TribeStanding } from '../../core/types';
import { ordinal, rankBars } from '../../domain/placings';
import { fruitLine, signedSeeds, weekdayTime } from '../../shared/format';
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
  templateUrl: './tally-page.html',
  styleUrl: './tally-page.scss',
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
  protected readonly rows = computed(() => rankBars(this.data()?.tribes ?? []));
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

  protected readonly time = weekdayTime;
}
