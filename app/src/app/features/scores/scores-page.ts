import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { GameRow } from '../../core/types';
import { LoadState } from '../../shared/load-state';
import { StatusPill } from '../../shared/status-pill';
import { TribeTile } from '../../shared/tribe-tile';
import { AdjustPoints } from './adjust-points';

/** The picker value for Other > Adjust points. */
export const ADJUST = 'adjust';
const PICKER_KEY = 'scores.picker';

/**
 * PHASE 1 SKELETON: game picker, status pill, Rocky Ground banner and the tribe tiles from getConfig.
 * Tapping the finishing order, presets, edits, group mode, stations and Award seeds come in phase 5.
 */
@Component({
  selector: 'app-scores-page',
  imports: [AdjustPoints, LoadState, RouterLink, StatusPill, TribeTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <app-load-state [state]="store.state()" [error]="store.error()" what="Loading the games" (retry)="store.reload()" />

      @if (store.config(); as c) {
        <div class="head">
          <div class="picker">
            <label class="visually-hidden" for="game">Game</label>
            <select id="game" [value]="gameId()" (change)="pick(selectValue($event))">
              <optgroup label="Games">
                @for (g of games(); track g.gameId) {
                  <option [value]="g.gameId" [selected]="g.gameId === gameId()">{{ g.name }}</option>
                }
              </optgroup>
              <optgroup label="Other">
                <option [value]="adjust" [selected]="isAdjust()">Adjust points</option>
              </optgroup>
            </select>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </div>
          @if (!isAdjust() && game(); as g) {
            <div class="meta">
              <span class="page-sub">Day {{ g.day }}</span>
              <app-status-pill [status]="g.scored" [detail]="stationDetail()" />
            </div>
          }
        </div>

        @if (isAdjust()) {
          <app-adjust-points />
        } @else {
          @for (f of c.activeFlags; track f.flagId) {
            <div class="banner" role="note">
              <strong>Rocky Ground:</strong> {{ store.tribeName(f.tribeId) }}'s next award is halved.
            </div>
          }

          <p class="hint">Tap the tribe that finished first.</p>
          <div class="tiles">
            @for (t of store.tribesForTiles(); track t.tribeId) {
              <app-tribe-tile [entityId]="t.tribeId" [name]="t.name" [disabled]="true" />
            }
          </div>
          <p class="note">Phase 1 skeleton: tapping the order and awarding seeds are built in phase 5.</p>

          <a class="btn-secondary" routerLink="/fruits">Award fruit for this game</a>
        }
      }
    </div>
  `,
  styles: `
    .head {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .picker {
      position: relative;
      display: flex;
      align-items: center;
    }
    select {
      appearance: none;
      width: 100%;
      height: 48px;
      border: none;
      background: transparent;
      padding: 0 36px 0 0;
      font-size: var(--fs-title);
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .picker svg {
      position: absolute;
      right: 6px;
      pointer-events: none;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .banner {
      padding: 10px 14px;
      border-radius: var(--radius-control);
      border: 2px solid var(--ink);
      background: var(--surface);
      font-size: 15px;
      line-height: 1.35;
    }
    .banner strong {
      font-weight: 800;
    }
    .hint {
      font-weight: 500;
      color: var(--hint);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
  `,
})
export class ScoresPage {
  protected readonly store = inject(ConfigStore);
  private readonly drafts = inject(DraftStore);
  protected readonly adjust = ADJUST;

  /** Games that can be picked: real games and the Amazing Race parent (stations are picked inside it in phase 5). */
  protected readonly games = computed(() =>
    this.store
      .games()
      .filter((g) => g.category === 'game' && g.parentId === null)
      .sort((a, b) => a.day - b.day || a.sort - b.sort),
  );
  /** The picked game, or ADJUST. Remembered for this tab, so a forced re-sign-in comes back to the same form. */
  protected readonly gameId = linkedSignal(() => {
    const day = this.store.day();
    const list = this.games();
    const kept = this.drafts.get<string>(PICKER_KEY);
    if (kept === ADJUST || list.some((g) => g.gameId === kept)) return kept as string;
    return (list.find((g) => g.day === day && g.scored !== 'full') ?? list[0])?.gameId ?? '';
  });
  protected readonly isAdjust = computed(() => this.gameId() === ADJUST);
  protected readonly game = computed<GameRow | undefined>(() => this.games().find((g) => g.gameId === this.gameId()));
  protected readonly stationDetail = computed(() => {
    const g = this.game();
    if (g?.rowType !== 'container') return '';
    const stations = this.store.games().filter((s) => s.parentId === g.gameId);
    return `${stations.filter((s) => s.scored === 'full').length} of ${stations.length} stations`;
  });

  constructor() {
    void this.store.ensure();
  }

  protected pick(value: string): void {
    this.gameId.set(value);
    this.drafts.set(PICKER_KEY, value);
  }

  protected selectValue(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }
}
