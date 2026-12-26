// Types for backend contract v1.4 (Backend/CONTRACT.md, the source of truth; checked against Backend/Code.gs).
// Includes the 2026-12-26 changes: fruits are peach | strawberry | orange (fields peaches, strawberries, oranges).
// Names and shapes match the Apps Script replies exactly. Every action name lives in ACTIONS below and every
// field in these types, so a contract change is a change here and in the mock adapter only.
// Ids (awardId "AW57", fruit awardId "FR58", adjustmentId "ADJ59", playId "P12") are opaque strings.

export type TribeId = string; // 'T1'..'T4' (from the server, never hard-coded names)
export type GroupId = string; // 'T1A'..'T4B'
export type EntityId = TribeId | GroupId;

export type ScoringMode = 'tribe' | 'group';
export type ScoredStatus = 'none' | 'partial' | 'full';
export type GameCategory = 'game' | 'daily' | 'finale';
export type Fruit = 'peach' | 'strawberry' | 'orange';
export type CardKind = 'power' | 'attack';
export type TargetType = 'none' | 'pick' | 'other' | 'all';
/** Still in the contract; every card is "ok" (final wording) and the app shows no tag. */
export type CardWording = 'ok' | 'to_confirm' | 'rewrite';
export type CardTiming = 'end_of_day' | 'reactive' | 'attack';
export type UndoKind = 'award' | 'fruit' | 'adjustment' | 'play';
/** Live feed and activity feed event types (contract section 4). */
export type EventType = 'award' | 'fruit' | 'adjustment' | 'card' | 'round' | 'undo' | 'day';

/** Every backend action the app calls. The one place to rename one. */
export const ACTIONS = {
  signIn: 'signIn',
  signOut: 'signOut',
  getConfig: 'getConfig',
  getStandings: 'getStandings',
  getTally: 'getTally',
  getFeed: 'getFeed',
  setDay: 'setDay',
  awardSeeds: 'awardSeeds',
  awardFruits: 'awardFruits',
  undoLast: 'undoLast',
  adjustPoints: 'adjustPoints',
  getCardDay: 'getCardDay',
  setCardRound: 'setCardRound',
  playCard: 'playCard',
  getLive: 'getLive',
} as const;
export type Action = (typeof ACTIONS)[keyof typeof ACTIONS];

/** Writes: these need a requestId (4-80 chars); a retry with the same id is replayed, never applied twice. */
export const WRITE_ACTIONS: ReadonlySet<string> = new Set<Action>([
  'setDay', 'awardSeeds', 'awardFruits', 'undoLast', 'adjustPoints', 'setCardRound', 'playCard',
]);

/**
 * Every error code the server sends, plus two made on the client:
 * NETWORK (the request did not reach the server) and RECONNECTING (a reply that is not JSON, e.g. an
 * Apps Script error page; the contract calls this SERVER / "Reconnecting").
 */
export type ErrorCode =
  | 'WRONG_PIN'
  | 'LOCKED'
  | 'UNKNOWN_USER'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'NOT_READY'
  | 'BUSY'
  | 'SERVER'
  | 'NETWORK'
  | 'RECONNECTING';

export type ConflictReason =
  | 'ALREADY_SCORED'
  | 'LATER_AWARD_EXISTS'
  | 'NO_FRUIT'
  | 'NOT_ENOUGH_SEEDS'
  | 'NOTHING_TO_UNDO'
  | 'HAS_RESPONSES';

/**
 * FORBIDDEN carries one of these: SWITCHED_OFF (Users active is FALSE) or NO_PIN on signIn, ACCESS_REMOVED
 * on later calls after a revoke (and on signIn too).
 */
export type ForbiddenReason = 'SWITCHED_OFF' | 'NO_PIN' | 'ACCESS_REMOVED';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  reason?: ConflictReason | ForbiddenReason;
  /** WRONG_PIN. */
  triesLeft?: number;
  /** ALREADY_SCORED: the game, the entity that has points, and its current seeds. */
  gameId?: string;
  entityId?: EntityId;
  current?: number | null;
  /** LATER_AWARD_EXISTS: the award to undo first. */
  awardId?: string;
  /** NO_FRUIT, NOT_ENOUGH_SEEDS. */
  tribeId?: TribeId;
  fruit?: Fruit;
  needed?: number;
  subtotal?: number;
  /** HAS_RESPONSES. */
  responseIds?: string[];
  [extra: string]: unknown;
}

export type ApiReply<T> = { ok: true; data: T; replayed?: boolean } | { ok: false; error: ApiErrorBody };

// ---- Sign in ----

export interface SignedInUser {
  username: string;
  displayName: string;
}

export interface SignInData {
  token: string;
  expiresAt: string;
  user: SignedInUser;
}

// ---- Config ----

