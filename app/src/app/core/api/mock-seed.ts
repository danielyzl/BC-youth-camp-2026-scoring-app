// Seeded demo data for MockApiAdapter. It matches the prototype demo:
// tribe totals 529 / 449 / 384 / 381, a Rocky Ground flag on Mighty Wind,
// Amazing Race partly scored (3 of 9 stations), Day 2 with one card round open.
// These are demo numbers only. The server is the authority for everything here.

import cardsJson from '../data/cards.json';
import {
  ActivityEntry,
  CardDef,
  CardTiming,
  CardWording,
  Fruit,
  FruitRates,
  GameRow,
  GroupConfig,
  HandRow,
  Play,
  Preset,
  RoundEffect,
  SeedResult,
  TribeConfig,
} from '../types';

export interface MockUser {
  username: string;
  displayName: string;
  wrongPins: number;
  active: boolean;
}

export interface MockAward {
  awardId: string;
  gameId: string;
  results: SeedResult[];
  consumeFlags: string[];
  by: string;
  at: string;
  voided: boolean;
}

export interface MockFruitRow {
  awardId: string;
  gameId: string;
  tribeId: string;
  fruit: Fruit;
  count: number; // negative for a reversal
  note: string;
  by: string;
  at: string;
  reversalOf?: string;
}

export interface MockRound {
  round: number;
  day: number;
  status: 'Open' | 'Submitted' | 'Voided';
  submittedBy?: string;
  submittedAt?: string;
}

export interface MockFlag {
  flagId: string;
  tribeId: string;
  type: string;
  sourcePlayId: string;
  status: 'Active' | 'Used' | 'Voided';
  usedByAwardId?: string;
}

export interface MockState {
  day: number;
  tribes: TribeConfig[];
  groups: GroupConfig[];
  games: Omit<GameRow, 'scored'>[];
  presets: Preset[];
  fruitRates: FruitRates;
  rockyGroundFactor: number;
  cardDefs: CardDef[];
  users: MockUser[];
  awards: MockAward[];
  fruits: MockFruitRow[];
  hands: HandRow[];
  rounds: MockRound[];
  plays: (Play & { day: number; round: number })[];
  effects: (RoundEffect & { round: number; day: number; voided: boolean })[];
  flags: MockFlag[];
  activity: ActivityEntry[];
  replies: Record<string, string>;
  nextId: number;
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
  return { gameId, day, category: 'game', parentId: null, rowType: 'game', mode: 'tribe', name, sort, ...extra };
}

const GAMES: Omit<GameRow, 'scored'>[] = [
  game('D1_MASS', 1, 'Mass Game', 10),
  game('D1_MININIGHT', 1, 'Mini Night Game', 20),
  game('D1_DAILY', 1, 'Daily points, Day 1', 90, { category: 'daily' }),
  game('D2_DIRTY', 2, 'Dirty Games', 10),
  game('D2_NIGHT', 2, 'Night Games', 20),
  game('D2_DAILY', 2, 'Daily points, Day 2', 90, { category: 'daily' }),
  game('D3_RACE', 3, 'Amazing Race', 10, { rowType: 'container' }),
  ...Array.from({ length: 9 }, (_, i) =>
    game(`D3_RACE_${i + 1}`, 3, `Amazing Race, station ${i + 1}`, 11 + i, { parentId: 'D3_RACE' }),
  ),
  game('D3_MINI', 3, 'Mini Game', 30),
  game('D3_DAILY', 3, 'Daily points, Day 3', 90, { category: 'daily' }),
  game('D4_FINALE', 4, 'Finale', 90, { category: 'finale' }),
];

const PRESET_TABLE: Record<string, { tribe: number[]; group: number[] }> = {
  D1_MASS: { tribe: [100, 80, 60, 40], group: [100, 90, 80, 70, 60, 50, 40, 30] },
  D1_MININIGHT: { tribe: [60, 45, 30, 15], group: [60, 55, 50, 45, 40, 35, 30, 25] },
  D2_DIRTY: { tribe: [100, 80, 60, 40], group: [100, 90, 80, 70, 60, 50, 40, 30] },
  D2_NIGHT: { tribe: [120, 100, 80, 60], group: [100, 90, 80, 70, 60, 50, 40, 30] },
  D3_MINI: { tribe: [80, 60, 40, 20], group: [80, 70, 60, 50, 40, 30, 20, 10] },
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [
      `D3_RACE_${i + 1}`,
      { tribe: [50, 40, 30, 20], group: [50, 45, 40, 35, 30, 25, 20, 15] },
    ]),
  ),
};

