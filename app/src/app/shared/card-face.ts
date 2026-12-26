import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FALLBACK_ICON, cardArt } from '../core/cards';
import { CardDef, CardTiming, TargetType } from '../core/types';

/** Power cards' timing. Attack cards show their target instead ("attack" timing). */
const TIMING_TEXT: Record<CardTiming, string> = {
  end_of_day: 'Play at end of day',
  reactive: 'Play when attacked',
  attack: '',
};

const TARGET_TEXT: Record<TargetType, string> = {
  none: '',
  pick: 'Target: a tribe you pick',
  other: 'Target: another tribe',
  all: 'Target: all tribes',
};

/**
 * Card face, Option B (colour block): 340px high, 3px outline, coloured block with kind, tag and icon,
 * white body with name and effect text, dashed footer with timing or target.
 * Power cards use logo green, attack cards the attack blue. Never tribe colours.
 */
@Component({
  selector: 'app-card-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="card" [class.attack]="def().kind === 'attack'" [class.dim]="dim()" [attr.aria-label]="def().card">
      <div class="block">
        <span class="kind">{{ def().kind === 'attack' ? 'Attack' : 'Power' }}</span>
        @if (art()?.tag) {
          <span class="tag">{{ art()?.tag }}</span>
        }
        <svg width="84" height="84" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path [attr.d]="art()?.iconPath ?? fallbackIcon" />
        </svg>
      </div>
      <div class="body">
        <h3 class="name">{{ def().card }}</h3>
        <p class="text">{{ def().effectText }}</p>
      </div>
      <div class="foot">{{ footer() }}</div>
    </article>
  `,
  styles: `
    :host {
      display: block;
      width: 240px;
    }
    .card {
      --kind: var(--card-power);
      height: 340px;
      border: 3px solid var(--hint);
      border-radius: 16px;
      background: var(--surface);
      /* Its own text colour: on the Board overlay the page text is white, which hid the card name. */
      color: var(--ink);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .card.attack {
      --kind: var(--card-attack);
      border-color: var(--card-attack);
    }
    .card.dim {
      opacity: 0.45;
    }
    .block {
      height: 148px;
      flex-shrink: 0;
      position: relative;
      background: var(--kind);
      color: var(--card-on-block);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .kind,
    .tag {
      position: absolute;
      top: 10px;
      font-size: 13px;
      font-weight: 700;
    }
    .kind {
      left: 12px;
    }
    .tag {
      right: 12px;
    }
    .body {
      flex: 1;
      padding: 14px 16px 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-height: 0;
    }
    .name {
      font-size: 22px;
      line-height: 1.1;
      font-weight: 800;
    }
    .text {
      font-size: 14px;
      line-height: 1.35;
      color: var(--hint);
    }
    .foot {
      margin: 0 14px;
      height: 42px;
      flex-shrink: 0;
      border-top: 2px dashed var(--dashed);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 700;
      color: var(--deep-green);
    }
    .attack .foot {
      color: var(--card-attack);
    }
  `,
})
export class CardFace {
  readonly def = input.required<CardDef>();
  /** Greyed out (e.g. played today). */
  readonly dim = input(false);

  protected readonly fallbackIcon = FALLBACK_ICON;
  protected readonly art = computed(() => cardArt(this.def().card));


  /** Attack cards show their target; power cards their timing (server value, else the cards.json placeholder). */
  protected readonly footer = computed(() => {
    const d = this.def();
    if (d.kind === 'attack' && d.targetType !== 'none') return TARGET_TEXT[d.targetType];
    if (TIMING_TEXT[d.timing]) return TIMING_TEXT[d.timing];
    return this.art()?.playTimingText ?? TARGET_TEXT[d.targetType];
  });
}
