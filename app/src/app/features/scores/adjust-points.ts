import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiError, describeError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { newRequestId } from '../../core/api/request-id';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { ActivityEntry, Standings } from '../../core/types';
import {
  AdjustDraft,
  AdjustSign,
  REASON_MAX,
  adjustmentPreview,
  adjustmentProblem,
  signedDelta,
  signedSeeds,
} from '../../domain/adjust';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeChoice, TribeOption } from '../../shared/tribe-choice';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

const DRAFT_KEY = 'scores.adjust';
const RECENT_COUNT = 5;

interface StoredDraft extends AdjustDraft {
  /** The id of the Apply tap, kept for retries until it is sent or the entry changes. */
  requestId: string | null;
}

const EMPTY: AdjustDraft = { tribeId: null, sign: 'add', amount: '', reason: '' };

/**
 * Scores > Other > Adjust points: one-off additions or subtractions for one tribe, with a reason.
 * Tribe level only. The entry is kept as a draft, so a forced re-sign-in loses nothing.
 * Reference: MainAdjust.dc.html.
 */
@Component({
  selector: 'app-adjust-points',
  imports: [LoadState, Segmented, TribeChoice, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="hint">
      Add or take away seeds for one tribe, outside a game. Every adjustment needs a reason. It counts in the
      tribe's seed total and shows in Tally as an adjustment.
    </p>

    <div class="field">
      <span class="label" id="adj-tribe">Which tribe?</span>
      <app-tribe-choice label="Which tribe?" [options]="tiles()" [selected]="tribeId()" (picked)="pickTribe($event)" />
    </div>

    <div class="field">
      <span class="label">Add or take away?</span>
      <app-segmented label="Add or take away" [options]="signs" [value]="sign()" (valueChange)="update({ sign: $event })" />
    </div>

    <div class="field">
      <label class="label" for="adj-amt">How many seeds?</label>
      <input id="adj-amt" type="number" inputmode="numeric" min="1" step="1" placeholder="0" class="amount"
        [value]="amount()" (input)="update({ amount: value($event) })" aria-describedby="adj-preview" />
      <span id="adj-preview" class="preview">{{ preview() }}</span>
    </div>

    <div class="field">
      <label class="label" for="adj-note">Reason (required)</label>
      <textarea id="adj-note" rows="3" [attr.maxlength]="reasonMax" placeholder="Example: helped pack up the hall"
        [value]="reason()" (input)="update({ reason: value($event) })"></textarea>
    </div>

    <p class="saved" role="status" aria-live="polite">{{ message() }}</p>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }

    <button type="button" class="btn-primary" [disabled]="!!problem() || sending()" (click)="apply()">
      {{ sending() ? 'Saving…' : problem() ?? 'Apply adjustment' }}
    </button>

    <section aria-labelledby="adj-recent">
      <div class="list-head">
        <h2 id="adj-recent">Recent adjustments</h2>
        <button type="button" class="btn-link" [disabled]="undoing() || !recent().length" (click)="undo()">
          {{ undoing() ? 'Undoing…' : 'Undo last adjustment' }}
        </button>
      </div>
      <app-load-state [state]="loadState()" [error]="loadError()" what="Loading the adjustments" (retry)="load()" />
      @if (loadState() === 'ready') {
        <ul>
          @for (a of recent(); track a.refId) {
            <li>
              <span class="swatch" [style.background]="a.tribeId | tribeColor"></span>
              <span class="what">
                <strong>{{ store.tribeName(a.tribeId ?? '') }} {{ signed(a.delta ?? 0) }}</strong>
                <span>{{ a.comment }}</span>
              </span>
              <span class="when">{{ when(a) }}</span>
            </li>
          } @empty {
            <li class="empty">No adjustments yet.</li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .hint {
      font-size: 15px;
      line-height: 1.4;
      color: var(--hint);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .label {
      font-size: 16px;
      font-weight: 700;
    }
    .amount {
      height: 56px;
      padding: 0 14px;
      border-radius: 14px;
      border: 1.5px solid var(--dashed);
      background: var(--surface);
      font-size: 24px;
      font-weight: 800;
    }
    .preview {
      min-height: 18px;
      font-size: 14px;
      line-height: 1.3;
      color: var(--hint);
    }
    textarea {
      padding: 12px 14px;
      border-radius: 14px;
      border: 1.5px solid var(--dashed);
      background: var(--surface);
      font-size: 16px;
      line-height: 1.4;
      resize: none;
    }
    .saved {
      font-size: 15px;
      font-weight: 700;
      color: var(--deep-green);
    }
    .saved:empty {
      display: none;
    }
    .error {
      font-size: 15px;
      font-weight: 600;
      color: var(--error);
    }
    section {
      display: flex;
      flex-direction: column;
    }
    .list-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 44px;
    }
    h2 {
      font-size: 18px;
      font-weight: 700;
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
    .swatch {
      width: 14px;
      height: 36px;
      border-radius: 6px;
      flex-shrink: 0;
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
    .when {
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
export class AdjustPoints {
  private readonly api = inject(ApiService);
  protected readonly store = inject(ConfigStore);
  private readonly drafts = inject(DraftStore);

  protected readonly signs: SegmentOption<AdjustSign>[] = [
    { value: 'add', label: 'Add seeds' },
    { value: 'sub', label: 'Take away seeds' },
  ];
  protected readonly reasonMax = REASON_MAX;
  protected readonly signed = signedSeeds;

  private readonly saved = this.drafts.get<StoredDraft>(DRAFT_KEY);
  protected readonly tribeId = signal<string | null>(this.saved?.tribeId ?? null);
  protected readonly sign = signal<AdjustSign>(this.saved?.sign ?? 'add');
  protected readonly amount = signal(this.saved?.amount ?? '');
  protected readonly reason = signal(this.saved?.reason ?? '');
  private requestId: string | null = this.saved?.requestId ?? null;

  protected readonly sending = signal(false);
  protected readonly undoing = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  private readonly standings = signal<Standings | null>(null);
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

  /** Each tribe's current seed total before the fruit bonus. */
  private subtotal(tribeId: string | null): number | null {
    return this.standings()?.tribes.find((t) => t.tribeId === tribeId)?.subtotal ?? null;
  }

  protected readonly tiles = computed<TribeOption[]>(() =>
    this.store.tribesForTiles().map((t) => {
      const n = this.subtotal(t.tribeId);
      return { tribeId: t.tribeId, name: t.name, sub: n === null ? '' : `Seed total ${n}` };
    }),
  );
  protected readonly preview = computed(() => {
    const id = this.tribeId();
    return adjustmentPreview(id ? this.store.tribeName(id) : null, this.subtotal(id), this.sign(), this.amount());
  });
  protected readonly recent = computed(() =>
    (this.activity() ?? []).filter((a) => a.type === 'adjustment' && !a.voided).slice(0, RECENT_COUNT),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const [standings, tally] = await Promise.all([this.api.getStandings(), this.api.getTally()]);
      this.standings.set(standings);
      this.activity.set(tally.activity);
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
    this.requestId = null;
    this.message.set('');
    this.error.set('');
    this.saveDraft();
  }

  async apply(): Promise<void> {
    if (this.problem() || this.sending()) return;
    const d = this.draft();
    const tribeId = d.tribeId as string;
    const delta = signedDelta(d.sign, d.amount);
    // One id per user action, made on the first tap and reused for every retry of it.
    this.requestId ??= newRequestId();
    this.saveDraft();
    this.sending.set(true);
    this.error.set('');
    try {
      await this.api.adjustPoints({ tribeId, delta, comment: d.reason.trim() }, this.requestId);
      this.message.set(`Saved: ${this.store.tribeName(tribeId)} ${signedSeeds(delta)} seeds.`);
      this.clearForm();
      await this.load();
    } catch (err) {
      // SESSION_EXPIRED: ApiService has sent the user to Sign in; the draft (and its requestId) is kept.
      if (!(err instanceof ApiError && err.code === 'SESSION_EXPIRED')) {
        this.error.set(describeError(err, 'Saving the adjustment'));
      }
    } finally {
      this.sending.set(false);
    }
  }

  async undo(): Promise<void> {
    if (this.undoing()) return;
    this.undoing.set(true);
    this.message.set('');
    this.error.set('');
    try {
      await this.api.undoLast('adjustment', newRequestId());
      this.message.set('Undone: the last adjustment.');
      await this.load();
    } catch (err) {
      if (!(err instanceof ApiError && err.code === 'SESSION_EXPIRED')) {
        this.error.set(describeError(err, 'Undo'));
      }
    } finally {
      this.undoing.set(false);
    }
  }

  /** "Day 2, 18:20, grace" */
  protected when(a: ActivityEntry): string {
    const time = new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${a.day ? `Day ${a.day}, ` : ''}${time}, ${a.by}`;
  }

  private clearForm(): void {
    this.tribeId.set(EMPTY.tribeId);
    this.sign.set(EMPTY.sign);
    this.amount.set(EMPTY.amount);
    this.reason.set(EMPTY.reason);
    this.requestId = null;
    this.drafts.clear(DRAFT_KEY);
  }

  private saveDraft(): void {
    const d: StoredDraft = { ...this.draft(), requestId: this.requestId };
    if (!d.tribeId && !d.amount && !d.reason && d.sign === 'add' && !d.requestId) this.drafts.clear(DRAFT_KEY);
    else this.drafts.set(DRAFT_KEY, d);
  }
}
