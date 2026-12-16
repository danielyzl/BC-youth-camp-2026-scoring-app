// Types for the backend contract v1 plus the v1.1 changes (brief section 8).
// Names match the Apps Script replies exactly. The v1.1 parts are PROPOSED until the backend
// session confirms them: every action name lives in ACTIONS below and every field in these types,
// so a rename is a change here and in the mock adapter only.

export type TribeId = string; // 'T1'..'T4' (from the server, never hard-coded names)
export type GroupId = string; // 'T1A'..'T4B'
export type EntityId = TribeId | GroupId;

export type ScoringMode = 'tribe' | 'group';
export type ScoredStatus = 'none' | 'partial' | 'full';
export type GameCategory = 'game' | 'daily' | 'finale';
export type Fruit = 'grape' | 'apple' | 'watermelon';
export type CardKind = 'power' | 'attack';
export type TargetType = 'none' | 'pick' | 'other' | 'all';
/** Still in the contract; since 2026-12-17 every card is "ok" (final wording) and the app shows no tag. */
export type CardWording = 'ok' | 'to_confirm' | 'rewrite';
export type CardTiming = 'start of day' | 'before a segment' | 'reactive' | 'end of day' | '';
export type UndoKind = 'award' | 'fruit' | 'adjustment' | 'play';
/** 'card' is a card play (v1.1). Old round entries ('round') are retired with the hands. */
export type ActivityType = 'award' | 'fruit' | 'adjustment' | 'card' | 'reversal';

/** Every backend action the app calls. The one place to rename one. */
export const ACTIONS = {
  signIn: 'signIn',
  signOut: 'signOut',
  getConfig: 'getConfig',
  getStandings: 'getStandings',
  getTally: 'getTally',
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

/** Writes: these take a requestId and a retry with the same id is replayed, never applied twice. */
export const WRITE_ACTIONS: ReadonlySet<string> = new Set<Action>([
  'setDay', 'awardSeeds', 'awardFruits', 'undoLast', 'adjustPoints', 'setCardRound', 'playCard',
]);

/** Every error code the server can send, plus NETWORK for a failed request on the client. */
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
  | 'NETWORK';

/** v1.2: NO_FRUIT and NOT_ENOUGH_SEEDS on playCard (fruit cards). */
export type ConflictReason = 'ALREADY_SCORED' | 'NOTHING_TO_UNDO' | 'NO_FRUIT' | 'NOT_ENOUGH_SEEDS';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  reason?: ConflictReason;
  triesLeft?: number;
  [extra: string]: unknown;
}

export type ApiReply<T> = { ok: true; data: T; replayed?: boolean } | { ok: false; error: ApiErrorBody };

// ---- Sign in ----

export interface SignInData {
  token: string;
  expiresAt: string;
  username: string;
  displayName: string;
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
  parentId: string | null;
  rowType: 'game' | 'container';
  mode: ScoringMode;
  name: string;
  sort: number;
  scored: ScoredStatus;
}

export interface Preset {
  gameId: string;
  mode: ScoringMode;
  place: number;
  seeds: number;
}

export type FruitRates = Record<Fruit, number>;

export interface CardDef {
  card: string;
  kind: CardKind;
  targetType: TargetType;
  timing: CardTiming;
  effectText: string;
  notes: string;
  wording: CardWording;
}

export interface Config {
  day: number;
  tribes: TribeConfig[];
  groups: GroupConfig[];
  games: GameRow[];
  presets: Preset[];
  fruitRates: FruitRates;
  cardDefs: CardDef[];
  /** v1.1: card rounds per day (3). */
  cardRoundsPerDay: number;
  /** v1.1: how long a sign-in lasts, in hours (120). The real expiry is SignInData.expiresAt. */
  tokenHours: number;
}

// ---- Standings and tally ----

export interface TribeStanding {
  tribeId: TribeId;
  name: string;
  games: number;
  daily: number;
  cards: number;
  /** v1.1: sum of active adjustments. subtotal = games + daily + cards + adjustments. */
  adjustments: number;
  subtotal: number;
  /** v1.2: game seeds and daily points entered today (the base for Soil and Small Wither). */
  todaySeeds?: number;
  /** Fruit counts: fruit awards plus fruit changes from card plays (v1.2). */
  grapes: number;
  apples: number;
  watermelons: number;
  multiplier: number;
  fruitBonus: number;
  finale: number;
  total: number;
  rank: number;
  position: number;
  gap: number;
}

