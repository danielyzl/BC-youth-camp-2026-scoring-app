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
  templateUrl: './scores-page.html',
  styleUrl: './scores-page.scss',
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