const PRESETS: Preset[] = Object.entries(PRESET_TABLE).flatMap(([gameId, p]) => [
  ...p.tribe.map((seeds, i) => ({ gameId, mode: 'tribe' as const, place: i + 1, seeds })),
  ...p.group.map((seeds, i) => ({ gameId, mode: 'group' as const, place: i + 1, seeds })),
]);

interface CardJson {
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

/** The 16 cards from cards.json as the server's CardDefs would send them. */
export function cardDefsFromJson(): CardDef[] {
  return (cardsJson as CardJson[]).map((c) => {
    const wording = toWording(c.wordingStatus);
    return {
      card: c.name,
      kind: c.kind === 'attack' ? 'attack' : 'power',
      targetType: (['none', 'pick', 'other', 'all'].includes(c.targetType) ? c.targetType : 'none') as CardDef['targetType'],
      timing: toTiming(c.playTimingText),
      effectText: c.effectText,
      notes: '',
      wording,
      inDeck: wording === 'ok',
    };
  });
}

// TODO(before go-live): remove the mock login info from the front end.
// These usernames and the mock sign-in rules in mock-api.adapter.ts exist only for building screens.
// Real sign-in happens on the backend only (Users tab in the sheet: username, display name, PIN,
// wrong-PIN count); the app just sends username + PIN to `signIn` and keeps the token it gets back.
// When the backend is live: set useMock to false and keep the mock out of the production bundle
// (see the TODO in app.config.ts), or delete these users.
const USERS: MockUser[] = [
  { username: 'grace', displayName: 'Grace', wrongPins: 0, active: true },
  { username: 'sam', displayName: 'Sam', wrongPins: 0, active: true },
  // Mock-only users to try the sign-in states. They do not exist on the real server.
  { username: 'demo-locked', displayName: 'Locked demo', wrongPins: 10, active: true },
  { username: 'demo-inactive', displayName: 'Inactive demo', wrongPins: 0, active: false },
];

const tr = (a: number, b: number, c: number, d: number): SeedResult[] => [
  { entityId: 'T1', seeds: a },
  { entityId: 'T2', seeds: b },
  { entityId: 'T3', seeds: c },
  { entityId: 'T4', seeds: d },
];

function award(n: number, gameId: string, results: SeedResult[], by: string, at: string): MockAward {
  return { awardId: `AW${n}`, gameId, results, consumeFlags: [], by, at, voided: false };
}

export function createSeedState(): MockState {
  const awards: MockAward[] = [
    award(1, 'D1_MASS', tr(100, 40, 80, 60), 'grace', '2026-12-27T03:10:00Z'),
    award(2, 'D1_MININIGHT', tr(45, 30, 60, 15), 'sam', '2026-12-27T13:40:00Z'),
    award(3, 'D1_DAILY', tr(25, 15, 15, 10), 'grace', '2026-12-27T14:30:00Z'),
    award(4, 'D3_RACE_1', tr(30, 50, 20, 40), 'sam', '2026-12-28T02:00:00Z'),
    award(5, 'D3_RACE_2', tr(20, 40, 30, 50), 'sam', '2026-12-28T02:20:00Z'),
    award(6, 'D3_RACE_3', tr(20, 50, 40, 30), 'sam', '2026-12-28T02:40:00Z'),
    award(7, 'D2_DIRTY', tr(100, 60, 40, 80), 'grace', '2026-12-28T06:00:00Z'),
    award(8, 'D2_DAILY', tr(22, 15, 15, 15), 'grace', '2026-12-28T07:00:00Z'),
    award(9, 'D2_NIGHT', tr(120, 60, 100, 80), 'sam', '2026-12-28T13:30:00Z'),
  ];

  const fruit = (n: number, gameId: string, tribeId: string, f: Fruit, count: number, at: string): MockFruitRow => ({
    awardId: `FR${n}`, gameId, tribeId, fruit: f, count, note: '', by: 'grace', at,
  });
  const fruits: MockFruitRow[] = [
    fruit(1, 'D1_MASS', 'T3', 'grape', 1, '2026-12-27T03:20:00Z'),
    fruit(2, 'D1_MASS', 'T2', 'apple', 1, '2026-12-27T03:21:00Z'),
    fruit(3, 'D2_DIRTY', 'T3', 'grape', 1, '2026-12-28T06:10:00Z'),
    fruit(4, 'D2_DIRTY', 'T1', 'apple', 1, '2026-12-28T06:11:00Z'),
    fruit(5, 'D2_DIRTY', 'T4', 'watermelon', 1, '2026-12-28T06:12:00Z'),
    fruit(6, 'D2_NIGHT', 'T1', 'grape', 1, '2026-12-28T13:40:00Z'),
  ];

  const hand = (day: number, tribeId: string, cards: string[], at: string): HandRow[] =>
    cards.map((card, i) => ({ day, tribeId, slot: i + 1, card, changedBy: '', changedAt: at }));
  const hands: HandRow[] = [
    ...hand(1, 'T1', ['Living Water', 'Good Soil', 'Bird Is Hungry'], '2026-12-27T01:00:00Z'),
    ...hand(1, 'T2', ['Small Harvest', 'Rocky Ground', 'Shield of Faith'], '2026-12-27T01:00:00Z'),
    ...hand(1, 'T3', ['Shared Blessings', 'Storms', 'Better Soil'], '2026-12-27T01:00:00Z'),
    ...hand(1, 'T4', ['Best Soil', 'Bird Is Hungry', 'Living Water'], '2026-12-27T01:00:00Z'),
    ...hand(2, 'T1', ['Small Harvest', 'Shield of Faith', 'Storms'], '2026-12-28T01:00:00Z'),
    ...hand(2, 'T2', ['Good Soil', 'Rocky Ground', 'Living Water'], '2026-12-28T01:00:00Z'),
    ...hand(2, 'T3', ['Bird Is Hungry', 'Best Soil', 'Shared Blessings'], '2026-12-28T01:00:00Z'),
    // T4 has not drawn for Day 2.
  ];

  const play = (
    playId: string, day: number, round: number, tribeId: string, slot: number | null, card: string,
    targetTribeId: string | null, status: Play['status'], at: string,
  ): MockState['plays'][number] => ({
    playId, day, round, tribeId, slot, card, targetTribeId, status, enteredBy: 'grace', enteredAt: at,
  });
  const plays: MockState['plays'] = [
    // Day 1, round 1
    play('PL1', 1, 1, 'T1', null, '(pass)', null, 'Applied', '2026-12-27T14:00:00Z'),
    play('PL2', 1, 1, 'T2', 1, 'Small Harvest', null, 'Applied', '2026-12-27T14:01:00Z'),
    play('PL3', 1, 1, 'T3', 1, 'Shared Blessings', 'T1', 'Applied', '2026-12-27T14:02:00Z'),
    play('PL4', 1, 1, 'T4', null, '(pass)', null, 'Applied', '2026-12-27T14:03:00Z'),
    // Day 1, round 2
    play('PL5', 1, 2, 'T1', null, '(pass)', null, 'Applied', '2026-12-27T14:10:00Z'),
    play('PL6', 1, 2, 'T2', 2, 'Rocky Ground', 'T4', 'Applied', '2026-12-27T14:11:00Z'),
    play('PL7', 1, 2, 'T3', null, '(pass)', null, 'Applied', '2026-12-27T14:12:00Z'),
    play('PL8', 1, 2, 'T4', null, '(pass)', null, 'Applied', '2026-12-27T14:13:00Z'),
    // Day 2, round 1 (open)
    play('PL9', 2, 1, 'T1', 3, 'Storms', null, 'Pending', '2026-12-28T14:00:00Z'),
    play('PL10', 2, 1, 'T2', null, '(pass)', null, 'Pending', '2026-12-28T14:01:00Z'),
  ];

  const effect = (playId: string, tribeId: string, seeds: number, round: number, extra: Partial<RoundEffect> = {}) => ({
    playId, tribeId, seeds, suggestedSeeds: seeds, round, day: 1, voided: false, ...extra,
  });
  const effects: MockState['effects'] = [
    effect('PL2', 'T2', 10, 1),
    effect('PL3', 'T3', 8, 1),
    effect('PL3', 'T1', 8, 1),
    effect('PL6', 'T4', 0, 2, { flag: 'halve_next_award' }),
  ];

  const activity: ActivityEntry[] = [
    { type: 'award', at: '2026-12-27T03:10:00Z', by: 'grace', label: 'Seeds awarded for Mass Game', refId: 'AW1' },
    { type: 'fruit', at: '2026-12-27T03:20:00Z', by: 'grace', label: 'Grape awarded to Firm Foundation for Mass Game', refId: 'FR1' },
    { type: 'fruit', at: '2026-12-27T03:21:00Z', by: 'grace', label: 'Apple awarded to Spiritual Fervour for Mass Game', refId: 'FR2' },
    { type: 'award', at: '2026-12-27T13:40:00Z', by: 'sam', label: 'Seeds awarded for Mini Night Game', refId: 'AW2' },
    { type: 'round', at: '2026-12-27T14:05:00Z', by: 'grace', label: 'Card round 1 submitted, Day 1', refId: 'D1R1' },
    { type: 'round', at: '2026-12-27T14:15:00Z', by: 'grace', label: 'Card round 2 submitted, Day 1', refId: 'D1R2' },
    { type: 'award', at: '2026-12-27T14:30:00Z', by: 'grace', label: 'Seeds awarded for Daily points, Day 1', refId: 'AW3' },
    { type: 'award', at: '2026-12-28T02:00:00Z', by: 'sam', label: 'Seeds awarded for Amazing Race, station 1', refId: 'AW4' },
    { type: 'award', at: '2026-12-28T02:20:00Z', by: 'sam', label: 'Seeds awarded for Amazing Race, station 2', refId: 'AW5' },
    { type: 'award', at: '2026-12-28T02:40:00Z', by: 'sam', label: 'Seeds awarded for Amazing Race, station 3', refId: 'AW6' },
    { type: 'award', at: '2026-12-28T06:00:00Z', by: 'grace', label: 'Seeds awarded for Dirty Games', refId: 'AW7' },
    { type: 'fruit', at: '2026-12-28T06:10:00Z', by: 'grace', label: 'Grape awarded to Firm Foundation for Dirty Games', refId: 'FR3' },
    { type: 'fruit', at: '2026-12-28T06:11:00Z', by: 'grace', label: 'Apple awarded to Living Water for Dirty Games', refId: 'FR4' },
    { type: 'fruit', at: '2026-12-28T06:12:00Z', by: 'grace', label: 'Watermelon awarded to Mighty Wind for Dirty Games', refId: 'FR5' },
    { type: 'award', at: '2026-12-28T07:00:00Z', by: 'grace', label: 'Seeds awarded for Daily points, Day 2', refId: 'AW8' },
    { type: 'award', at: '2026-12-28T13:30:00Z', by: 'sam', label: 'Seeds awarded for Night Games', refId: 'AW9' },
    { type: 'fruit', at: '2026-12-28T13:40:00Z', by: 'grace', label: 'Grape awarded to Living Water for Night Games', refId: 'FR6' },
  ];

  return {
    day: 2,
    tribes: TRIBES,
    groups: GROUPS,
    games: GAMES,
    presets: PRESETS,
    fruitRates: { grape: 0.05, apple: 0.03, watermelon: 0.01 },
    rockyGroundFactor: 0.5,
    cardDefs: cardDefsFromJson(),
    users: USERS.map((u) => ({ ...u })),
    awards,
    fruits,
    hands,
    rounds: [
      { round: 1, day: 1, status: 'Submitted', submittedBy: 'grace', submittedAt: '2026-12-27T14:05:00Z' },
      { round: 2, day: 1, status: 'Submitted', submittedBy: 'grace', submittedAt: '2026-12-27T14:15:00Z' },
      { round: 1, day: 2, status: 'Open' },
    ],
    plays,
    effects,
    flags: [{ flagId: 'FL1', tribeId: 'T4', type: 'halve_next_award', sourcePlayId: 'PL6', status: 'Active' }],
    activity,
    replies: {},
    nextId: 100,
  };
}
