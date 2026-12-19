import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { FEED_LIMIT, toActivity } from '../../core/feed';
import { StandingsStore } from '../../core/standings.store';
import { ActivityEntry } from '../../core/types';
import { WriteAction } from '../../core/write-action';
import { AdjustDraft, AdjustSign, REASON_MAX, adjustmentPreview, adjustmentProblem, signedDelta } from '../../domain/adjust';
import { activityWhen, signedSeeds } from '../../shared/format';
import { ActivityItem, ActivityList } from '../../shared/activity-list';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ChoiceOption, ChoiceTiles } from '../../shared/choice-tiles';

const DRAFT_KEY = 'scores.adjust';
const RECENT_COUNT = 5;

interface StoredDraft extends AdjustDraft {
  /** The id of the Apply tap, kept for retries until it is sent or the entry changes. */
  requestId: string | null;
}

function isEmpty(d: StoredDraft): boolean {
  return !d.tribeId && !d.amount && !d.reason && d.sign === 'add' && !d.requestId;
}

const EMPTY: AdjustDraft = { tribeId: null, sign: 'add', amount: '', reason: '' };

/**
 * Scores > Other > Adjust points: one-off additions or subtractions for one tribe, with a reason.
 * Tribe level only. The entry is kept as a draft, so a forced re-sign-in loses nothing.
 * Reference: MainAdjust.dc.html.
 */
@Component({
  selector: 'app-adjust-points',
  imports: [ActivityList, ChoiceTiles, LoadState, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './adjust-points.html',
  styleUrl: './adjust-points.scss',
})
export class AdjustPoints {
  private readonly api = inject(ApiService);
  protected readonly store = inject(ConfigStore);
  private readonly standings = inject(StandingsStore);
  private readonly drafts = inject(DraftStore);

  protected readonly signs: SegmentOption<AdjustSign>[] = [
    { value: 'add', label: 'Add seeds' },
    { value: 'sub', label: 'Take away seeds' },
  ];
  protected readonly reasonMax = REASON_MAX;

  private readonly saved = this.drafts.get<StoredDraft>(DRAFT_KEY);
  protected readonly tribeId = signal<string | null>(this.saved?.tribeId ?? null);
  protected readonly sign = signal<AdjustSign>(this.saved?.sign ?? 'add');
  protected readonly amount = signal(this.saved?.amount ?? '');
  protected readonly reason = signal(this.saved?.reason ?? '');

  /** One error line for Apply and Undo. */
  protected readonly error = signal('');
  protected readonly save = new WriteAction({ what: 'Saving the adjustment', error: this.error, requestId: this.saved?.requestId });
  protected readonly undoAction = new WriteAction({ what: 'Undo', error: this.error });
  protected readonly message = signal('');

  private readonly activity = signal<ActivityEntry[] | null>(null);
  protected readonly loadError = signal<unknown>(null);
  protected readonly loadState = computed(() =>
    this.loadError() ? 'error' : this.activity() === null ? 'loading' : 'ready',
  );

  private readonly draft = computed<AdjustDraft>(() => ({
    tribeId: this.tribeId(),
    sign: this.sign(),
    amount: this.amount(),
    reason: this.reason(),
  }));
  protected readonly problem = computed(() => adjustmentProblem(this.draft()));

  /** A tribe's seed total before the fruit bonus. */
  private subtotal(tribeId: string | null): number | null {
    return tribeId ? (this.standings.subtotals()[tribeId] ?? null) : null;
  }

  protected readonly tiles = computed<ChoiceOption[]>(() =>
    this.store.tribesForTiles().map((t) => {
      const n = this.subtotal(t.tribeId);
      return { id: t.tribeId, tribeId: t.tribeId, name: t.name, sub: n === null ? '' : `Seed total ${n}` };
    }),
  );
  protected readonly preview = computed(() => {
    const id = this.tribeId();
    return adjustmentPreview(id ? this.store.tribeName(id) : null, this.subtotal(id), this.sign(), this.amount());
  });
  protected readonly recent = computed<ActivityItem[]>(() =>
    (this.activity() ?? [])
      .filter((a) => a.type === 'adjustment' && a.refId && !a.voided)
      .slice(0, RECENT_COUNT)
      .map((a) => ({
        id: a.refId,
        tribeId: a.tribeId ?? null,
        title: `${this.store.tribeName(a.tribeId ?? '')} ${signedSeeds(a.delta ?? 0)}`,
        detail: a.comment,
        meta: activityWhen(a),
      })),
  );

  constructor() {
    // The entry and its requestId, so a forced re-sign-in loses nothing.
    this.drafts.keep<StoredDraft>(DRAFT_KEY, () => ({ ...this.draft(), requestId: this.save.requestId() }), isEmpty);
    void this.load();
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const [, feed] = await Promise.all([this.standings.refresh(), this.api.getFeed({ limit: FEED_LIMIT, types: ['adjustment', 'undo'] })]);
      this.activity.set(toActivity(feed.events));
    } catch (err) {
      this.loadError.set(err);
    }
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  /** Tap a tribe; tap it again to clear. */
  protected pickTribe(tribeId: string): void {
    this.update({ tribeId: this.tribeId() === tribeId ? null : tribeId });
  }

  /** Any change makes it a new entry: a new requestId on the next Apply. */
  update(patch: Partial<AdjustDraft>): void {
    if (patch.tribeId !== undefined) this.tribeId.set(patch.tribeId);
    if (patch.sign !== undefined) this.sign.set(patch.sign);
    if (patch.amount !== undefined) this.amount.set(patch.amount);
    if (patch.reason !== undefined) this.reason.set(patch.reason);
    this.save.reset();
    this.message.set('');
    this.error.set('');
  }

  async apply(): Promise<void> {
    if (this.problem()) return;
    const d = this.draft();
    const tribeId = d.tribeId as string;
    const delta = signedDelta(d.sign, d.amount);
    const ok = await this.save.run((id) => this.api.adjustPoints({ tribeId, delta, comment: d.reason.trim() }, id));
    if (!ok) return;
    this.message.set(`Saved: ${this.store.tribeName(tribeId)} ${signedSeeds(delta)} seeds.`);
    this.clearForm();
    await this.load();
  }

  /** Undo the newest adjustment in the list (named, so it is the one the screen shows). */
  async undo(): Promise<void> {
    this.message.set('');
    const last = this.recent()[0];
    const adjustmentId = last?.id;
    if (!(await this.undoAction.run((id) => this.api.undoLast({ kind: 'adjustment', adjustmentId }, id)))) return;
    this.message.set(last ? `Undone: ${last.title}.` : 'Undone: the last adjustment.');
    await this.load();
  }

  private clearForm(): void {
    this.tribeId.set(EMPTY.tribeId);
    this.sign.set(EMPTY.sign);
    this.amount.set(EMPTY.amount);
    this.reason.set(EMPTY.reason);
    this.save.reset();
  }
}
