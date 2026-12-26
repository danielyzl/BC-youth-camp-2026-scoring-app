import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { FEED_LIMIT, toActivity } from '../../core/feed';
import { sortForTiles } from '../../core/tribe-style';
import { ActivityEntry, GameRow, ScoringMode, Tally } from '../../core/types';
import { WriteAction } from '../../core/write-action';
import { cheerDayOfGame } from '../../domain/fruits';
import { ordinal } from '../../domain/placings';
import {
  EMPTY_ENTRY,
  ScoreEntity,
  ScoreEntry,
  awardProblem,
  awardResults,
  editSeeds,
  groupSums,
  presetFor,
  savedEntry,
  scoreRows,
  tapHint,
  toggleEntity,
} from '../../domain/scoring';
import { activityWhen } from '../../shared/format';
import { LoadState } from '../../shared/load-state';
import { StatusPill } from '../../shared/status-pill';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { TribeTile } from '../../shared/tribe-tile';
import { AdjustPoints } from './adjust-points';

/** The picker value for Other > Adjust points. */
export const ADJUST = 'adjust';
const PICKER_KEY = 'scores.picker';
const ENTRY_KEY = 'scores.entry';

interface StoredEntry extends ScoreEntry {
  /** The game the entry is for. */
  gameId: string;
  /** The id of the Award tap, kept for retries until it is sent or the entry changes. */
  requestId: string | null;
}

/** A tribe or group on the form, with what its tile and row show. */
interface Entity extends ScoreEntity {
  name: string;
  /** Group name in group mode, empty in tribe mode. */
  sub: string;
}

/**
 * Scores: pick a game, tap the finishing order, check the seeds, Award seeds.
 * Seeds fill in from the preset for each position; every number stays editable. Placings come from the seeds.
 * The entry is kept as a draft, so a forced re-sign-in loses nothing.
 * Reference: Main.dc.html (brief 6.3). Other > Adjust points is its own component.
 */
