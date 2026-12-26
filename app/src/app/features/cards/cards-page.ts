import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth.service';
import { TARGET_WORDS, cardIcon, cardIdOf, isDefensive } from '../../core/cards';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { StandingsStore } from '../../core/standings.store';
import { WriteAction } from '../../core/write-action';
import { CardDay, CardDef, CardKind, CardPlay, Fruit, PlayCardRequest } from '../../core/types';
import {
  FruitCounts,
  Suggestion,
  chosenFruit,
  cardValuesFrom,
  fruitBlockMessage,
  fruitChange,
  fruitOptions,
  missingFruit,
  nextTribe,
  roundSummary,
  suggestEffects,
  suggestResponse,
  toEffects,
  unansweredAttacks,
} from '../../domain/card-play';
import { clockTime, signedSeeds } from '../../shared/format';
import { ActivityItem, ActivityList } from '../../shared/activity-list';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ChoiceOption, ChoiceTiles } from '../../shared/choice-tiles';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

type KindFilter = 'all' | CardKind;

const DRAFT_KEY = 'cards.play';

interface PlayDraft {
  who: string | null;
  card: string | null;
  target: string | null;
  respTo: string | null;
  edits: Record<string, string>;
  filter: KindFilter;
  requestId: string | null;
  /** Fruit cards: the fruit taken and the fruit given. */
  take?: Fruit | null;
  give?: Fruit | null;
}

interface SeedLine {
  tribeId: string;
  name: string;
  now: number | null;
  suggested: number;
  value: string;
  edited: boolean;
}

/**
 * Cards: flexible play with physical cards (brief 4 and 6.5, v1.1). No hands, no draws, no pass, no turn order.
 * The game master sets the round by hand, taps who is playing and the card, checks the seed changes and sends.
 * One component; width decides the layout (phone: one column; desktop: round, tribes and log on the left,
 * the play area on the right).
 * Reference: Cards.dc.html, CardsSelected.dc.html, CardsResponse.dc.html, CardsDesktop.dc.html.
 */
