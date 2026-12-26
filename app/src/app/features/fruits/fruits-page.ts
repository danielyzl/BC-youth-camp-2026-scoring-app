import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api/api.service';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { FEED_LIMIT, toActivity } from '../../core/feed';
import { StandingsStore } from '../../core/standings.store';
import { ActivityEntry, Fruit } from '../../core/types';
import { WriteAction } from '../../core/write-action';
import {
  COUNT_MAX,
  COUNT_MIN,
  FRUIT_LABELS,
  FRUIT_ORDER,
  FRUIT_REASONS,
  OTHER_NOTE_MAX,
  cheerGameId,
  fruitCount,
  isReason,
  oneAwardPreview,
  oneAwardProblem,
  ratePct,
  reasonNote,
  reasonOf,
} from '../../domain/fruits';
import { ActivityItem, ActivityList } from '../../shared/activity-list';
import { ChoiceOption, ChoiceTiles } from '../../shared/choice-tiles';
import { activityWhen } from '../../shared/format';
import { LoadState } from '../../shared/load-state';

/** v3: one ad hoc Fruits form. Drafts of the older screens are ignored. */
const DRAFT_KEY = 'fruits.entry.v3';
const RECENT_COUNT = 5;

interface StoredDraft {
  reasonId: string;
  otherText: string;
  tribeId: string | null;
  fruit: Fruit | null;
  count: number;
  /** The Award fruit tap's id, kept for retries. */
  requestId: string | null;
}

/**
 * Fruits, awarded ad hoc (camp doc: no main game gives fruit; seeds are always awarded on Scores):
 * what it is for (cheers Day 1 to 3, Day 2 workshop, Service 2, Other), the tribe, the fruit and how
 * many. The reason goes in the note; a cheer fruit is recorded against that day's cheer row (D1_CHEER ...).
 * Recent fruit awards with Undo last fruit award. Reached from Scores.
 */
