import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { cardDefsFromJson } from '../../core/cards';
import { CardDef, Fruit, LiveEvent, LivePlay } from '../../core/types';
import { signedSeeds } from '../../shared/format';
import { fruitChange } from '../../domain/card-play';
import { CardFace } from '../../shared/card-face';
import { TribeColorPipe } from '../../shared/tribe-color.pipe';
import { OverlayQueue } from './overlay-queue';

interface Shown {
  play: LivePlay;
  def: CardDef;
}

const FALLBACK_DEFS = cardDefsFromJson();

/**
 * "Card played" overlay for the Board's Live mode. Fed by an events$ stream (LivePoller.events$),
 * so it can be tried with the mock adapter. Card plays are queued and shown one after another:
 * dark layer, the card sweeps in from the right, then the tribe banner, a small "Round 2 of 3",
 * the target and the seed changes. About 10 s, or until tapped or Escape. Reduced motion: no sweep.
 * Reference: BoardOverlay.dc.html, BoardPhoneOverlay.dc.html.
 */
@Component({
  selector: 'app-card-overlay',
  imports: [CardFace, TribeColorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'queue.dismiss()' },
  templateUrl: './card-overlay.html',
  styleUrl: './card-overlay.scss',
})
export class CardOverlay implements OnDestroy {
  /** The stream of live events; only card plays are shown. */
  readonly events = input.required<Observable<LiveEvent>>();
  /** Tribe names by id (from getStandings). */
  readonly names = input<Record<string, string>>({});
  readonly defs = input<CardDef[]>([]);
  readonly rounds = input(3);
  /** Projector layout. */
  readonly wide = input(false);

  protected readonly queue = new OverlayQueue<Shown>();
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private sub: Subscription | null = null;
  private returnFocus: HTMLElement | null = null;

  protected readonly label = computed(() => {
    const s = this.queue.current();
    if (!s) return '';
    const verb = s.play.respondsToPlayId ? 'responds with' : 'plays';
    return `Card played: ${this.name(s.play.tribeId)} ${verb} ${s.def.card}`;
  });

  protected readonly targetLine = computed(() => {
    const s = this.queue.current();
    if (!s) return '';
    if (s.def.targetType === 'all' && !s.play.respondsToPlayId) return 'on all other tribes';
    return s.play.targetTribeId ? `on ${this.name(s.play.targetTribeId)}` : '';
  });

  protected readonly seedLine = computed(() => {
    const s = this.queue.current();
    if (!s) return '';
    // "Living Water +20 seeds, Firm Foundation −20 seeds"; fruit cards add "Mighty Wind +1 strawberry".
    const parts = [
      ...s.play.effects.filter((e) => e.seeds !== 0).map((e) => `${this.name(e.tribeId)} ${signedSeeds(e.seeds)} seeds`),
      ...s.play.effects
        .filter((e) => e.fruit && e.fruitDelta)
        .map((e) => `${this.name(e.tribeId)} ${fruitChange(e.fruitDelta as number, e.fruit as Fruit)}`),
    ];
    return parts.length ? parts.join(', ') : 'No seeds move';
  });

  constructor() {
    effect(() => {
      const events = this.events();
      this.sub?.unsubscribe();
      this.sub = events.subscribe((e) => this.take(e));
    });
    // Move focus into the dialog while it shows (so Escape and screen readers land on it), then give it back.
    effect(() => {
      const open = this.queue.current() !== null;
      if (open && !this.returnFocus) {
        this.returnFocus = document.activeElement as HTMLElement | null;
      }
      if (open) {
        afterNextRender(() => this.dialog()?.nativeElement.focus(), { injector: this.injector });
      } else if (this.returnFocus) {
        this.returnFocus.focus?.();
        this.returnFocus = null;
      }
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  ngOnDestroy(): void {
    this.queue.clear();
  }

  protected name(tribeId: string): string {
    return this.names()[tribeId] ?? tribeId;
  }

  private take(e: LiveEvent): void {
    if (e.type !== 'card' || !e.play) return;
    const defs = this.defs().length ? this.defs() : FALLBACK_DEFS;
    const def = defs.find((d) => d.card === e.play?.card);
    if (!def) return;
    this.queue.push({ play: e.play, def });
  }
}
