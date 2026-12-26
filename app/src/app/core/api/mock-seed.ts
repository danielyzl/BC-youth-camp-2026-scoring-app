// Seeded demo data for MockApiAdapter (contract v1.4). The mock keeps the same records as the Sheet:
// a Ledger (every seed or fruit change is one row), CardPlays, CardDays and Events.
// The demo history is a list of ordinary writes (SEED_SCRIPT), replayed through the mock's own actions,
// so it is always in a state the real backend could be in. Tribe totals 585 / 422 / 523 / 409, Day 2,
// Mass Game scored by group, the Amazing Race scored as a total placing (D3_RACE_TOTAL; its stations are
// not scored), Day 2 cards at round 1 with no plays yet, no adjustments.
// Backend changes of 2026-12-26: fruits peach / strawberry / orange, D1_MASS group-scored, new card values.
// These are demo numbers only. The server is the authority for everything here.

import { cardDefsFromJson } from '../cards';
import {
  CardDef,
  EventType,
  FruitBonus,
  GameCategory,
  GameRow,
  GroupConfig,
  Preset,
  SeedResult,
  TribeConfig,
} from '../types';

export interface MockUser {
  username: string;
  displayName: string;
  failedAttempts: number;
  locked: boolean;
  active: boolean;
  /** False: no PIN applied yet (signIn answers FORBIDDEN). */
  hasPin: boolean;
}

/** One Ledger row (Backend/CONTRACT.md, Sheet layout). */
export interface MockLedgerRow {
  entryId: string;
  at: string;
  day: number;
  category: GameCategory | 'card' | 'adjustment' | 'fruit';
  gameId: string;
  /** AW.. award, FR.. fruit award, ADJ.. adjustment, or the play id for card effects. */
  batchId: string;
  tribeId: string;
  groupId: string;
  seeds: number;
  fruit: string;
  fruitCount: number;
  status: 'Active' | 'Voided';
  by: string;
  note: string;
  suggestedSeeds: number | null;
  /** Entry ids this row replaced (an overwrite). */
  supersedes: string[];
}

/** One CardPlays row. Its effects are Ledger rows with batchId = playId. */
export interface MockPlayRow {
  playId: string;
  round: number;
  at: string;
  day: number;
  tribeId: string;
  card: string;
  targetTribeId: string | null;
  status: 'Applied' | 'Voided';
  by: string;
  respondsToPlayId: string | null;
}

/** One Events row. detail is what Code.gs keeps in play_json. */
export interface MockEvent {
  eventId: number;
  at: string;
  by: string;
  type: EventType;
  label: string;
  refId: string;
  /** Camp day: the game's day for award and fruit, the play's day for cards, else the current day. */
  day: number;
  detail: unknown;
}

export interface MockState {
  eventName: string;
  day: number;
  tribes: TribeConfig[];
  groups: GroupConfig[];
  games: Omit<GameRow, 'scored'>[];
  presets: Preset[];
  fruits: FruitBonus[];
  cardRoundsPerDay: number;
  tokenHours: number;
  maxPinTries: number;
  cards: CardDef[];
  users: MockUser[];
  ledger: MockLedgerRow[];
  plays: MockPlayRow[];
  /** Current card round per day, set by hand (setCardRound). */
  cardRound: Record<number, number>;
  events: MockEvent[];
  /** requestId -> the original data, for replays. */
  replies: Record<string, string>;
  /** Row counter for entry ids and play ids. */
  nextRow: number;
}

const TRIBES: TribeConfig[] = [
  { tribeId: 'T1', name: 'Living Water' },
  { tribeId: 'T2', name: 'Spiritual Fervour' },
  { tribeId: 'T3', name: 'Firm Foundation' },
  { tribeId: 'T4', name: 'Mighty Wind' },
];

const GROUPS: GroupConfig[] = TRIBES.flatMap((t) =>
  ['A', 'B'].map((g) => ({ groupId: t.tribeId + g, tribeId: t.tribeId, name: 'Group ' + g })),
);

function game(
  gameId: string,
  day: number,
  name: string,
  sort: number,
  extra: Partial<Omit<GameRow, 'scored'>> = {},
): Omit<GameRow, 'scored'> {
  return { gameId, day, category: 'game', parentId: '', rowType: 'item', mode: 'tribe', name, sort, ...extra };
}

