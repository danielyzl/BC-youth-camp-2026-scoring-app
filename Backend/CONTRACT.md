# Backend contract v1.4 (as implemented in Code.gs, 2026-12-20)

This file is the single source of truth for the API. `Code.gs` implements it and passes 68 tests against a mock of the Sheet and Apps Script. It has NOT been run on the real Apps Script yet. See `DECISIONS.md` for the reasons behind the design.

## Transport
POST, `Content-Type: text/plain`, body is a JSON string `{action, token, requestId, ...}`. Replies are HTTP 200 with `{ok:true, data}` or `{ok:false, error:{code, message, ...}}`. A non-JSON reply (HTML page) means SERVER / "Reconnecting". Every write needs a `requestId` (4-80 chars). A replay returns the original reply with `replayed:true` at the top level and inside `data`, and creates no row or event. `GET` is retired.

Error codes in use: `VALIDATION`, `CONFLICT` (with `error.reason`), `SESSION_EXPIRED`, `FORBIDDEN`, `UNKNOWN_USER`, `WRONG_PIN` (with `triesLeft`), `LOCKED`, `BUSY`, `NOT_READY`, `SERVER`. Conflict reasons: `ALREADY_SCORED`, `LATER_AWARD_EXISTS`, `NO_FRUIT`, `NOT_ENOUGH_SEEDS`, `NOTHING_TO_UNDO`, `HAS_RESPONSES`.

**Changed 2026-12-26 (front end must follow):** fruits are Peach 5%, Strawberry 3%, Orange 1%. Fields `grapes, apples, watermelons` are now `peaches, strawberries, oranges` everywhere (`getStandings`, `getTally`, `getCardDay`, `awardFruits` reply). `awardFruits.awards[].fruit` and card effect `fruit` take `peach | strawberry | orange`. `D1_MASS` is now `mode:"group"` (8 group ids). `getConfig.presets` for it has places 1-8. New game `D3_RACE_TOTAL` (rowType `item`, no parent, tribe-scored, presets 160/130/100/70) for the Amazing Race total placing; score it instead of the 9 stations. Card names/text: "Rains of Blessings (+50)", Photosynthesis converts 50 seeds, Storms takes 30.

## 1. Sign-in for everything
- `signIn {username, pin, device?}` is the only call without a token. `pin` is a string of 4-12 characters. `username` ignores case and ALL spaces ("Grace Tan", "gracetan " and "GRACETAN" are the same account; the app may send the lower-case, space-free form). The reply's `user.username` is the Sheet's spelling. Reply `{token, expiresAt, user:{username, displayName}}`; `expiresAt` = now + `tokenHours` (120).
- Errors: `UNKNOWN_USER`, `WRONG_PIN` (with `triesLeft`), `LOCKED`, `FORBIDDEN` (account switched off, or no PIN set yet). `error.reason` says which: `SWITCHED_OFF`, `NO_PIN` or `ACCESS_REMOVED` (the last also on later calls after a revoke). Branch on `reason`, not on the message text, `BUSY`.
- Every other action, including `getStandings` (POST), `getConfig`, `getLive`, needs a valid token. No, unknown, expired or row-deleted token -> `SESSION_EXPIRED`. `signOut` ends the session.
- Sessions `revoked` = TRUE, or Users `active` = FALSE -> `FORBIDDEN` on every later call even with an unexpired token.
- Lockout: 10 wrong PINs lock the account until an organizer clears `locked` and sets `failed_attempts` to 0 in Users (or applies a new PIN).
- Revoke: one person (Users `active` = FALSE), one device (Sessions `revoked` = TRUE), everybody (Camp menu, Sign everyone out). Effective on the next write; for `getLive` up to 60 s (the session check is cached 60 s; a manual edit of Users/Sessions clears it).
- `getConfig` reply: `{eventName, currentDay, days, tokenHours, cardRoundsPerDay, tribes, groups, games, presets, fruits, cards, user, serverTime}`.

