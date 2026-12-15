// The 16 cards from data/cards.json: the seed and fallback for getConfig's cardDefs,
// plus the placeholder line drawings. Replace the icons when real artwork is supplied.

import cardsJson from './data/cards.json';
import { CardDef, CardTiming, CardWording, TargetType } from './types';

export interface CardJson {
  id: string;
  kind: string;
  name: string;
  tag: string;
  effectText: string;
  playTimingText: string;
  targetType: string;
  wordingStatus: string;
  iconPath: string;
}

const CARDS = cardsJson as CardJson[];
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));
const BY_ID = new Map(CARDS.map((c) => [c.id, c]));

/** A plain card outline for a card with no art. */
export const FALLBACK_ICON = 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z';

/**
 * The defensive cards (brief 4, "Responses"): choosing one asks which attack it answers.
 * Ids from cards.json.
 */
export const DEFENSIVE_CARD_IDS: readonly string[] = ['livingwater', 'shield', 'deeproots', 'reap'];

/**
 * The cards.json id of a card. The server's `card` field is the card name; an id is accepted too.
 * Unknown cards give the name back unchanged.
 */
export function cardIdOf(card: string): string {
  return BY_NAME.get(card)?.id ?? card;
}

export function isDefensive(card: string): boolean {
  return DEFENSIVE_CARD_IDS.includes(cardIdOf(card));
}

/** Placeholder art and corner tag for a card (by name or id). */
export function cardArt(card: string): CardJson | undefined {
  return BY_NAME.get(card) ?? BY_ID.get(card);
}

export function cardIcon(card: string): string {
  return cardArt(card)?.iconPath ?? FALLBACK_ICON;
}

function toWording(status: string): CardWording {
  if (status === 'Wording to confirm') return 'to_confirm';
  if (status === 'Rewrite needed') return 'rewrite';
  return 'ok';
}

function toTiming(text: string): CardTiming {
  if (text === 'Play at end of day') return 'end of day';
  if (text === 'Play when attacked') return 'reactive';
  return ''; // attack cards: timing not supplied yet
}

/** The 16 cards as the server's cardDefs would send them. */
export function cardDefsFromJson(): CardDef[] {
  return CARDS.map((c) => ({
    card: c.name,
    kind: c.kind === 'attack' ? 'attack' : 'power',
    targetType: (['none', 'pick', 'other', 'all'].includes(c.targetType) ? c.targetType : 'none') as TargetType,
    timing: toTiming(c.playTimingText),
    effectText: c.effectText,
    notes: '',
    wording: toWording(c.wordingStatus),
  }));
}

/** "Wording to confirm", "Rewrite needed" or '' (both pending states mean "wording pending"). */
export function wordingText(wording: CardWording): string {
  if (wording === 'to_confirm') return 'Wording to confirm';
  if (wording === 'rewrite') return 'Rewrite needed';
  return '';
}

/** Short target words for card lists: "Pick a tribe", "Another tribe", "All other tribes". */
export const TARGET_WORDS: Record<TargetType, string> = {
  none: '',
  pick: 'Pick a tribe',
  other: 'Another tribe',
  all: 'All other tribes',
};