const GAMES: Omit<GameRow, 'scored'>[] = [
  game('D1_MASS', 1, 'Mass Game', 10, { mode: 'group' }),
  game('D1_MININIGHT', 1, 'Mini Night Game', 20),
  game('D1_DAILY', 1, 'Daily points, Day 1', 90, { category: 'daily' }),
  game('D2_DIRTY', 2, 'Dirty Games', 10),
  game('D2_NIGHT', 2, 'Night Games', 20),
  game('D2_DAILY', 2, 'Daily points, Day 2', 90, { category: 'daily' }),
  // The race is scored as one total placing (D3_RACE_TOTAL). The container and its stations stay in the Sheet,
  // unscored, so the container's status stays "none".
  game('D3_RACE_TOTAL', 3, 'Amazing Race: Total Placing', 9),
  game('D3_RACE', 3, 'Amazing Race', 10, { rowType: 'container' }),
  ...Array.from({ length: 9 }, (_, i) =>
    game(`D3_RACE_${i + 1}`, 3, `Amazing Race, station ${i + 1}`, 11 + i, { parentId: 'D3_RACE' }),
  ),
  game('D3_MINI', 3, 'Mini Game', 30),
  game('D3_DAILY', 3, 'Daily points, Day 3', 90, { category: 'daily' }),
  game('D4_FINALE', 4, 'Finale', 90, { category: 'finale' }),
];

const PRESET_TABLE: Record<string, { tribe?: number[]; group?: number[] }> = {
  D1_MASS: { group: [60, 55, 50, 45, 40, 35, 30, 25] },
  D1_MININIGHT: { tribe: [60, 45, 30, 15], group: [60, 55, 50, 45, 40, 35, 30, 25] },
  D2_DIRTY: { tribe: [100, 80, 60, 40], group: [100, 90, 80, 70, 60, 50, 40, 30] },
  D2_NIGHT: { tribe: [120, 100, 80, 60], group: [100, 90, 80, 70, 60, 50, 40, 30] },
  D3_RACE_TOTAL: { tribe: [160, 130, 100, 70] },
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [
      `D3_RACE_${i + 1}`,
      { tribe: [50, 40, 30, 20], group: [50, 45, 40, 35, 30, 25, 20, 15] },
    ]),
  ),
};

/** Demo presets. D3_MINI is left blank (seeds null), as every row is in the real Sheet for now. */
const PRESETS: Preset[] = [
  ...Object.entries(PRESET_TABLE).flatMap(([gameId, p]) => [
    ...(p.tribe ?? []).map((seeds, i) => ({ gameId, mode: 'tribe' as const, place: i + 1, seeds })),
    ...(p.group ?? []).map((seeds, i) => ({ gameId, mode: 'group' as const, place: i + 1, seeds })),
  ]),
  ...[1, 2, 3, 4].map((place) => ({ gameId: 'D3_MINI', mode: 'tribe' as const, place, seeds: null })),
];

// TODO(before go-live): remove the mock login info from the front end.
// These usernames and the mock sign-in rules in mock-api.adapter.ts exist only for building screens.
// Real sign-in happens on the backend only (Users tab in the Sheet); the app just sends username + PIN
// to `signIn` and keeps the token it gets back.
const USERS: MockUser[] = [
  { username: 'grace', displayName: 'Grace', failedAttempts: 0, locked: false, active: true, hasPin: true },
  { username: 'sam', displayName: 'Sam', failedAttempts: 0, locked: false, active: true, hasPin: true },
  // Mock-only users to try the sign-in states. They do not exist on the real server.
  { username: 'demo-locked', displayName: 'Locked demo', failedAttempts: 10, locked: true, active: true, hasPin: true },
  { username: 'demo-inactive', displayName: 'Inactive demo', failedAttempts: 0, locked: false, active: false, hasPin: true },
  { username: 'demo-nopin', displayName: 'No PIN demo', failedAttempts: 0, locked: false, active: true, hasPin: false },
];

const tr = (a: number, b: number, c: number, d: number): SeedResult[] => [
  { entityId: 'T1', seeds: a },
  { entityId: 'T2', seeds: b },
  { entityId: 'T3', seeds: c },
  { entityId: 'T4', seeds: d },
];

/** Group results in group order: T1A, T1B, T2A, T2B, T3A, T3B, T4A, T4B. */
const gr = (...seeds: number[]): SeedResult[] =>
  GROUPS.map((g, i) => ({ entityId: g.groupId, seeds: seeds[i] }));

/** One demo write: sent through the mock's own actions at a fixed time, by a fixed user. */
export interface SeedStep {
  at: string;
  by: string;
  action: string;
  body: Record<string, unknown>;
}

