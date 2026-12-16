// The 13 cards from data/cards.json (final wording from the print PDF): the seed and fallback for getConfig's cardDefs,
// plus the placeholder line drawings. Replace the icons when real artwork is supplied.

import cardsJson from './data/cards.json';
import { CardDef, CardTiming, TargetType } from './types';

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
 * Shield of Faith gives the seeds back off the attacker; Reap What You Sow also takes a target.
 */
export const DEFENSIVE_CARD_IDS: readonly string[] = ['shield', 'reap'];

/**
 * The cards.json id of a card. The server's `card` field is the card name; an id is accepted too.
 * Unknown cards give the name back unchanged.
 */
export function cardIdOf(card: string): string {
  return (BY_NAME.get(card) ?? BY_NAME.get(baseName(card)))?.id ?? card;
}

/** "Good Soil (+5%)" -> "Good Soil": the backend's card list writes the tag after some names. */
function baseName(card: string): string {
  return card.replace(/\s*\([^)]*\)\s*$/, '');
}

export function isDefensive(card: string): boolean {
  return DEFENSIVE_CARD_IDS.includes(cardIdOf(card));
}

/** Placeholder art and corner tag for a card (by name or id). */
export function cardArt(card: string): CardJson | undefined {
  return BY_NAME.get(card) ?? BY_ID.get(card) ?? BY_NAME.get(baseName(card));
}

export function cardIcon(card: string): string {
  return cardArt(card)?.iconPath ?? FALLBACK_ICON;
}

function toTiming(text: string): CardTiming {
  if (text === 'Play at end of day') return 'end of day';
  if (text === 'Play when attacked') return 'reactive';
  return ''; // attack cards: timing not supplied yet
}

/** The 13 cards as the server's cardDefs would send them (wording is final: "ok"). */
export function cardDefsFromJson(): CardDef[] {
  return CARDS.map((c) => ({
    card: c.name,
    kind: c.kind === 'attack' ? 'attack' : 'power',
    targetType: (['none', 'pick', 'other', 'all'].includes(c.targetType) ? c.targetType : 'none') as TargetType,
    timing: toTiming(c.playTimingText),
    effectText: c.effectText,
    notes: '',
    wording: 'ok',
  }));
}

/** Short target words for card lists: "Pick a tribe", "Another tribe", "All other tribes". */
export const TARGET_WORDS: Record<TargetType, string> = {
  none: '',
  pick: 'Pick a tribe',
  other: 'Another tribe',
  all: 'All other tribes',
};