export interface LatestEvent {
  /** v1.1: the event counter, the same ids getLive uses. */
  eventId?: number;
  type: ActivityType;
  at: string;
  by: string;
  label: string;
}

export interface Standings {
  updatedAt: string;
  day: number;
  tribes: TribeStanding[];
  latestEvent: LatestEvent | null;
}

export interface TallyGame {
  gameId: string;
  name: string;
  day: number;
  category: GameCategory;
  mode: ScoringMode;
  scored: ScoredStatus;
  tribePts: Record<TribeId, number>;
  groupPts: Record<GroupId, number> | null;
  awardedBy: string;
  awardedAt: string;
}

export interface ActivityEntry {
  type: ActivityType;
  at: string;
  by: string;
  label: string;
  refId: string;
  /** Camp day of the entry (assumed for v1.1; used for "Day 2, 18:20"). */
  day?: number;
  /** Adjustment entries (v1.1): the tribe, the signed amount and the reason. */
  tribeId?: TribeId;
  delta?: number;
  comment?: string;
  /** True once the entry was undone (assumed for v1.1; "Recent adjustments" leaves these out). */
  voided?: boolean;
}

export interface Tally {
  updatedAt: string;
  day: number;
  tribes: TribeStanding[];
  games: TallyGame[];
  activity: ActivityEntry[];
}

// ---- Writes ----

export interface SeedResult {
  entityId: EntityId;
  seeds: number;
}

export interface AwardSeedsData {
  awardId: string;
  gameId: string;
  mode: ScoringMode;
  tribeTotals: Record<TribeId, number>;
  game: GameRow;
}

export interface AwardFruitsData {
  awardId: string;
}

export interface UndoData {
  undone: { kind: UndoKind; id: string };
}

// ---- Adjustments (v1.1) ----

export interface AdjustPointsRequest {
  tribeId: TribeId;
  /** Non-zero whole number: positive adds seeds, negative takes them away. */
  delta: number;
  /** Required, 3 to 200 characters. */
  comment: string;
}

export interface AdjustPointsData {
  adjustmentId: string;
  tribeId: TribeId;
  delta: number;
  tribeTotals: Record<TribeId, number>;
}

// ---- Cards (v1.1: physical cards, plays only) ----

export interface CardEffect {
  tribeId: TribeId;
  seeds: number;
  suggestedSeeds: number;
  /** v1.2 fruit cards: a fruit that moves, and by how much (+1 / -1). */
  fruit?: Fruit;
  fruitDelta?: number;
}

export interface CardPlay {
  playId: string;
  round: number;
  tribeId: TribeId;
  card: string;
  targetTribeId: TribeId | null;
  /** Set on a response: the attack it answers. */
  respondsToPlayId?: string | null;
  enteredBy: string;
  enteredAt: string;
  status: 'Applied' | 'Voided';
  effects: CardEffect[];
}

export interface CardDay {
  day: number;
  /** The current round, set by hand (setCardRound). */
  round: number;
  /** Rounds per day (3). */
  rounds: number;
  plays: CardPlay[];
  /** v1.2: per tribe, game seeds and daily points entered today. The app reads it from getStandings. */
  todaySeeds?: Record<TribeId, number>;
}

export interface PlayCardRequest {
  tribeId: TribeId;
  card: string;
  targetTribeId?: TribeId;
  respondsToPlayId?: string;
  effects: CardEffect[];
}

// ---- Live feed for the Board (v1.1) ----

export interface LivePlay {
  playId: string;
  tribeId: TribeId;
  card: string;
  targetTribeId: TribeId | null;
  blockedBy?: string | null;
  effects: { tribeId: TribeId; seeds: number; fruit?: Fruit; fruitDelta?: number }[];
  /** Not in the proposed contract yet; asked of the backend for "Round 2 of 3" and "responds". */
  round?: number;
  respondsToPlayId?: string | null;
}

export interface LiveEvent {
  eventId: number;
  type: ActivityType;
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
}