## 2. Adjust points
- `adjustPoints {tribeId, delta, comment, requestId}`; `delta` non-zero integer, no maximum; `comment` 3-200 chars (text starting with `= + - @` is stored as plain text).
- Reply `{adjustmentId, tribeId, delta, totals:{games, daily, cards, adjustments, subtotal, fruitBonus, finale, total}}`. `adjustmentId` looks like `ADJ57`.
- `subtotal = games + daily + cards + adjustments`; `fruitBonus = ROUND(subtotal * (multiplier - 1))`; `total = subtotal + fruitBonus + finale`. Fruit bonuses: Peach 5%, Strawberry 3%, Orange 1% (additive).
- `getStandings` and `getTally` include `adjustments` per tribe.
- `undoLast {kind:"adjustment", adjustmentId?}`: voids the latest live (or named) adjustment; none -> `CONFLICT` `NOTHING_TO_UNDO`.
- Feed type `adjustment`, label `Adjustment: Firm Foundation +15`.

## 3. Physical cards
Retired actions answer `VALIDATION: unknown action`: `getHands`, `drawHand`, `overwriteCard`, `getRound`, `chooseCard`, `submitRound`. No turn order, no pass, no flags (`consumeFlags` and `flag` are refused with `VALIDATION`). Card stock is not tracked: a card can be played again and again.

### CardDefs (13 cards, all `wording: ok`)
`getConfig.cards[] = {cardId, card, kind, targetType, timing, effectText, note, wording, amount, fruit}`. `amount` (number or null) and `fruit` (`peach | strawberry | orange` or null) come from the optional CardDefs columns `amount` and `fruit` at the end of the tab (added 2026-12-27); a blank or wrong cell is null and the app uses its default. `amount` is a percentage for Bird Is Hungry, the Soil cards, Living Waters and Small Wither, and seeds for Storms, Rains of Blessings and Photosynthesis; `fruit` is the fruit Photosynthesis gives. `targetType`: `none | pick | other | all`. `timing`: `end_of_day | reactive | attack`. `playCard.card` takes the card name or the `cardId`.

### Actions
- `setCardRound {day?, round}`: 1-3, any signed-in user. Reply `{day, round}`.
- `getCardDay {day?}` -> `{day, round, rounds, tribes:[{tribeId, subtotal, todaySeeds, peaches, strawberries, oranges}], plays:[{playId, round, tribeId, card, cardId, targetTribeId, respondsToPlayId, enteredBy, enteredAt, status, effects:[{tribeId, seeds, suggestedSeeds, fruit, fruitDelta}]}]}`. `subtotal` is pre-bonus. `todaySeeds` is the day's game plus daily seeds (voided rows excluded; no cards, adjustments or fruit bonus); it is also in `getStandings`.
- `playCard {tribeId, card, targetTribeId?, respondsToPlayId?, effects:[{tribeId, seeds, suggestedSeeds?, fruit?, fruitDelta?}], day?, requestId}`:
  - Applies immediately, reply is the play row, stamped with the day's current round.
  - Target rules follow the card's `targetType`, including for responses (Reap What You Sow needs a target, Shield of Faith none). `respondsToPlayId` must be a non-voided play of the same day. Empty `effects` is allowed.
  - `fruit` and `fruitDelta` come as a pair. Fruit deltas count in the fruit totals and the multiplier.
  - `CONFLICT` `NO_FRUIT`: a row would take a tribe below 0 of a fruit. `CONFLICT` `NOT_ENOUGH_SEEDS`: a row with a positive `fruitDelta` and negative `seeds` (Photosynthesis) exceeds the player's pre-bonus subtotal. The check is on the row, not the card name.
- `undoLast {kind:"play", playId?, voidResponses?}`: default voids the latest non-voided play with its seed and fruit effects. `NO_FRUIT` if a later play spent the fruit. An explicit `playId` with live responses gives `CONFLICT` `HAS_RESPONSES` with `responseIds`, unless `voidResponses:true`.

## 4. Live feed
- `getLive {sinceEventId?}` -> `{eventId, events:[{eventId, type, at, by, label, play?}], truncated}`. Without `sinceEventId`: only the latest `eventId`. With it: newest 10 after it, oldest first; `truncated:true` if more were missed, or if `sinceEventId` is higher than the server's latest id (the Sheet was reset): in both cases refetch `getStandings` and `getCardDay` and continue from the returned `eventId`.
- `type`: `award | fruit | adjustment | card | round | undo | day`. Card `play`: `{playId, round, tribeId, card, cardId, targetTribeId, respondsToPlayId, enteredBy, enteredAt, status, effects}` (the same object `playCard` returns).
- No lock and no sheet read when nothing changed (latest event id in cache). `getStandings` includes `latestEvent:{eventId, type, label, at, by}`.
- Changes an organizer makes by hand in the Sheet do not create events. Phones see them on the next `getStandings`, not through `getLive`.

