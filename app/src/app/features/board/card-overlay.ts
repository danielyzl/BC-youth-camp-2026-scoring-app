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
import { CardDef, LiveEvent, LivePlay } from '../../core/types';
import { signedSeeds } from '../../domain/adjust';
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
  template: `
    @if (queue.current(); as s) {
      <div
        #dialog
        class="ov"
        [class.wide]="wide()"
        [class.leaving]="queue.leaving()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="label()"
        tabindex="-1"
        (click)="queue.dismiss()"
      >
        @if (s.play.round) {
          <div class="round info">Round {{ s.play.round }} of {{ rounds() }}</div>
        }
        <div class="banner info" [style.background]="s.play.tribeId | tribeColor" [style.color]="s.play.tribeId | tribeColor: 'ink'">
          {{ name(s.play.tribeId) }} {{ s.play.respondsToPlayId ? 'responds' : 'plays' }}
        </div>
        <div class="card-wrap" [attr.aria-hidden]="true">
          <app-card-face [def]="s.def" />
        </div>
        <div class="lines info">
          @if (targetLine(); as t) {
            <span class="line1">{{ t }}</span>
          }
          <span class="line2">{{ seedLine() }}</span>
        </div>
      </div>
    }
  `,
  styles: `
    .ov {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgba(14, 18, 10, 0.88);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      overflow: hidden;
      cursor: pointer;
      animation: ov-fade 0.4s ease-out both;
      color: var(--on-dark);
      outline: none;
    }
    .ov.wide {
      gap: 18px;
    }
    .ov.leaving {
      animation: ov-out 0.4s ease-in both;
    }
    .round {
      position: absolute;
      top: 24px;
      left: 0;
      right: 0;
      text-align: center;
      font-size: 16px;
      font-weight: 700;
      color: var(--cream);
    }
    .wide .round {
      top: 28px;
      font-size: 24px;
    }
    .banner {
      height: 46px;
      padding: 0 20px;
      border-radius: 999px;
      display: flex;
      align-items: center;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.01em;
    }
    .wide .banner {
      height: 64px;
      padding: 0 30px;
      font-size: 40px;
    }
    .card-wrap {
      animation: card-sweep 1.8s cubic-bezier(0.08, 0.75, 0.15, 1) both;
      filter: drop-shadow(0 24px 30px rgba(0, 0, 0, 0.5));
    }
    .wide .card-wrap app-card-face {
      transform: scale(1.2);
      margin: 34px 0;
    }
    .lines {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      text-align: center;
      padding: 0 20px;
    }
    .line1 {
      font-size: 22px;
      line-height: 1.15;
      font-weight: 800;
    }
    .line2 {
      font-size: 16px;
      line-height: 1.25;
      font-weight: 600;
      color: var(--cream);
    }
    .wide .line1 {
      font-size: 30px;
    }
    .wide .line2 {
      font-size: 22px;
    }
    .info {
      animation: ov-rise 2.4s ease-out both;
    }
    @keyframes ov-fade {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes ov-out {
      from {
        opacity: 1;
      }
      to {
        opacity: 0;
      }
    }
    @keyframes card-sweep {
      0% {
        transform: translateX(120vw) rotate(10deg);
      }
      100% {
        transform: none;
      }
    }
    @keyframes ov-rise {
      0%,
      65% {
        opacity: 0;
        transform: translateY(14px);
      }
      100% {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ov,
      .ov.leaving,
      .card-wrap,
      .info {
        animation: none;
      }
    }
  `,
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
    const moved = s.play.effects.filter((e) => e.seeds !== 0);
    if (moved.length) return moved.map((e) => `${this.name(e.tribeId)} ${signedSeeds(e.seeds)} seeds`).join(', ');
    return 'No seeds move';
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