@Component({
  selector: 'app-fruits-page',
  imports: [ActivityList, ChoiceTiles, LoadState, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fruits-page.html',
  styleUrl: './fruits-page.scss',
})
export class FruitsPage {
  private readonly api = inject(ApiService);
  protected readonly store = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
  private readonly drafts = inject(DraftStore);

  /** ?reason= from a cheer row on Scores (cheers1 ...): opens the form on that reason. */
  readonly reasonParam = input<string | undefined>(undefined, { alias: 'reason' });

  protected readonly countMin = COUNT_MIN;
  protected readonly countMax = COUNT_MAX;
  protected readonly otherMax = OTHER_NOTE_MAX;
  protected readonly reasons = FRUIT_REASONS;

  private readonly saved = this.drafts.get<StoredDraft>(DRAFT_KEY);

  // ---- Messages ----
  protected readonly error = signal('');
  protected readonly message = signal('');

  // ---- The form ----
  protected readonly reasonId = linkedSignal<string>(() => {
    const p = this.reasonParam();
    if (isReason(p)) return p as string;
    return isReason(this.saved?.reasonId) ? (this.saved?.reasonId as string) : FRUIT_REASONS[0].id;
  });
  protected readonly reason = computed(() => reasonOf(this.reasonId()));
  protected readonly otherText = signal(this.saved?.otherText ?? '');
  protected readonly tribeId = signal<string | null>(this.saved?.tribeId ?? null);
  protected readonly fruit = linkedSignal<Fruit | null>(() =>
    this.reasonParam() || !this.saved ? reasonOf(this.reasonId()).fruit : this.saved.fruit,
  );
  protected readonly count = signal(this.saved?.count ?? 1);

  protected readonly tribeTiles = computed<ChoiceOption[]>(() =>
    this.store.tribesForTiles().map((t) => ({ id: t.tribeId, tribeId: t.tribeId, name: t.name })),
  );
  protected readonly fruitTiles = computed<ChoiceOption[]>(() => {
    const rates = this.store.fruitRates();
    return FRUIT_ORDER.map((f) => ({ id: f, name: FRUIT_LABELS[f], sub: rates ? `${ratePct(rates[f])} bonus` : '' }));
  });
  protected readonly problem = computed(() => oneAwardProblem(this.reasonId(), this.tribeId(), this.fruit(), this.otherText()));
  protected readonly preview = computed(() => {
    const id = this.tribeId();
    const fruit = this.fruit();
    const rates = this.store.fruitRates();
    const t = this.standings.standings()?.tribes.find((x) => x.tribeId === id);
    if (!id || !rates || !t) return 'Choose a tribe and a fruit to see the effect on its total.';
    if (!fruit) return `${t.name}: ${t.subtotal} seeds before the fruit bonus, fruit bonus +${t.fruitBonus}.`;
    const counts = { peach: t.peaches, strawberry: t.strawberries, orange: t.oranges };
    return oneAwardPreview(t.name, t.subtotal, t.finale, counts, fruit, this.count(), rates);
  });
  protected readonly save = new WriteAction({ what: 'Awarding the fruit', error: this.error, requestId: this.saved?.requestId });

  // ---- Recent awards ----
  protected readonly undoAction = new WriteAction({ what: 'Undo', error: this.error });
  private readonly activity = signal<ActivityEntry[] | null>(null);
  protected readonly loadError = signal<unknown>(null);
  protected readonly loadState = computed(() =>
    this.loadError() ? 'error' : this.activity() === null ? 'loading' : 'ready',
  );
  protected readonly recent = computed<ActivityItem[]>(() =>
    (this.activity() ?? [])
      .filter((a) => a.type === 'fruit' && a.refId && !a.voided)
      .slice(0, RECENT_COUNT)
      .map((a) => ({ id: a.refId, tribeId: a.tribeId ?? this.tribeInLabel(a.label), title: a.label, meta: activityWhen(a) })),
  );

  constructor() {
    this.drafts.keep<StoredDraft>(
      DRAFT_KEY,
      () => ({
        reasonId: this.reasonId(),
        otherText: this.otherText(),
        tribeId: this.tribeId(),
        fruit: this.fruit(),
        count: this.count(),
        requestId: this.save.requestId(),
      }),
      (d) => !d.tribeId && !d.otherText && d.count === 1 && !d.requestId,
    );
    void this.store.ensure();
    void this.load();
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const [, feed] = await Promise.all([this.standings.refresh(), this.api.getFeed({ limit: FEED_LIMIT, types: ['fruit'] })]);
      this.activity.set(toActivity(feed.events));
    } catch (err) {
      this.loadError.set(err);
    }
  }

  protected selectValue(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected pickReason(id: string): void {
    this.reasonId.set(id);
    // The doc's fruit for this reason, or none where the doc leaves it open.
    this.fruit.set(reasonOf(id).fruit);
    this.changed();
  }

  protected setOtherText(text: string): void {
    this.otherText.set(text.slice(0, OTHER_NOTE_MAX));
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
    const tribeId = this.tribeId() as string;
    const fruit = this.fruit() as Fruit;
    const count = this.count();
    const note = reasonNote(this.reasonId(), this.otherText());
    const day = this.reason().cheerDay;
    const gameId = day
      ? cheerGameId(
          day,
          this.store.games().map((g) => g.gameId),
        )
      : undefined;
    const ok = await this.save.run((id) => this.api.awardFruits({ gameId, awards: [{ tribeId, fruit, count }], note }, id));
    if (!ok) return;
    this.message.set(`Saved: ${fruitCount(count, fruit)} for ${this.store.tribeName(tribeId)} (${note}).`);
    this.tribeId.set(null);
    this.fruit.set(this.reason().fruit);
    this.count.set(1);
    this.otherText.set('');
    await this.load();
  }

  // ---- Undo ----

  /** Undo the newest fruit award in the list (named, so it is the one the screen shows). */
  async undo(): Promise<void> {
    this.message.set('');
    const last = this.recent()[0];
    const awardId = last?.id;
    if (!(await this.undoAction.run((id) => this.api.undoLast({ kind: 'fruit', awardId }, id)))) return;
    this.message.set(last ? `Undone: ${last.title}.` : 'Undone: the last fruit award.');
    await this.load();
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