@Component({
  selector: 'app-scores-page',
  imports: [AdjustPoints, LoadState, RouterLink, StatusPill, TribeColorPipe, TribeTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scores-page.html',
  styleUrl: './scores-page.scss',
})
export class ScoresPage {
  private readonly api = inject(ApiService);
  protected readonly store = inject(ConfigStore);
  private readonly drafts = inject(DraftStore);
  protected readonly adjust = ADJUST;
  /** A cheer row's day: its fruit link opens the Fruits form on that day's cheers. No other game gives fruit (camp doc). */
  protected readonly cheerDayOf = cheerDayOfGame;

  /**
   * Games that can be picked: scorable games only. The Amazing Race is scored as one total placing
   * (its own game row, e.g. D3_RACE_TOTAL), so the race container and its stations are not offered.
   */
  protected readonly games = computed(() =>
    this.store
      .games()
      .filter((g) => g.category === 'game' && g.rowType === 'item' && !g.parentId)
      .sort((a, b) => a.day - b.day || a.sort - b.sort),
  );
  /** The same games grouped by day, for the picker's "Day 1", "Day 2"... sections. */
  protected readonly gamesByDay = computed(() => {
    const out: { day: number; games: GameRow[] }[] = [];
    for (const g of this.games()) {
      const last = out.at(-1);
      if (last?.day === g.day) last.games.push(g);
      else out.push({ day: g.day, games: [g] });
    }
    return out;
  });
  /** The picked game, or ADJUST. Remembered for this tab, so a forced re-sign-in comes back to the same form. */
  protected readonly gameId = linkedSignal(() => {
    const day = this.store.day();
    const list = this.games();
    const kept = this.drafts.get<string>(PICKER_KEY);
    if (kept === ADJUST || list.some((g) => g.gameId === kept)) return kept as string;
    const open = list.filter((g) => g.scored !== 'full');
    return (open.find((g) => g.day === day) ?? open.find((g) => g.day > (day ?? 0)) ?? open[0] ?? list[0])?.gameId ?? '';
  });
  protected readonly isAdjust = computed(() => this.gameId() === ADJUST);
  protected readonly game = computed<GameRow | undefined>(() => this.games().find((g) => g.gameId === this.gameId()));
  /** The row that gets the award. */
  protected readonly target = this.game;
  protected readonly mode = computed<ScoringMode>(() => this.target()?.mode ?? 'tribe');
  protected readonly isGroup = computed(() => this.mode() === 'group');
  /** Scored (from getConfig), or seeds are saved for it (from getTally): the form is read-only. */
  protected readonly alreadyScored = computed(() => this.target()?.scored === 'full' || this.showingSaved());

  protected readonly dayLine = computed(() => {
    const g = this.game();
    return g ? `Day ${g.day}` : '';
  });

  /** Tribes (4) or groups (8), in tile order. */
  protected readonly entities = computed<Entity[]>(() => {
    if (!this.isGroup()) {
      return this.store.tribesForTiles().map((t) => ({ id: t.tribeId, tribeId: t.tribeId, name: t.name, sub: '' }));
    }
    return sortForTiles(this.store.groups(), (g) => g.groupId).map((g) => ({
      id: g.groupId,
      tribeId: g.tribeId,
      name: this.store.tribeName(g.tribeId),
      sub: g.name,
    }));
  });

  private readonly saved = this.drafts.get<StoredEntry>(ENTRY_KEY);
  /**
   * The seeds already saved for the picked game (from getTally), as an entry, or null when it is
   * not scored. A scored game shows these, read-only, instead of an empty form.
   */
  protected readonly savedScores = computed<ScoreEntry | null>(() => {
    const t = this.target();
    const row = t ? this.tally()?.games.find((g) => g.gameId === t.gameId) : undefined;
    return row ? savedEntry(this.entities(), row.inputs) : null;
  });
  protected readonly showingSaved = computed(() => this.savedScores() !== null);
  /** The half-entered award: the saved scores when there are some, else the draft, else empty. */
  protected readonly entry = linkedSignal<{ gameId: string; saved: ScoreEntry | null }, ScoreEntry>({
    source: () => ({ gameId: this.target()?.gameId ?? '', saved: this.savedScores() }),
    computation: ({ gameId, saved }) => {
      if (saved) return saved;
      const d = this.drafts.get<StoredEntry>(ENTRY_KEY);
      return d && d.gameId === gameId ? { order: d.order, edits: d.edits } : EMPTY_ENTRY;
    },
  });

  protected readonly rows = computed(() => {
    const t = this.target();
    const presets = this.store.config()?.presets ?? [];
    const byId = new Map(this.entities().map((e) => [e.id, e]));
    return scoreRows(this.entities(), this.entry(), (place) =>
      t ? presetFor(presets, t.gameId, this.mode(), place) : null,
    ).map((r) => ({ ...r, name: byId.get(r.id)?.name ?? r.id, sub: byId.get(r.id)?.sub ?? '' }));
  });
  protected readonly hint = computed(() =>
    this.showingSaved() ? 'Saved seeds. The placings come from the seeds.' : tapHint(this.rows(), this.mode()),
  );
  protected readonly problem = computed(() =>
    this.alreadyScored() ? 'Already scored' : awardProblem(this.rows(), this.mode()),
  );
  protected readonly sums = computed(() =>
    groupSums(
      this.rows(),
      this.store.tribesForTiles().map((t) => t.tribeId),
    ).map((s) => ({ ...s, name: this.store.tribeName(s.tribeId) })),
  );

  /** One error line for Award and Undo. */
  protected readonly error = signal('');
  protected readonly message = signal('');
  protected readonly save = new WriteAction({
    what: 'Awarding the seeds',
    error: this.error,
    requestId: this.saved?.requestId,
    describe: (err) => this.conflictText(err),
  });
  protected readonly undoAction = new WriteAction({ what: 'Undo', error: this.error });

  /** getTally (the saved seeds) and getFeed (the last award, for Undo). */
  private readonly tally = signal<Tally | null>(null);
  private readonly activity = signal<ActivityEntry[] | null>(null);
  protected readonly tallyError = signal<unknown>(null);
  protected readonly tallyState = computed(() =>
    this.tallyError() ? 'error' : this.tally() === null || this.activity() === null ? 'loading' : 'ready',
  );
  /** The latest award that is not undone: what Undo last award takes back. */
  protected readonly lastAward = computed<ActivityEntry | null>(
    () => this.activity()?.find((a) => a.type === 'award' && a.refId && !a.voided) ?? null,
  );
  /** The game on screen's own latest live award: "Undo seeds for <game>" undoes this one, wherever it sits in the list. */
  protected readonly gameAward = computed<ActivityEntry | null>(() => {
    const gameId = this.target()?.gameId;
    return (gameId && this.activity()?.find((a) => a.type === 'award' && a.refId && !a.voided && a.gameId === gameId)) || null;
  });
  /** The game "Undo last award" would undo, so its button can name it. */
  protected readonly lastAwardGame = computed(() => {
    const a = this.lastAward();
    if (!a) return '';
    return this.games().find((g) => g.gameId === a.gameId)?.name ?? a.label.replace(/^Scored /, '');
  });
  protected readonly lastAwardMeta = computed(() => {
    const a = this.lastAward();
    return a ? activityWhen(a) : '';
  });
  constructor() {
    // The entry and its requestId, so a forced re-sign-in loses nothing.
    this.drafts.keep<StoredEntry>(
      ENTRY_KEY,
      // Saved scores are not a draft: keep nothing for a scored game.
      () => ({
        gameId: this.target()?.gameId ?? '',
        ...(this.showingSaved() ? EMPTY_ENTRY : this.entry()),
        requestId: this.save.requestId(),
      }),
      (d) => d.order.length === 0 && !d.requestId,
    );
    void this.store.ensure();
    void this.loadTally();
  }

  async loadTally(): Promise<void> {
    this.tallyError.set(null);
    try {
      const [tally, feed] = await Promise.all([this.api.getTally(), this.api.getFeed({ limit: FEED_LIMIT, types: ['award'] })]);
      this.tally.set(tally);
      this.activity.set(toActivity(feed.events));
    } catch (err) {
      this.tallyError.set(err);
    }
  }

  protected pick(value: string): void {
    this.gameId.set(value);
    this.drafts.set(PICKER_KEY, value);
    this.clearNotes();
  }

  protected selectValue(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected tap(id: string): void {
    this.change(toggleEntity(this.entry(), id));
  }

  protected setSeeds(id: string, value: string): void {
    this.change(editSeeds(this.entry(), id, value));
  }

  protected startOver(): void {
    this.change(EMPTY_ENTRY);
  }

  protected placeText(place: number | null): string {
    return place === null ? '–' : ordinal(place);
  }

  protected rowSub(r: { sub: string; position: number | null; preset: number | null; edited: boolean }): string {
    const lead = r.sub ? `${r.sub}, ` : '';
    if (this.showingSaved()) return r.position === null ? `${lead}no seeds saved` : `${lead}saved`;
    if (r.position === null) return `${lead}not placed yet`;
    const preset = r.preset === null ? 'no preset' : `preset ${r.preset}`;
    return `${lead}${preset}${r.edited ? ', edited' : ''}`;
  }

  async award(): Promise<void> {
    const t = this.target();
    if (!t || this.problem()) return;
    const gameId = t.gameId;
    const results = awardResults(this.rows());
    const ok = await this.save.run((id) => this.api.awardSeeds({ gameId, results }, id));
    if (!ok) {
      // Someone else scored it meanwhile: reload, so the form shows "Already scored" and Undo offers it.
      if (isConflict(this.save.lastError())) await this.afterWrite();
      return;
    }
    this.keepPicks();
    this.entry.set(EMPTY_ENTRY);
    this.message.set(`Saved: seeds awarded for ${t.name}.`);
    await this.afterWrite();
  }

  /** Undo the newest award, whichever game it was for. */
  async undo(): Promise<void> {
    await this.undoAward(this.lastAward());
  }

  /** Undo the game on screen's own award (not necessarily the newest), so it can be scored again. */
  async undoGame(): Promise<void> {
    await this.undoAward(this.gameAward());
  }

  private async undoAward(last: ActivityEntry | null): Promise<void> {
    if (!last) return;
    this.message.set('');
    if (!(await this.undoAction.run((id) => this.api.undoLast({ kind: 'award', awardId: last.refId }, id)))) {
      if (isConflict(this.undoAction.lastError())) await this.afterWrite();
      return;
    }
    this.keepPicks();
    this.message.set(`Undone: ${last.label}.`);
    await this.afterWrite();
  }

  /** ALREADY_SCORED names the tribe or group; other errors use the usual words. */
  private conflictText(err: unknown): string | null {
    if (!(err instanceof ApiError) || err.reason !== 'ALREADY_SCORED') return null;
    const id = err.body.entityId ?? '';
    const group = this.store.groups().find((g) => g.groupId === id);
    const name = group ? `${this.store.tribeName(group.tribeId)} ${group.name}` : this.store.tribeName(id);
    const cur = err.body.current;
    return `${name || 'This game'} already has ${typeof cur === 'number' ? `${cur} seeds` : 'seeds'} for this game. Undo that award first.`;
  }

  /** Any change to the entry makes it a new request on the next Award. */
  private change(next: ScoreEntry): void {
    this.entry.set(next);
    this.save.reset();
    this.clearNotes();
  }

  private clearNotes(): void {
    this.message.set('');
    this.error.set('');
  }

  /** Remember the game, so the reload after a write does not jump to another game. */
  private keepPicks(): void {
    this.drafts.set(PICKER_KEY, this.gameId());
  }

  /** New scored status (config) and the new last award (tally). */
  private async afterWrite(): Promise<void> {
    await Promise.all([this.store.reload(), this.loadTally()]);
  }
}

function isConflict(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'CONFLICT';
}
