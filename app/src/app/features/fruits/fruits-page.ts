import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, describeError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { newRequestId } from '../../core/api/request-id';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { StandingsStore } from '../../core/standings.store';
import { ActivityEntry, Fruit } from '../../core/types';
import { WriteAction } from '../../core/write-action';
import {
  COUNT_MAX,
  COUNT_MIN,
  DAY4_CATEGORIES,
  DAY4_PRIZES,
  FRUIT_LABELS,
  FRUIT_ORDER,
  day4Problem,
  fruitCount,
  oneAwardPreview,
  oneAwardProblem,
  ratePct,
} from '../../domain/fruits';
import { ordinal } from '../../domain/placings';
import { ActivityItem, ActivityList } from '../../shared/activity-list';
import { ChoiceOption, ChoiceTiles } from '../../shared/choice-tiles';
import { activityWhen } from '../../shared/format';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeTile } from '../../shared/tribe-tile';

type Kind = 'one' | 'day4';
const DRAFT_KEY = 'fruits.entry';
const RECENT_COUNT = 5;

interface StoredDraft {
  kind: Kind;
  gameId: string;
  tribeId: string | null;
  fruit: Fruit | null;
  count: number;
  /** The Award fruit tap's id, kept for retries. */
  requestId: string | null;
  category: string;
  /** Day 4: tribes from best to worst. */
  order: string[];
  /** Day 4: tribes whose fruit is already saved, and the id of each call, so a retry sends only the rest. */
  saved: string[];
  day4Ids: Record<string, string>;
}

/**
 * Fruits: One award (game, tribe, fruit, count) or Day 4 categories (tap the tribes best to worst; three
 * awardFruits calls). Recent fruit awards with Undo last fruit award. Reached from Scores.
 * Reference: Fruits.dc.html (brief 6.4).
 */
