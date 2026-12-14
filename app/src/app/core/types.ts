// Types for the backend contract v1 (brief section 8).
// Names match the Apps Script replies exactly.

export type TribeId = string; // 'T1'..'T4' (from the server, never hard-coded names)
export type GroupId = string; // 'T1A'..'T4B'
export type EntityId = TribeId | GroupId;

export type ScoringMode = 'tribe' | 'group';
export type ScoredStatus = 'none' | 'partial' | 'full';
export type GameCategory = 'game' | 'daily' | 'finale';
export type Fruit = 'grape' | 'apple' | 'watermelon';
export type CardKind = 'power' | 'attack';
export type TargetType = 'none' | 'pick' | 'other' | 'all';
export type CardWording = 'ok' | 'to_confirm' | 'rewrite';
export type CardTiming = 'start of day' | 'before a segment' | 'reactive' | 'end of day' | '';
export type UndoKind = 'award' | 'fruit' | 'round';
export type ActivityType = 'award' | 'fruit' | 'round' | 'reversal';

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

export type ConflictReason =
  | 'ALREADY_SCORED'
  | 'ALREADY_DRAWN'
  | 'ACTION_LIMIT'
  | 'CARD_ALREADY_PLAYED'
  | 'ROUND_CLOSED'
  | 'NOTHING_TO_UNDO'
  | 'FLAG_ALREADY_USED';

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
  inDeck: boolean;
}

export interface ActiveFlag {
  flagId: string;
  tribeId: TribeId;
  type: string;
  sourcePlayId: string;
}

export interface Config {
  day: number;
  tribes: TribeConfig[];
  groups: GroupConfig[];
  games: GameRow[];
  presets: Preset[];
  fruitRates: FruitRates;
  rockyGroundFactor: number;
  cardDefs: CardDef[];
  activeFlags: ActiveFlag[];
}

// ---- Standings and tally ----

export interface TribeStanding {
  tribeId: TribeId;
  name: string;
  games: number;
  daily: number;
  cards: number;
  subtotal: number;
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

// ---- Cards ----

export interface HandRow {
  day: number;
  tribeId: TribeId;
  slot: number;
  card: string;
  changedBy: string;
  changedAt: string;
}

export interface Round {
  round: number;
  day: number;
  status: 'Open' | 'Submitted';
  submittedBy?: string;
  submittedAt?: string;
}

export interface Play {
  playId: string;
  tribeId: TribeId;
  slot: number | null;
  card: string; // '(pass)' for a pass
  targetTribeId: TribeId | null;
  status: 'Pending' | 'Applied' | 'Voided';
  enteredBy: string;
  enteredAt: string;
}

export interface RoundData {
  round: Round;
  plays: Play[];
  ready: Record<TribeId, boolean>;
  allReady: boolean;
}

export interface RoundEffect {
  playId: string;
  tribeId: TribeId;
  seeds: number;
  suggestedSeeds: number;
  flag?: 'halve_next_award';
  blockedBy?: string;
}

export type ChooseCardRequest =
  | { tribeId: TribeId; slot: number; card: string; targetTribeId?: TribeId }
  | { tribeId: TribeId; pass: true }
  | { tribeId: TribeId; clear: true };

export interface SubmitRoundData {
  round: Round;
  tribes: TribeStanding[];
}