## 5. Other actions (the backend guessed some shapes: CHECK against the front end)
- `setDay {day}` (1-4), any signed-in user. Reply `{day}`. Feed type `day`.
- `awardSeeds {gameId, results:[{entityId, seeds}], overwrite?, requestId}`: `entityId` is a tribe id for tribe-scored games and a group id for group-scored games. Seeds are whole numbers, negatives allowed. `ALREADY_SCORED` (with `entityId`, `current`) if an entity already has points, unless `overwrite:true` (the old row is voided and a new one written). A container row (Amazing Race) is refused. Reply `{awardId, gameId, mode, results, gamePoints:{T1..T4}, scored}` where `scored` is `none|partial|full`. `awardId` looks like `AW57`.
- `awardFruits {gameId?, awards:[{tribeId, fruit, count}], note?}`: `count` non-zero whole number (negative = correction, `NO_FRUIT` if below 0). Reply `{awardId, gameId, awards, tribes:{T1:{peaches, strawberries, oranges, multiplier, fruitBonus, total}}}`. `awardId` looks like `FR58`.
- `undoLast {kind, ...}` with `kind` = `award` (`awardId?`), `fruit` (`awardId?`), `adjustment`, `play`. Reply includes `{kind, <id field>, voided:true}`. Undo voids the rows of that action. An overwrite's undo brings the replaced rows back. `LATER_AWARD_EXISTS` means a later overwrite replaced this award; undo that one first.
- `getTally {day?}` -> `{day, games:[{gameId, day, category, parentId, rowType, mode, name, scored, points:{T1..T4}, inputs}], tribes, leaderboard, latestEvent}`. `rowType` is `item` (a game or one station, scorable) or `container` (a parent such as the Amazing Race, never scored itself; its `points` is the sum of its stations). A container's `scored` comes from its stations: `full` when all are scored, `partial` when some are, else `none`. The same rule applies to `getConfig.games`. (With a `day` filter the stations may be absent, so a container keeps its own value then.)
- `getFeed {limit?, beforeEventId?, types?}` -> `{eventId, events:[{eventId, type, at, by, label, day, voided, detail}]}`, newest first. `types` (array of event types) is applied before `limit`, so a busy day cannot push a screen's entries out of the page. `day` is the camp day of the event (a number; the game's day for award and fruit events, the current day for the rest, the play's day for cards). `voided` is true when the award, fruit award, adjustment or card play no longer counts (undone, overwritten, or voided by hand in the Sheet); it is false for other types, including `undo`. An undo's label names what was undone, for a fruit undo the tribes and fruits (not an internal id).
- No roles: every signed-in user can call every action.

## Sheet layout (v1.4)
- Tabs (14): Guide, Ledger, CardPlays, CardDays, Points, Standings, Settings, Presets, CardDefs, Users, Sessions, Events, AuditLog, Grouping. Colours: orange live, green computed, blue setup, grey logs.
- **Ledger** = every change to seeds or fruit, one row each: `entry_id, timestamp, day, category (game|daily|finale|card|adjustment|fruit), game_id, batch_id, tribe_id, group_id, seeds, fruit, fruit_count, status (Active|Voided; blank = Active), entered_by, note, suggested_seeds, supersedes`.
- Points (per-game view) and Standings are formulas over the Ledger.
- CardDefs: `card, kind, target_type, timing, effect_text, notes, card_id, wording`, plus optional `amount, fruit` at the end (2026-12-27).
- CardPlays: `play_id, round, timestamp, day, tribe_id, card, target_tribe_id, status, entered_by, responds_to_play_id`. A play's seed and fruit effects are Ledger rows with category `card` and `batch_id` = the play id.
- Users: `username, display_name, new_pin, salt, pin_hash, active, failed_attempts, locked`. Sessions: `token_hash, username, created_at, expires_at, revoked, device`.
- Settings: `current_day`, `event_name`, `token_hours` 120, `max_pin_tries` 10, `card_rounds_per_day` 3, plus the tribe, group and fruit bonus blocks (5% / 3% / 1%).