export const SEED_SCRIPT: SeedStep[] = [
  { at: '2026-12-27T03:10:00Z', by: 'grace', action: 'awardSeeds', body: { gameId: 'D1_MASS', results: gr(60, 50, 35, 25, 55, 40, 45, 30) } },
  {
    at: '2026-12-27T03:20:00Z', by: 'grace', action: 'awardFruits',
    body: { gameId: 'D1_MASS', awards: [{ tribeId: 'T3', fruit: 'peach', count: 1 }, { tribeId: 'T2', fruit: 'strawberry', count: 1 }] },
  },
  { at: '2026-12-27T13:40:00Z', by: 'sam', action: 'awardSeeds', body: { gameId: 'D1_MININIGHT', results: tr(45, 30, 60, 15) } },
  {
    at: '2026-12-27T14:01:00Z', by: 'grace', action: 'playCard',
    body: { tribeId: 'T2', card: 'Good Soil', effects: [{ tribeId: 'T2', seeds: 10, suggestedSeeds: 10 }] },
  },
  {
    at: '2026-12-27T14:02:00Z', by: 'grace', action: 'playCard',
    body: {
      tribeId: 'T3', card: 'Rains of Blessings (+50)', targetTribeId: 'T1',
      effects: [{ tribeId: 'T3', seeds: 50, suggestedSeeds: 50 }, { tribeId: 'T1', seeds: 50, suggestedSeeds: 50 }],
    },
  },
  { at: '2026-12-27T14:10:00Z', by: 'grace', action: 'setCardRound', body: { round: 2 } },
  {
    at: '2026-12-27T14:11:00Z', by: 'grace', action: 'playCard',
    // Mighty Wind has no fruit yet, so nothing moves: recorded only.
    body: { tribeId: 'T2', card: 'Thorn Trap', targetTribeId: 'T4', effects: [] },
  },
  { at: '2026-12-27T14:30:00Z', by: 'grace', action: 'awardSeeds', body: { gameId: 'D1_DAILY', results: tr(25, 15, 15, 10) } },
  { at: '2026-12-28T00:30:00Z', by: 'grace', action: 'setDay', body: { day: 2 } },
  { at: '2026-12-28T02:40:00Z', by: 'sam', action: 'awardSeeds', body: { gameId: 'D3_RACE_TOTAL', results: tr(70, 160, 100, 130) } },
  { at: '2026-12-28T06:00:00Z', by: 'grace', action: 'awardSeeds', body: { gameId: 'D2_DIRTY', results: tr(100, 60, 40, 80) } },
  {
    at: '2026-12-28T06:10:00Z', by: 'grace', action: 'awardFruits',
    body: {
      gameId: 'D2_DIRTY',
      awards: [{ tribeId: 'T3', fruit: 'peach', count: 1 }, { tribeId: 'T1', fruit: 'strawberry', count: 1 }, { tribeId: 'T4', fruit: 'orange', count: 1 }],
    },
  },
  { at: '2026-12-28T07:00:00Z', by: 'grace', action: 'awardSeeds', body: { gameId: 'D2_DAILY', results: tr(22, 15, 15, 15) } },
  { at: '2026-12-28T13:30:00Z', by: 'sam', action: 'awardSeeds', body: { gameId: 'D2_NIGHT', results: tr(120, 60, 100, 80) } },
  {
    at: '2026-12-28T13:40:00Z', by: 'grace', action: 'awardFruits',
    body: { gameId: 'D2_NIGHT', awards: [{ tribeId: 'T1', fruit: 'peach', count: 1 }] },
  },
];

/** The empty Sheet, on Day 1, before SEED_SCRIPT runs. */
export function createEmptyState(): MockState {
  return {
    eventName: 'Seed Collection 2026',
    day: 1,
    tribes: TRIBES,
    groups: GROUPS,
    games: GAMES,
    presets: PRESETS,
    fruits: [
      { fruit: 'peach', bonusPerFruit: 0.05 },
      { fruit: 'strawberry', bonusPerFruit: 0.03 },
      { fruit: 'orange', bonusPerFruit: 0.01 },
    ],
    cardRoundsPerDay: 3,
    tokenHours: 120,
    maxPinTries: 10,
    cards: cardDefsFromJson(),
    users: USERS.map((u) => ({ ...u })),
    ledger: [],
    plays: [],
    cardRound: {},
    events: [],
    replies: {},
    nextRow: 2,
  };
}
