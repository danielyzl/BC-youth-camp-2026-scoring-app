import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, describeError } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { newRequestId } from '../../core/api/request-id';
import { AuthService } from '../../core/auth.service';
import { TARGET_WORDS, cardIcon, isDefensive, wordingText } from '../../core/cards';
import { ConfigStore } from '../../core/config.store';
import { DraftStore } from '../../core/draft-store';
import { CardDay, CardDef, CardEffect, CardKind, CardPlay, PlayCardRequest, Standings } from '../../core/types';
import { signedSeeds } from '../../domain/adjust';
import {
  Suggestion,
  nextTribe,
  roundSummary,
  suggestEffects,
  suggestResponse,
  unansweredAttacks,
} from '../../domain/card-play';
import { LoadState } from '../../shared/load-state';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { TribeChoice, TribeOption } from '../../shared/tribe-choice';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';

type KindFilter = 'all' | CardKind;

const DRAFT_KEY = 'cards.play';
/** Not in the app (brief section 4: ignore Fruitful Exchange). */
const LEFT_OUT = new Set(['Fruitful Exchange']);

interface PlayDraft {
  who: string | null;
  card: string | null;
  target: string | null;
  respTo: string | null;
  edits: Record<string, string>;
  filter: KindFilter;
  requestId: string | null;
}

