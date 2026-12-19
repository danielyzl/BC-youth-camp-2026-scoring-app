import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { FEED_LIMIT, toActivity } from '../../core/feed';
import { ActivityEntry, EventType, Tally, TribeStanding } from '../../core/types';
import { ordinal, rankBars } from '../../domain/placings';
import { fruitLine, signedSeeds, weekdayTime } from '../../shared/format';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

type View = 'totals' | 'games' | 'activity';
type DayFilter = 'all' | 1 | 2 | 3 | 4;

/** One line of the By game table: seeds per tribe for one game (or one Amazing Race station). */
interface GameLine {
  gameId: string;
  name: string;
  sub: string;
  points: Record<string, number>;
  /** An Amazing Race station, shown under the race (already counted in the race's line). */
  station: boolean;
}
type Filter = 'all' | 'seeds' | 'fruits' | 'cards' | 'adjust';

/** Which activity types each filter chip shows. Undo, round and day events show under All. */
const FILTER_TYPES: Record<Exclude<Filter, 'all'>, EventType> = {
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
    { value: 'games', label: 'By game' },
    { value: 'activity', label: 'Activity' },
  ];
  protected readonly dayFilters: { value: DayFilter; label: string }[] = [
    { value: 'all', label: 'All days' },
    { value: 1, label: 'Day 1' },
    { value: 2, label: 'Day 2' },
    { value: 3, label: 'Day 3' },
    { value: 4, label: 'Day 4' },
  ];
  protected readonly day = signal<DayFilter>('all');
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
    const all = this.feed() ?? [];
    const f = this.filter();
    return f === 'all' ? all : all.filter((a) => a.type === FILTER_TYPES[f]);
  });
  protected readonly data = signal<Tally | null>(null);
  /** getFeed, newest first. */
  private readonly feed = signal<ActivityEntry[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);
  protected readonly state = computed(() =>
    this.loading() ? 'loading' : this.error() ? 'error' : 'ready',
  );
  protected readonly rows = computed(() => rankBars(this.data()?.tribes ?? []));

  /** By game: tribes as columns, in tribe-number order. */
  protected readonly columns = computed(() => (this.data()?.tribes ?? []).map((t) => ({ tribeId: t.tribeId, name: t.name })));
  /**
   * By game: every scored game, daily points and finale row for the chosen day, oldest day first.
   * Seeds from games only: no card plays, adjustments or fruit bonus. The Amazing Race shows its total, then
   * each scored station under it.
   */
  protected readonly gameLines = computed<GameLine[]>(() => {
    const games = this.data()?.games ?? [];
    const day = this.day();
    const out: GameLine[] = [];
    for (const g of games) {
      if (g.parentId || g.scored === 'none' || (day !== 'all' && g.day !== day)) continue;
      const stations = games.filter((s) => s.parentId === g.gameId);
      const done = stations.filter((s) => s.scored !== 'none');
      const kind = g.category === 'daily' ? 'Daily points' : g.category === 'finale' ? 'Finale' : '';
      const sub = [`Day ${g.day}`, kind, stations.length ? `${done.length} of ${stations.length} stations` : '']
        .filter(Boolean)
        .join(', ');
      out.push({ gameId: g.gameId, name: g.name, sub, points: g.points, station: false });
      for (const s of done) out.push({ gameId: s.gameId, name: s.name, sub: '', points: s.points, station: true });
    }
    return out;
  });
  /** By game: each tribe's seeds from the games shown (stations are already in their race's line). */
  protected readonly gameTotals = computed<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const c of this.columns()) {
      out[c.tribeId] = this.gameLines()
        .filter((l) => !l.station)
        .reduce((a, l) => a + (l.points[c.tribeId] ?? 0), 0);
    }
    return out;
  });
  protected readonly ordinal = ordinal;
  protected readonly fruit = fruitLine;

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [tally, feed] = await Promise.all([this.api.getTally(), this.api.getFeed({ limit: FEED_LIMIT })]);
      this.data.set(tally);
      this.feed.set(toActivity(feed.events));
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
      .filter((g) => g.category === 'game' && !g.parentId && g.scored !== 'none')
      .map((g) => ({ label: g.name, sub: `Day ${g.day}`, seeds: String(g.points[t.tribeId] ?? 0) }));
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