export interface TribeConfig {
  tribeId: TribeId;
  name: string;
}

export interface GroupConfig {
  groupId: GroupId;
  tribeId: TribeId;
  name: string;
}

export interface GameRow {
  gameId: string;
  day: number;
  category: GameCategory;
  /** The container's gameId for an Amazing Race station; '' for every other row. */
  parentId: string;
  /** item: a game or one station (scorable); container: a parent such as the Amazing Race (never scored itself). */
  rowType: 'item' | 'container';
  mode: ScoringMode;
  name: string;
  sort: number;
  scored: ScoredStatus;
}

export interface Preset {
  gameId: string;
  mode: ScoringMode;
  place: number;
  /** Blank in the Sheet for now: null. */
  seeds: number | null;
}

/** getConfig.fruits: one entry per fruit; bonusPerFruit is a fraction (0.05 = 5%). */
export interface FruitBonus {
  fruit: Fruit;
  bonusPerFruit: number;
}

/** Fruit bonus per fruit as a record (made by ConfigStore from getConfig.fruits). */
export type FruitRates = Record<Fruit, number>;

export interface CardDef {
  cardId: string;
  card: string;
  kind: CardKind;
  targetType: TargetType;
  timing: CardTiming;
  effectText: string;
  note: string;
  wording: CardWording;
  /** CardDefs `amount`: the card's number (a percentage for Bird, Soil, Living Waters and Small Wither; seeds for
   * Storms, Rains and Photosynthesis). Null when blank or not a number; the app then uses its default. */
  amount?: number | null;
  /** CardDefs `fruit`: the fruit Photosynthesis gives. Null when blank or not a fruit. */
  fruit?: Fruit | null;
}

export interface Config {
  eventName: string;
  currentDay: number;
  days: number[];
  /** How long a sign-in lasts, in hours (120). The real expiry is SignInData.expiresAt. */
  tokenHours: number;
  cardRoundsPerDay: number;
  tribes: TribeConfig[];
  groups: GroupConfig[];
  games: GameRow[];
  presets: Preset[];
  fruits: FruitBonus[];
  cards: CardDef[];
  user: SignedInUser;
  serverTime: string;
}

// ---- Standings and tally ----

export interface TribeStanding {
  tribeId: TribeId;
  name: string;
  games: number;
  daily: number;
  cards: number;
  adjustments: number;
  /** games + daily + cards + adjustments (before the fruit bonus). */
  subtotal: number;
  /** Today's game and daily seeds (the base for the Soil cards and Small Wither). */
  todaySeeds: number;
  /** Fruit awards plus fruit changes from card plays. */
  peaches: number;
  strawberries: number;
  oranges: number;
  multiplier: number;
  fruitBonus: number;
  finale: number;
  total: number;
  /** Equal totals share a rank. */
  rank: number;
  gapToLeader: number;
}

export interface LeaderboardRow {
  position: number;
  tribeId: TribeId;
  name: string;
  total: number;
  gapToLeader: number;
}

/** The latest live-feed event. With no events yet: eventId 0 and the other fields null. */
export interface LatestEvent {
  eventId: number;
  type: EventType | null;
  label: string | null;
  at: string | null;
  by: string | null;
}

export interface Standings {
  day: number;
  /** In tribe-number order. */
  tribes: TribeStanding[];
  /** In rank order (ties broken by the server). */
  leaderboard: LeaderboardRow[];
  latestEvent: LatestEvent;
  serverTime: string;
}

export interface TallyGame {
  gameId: string;
  day: number;
  category: GameCategory;
  parentId: string;
  rowType: 'item' | 'container';
  mode: ScoringMode;
  name: string;
  /** A container's comes from its stations (full, partial or none). */
  scored: ScoredStatus;
  /** Seeds per tribe (a group-scored game adds its two groups; a container adds its stations). */
  points: Record<TribeId, number>;
  /** Raw entries per tribe and per group; null where nothing is entered (always null for a container). */
  inputs: Record<EntityId, number | null>;
}

export interface Tally {
  day: number;
  games: TallyGame[];
  tribes: TribeStanding[];
  leaderboard: LeaderboardRow[];
  latestEvent: LatestEvent;
}

// ---- Activity feed (getFeed) ----

export interface FeedEvent {
  eventId: number;
  type: EventType;
  at: string;
  by: string;
  label: string;
  /** Camp day: the game's day for award and fruit, the play's day for cards, else the current day. Null for old events. */
  day: number | null;
  /** The award, fruit award, adjustment or play no longer counts (undone, overwritten, or voided by hand). False for other types. */
  voided: boolean;
  /** What the event did; the shape depends on the type. Null if none. */
  detail: unknown;
}

export interface FeedData {
  /** The latest event id. */
  eventId: number;
  /** Newest first. */
  events: FeedEvent[];
}