interface SeedLine {
  tribeId: string;
  name: string;
  now: number | null;
  suggested: number;
  value: string;
  edited: boolean;
  flag?: CardEffect['flag'];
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
  imports: [LoadState, RouterLink, Segmented, TribeChoice, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cards-page">
      <div class="title-row">
        <h1 class="page-title">Cards</h1>
        @if (day(); as d) {
          <span class="page-sub">Day {{ d.day }}</span>
        }
      </div>

      <app-load-state [state]="state()" [error]="loadError()" what="Loading the cards" (retry)="load()" />

      @if (state() === 'ready') {
        <div class="layout">
          <!-- Round and who is playing -->
          <section class="top" aria-labelledby="round-title">
            <div class="stack-8">
              <div class="round-head">
                <h2 id="round-title">Round {{ round() }} of {{ rounds() }}</h2>
                <span class="muted small">{{ playedCount() }} of {{ tribeCount() }} tribes have played</span>
              </div>
              <div class="pills" role="group" aria-label="Round">
                @for (r of roundPills(); track r.n) {
                  <button type="button" [attr.aria-pressed]="r.on" [class.has]="r.has" [disabled]="busy()"
                    (click)="setRound(r.n)">Round {{ r.n }}</button>
                }
              </div>
              <p class="muted small">
                You choose the round and who plays. Any tribe can play at any time, including a defence against an
                attack. Tribes keep their own physical cards.
              </p>
            </div>
            <div class="stack-8">
              <span class="label">Who is playing?</span>
              <app-tribe-choice label="Who is playing?" [options]="whoTiles()" [selected]="who()" (picked)="pickWho($event)" />
            </div>
          </section>

          <!-- Play area -->
          <section class="main" aria-labelledby="plays-title">
            <div class="me">
              <span class="swatch tall" [style.background]="who() | tribeColor"></span>
              <div>
                <h2 id="plays-title" class="me-title">{{ whoName() }} plays</h2>
                <p class="hint">Choose the card they play.</p>
              </div>
            </div>
            <p class="sent" role="status" aria-live="polite">{{ sentNote() }}</p>
            @if (actionError()) {
              <p class="error" role="alert">{{ actionError() }}</p>
            }

            @if (def(); as d) {
              <div class="panel">
                <div class="panel-head">
                  <span class="block" [class.attack]="d.kind === 'attack'">
                    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="icon(d.card)" /></svg>
                  </span>
                  <div>
                    <h3>{{ whoName() }} {{ responding() ? 'responds with' : 'plays' }} {{ d.card }}</h3>
                    <p class="hint small">{{ d.effectText }}</p>
                  </div>
                </div>

                @if (needsTarget()) {
                  <div class="stack-8">
                    <span class="label">{{ d.targetType === 'pick' ? 'Choose the tribe that shares the blessing.' : 'Choose the tribe it is aimed at.' }}</span>
                    <app-tribe-choice [label]="'Target for ' + d.card" [options]="targetTiles()" [selected]="target()"
                      [compact]="true" (picked)="pickTarget($event)" />
                  </div>
                }

                @if (responding()) {
                  <div class="stack-8" role="group" aria-labelledby="resp-title">
                    <span class="label" id="resp-title">Which attack is it answering?</span>
                    @for (a of attacks(); track a.playId) {
                      <button type="button" class="resp" [attr.aria-pressed]="a.playId === respTo()" (click)="pickResp(a.playId)">
                        Round {{ a.round }}: {{ playText(a) }}
                      </button>
                    } @empty {
                      <p class="muted small">No attack has hit {{ whoName() }} yet. The play is recorded with no seed change.</p>
                    }
                  </div>
                }

                @if (suggestion()) {
                  <div class="lines">
                    <span class="label">Seed changes</span>
                    <span class="hint small">{{ note() }}</span>
                    @for (l of lines(); track l.tribeId) {
                      <div class="line">
                        <span class="swatch" [style.background]="l.tribeId | tribeColor"></span>
                        <span class="line-name">
                          <strong>{{ l.name }}</strong>
                          <span class="muted small">
                            @if (l.now !== null) {Now {{ l.now }}}
                            @if (l.flag === 'halve_next_award') { · next award halved}
                            @if (l.flag === 'cancel_halve_next_award') { · halving cancelled}
                          </span>
                        </span>
                        <input type="number" inputmode="numeric" step="1" [attr.aria-label]="'Seeds for ' + l.name"
                          [class.edited]="l.edited" [value]="l.value" (input)="edit(l.tribeId, value($event))" />
                      </div>
                    }
                  </div>
                }

                <p class="muted small">Recorded as sent by {{ userName() }}, with the time. You can edit any seed number first.</p>
                <button type="button" class="btn-primary" [disabled]="!!sendProblem() || sending()" (click)="send()">
                  {{ sending() ? 'Sending…' : sendProblem() ?? 'Send this play' }}
                </button>
                <button type="button" class="btn-link" style="align-self: center" (click)="clearCard()">Choose a different card</button>
              </div>
            }

            <div class="stack-8">
              <app-segmented label="Card type" [options]="kindOptions" [value]="filter()" (valueChange)="setFilter($event)" />
              <div class="card-list">
                @for (c of cardList(); track c.card) {
                  <button type="button" class="card-row" [attr.aria-pressed]="c.card === card()" (click)="pickCard(c.card)">
                    <span class="block" [class.attack]="c.kind === 'attack'">
                      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="icon(c.card)" /></svg>
                    </span>
                    <span class="card-text">
                      <strong>{{ c.card }}</strong>
                      <span class="hint small">{{ c.effectText }}</span>
                      <span class="muted xsmall">{{ cardSub(c) }}</span>
                    </span>
                  </button>
                }
              </div>
            </div>
          </section>

          <!-- Played today -->
          <section class="log" aria-labelledby="log-title">
            <div class="log-head">
              <h2 id="log-title">Played today</h2>
              <button type="button" class="btn-link" [disabled]="busy() || !played().length" (click)="undo()">
                {{ undoing() ? 'Undoing…' : 'Undo last play' }}
              </button>
            </div>
            <ul>
              @for (p of played(); track p.playId) {
                <li>
                  <span class="swatch" [style.background]="p.tribeId | tribeColor"></span>
                  <span class="log-text">
                    <strong>{{ playText(p) }}</strong>
                    <span class="muted small">{{ effectsText(p) }}</span>
                  </span>
                  <span class="muted small" style="text-align: right">Round {{ p.round }}, {{ time(p.enteredAt) }}</span>
                </li>
              } @empty {
                <li class="muted">No plays yet today.</li>
              }
            </ul>
            <a routerLink="/tally" class="history">Full card history is in Tally</a>
          </section>
        </div>
      }
    </div>
  `,
  styles: `
    .cards-page {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      padding: 20px 20px 32px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'top' 'main' 'log';
      gap: 18px 32px;
      align-items: start;
    }
    @media (min-width: 900px) {
      .cards-page {
        max-width: 1168px;
        padding: 32px 56px 40px;
      }
      .layout {
        grid-template-columns: 420px minmax(0, 1fr);
        grid-template-areas: 'top main' 'log main';
        grid-template-rows: auto 1fr;
      }
      .card-list {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .top {
      grid-area: top;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .main {
      grid-area: main;
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .log {
      grid-area: log;
      display: flex;
      flex-direction: column;
    }
    .stack-8 {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    h2 {
      font-size: 20px;
      font-weight: 800;
    }
    h3 {
      font-size: 20px;
      line-height: 1.15;
      font-weight: 800;
    }
    .label {
      font-size: 15px;
      font-weight: 700;
    }
    .muted {
      color: var(--muted);
    }
    .hint {
      color: var(--hint);
    }
    .small {
      font-size: 14px;
      line-height: 1.35;
    }
    .xsmall {
      font-size: 12px;
      line-height: 1.3;
      font-weight: 600;
    }
    .round-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .pills {
      display: flex;
      gap: 8px;
    }
    .pills button {
      flex: 1;
      height: 44px;
      border-radius: 22px;
      border: 1.5px dashed var(--dashed);
      background: transparent;
      color: var(--muted);
      font-size: 15px;
      font-weight: 700;
    }
    .pills button.has {
      border: 2px solid var(--ink);
      color: var(--ink);
    }
    .pills button[aria-pressed='true'] {
      border: 3px solid var(--ink);
      background: var(--ink);
      color: var(--on-dark);
    }
    .me {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .me-title {
      font-size: 24px;
      line-height: 1.1;
      letter-spacing: -0.01em;
    }
    .swatch {
      width: 10px;
      height: 28px;
      border-radius: 5px;
      flex-shrink: 0;
    }
    .swatch.tall {
      width: 14px;
      height: 40px;
      border-radius: 6px;
    }
    .sent {
      font-size: 15px;
      font-weight: 700;
      color: var(--deep-green);
    }
    .sent:empty {
      display: none;
    }
    .error {
      font-size: 15px;
      font-weight: 600;
      color: var(--error);
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px;
      border-radius: var(--radius-panel);
      background: var(--surface);
      border: 2px solid var(--ink);
    }
    .panel-head {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .block {
      width: 52px;
      height: 52px;
      flex-shrink: 0;
      border-radius: 10px;
      background: var(--card-power);
      color: var(--card-on-block);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .block.attack {
      background: var(--card-attack);
    }
    .resp {
      min-height: 52px;
      border-radius: 14px;
      padding: 6px 14px;
      text-align: left;
      font-size: 15px;
      line-height: 1.25;
      font-weight: 600;
      border: 1.5px solid var(--divider);
      background: var(--surface);
    }
    .resp[aria-pressed='true'] {
      border: 3px solid var(--ink);
    }
    .lines {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 60px;
      padding: 8px 0;
      border-top: 1px solid var(--divider);
      margin-top: 6px;
    }
    .line-name {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      font-size: 15px;
    }
    .line input {
      width: 88px;
      height: 44px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1.5px solid var(--dashed);
      background: var(--surface);
      font-size: 17px;
      font-weight: 700;
    }
    .line input.edited {
      border: 3px solid var(--ink);
    }
    .card-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
    .card-row {
      min-height: 76px;
      border-radius: 14px;
      padding: 8px 12px 8px 8px;
      display: flex;
      align-items: center;
      gap: 12px;
      text-align: left;
      border: 1.5px solid var(--divider);
      background: var(--surface);
    }
    .card-row[aria-pressed='true'] {
      border: 3px solid var(--ink);
    }
    .card-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .card-text strong {
      font-size: 16px;
      line-height: 1.15;
      font-weight: 800;
    }
    .log-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 44px;
    }
    .log ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .log li {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      padding: 6px 0;
      border-top: 1px solid var(--divider);
    }
    .log .swatch {
      width: 14px;
      height: 34px;
      border-radius: 6px;
    }
    .log-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      font-size: 16px;
    }
    .history {
      min-height: 44px;
      display: flex;
      align-items: center;
      border-top: 1px solid var(--divider);
      color: var(--ink);
      font-size: 15px;
      font-weight: 700;
    }
  `,
})
export class CardsPage {
  protected readonly store = inject(ConfigStore);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly drafts = inject(DraftStore);

  protected readonly kindOptions: SegmentOption<KindFilter>[] = [
    { value: 'all', label: 'All' },
    { value: 'power', label: 'Power' },
    { value: 'attack', label: 'Attack' },
  ];

  // ---- Server state ----
  protected readonly day = signal<CardDay | null>(null);
  private readonly standings = signal<Standings | null>(null);
  protected readonly loadError = signal<unknown>(null);
  protected readonly state = computed(() => {
    if (this.loadError() || this.store.state() === 'error') return 'error';
    if (!this.day() || !this.standings() || this.store.state() !== 'ready') return 'loading';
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
  /** One id per Send: made on the first tap, reused for retries, dropped when the entry changes. */
  private readonly requestId = signal<string | null>(this.saved?.requestId ?? null);

  protected readonly sending = signal(false);
  protected readonly undoing = signal(false);
  private readonly settingRound = signal(false);
  protected readonly busy = computed(() => this.sending() || this.undoing() || this.settingRound());
  protected readonly sentNote = signal('');
  protected readonly actionError = signal('');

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

  private readonly defs = computed(() => (this.store.config()?.cardDefs ?? []).filter((d) => !LEFT_OUT.has(d.card)));
  protected readonly def = computed<CardDef | undefined>(() => this.defs().find((d) => d.card === this.card()));
  protected readonly responding = computed(() => !!this.card() && isDefensive(this.card() as string));
  protected readonly needsTarget = computed(() => {
    const d = this.def();
    return !!d && !this.responding() && (d.targetType === 'pick' || d.targetType === 'other');
  });
  protected readonly attacks = computed(() => (this.responding() ? unansweredAttacks(this.plays(), this.who()) : []));
  /** The attack being answered: the one tapped, else the latest. */
  protected readonly respTo = computed(() => {
    const list = this.attacks();
    const picked = this.respPicked();
    return list.some((a) => a.playId === picked) ? picked : (list[0]?.playId ?? null);
  });
  private readonly totals = computed<Record<string, number>>(() =>
    Object.fromEntries((this.standings()?.tribes ?? []).map((t) => [t.tribeId, t.subtotal])),
  );

  protected readonly suggestion = computed<Suggestion | null>(() => {
    const card = this.card();
    if (!card || !this.def()) return null;
    if (this.responding()) {
      const original = this.plays().find((p) => p.playId === this.respTo());
      return original ? suggestResponse(original, this.who()) : { lines: [], rule: 'recorded_only' };
    }
    if (this.needsTarget() && !this.target()) return null;
    return suggestEffects(card, this.who(), this.needsTarget() ? this.target() : null, this.totals());
  });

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
        flag: l.flag,
      };
    }),
  );

  protected readonly note = computed(() => {
    const s = this.suggestion();
    if (!s) return '';
    const target = this.store.tribeName(this.target() ?? '');
    switch (s.rule) {
      case 'percent_of_target':
        return `Takes ${s.percent}% of ${target}'s seeds before the fruit bonus. Check the numbers.`;
      case 'from_each_other':
        return 'Takes 5 seeds from each other tribe. If a tribe answers with a Shield, record that as a response.';
      case 'percent_of_own':
        return `Gains ${s.percent}% of the tribe's seeds before the fruit bonus.`;
      case 'fixed':
        return s.lines.length > 1 ? `Both tribes gain ${s.lines[0].seeds} seeds.` : `Gains ${s.lines[0]?.seeds ?? 0} seeds.`;
      case 'halve_next_award':
        return `${target}'s next award will be halved. No seeds move now.`;
      case 'attack_recorded_only':
        return 'Effect is not set yet, so no seeds move. The play is still recorded.';
      case 'reverse_attack': {
        const original = this.plays().find((p) => p.playId === this.respTo());
        return `Undoes what ${original?.card ?? 'the attack'} did to ${this.whoName()}. Check the numbers.`;
      }
      case 'cancel_halve':
        return 'Cancels the halving from Rocky Ground. No seeds move.';
      default:
        if (this.responding() && this.respTo()) return `${this.whoName()} lost no seeds to that play. Recorded only.`;
        return 'Recorded. No seed change.';
    }
  });

  protected readonly sendProblem = computed(() => {
    if (this.needsTarget() && !this.target()) return 'Choose a tribe first';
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

  protected readonly whoTiles = computed<TribeOption[]>(() =>
    this.store.tribesForTiles().map((t) => {
      const mine = this.summary()[t.tribeId] ?? [];
      return {
        tribeId: t.tribeId,
        name: t.name,
        sub: mine.length ? `Played ${mine.map((p) => p.card).join(', ')}` : 'Not yet this round',
      };
    }),
  );
  protected readonly targetTiles = computed<TribeOption[]>(() =>
    this.store
      .tribesForTiles()
      .filter((t) => t.tribeId !== this.who())
      .map((t) => ({ tribeId: t.tribeId, name: t.name })),
  );
  protected readonly cardList = computed(() => {
    const f = this.filter();
    return this.defs().filter((d) => f === 'all' || d.kind === f);
  });
  /** Today's plays, newest first. */
  protected readonly played = computed(() =>
    [...this.plays()].sort((a, b) => b.enteredAt.localeCompare(a.enteredAt) || b.playId.localeCompare(a.playId)),
  );

  constructor() {
    void this.load();
    effect(() => {
      const d: PlayDraft = {
        who: this.whoPicked(),
        card: this.card(),
        target: this.target(),
        respTo: this.respPicked(),
        edits: this.edits(),
        filter: this.filter(),
        requestId: this.requestId(),
      };
      this.drafts.set(DRAFT_KEY, d);
    });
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
    const [day, standings] = await Promise.all([this.api.getCardDay(), this.api.getStandings()]);
    this.day.set(day);
    this.standings.set(standings);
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
    this.respPicked.set(null);
    this.edits.set({});
    this.requestId.set(null);
    this.sentNote.set('');
    this.actionError.set('');
  }

  protected pickTarget(tribeId: string): void {
    this.target.set(this.target() === tribeId ? null : tribeId);
    this.edits.set({});
    this.requestId.set(null);
  }

  protected pickResp(playId: string): void {
    this.respPicked.set(playId);
    this.edits.set({});
    this.requestId.set(null);
  }

  protected edit(tribeId: string, value: string): void {
    this.edits.update((e) => ({ ...e, [tribeId]: value }));
    this.requestId.set(null);
  }

  protected setFilter(f: KindFilter): void {
    this.filter.set(f);
  }

  protected clearCard(): void {
    this.card.set(null);
    this.target.set(null);
    this.respPicked.set(null);
    this.edits.set({});
    this.requestId.set(null);
    this.actionError.set('');
  }

  // ---- Writes ----

  async setRound(n: number): Promise<void> {
    if (this.busy() || n === this.round()) return;
    this.settingRound.set(true);
    this.actionError.set('');
    try {
      await this.api.setCardRound(n, newRequestId());
      this.whoPicked.set(null);
      this.clearCard();
      this.sentNote.set('');
      await this.refresh();
    } catch (err) {
      this.showError(err, 'Changing the round');
    } finally {
      this.settingRound.set(false);
    }
  }

  async send(): Promise<void> {
    const d = this.def();
    if (!d || this.sendProblem() || this.sending()) return;
    const who = this.who();
    const responding = this.responding();
    const req: PlayCardRequest = {
      tribeId: who,
      card: d.card,
      effects: this.lines().map((l) => {
        const e: CardEffect = { tribeId: l.tribeId, seeds: Number(l.value), suggestedSeeds: l.suggested };
        if (l.flag) e.flag = l.flag;
        return e;
      }),
    };
    if (this.needsTarget() && this.target()) req.targetTribeId = this.target() as string;
    if (responding && this.respTo()) req.respondsToPlayId = this.respTo() as string;

    if (!this.requestId()) this.requestId.set(newRequestId());
    this.sending.set(true);
    this.actionError.set('');
    try {
      await this.api.playCard(req, this.requestId() as string);
      this.sentNote.set(`Sent: ${this.store.tribeName(who)} ${responding ? 'responded with' : 'played'} ${d.card}.`);
      this.clearCard();
      await this.refresh();
      // Next: the first tribe that has not played this round, or the same tribe if all have.
      this.whoPicked.set(nextTribe(this.order(), this.summary(), who));
    } catch (err) {
      this.showError(err, 'Sending the play');
    } finally {
      this.sending.set(false);
    }
  }

  async undo(): Promise<void> {
    if (this.busy()) return;
    this.undoing.set(true);
    this.actionError.set('');
    this.sentNote.set('');
    try {
      await this.api.undoLast('play', newRequestId());
      this.sentNote.set('Undone: the last play.');
      await this.refresh();
    } catch (err) {
      this.showError(err, 'Undo');
    } finally {
      this.undoing.set(false);
    }
  }

  /** SESSION_EXPIRED: ApiService has gone to Sign in and the draft is kept, so nothing to show here. */
  private showError(err: unknown, what: string): void {
    if (err instanceof ApiError && err.code === 'SESSION_EXPIRED') return;
    this.actionError.set(describeError(err, what));
  }

  // ---- Text ----

  protected icon(card: string): string {
    return cardIcon(card);
  }

  protected cardSub(d: CardDef): string {
    const words = [d.kind === 'power' ? 'Power' : 'Attack', TARGET_WORDS[d.targetType]].filter(Boolean).join(', ');
    const flag = wordingText(d.wording);
    return flag ? `${words}. ${flag}` : words;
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
    const parts = p.effects
      .filter((e) => e.seeds !== 0)
      .map((e) => `${this.store.tribeName(e.tribeId)} ${signedSeeds(e.seeds)}`);
    if (p.effects.some((e) => e.flag === 'halve_next_award')) parts.push('next award halved');
    if (p.effects.some((e) => e.flag === 'cancel_halve_next_award')) parts.push('halving cancelled');
    return parts.length ? parts.join(', ') : 'No seed change';
  }

  protected time(iso: string): string {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}

function isWhole(text: string): boolean {
  return /^-?\d+$/.test(text.trim());
}
