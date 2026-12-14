import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
import { ConfigStore } from '../../core/config.store';
import { CardDef, HandRow, RoundData } from '../../core/types';
import { CardFace } from '../../shared/card-face';
import { LoadState } from '../../shared/load-state';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

/**
 * PHASE 1 SKELETON: tribe chips with their round status and the selected tribe's hand as card faces.
 * Draw, change cards, choosing, review and submit come in phase 7.
 */
@Component({
  selector: 'app-cards-page',
  imports: [CardFace, LoadState, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="title-row">
        <h1 class="page-title">Cards</h1>
        @if (store.day(); as day) {
          <span class="page-sub">Day {{ day }}</span>
        }
      </div>

      <app-load-state [state]="state()" [error]="error()" what="Loading the cards" (retry)="load()" />

      @if (state() === 'ready') {
        <div class="chips">
          @for (t of store.tribesForTiles(); track t.tribeId) {
            <button type="button" [attr.aria-pressed]="t.tribeId === selected()"
              [style.--tc]="t.tribeId | tribeColor" [style.--tc-ink]="t.tribeId | tribeColor: 'ink'"
              (click)="selected.set(t.tribeId)">
              <span class="chip-name">{{ t.name }}</span>
              <span class="chip-status">{{ status(t.tribeId) }}</span>
            </button>
          }
        </div>

        <h2>{{ store.tribeName(selected()) }}</h2>
        @if (hand().length) {
          <div class="strip">
            @for (c of hand(); track c.slot) {
              @if (def(c.card); as d) {
                <app-card-face [def]="d" />
              }
            }
          </div>
        } @else {
          <p class="note">No cards drawn for Day {{ store.day() }} yet.</p>
        }
        <p class="note">Phase 1 skeleton: drawing, choosing and rounds are built in phase 7.</p>
      }
    </div>
  `,
  styles: `
    .title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .chips {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    @media (min-width: 900px) {
      .chips {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }
    .chips button {
      height: 68px;
      border-radius: 16px;
      padding: 8px 14px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: flex-start;
      text-align: left;
      border: 3px solid var(--tc);
      background: var(--surface);
      color: var(--ink);
    }
    .chips button[aria-pressed='true'] {
      background: var(--tc);
      color: var(--tc-ink);
    }
    .chip-name {
      font-size: 17px;
      line-height: 1.15;
      font-weight: 700;
    }
    .chip-status {
      font-size: 14px;
      font-weight: 500;
    }
    h2 {
      font-size: 20px;
      font-weight: 800;
    }
    .strip {
      display: flex;
      gap: 12px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      margin: 0 -20px;
      padding: 0 20px 4px;
      scroll-padding-left: 20px;
      scrollbar-width: none;
    }
    .strip app-card-face {
      flex: 0 0 240px;
      scroll-snap-align: start;
    }
  `,
})
export class CardsPage {
  protected readonly store = inject(ConfigStore);
  private readonly api = inject(ApiService);

  private readonly hands = signal<HandRow[]>([]);
  private readonly round = signal<RoundData | null>(null);
  private readonly loading = signal(false);
  protected readonly error = signal<unknown>(null);
  protected readonly state = computed(() => {
    if (this.error() || this.store.state() === 'error') return 'error';
    if (this.loading() || this.store.state() !== 'ready') return 'loading';
    return 'ready';
  });
  protected readonly selected = linkedSignal(() => this.store.tribesForTiles()[0]?.tribeId ?? '');
  protected readonly hand = computed(() =>
    this.hands()
      .filter((h) => h.tribeId === this.selected())
      .sort((a, b) => a.slot - b.slot),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.store.ensure();
      if (this.store.state() === 'error') throw this.store.error();
      const [hands, round] = await Promise.all([this.api.getHands(), this.api.getRound()]);
      this.hands.set(hands.hands);
      this.round.set(round);
    } catch (err) {
      this.error.set(err);
    } finally {
      this.loading.set(false);
    }
  }

  protected def(card: string): CardDef | undefined {
    return this.store.config()?.cardDefs.find((d) => d.card === card);
  }

  /** Ready, Passing, Needs a play, Not drawn yet. */
  protected status(tribeId: string): string {
    if (!this.hands().some((h) => h.tribeId === tribeId)) return 'Not drawn yet';
    const play = this.round()?.plays.find((p) => p.tribeId === tribeId);
    if (!play) return 'Needs a play';
    return play.card === '(pass)' ? 'Passing' : 'Ready';
  }
}