/** One activity row as the screens use it, made from a FeedEvent by core/feed.ts. */
export interface ActivityEntry {
  eventId: number;
  type: EventType;
  at: string;
  by: string;
  label: string;
  /** The award, fruit award, adjustment or play id ('' for other events). */
  refId: string;
  /** Camp day of the entry, when the server sends one. */
  day?: number;
  /** Awards and fruit awards: the game they were for. */
  gameId?: string;
  /** Adjustments: the tribe, the signed amount and the reason. Fruit: the first tribe. */
  tribeId?: TribeId;
  delta?: number;
  comment?: string;
  /** True once the entry was undone. */
  voided?: boolean;
}

// ---- Writes ----

export interface SeedResult {
  entityId: EntityId;
  /** Whole number; negatives are allowed. */
  seeds: number;
}

export interface AwardSeedsRequest {
  gameId: string;
  results: SeedResult[];
  /** Replace entities that already have points (the old rows are voided, undo brings them back). */
  overwrite?: boolean;
}

export interface AwardSeedsData {
  awardId: string;
  gameId: string;
  mode: ScoringMode;
  results: SeedResult[];
  gamePoints: Record<TribeId, number>;
  scored: ScoredStatus;
}

export interface FruitAward {
  tribeId: TribeId;
  fruit: Fruit;
  /** Non-zero whole number; negative is a correction. */
  count: number;
}

export interface AwardFruitsRequest {
  gameId?: string;
  awards: FruitAward[];
  /** 1-200 characters. */
  note?: string;
}

export interface FruitTotals {
  peaches: number;
  strawberries: number;
  oranges: number;
  multiplier: number;
  fruitBonus: number;
  total: number;
}

export interface AwardFruitsData {
  awardId: string;
  gameId: string;
  awards: FruitAward[];
  tribes: Record<TribeId, FruitTotals>;
}

export interface UndoRequest {
  kind: UndoKind;
  awardId?: string;
  adjustmentId?: string;
  playId?: string;
  voidResponses?: boolean;
}

export interface UndoData {
  kind: UndoKind;
  voided: true;
  awardId?: string;
  gameId?: string;
  adjustmentId?: string;
  tribeId?: TribeId;
  totals?: TribeTotals;
  playId?: string;
  voidedPlayIds?: string[];
}

// ---- Adjustments ----

export interface AdjustPointsRequest {
  tribeId: TribeId;
  /** Non-zero whole number: positive adds seeds, negative takes them away. */
  delta: number;
  /** Required, 3 to 200 characters. */
  comment: string;
}

export interface TribeTotals {
  games: number;
  daily: number;
  cards: number;
  adjustments: number;
  subtotal: number;
  fruitBonus: number;
  finale: number;
  total: number;
}

export interface AdjustPointsData {
  adjustmentId: string;
  tribeId: TribeId;
  delta: number;
  totals: TribeTotals;
}

// ---- Cards (physical cards, plays only) ----

export interface CardEffect {
  tribeId: TribeId;
  seeds: number;
  suggestedSeeds: number;
  /** Fruit cards: a fruit that moves, and by how much (+1 / -1). Always sent as a pair. */
  fruit?: Fruit;
  fruitDelta?: number;
}

export interface CardPlay {
  playId: string;
  round: number;
  tribeId: TribeId;
  card: string;
  cardId: string;
  targetTribeId: TribeId | null;
  /** Set on a response: the attack it answers. */
  respondsToPlayId: string | null;
  enteredBy: string;
  enteredAt: string;
  status: 'Applied' | 'Voided';
  effects: CardEffect[];
}

export interface CardDayTribe {
  tribeId: TribeId;
  /** Before the fruit bonus. */
  subtotal: number;
  todaySeeds: number;
  peaches: number;
  strawberries: number;
  oranges: number;
}

export interface CardDay {
  day: number;
  /** The current round, set by hand (setCardRound). */
  round: number;
  /** Rounds per day (3). */
  rounds: number;
  tribes: CardDayTribe[];
  plays: CardPlay[];
}

export interface PlayCardRequest {
  tribeId: TribeId;
  /** The card name or its cardId. */
  card: string;
  targetTribeId?: TribeId;
  respondsToPlayId?: string;
  effects: CardEffect[];
  day?: number;
}

// ---- Live feed for the Board ----

/** A card event's play: the same object playCard returns. */
export type LivePlay = CardPlay;

export interface LiveEvent {
  eventId: number;
  type: EventType;
  at: string;
  by: string;
  label: string;
  play?: LivePlay;
}

export interface LiveData {
  /** The latest event id. */
  eventId: number;
  /** Up to 10 events after sinceEventId, oldest first. Empty when sinceEventId was not sent. */
  events: LiveEvent[];
  /** More than 10 were missed: refetch getStandings and getCardDay. */
  truncated: boolean;
}