@Component({
  selector: 'app-cards-page',
  imports: [ActivityList, ChoiceTiles, LoadState, RouterLink, Segmented, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cards-page.html',
  styleUrl: './cards-page.scss',
})
export class CardsPage {
  protected readonly store = inject(ConfigStore);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly drafts = inject(DraftStore);
  private readonly standingsStore = inject(StandingsStore);

  protected readonly kindOptions: SegmentOption<KindFilter>[] = [
    { value: 'all', label: 'All' },
    { value: 'power', label: 'Power' },
    { value: 'attack', label: 'Attack' },
  ];

  // ---- Server state ----
  protected readonly day = signal<CardDay | null>(null);
  protected readonly loadError = signal<unknown>(null);
  protected readonly state = computed(() => {
    if (this.loadError() || this.store.state() === 'error') return 'error';
    if (!this.day() || !this.standingsStore.standings() || this.store.state() !== 'ready') return 'loading';
    return 'ready';
  });

  // ---- The entry (kept as a draft so a forced re-sign-in loses nothing) ----
  private readonly saved = this.drafts.get<PlayDraft>(DRAFT_KEY);
  /** Which tribe is playing: local UI state. null means "the first that has not played". */
  private readonly whoPicked = signal<string | null>(this.saved?.who ?? null);
  protected readonly card = signal<string | null>(this.saved?.card ?? null);
  protected readonly target = signal<string | null>(this.saved?.target ?? null);
  private readonly respPicked = signal<string | null>(this.saved?.respTo ?? null);
  private readonly edits = signal<Record<string, string>>(this.saved?.edits ?? {});
  protected readonly filter = signal<KindFilter>(this.saved?.filter ?? 'all');
  private readonly takePicked = signal<Fruit | null>(this.saved?.take ?? null);
  private readonly givePicked = signal<Fruit | null>(this.saved?.give ?? null);
  /** One error line for Send, Undo and the round pills. */
  protected readonly actionError = signal('');
  /** Send keeps its requestId in the draft: reused for retries, dropped when the entry changes. */
  protected readonly sendAction = new WriteAction({ what: 'Sending the play', error: this.actionError, requestId: this.saved?.requestId });
  protected readonly undoAction = new WriteAction({ what: 'Undo', error: this.actionError });
  private readonly roundAction = new WriteAction({ what: 'Changing the round', error: this.actionError });
  protected readonly busy = computed(() => this.sendAction.busy() || this.undoAction.busy() || this.roundAction.busy());
  protected readonly sentNote = signal('');

  // ---- Derived ----
  protected readonly round = computed(() => this.day()?.round ?? 1);
  protected readonly rounds = computed(() => this.day()?.rounds ?? this.store.config()?.cardRoundsPerDay ?? 3);
  protected readonly tribeCount = computed(() => this.store.tribes().length);
  private readonly order = computed(() => this.store.tribesForTiles().map((t) => t.tribeId));
  private readonly plays = computed(() => (this.day()?.plays ?? []).filter((p) => p.status !== 'Voided'));
  private readonly summary = computed(() => roundSummary(this.plays(), this.round()));
  protected readonly playedCount = computed(() => Object.keys(this.summary()).length);
  protected readonly who = computed(
    () => this.whoPicked() ?? nextTribe(this.order(), this.summary(), this.order()[0] ?? ''),
  );
  protected readonly whoName = computed(() => this.store.tribeName(this.who()));
  protected readonly userName = computed(() => {
    const u = this.auth.user();
    return u?.displayName || u?.username || 'you';
  });

  private readonly defs = this.store.cardDefs;
  /** Card amounts from the Sheet (CardDefs amount and fruit), with the app's defaults for blank cells. */
  private readonly cardValues = computed(() => cardValuesFrom(this.defs()));
  protected readonly def = computed<CardDef | undefined>(() => this.defs().find((d) => d.card === this.card()));
  protected readonly responding = computed(() => !!this.card() && isDefensive(this.card() as string));
  protected readonly needsTarget = computed(() => {
    const d = this.def();
    // Reap What You Sow is a response that also has a target (the tribe that gets the same attack).
    return !!d && (d.targetType === 'pick' || d.targetType === 'other');
  });
  protected readonly attacks = computed(() => (this.responding() ? unansweredAttacks(this.plays(), this.who()) : []));
  /** The attack being answered: the one tapped, else the latest. */
  protected readonly respTo = computed(() => {
    const list = this.attacks();
    const picked = this.respPicked();
    return list.some((a) => a.playId === picked) ? picked : (list[0]?.playId ?? null);
  });
  private readonly totals = this.standingsStore.subtotals;
  /** v1.2: what each tribe earned today (Soil, Small Wither). */
  private readonly todaySeeds = computed<Record<string, number>>(() =>
    Object.fromEntries((this.standingsStore.standings()?.tribes ?? []).map((t) => [t.tribeId, t.todaySeeds])),
  );
  /** Fruit each tribe holds (getStandings counts card fruit changes too). */
  private readonly fruitByTribe = computed<Record<string, FruitCounts>>(() =>
    Object.fromEntries(
      (this.standingsStore.standings()?.tribes ?? []).map((t) => [
        t.tribeId,
        { peach: t.peaches, strawberry: t.strawberries, orange: t.oranges },
      ]),
    ),
  );
  private readonly targetOrNull = computed(() => (this.needsTarget() ? this.target() : null));
  private readonly fruitOpts = computed(() =>
    this.card() ? fruitOptions(this.card() as string, this.who(), this.targetOrNull(), this.fruitByTribe()) : { take: [], give: [] },
  );
  private readonly take = computed(() => chosenFruit(this.fruitOpts().take, this.takePicked()));
  private readonly give = computed(() => chosenFruit(this.fruitOpts().give, this.givePicked()));

  protected readonly suggestion = computed<Suggestion | null>(() => {
    const card = this.card();
    if (!card || !this.def()) return null;
    if (this.needsTarget() && !this.target()) return null;
    const target = this.targetOrNull();
    if (this.responding()) {
      const original = this.plays().find((p) => p.playId === this.respTo());
      return original ? suggestResponse(card, original, this.who(), target) : { lines: [], rule: 'recorded_only' };
    }
    return suggestEffects(
      card,
      this.who(),
      target,
      this.totals(),
      this.todaySeeds(),
      this.fruitByTribe(),
      this.plays(),
      { take: this.takePicked(), give: this.givePicked() },
      this.cardValues(),
    );
  });

  /** Why the play cannot be sent (a fruit that does not exist, too few seeds), shown in red; or ''. */
  protected readonly fruitBlock = computed(() => {
    const card = this.card();
    if (!card) return '';
    const name = (id: string) => this.store.tribeName(id);
    const msg = fruitBlockMessage(card, this.who(), this.targetOrNull(), this.fruitByTribe(), this.totals(), name, this.cardValues());
    if (msg) return msg;
    const missing = missingFruit(this.suggestion()?.fruits ?? [], this.fruitByTribe());
    return missing ? `${name(missing.tribeId)} has no ${missing.fruit} to lose. This play cannot be sent.` : '';
  });
  /** Show the changes once the play is complete and can be sent. */
  protected readonly showChanges = computed(
    () => !!this.suggestion() && this.suggestion()?.rule !== 'needs_fruit' && !this.fruitBlock(),
  );
  protected readonly fruitLines = computed(() =>
    (this.suggestion()?.fruits ?? []).map((m, i) => ({
      key: `${i}`,
      tribeId: m.tribeId,
      name: this.store.tribeName(m.tribeId),
      text: fruitChange(m.delta, m.fruit),
    })),
  );
  protected readonly changesTitle = computed(() => (this.fruitLines().length ? 'Seed and fruit changes' : 'Seed changes'));

  /** The fruit pickers: "Which fruit does <target> lose?" / "Which fruit do you take?" and "Which fruit do you give?". */
  protected readonly takeTiles = computed(() => this.fruitTiles(this.fruitOpts().take, this.targetOrNull()));
  protected readonly giveTiles = computed(() => this.fruitTiles(this.fruitOpts().give, this.who()));
  protected readonly takeHint = computed(() =>
    this.isThorn()
      ? `Which fruit does ${this.store.tribeName(this.targetOrNull() ?? '')} lose?`
      : 'Which fruit do you take?',
  );
  protected readonly takeChosen = this.take;
  protected readonly giveChosen = this.give;


  protected readonly lines = computed<SeedLine[]>(() =>
    (this.suggestion()?.lines ?? []).map((l) => {
      const typed = this.edits()[l.tribeId];
      const value = typed ?? String(l.seeds);
      return {
        tribeId: l.tribeId,
        name: this.store.tribeName(l.tribeId),
        now: this.totals()[l.tribeId] ?? null,
        suggested: l.seeds,
        value,
        edited: typed !== undefined && typed !== String(l.seeds),
      };
    }),
  );

  protected readonly note = computed(() => {
    const s = this.suggestion();
    if (!s) return '';
    const who = this.whoName();
    const target = this.store.tribeName(this.target() ?? '');
    const original = this.plays().find((p) => p.playId === this.respTo());
    switch (s.rule) {
      case 'steal_percent':
        return `Takes ${s.percent}% of ${target}'s seeds before the fruit bonus and gives them to ${who}. Check the numbers.`;
      case 'from_each_other':
        return `Each other tribe gives ${Math.abs(s.lines[1]?.seeds ?? 0)} seeds to ${who}. If a tribe answers with Shield of Faith, record that as a response.`;
      case 'percent_of_own':
        return `Gains ${s.percent}% of the ${s.base ?? 0} seeds ${who} earned today.`;
      case 'both_gain':
        return `Both tribes gain ${s.lines[0]?.seeds ?? 0} seeds.`;
      case 'restore_lost':
        return s.base
          ? `Gives back ${s.percent}% of the ${s.base} seeds ${who} lost to attacks today.`
          : `${who} has lost no seeds to attacks today, so nothing comes back. Check the numbers.`;
      case 'seeds_to_fruit':
        return `Turns ${Math.abs(s.lines[0]?.seeds ?? 0)} seeds into 1 ${s.fruits?.[0]?.fruit ?? 'fruit'}.`;
      case 'cut_percent':
        return `Takes ${s.percent}% of the ${s.base ?? 0} seeds ${target} earned today. Check the numbers.`;
      case 'fruit_steal':
        return `${who} takes 1 ${this.take()} from ${target}. No seeds move.`;
      case 'fruit_swap':
        return `${who} gives 1 ${this.give()} and takes 1 ${this.take()}. No seeds move.`;
      case 'block_attack':
        return `Blocks ${original?.card ?? 'the attack'}: ${who} gets back what it lost, and ${this.store.tribeName(original?.tribeId ?? '')} loses the same. Check the numbers.`;
      case 'pass_attack_on':
        return `${who} gets back what ${original?.card ?? 'the attack'} took, and ${target} loses the same. Check the numbers.`;
      default:
        if (this.responding() && this.respTo()) return `${who} lost no seeds to that play. Recorded only.`;
        return 'Recorded. No seed change.';
    }
  });

  protected readonly sendProblem = computed(() => {
    if (this.needsTarget() && !this.target()) return 'Choose a tribe first';
    if (this.fruitBlock()) return 'Cannot send this play';
    if (this.suggestion()?.rule === 'needs_fruit') return 'Choose a fruit first';
    if (this.lines().some((l) => !isWhole(l.value))) return 'Enter whole numbers';
    return null;
  });

  protected readonly roundPills = computed(() =>
    Array.from({ length: this.rounds() }, (_, i) => i + 1).map((n) => ({
      n,
      on: n === this.round(),
      has: this.plays().some((p) => p.round === n),
    })),
  );

  protected readonly whoTiles = computed<ChoiceOption[]>(() =>
    this.store.tribesForTiles().map((t) => {
      const mine = this.summary()[t.tribeId] ?? [];
      return {
        id: t.tribeId,
        tribeId: t.tribeId,
        name: t.name,
        sub: mine.length ? `Played ${mine.map((p) => p.card).join(', ')}` : 'Not yet this round',
      };
    }),
  );
  protected readonly targetTiles = computed<ChoiceOption[]>(() =>
    this.store
      .tribesForTiles()
      .filter((t) => t.tribeId !== this.who())
      .map((t) => ({ id: t.tribeId, tribeId: t.tribeId, name: t.name })),
  );
  protected readonly cardList = computed(() => {
    const f = this.filter();
    return this.defs().filter((d) => f === 'all' || d.kind === f);
  });
  /** Today's plays, newest first. */
  protected readonly played = computed<ActivityItem[]>(() =>
    [...this.plays()]
      .sort((a, b) => b.enteredAt.localeCompare(a.enteredAt) || b.playId.localeCompare(a.playId))
      .map((p) => ({
        id: p.playId,
        tribeId: p.tribeId,
        title: this.playText(p),
        detail: this.effectsText(p),
        meta: `Round ${p.round}, ${clockTime(p.enteredAt)}`,
      })),
  );

  constructor() {
    void this.load();
    this.drafts.keep<PlayDraft>(DRAFT_KEY, () => ({
      who: this.whoPicked(),
      card: this.card(),
      target: this.target(),
      respTo: this.respPicked(),
      edits: this.edits(),
      filter: this.filter(),
      requestId: this.sendAction.requestId(),
      take: this.takePicked(),
      give: this.givePicked(),
    }));
  }

  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      await this.store.ensure();
      if (this.store.state() === 'error') throw this.store.error();
      await this.refresh();
    } catch (err) {
      this.loadError.set(err);
    }
  }

  /** getCardDay and the subtotals (the percentage base), after every change. */
  private async refresh(): Promise<void> {
    const [day] = await Promise.all([this.api.getCardDay(), this.standingsStore.refresh()]);
    this.day.set(day);
    if (this.standingsStore.error()) throw this.standingsStore.error();
  }

  // ---- Choosing ----

  protected pickWho(tribeId: string): void {
    this.whoPicked.set(tribeId);
    this.clearCard();
    this.sentNote.set('');
  }

  protected pickCard(card: string): void {
    this.card.set(this.card() === card ? null : card);
    this.target.set(null);
    this.takePicked.set(null);
    this.givePicked.set(null);
    this.respPicked.set(null);
    this.edits.set({});
    this.sendAction.reset();
    this.sentNote.set('');
    this.actionError.set('');
  }

  protected pickTarget(tribeId: string): void {
    this.target.set(this.target() === tribeId ? null : tribeId);
    this.takePicked.set(null);
    this.givePicked.set(null);
    this.edits.set({});
    this.sendAction.reset();
  }

  protected pickTake(fruit: string): void {
    this.takePicked.set(fruit as Fruit);
    this.sendAction.reset();
  }

  protected pickGive(fruit: string): void {
    this.givePicked.set(fruit as Fruit);
    this.sendAction.reset();
  }

  protected pickResp(playId: string): void {
    this.respPicked.set(playId);
    this.edits.set({});
    this.sendAction.reset();
  }

  protected edit(tribeId: string, value: string): void {
    this.edits.update((e) => ({ ...e, [tribeId]: value }));
    this.sendAction.reset();
  }

  protected setFilter(f: KindFilter): void {
    this.filter.set(f);
  }

  protected clearCard(): void {
    this.card.set(null);
    this.target.set(null);
    this.takePicked.set(null);
    this.givePicked.set(null);
    this.respPicked.set(null);
    this.edits.set({});
    this.sendAction.reset();
    this.actionError.set('');
  }

  // ---- Writes ----

  async setRound(n: number): Promise<void> {
    if (this.busy() || n === this.round()) return;
    if (!(await this.roundAction.run((id) => this.api.setCardRound(n, id)))) return;
    this.whoPicked.set(null);
    this.clearCard();
    this.sentNote.set('');
    await this.refreshQuietly();
  }

  async send(): Promise<void> {
    const d = this.def();
    if (!d || this.sendProblem() || this.busy()) return;
    const who = this.who();
    const responding = this.responding();
    const req: PlayCardRequest = {
      tribeId: who,
      card: d.card,
      effects: toEffects(
        this.lines().map((l) => ({ tribeId: l.tribeId, seeds: Number(l.value), suggestedSeeds: l.suggested })),
        this.suggestion()?.fruits,
      ),
    };
    if (this.needsTarget() && this.target()) req.targetTribeId = this.target() as string;
    if (responding && this.respTo()) req.respondsToPlayId = this.respTo() as string;

    if (!(await this.sendAction.run((id) => this.api.playCard(req, id)))) return;
    this.sentNote.set(`Sent: ${this.store.tribeName(who)} ${responding ? 'responded with' : 'played'} ${d.card}.`);
    this.clearCard();
    await this.refreshQuietly();
    // Next: the first tribe that has not played this round, or the same tribe if all have.
    this.whoPicked.set(nextTribe(this.order(), this.summary(), who));
  }

  async undo(): Promise<void> {
    if (this.busy()) return;
    this.sentNote.set('');
    if (!(await this.undoAction.run((id) => this.api.undoLast({ kind: 'play' }, id)))) return;
    this.sentNote.set('Undone: the last play.');
    await this.refreshQuietly();
  }

  /** After a write: a failed reload shows in the error line, not as a load error. */
  private async refreshQuietly(): Promise<void> {
    try {
      await this.refresh();
    } catch {
      this.actionError.set('Done, but the screen did not update. Reload the page to see the latest.');
    }
  }

  // ---- Text ----

  protected icon(card: string): string {
    return cardIcon(card);
  }

  protected cardSub(d: CardDef): string {
    return [d.kind === 'power' ? 'Power' : 'Attack', TARGET_WORDS[d.targetType]].filter(Boolean).join(', ');
  }

  /** "Living Water played Bird Is Hungry on Firm Foundation" / "Mighty Wind responded with Shield of Faith". */
  protected playText(p: CardPlay): string {
    const who = this.store.tribeName(p.tribeId);
    if (p.respondsToPlayId) return `${who} responded with ${p.card}`;
    const all = this.defs().find((d) => d.card === p.card)?.targetType === 'all';
    const on = all ? ' on all other tribes' : p.targetTribeId ? ` on ${this.store.tribeName(p.targetTribeId)}` : '';
    return `${who} played ${p.card}${on}`;
  }

  protected effectsText(p: CardPlay): string {
    const parts = [
      ...p.effects.filter((e) => e.seeds !== 0).map((e) => `${this.store.tribeName(e.tribeId)} ${signedSeeds(e.seeds)}`),
      ...p.effects
        .filter((e) => e.fruit && e.fruitDelta)
        .map((e) => `${this.store.tribeName(e.tribeId)} ${fruitChange(e.fruitDelta as number, e.fruit as Fruit)}`),
    ];
    return parts.length ? parts.join(', ') : 'No change';
  }


  private isThorn(): boolean {
    return cardIdOf(this.card() ?? '') === 'thorn';
  }

  /** "Strawberry (+3%)", "Living Water holds 2". */
  private fruitTiles(fruits: readonly Fruit[], holder: string | null): ChoiceOption[] {
    const rates = this.store.fruitRates();
    const held = holder ? this.fruitByTribe()[holder] : undefined;
    return fruits.map((f) => ({
      id: f,
      name: `${f.charAt(0).toUpperCase()}${f.slice(1)} (+${Math.round((rates?.[f] ?? 0) * 100)}%)`,
      sub: holder ? `${this.store.tribeName(holder)} holds ${held?.[f] ?? 0}` : '',
    }));
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

function isWhole(text: string): boolean {
  return /^-?\d+$/.test(text.trim());
}