@Component({
  selector: 'app-fruits-page',
  imports: [ActivityList, ChoiceTiles, LoadState, RouterLink, Segmented, TribeTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fruits-page.html',
  styleUrl: './fruits-page.scss',
})
export class FruitsPage {
  private readonly api = inject(ApiService);
  protected readonly store = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
  private readonly drafts = inject(DraftStore);

  /** ?gameId= from Scores' "Award fruit for this game". */
  readonly gameIdParam = input<string | undefined>(undefined, { alias: 'gameId' });

  protected readonly kinds: SegmentOption<Kind>[] = [
    { value: 'one', label: 'One award' },
    { value: 'day4', label: 'Day 4 categories' },
  ];
  protected readonly categories = DAY4_CATEGORIES;
  protected readonly countMin = COUNT_MIN;
  protected readonly countMax = COUNT_MAX;

  private readonly saved = this.drafts.get<StoredDraft>(DRAFT_KEY);
  protected readonly kind = signal<Kind>(this.saved?.kind ?? 'one');

  // ---- One award ----
  /** Games that can give fruit: games and stations (not the race parent), and the finale. */
  protected readonly games = computed(() =>
    this.store
      .games()
      .filter((g) => (g.category === 'game' && g.rowType !== 'container') || g.category === 'finale')
      .sort((a, b) => a.day - b.day || a.sort - b.sort),
  );
  protected readonly gameId = linkedSignal(() => {
    const list = this.games();
    const wanted = this.gameIdParam() || this.saved?.gameId;
    if (list.some((g) => g.gameId === wanted)) return wanted as string;
    const day = this.store.day();
    const today = list.filter((g) => g.day === day);
    return (today.filter((g) => g.scored === 'full').at(-1) ?? today[0] ?? list[0])?.gameId ?? '';
  });
  protected readonly tribeId = signal<string | null>(this.saved?.tribeId ?? null);
  protected readonly fruit = signal<Fruit | null>(this.saved?.fruit ?? null);
  protected readonly count = signal(this.saved?.count ?? 1);

  protected readonly tribeTiles = computed<ChoiceOption[]>(() =>
    this.store.tribesForTiles().map((t) => ({ id: t.tribeId, tribeId: t.tribeId, name: t.name })),
  );
  protected readonly fruitTiles = computed<ChoiceOption[]>(() => {
    const rates = this.store.config()?.fruitRates;
    return FRUIT_ORDER.map((f) => ({ id: f, name: FRUIT_LABELS[f], sub: rates ? `${ratePct(rates[f])} bonus` : '' }));
  });
  protected readonly problem = computed(() => oneAwardProblem(this.gameId(), this.tribeId(), this.fruit()));
  protected readonly preview = computed(() => {
    const id = this.tribeId();
    const fruit = this.fruit();
    const rates = this.store.config()?.fruitRates;
    const t = this.standings.standings()?.tribes.find((x) => x.tribeId === id);
    if (!id || !rates || !t) return 'Choose a tribe and a fruit to see the effect on its total.';
    if (!fruit) return `${t.name}: ${t.subtotal} seeds before the fruit bonus, fruit bonus +${t.fruitBonus}.`;
    const counts = { grape: t.grapes, apple: t.apples, watermelon: t.watermelons };
    return oneAwardPreview(t.name, t.subtotal, t.finale, counts, fruit, this.count(), rates);
  });

  // ---- Day 4 ----
  protected readonly category = signal(this.saved?.category ?? DAY4_CATEGORIES[0]);
  protected readonly order = signal<string[]>(this.saved?.order ?? []);
  protected readonly d4Saved = signal<string[]>(this.saved?.saved ?? []);
  private readonly d4Ids = signal<Record<string, string>>(this.saved?.day4Ids ?? {});
  protected readonly d4Busy = signal(false);
  protected readonly d4Tiles = computed(() =>
    this.store.tribesForTiles().map((t) => {
      const k = this.order().indexOf(t.tribeId);
      const prize = k >= 0 ? DAY4_PRIZES[k] : undefined;
      const sub = k < 0 ? '' : prize ? FRUIT_LABELS[prize] : 'No fruit';
      return { tribeId: t.tribeId, name: t.name, place: k < 0 ? null : k + 1, sub };
    }),
  );
  protected readonly d4Problem = computed(() => day4Problem(this.order().length));
  /** The Day 4 finale row: the game the category fruits are recorded against (the category goes in the note). */
  private readonly day4GameId = computed(
    () => this.store.games().find((g) => g.day === 4 && g.category === 'finale')?.gameId ?? '',
  );

  // ---- Messages, recent awards ----
  protected readonly error = signal('');
  protected readonly message = signal('');
  protected readonly save = new WriteAction({ what: 'Awarding the fruit', error: this.error, requestId: this.saved?.requestId });
  protected readonly undoAction = new WriteAction({ what: 'Undo', error: this.error });

  private readonly activity = signal<ActivityEntry[] | null>(null);
  protected readonly loadError = signal<unknown>(null);
  protected readonly loadState = computed(() =>
    this.loadError() ? 'error' : this.activity() === null ? 'loading' : 'ready',
  );
  protected readonly recent = computed<ActivityItem[]>(() =>
    (this.activity() ?? [])
      .filter((a) => a.type === 'fruit' && !a.voided)
      .slice(0, RECENT_COUNT)
      .map((a) => ({ id: a.refId, tribeId: a.tribeId ?? this.tribeInLabel(a.label), title: a.label, meta: activityWhen(a) })),
  );

  constructor() {
    this.drafts.keep<StoredDraft>(
      DRAFT_KEY,
      () => ({
        kind: this.kind(),
        gameId: this.gameId(),
        tribeId: this.tribeId(),
        fruit: this.fruit(),
        count: this.count(),
        requestId: this.save.requestId(),
        category: this.category(),
        order: this.order(),
        saved: this.d4Saved(),
        day4Ids: this.d4Ids(),
      }),
      (d) => !d.tribeId && !d.fruit && d.count === 1 && !d.requestId && d.order.length === 0,
    );
    void this.store.ensure();
    void this.load();
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const [, tally] = await Promise.all([this.standings.refresh(), this.api.getTally()]);
      this.activity.set(tally.activity);
    } catch (err) {
      this.loadError.set(err);
    }
  }

  protected selectValue(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }

  protected setKind(k: Kind): void {
    this.kind.set(k);
    this.clearNotes();
  }

  protected pickGame(id: string): void {
    this.gameId.set(id);
    this.changed();
  }

  protected pickTribe(id: string): void {
    this.tribeId.set(this.tribeId() === id ? null : id);
    this.changed();
  }

  protected pickFruit(id: string): void {
    const f = id as Fruit;
    this.fruit.set(this.fruit() === f ? null : f);
    this.changed();
  }

  protected step(by: number): void {
    this.count.set(Math.min(COUNT_MAX, Math.max(COUNT_MIN, this.count() + by)));
    this.changed();
  }

  async awardOne(): Promise<void> {
    if (this.problem()) return;
    const gameId = this.gameId();
    const tribeId = this.tribeId() as string;
    const fruit = this.fruit() as Fruit;
    const count = this.count();
    const ok = await this.save.run((id) => this.api.awardFruits({ gameId, tribeId, fruit, count }, id));
    if (!ok) return;
    this.message.set(`Saved: ${fruitCount(count, fruit)} for ${this.store.tribeName(tribeId)}.`);
    this.tribeId.set(null);
    this.fruit.set(null);
    this.count.set(1);
    await this.load();
  }

  // ---- Day 4 ----

  protected pickCategory(c: string): void {
    this.category.set(c);
    this.resetDay4();
  }

  protected tapDay4(tribeId: string): void {
    if (this.d4Saved().length) return; // some fruit of this ranking is saved: finish or start over
    const o = this.order();
    this.order.set(o.includes(tribeId) ? o.filter((x) => x !== tribeId) : [...o, tribeId]);
    this.d4Ids.set({});
    this.clearNotes();
  }

  protected startOverDay4(): void {
    this.resetDay4();
  }

  /** Three awardFruits calls in order, each with its own requestId. If one fails, the saved ones stay saved. */
  async awardDay4(): Promise<void> {
    if (this.d4Problem() || this.d4Busy()) return;
    const gameId = this.day4GameId();
    const note = this.category();
    this.d4Busy.set(true);
    this.clearNotes();
    try {
      for (const [k, tribeId] of this.order().slice(0, DAY4_PRIZES.length).entries()) {
        if (this.d4Saved().includes(tribeId)) continue;
        const fruit = DAY4_PRIZES[k];
        const requestId = this.d4Ids()[tribeId] ?? newRequestId();
        this.d4Ids.set({ ...this.d4Ids(), [tribeId]: requestId });
        try {
          await this.api.awardFruits({ gameId, tribeId, fruit, count: 1, note }, requestId);
          this.d4Saved.set([...this.d4Saved(), tribeId]);
        } catch (err) {
          if (err instanceof ApiError && err.code === 'SESSION_EXPIRED') return;
          const done = this.d4Saved().map((id) => this.store.tribeName(id));
          const lead = done.length ? `Saved for ${done.join(' and ')}. ` : '';
          this.error.set(
            `${lead}${describeError(err, `Awarding the ${fruit} to ${this.store.tribeName(tribeId)}`)} ` +
              'Tap Award fruits to send the rest.',
          );
          return;
        }
      }
      this.message.set(`Saved: ${note} fruits awarded.`);
      this.resetDay4(false);
    } finally {
      this.d4Busy.set(false);
      await this.load();
    }
  }

  protected placeLabel(n: number): string {
    return ordinal(n);
  }

  // ---- Undo ----

  async undo(): Promise<void> {
    this.message.set('');
    if (!(await this.undoAction.run((id) => this.api.undoLast('fruit', id)))) return;
    this.message.set('Undone: the last fruit award.');
    await this.load();
  }

  private resetDay4(clear = true): void {
    this.order.set([]);
    this.d4Saved.set([]);
    this.d4Ids.set({});
    if (clear) this.clearNotes();
  }

  private changed(): void {
    this.save.reset();
    this.clearNotes();
  }

  private clearNotes(): void {
    this.message.set('');
    this.error.set('');
  }

  /** Fruit entries carry no tribeId: find the tribe named in the label, for the colour bar. */
  private tribeInLabel(label: string): string | null {
    return this.store.tribes().find((t) => label.includes(t.name))?.tribeId ?? null;
  }
}
