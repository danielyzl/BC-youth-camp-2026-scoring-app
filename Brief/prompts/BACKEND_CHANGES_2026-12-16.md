# Backend change request: 2026-12-16 (v1.1)

Paste this into the backend session. It builds on API contract v1 (the Apps Script web app, Google Sheet "Groupings & Points 2026"). The front end design has changed in four ways, and this version includes the decisions made on 2026-12-16 (5-day token, flexible turns, no pass). Please update the Sheet tabs, the contract and `Code.gs`, then reply with the final contract for these changes (names, fields, error codes), flagging anything you cannot do or want changed.

Design reference: the published canvas "Seed Game Scorekeeper (game masters)" and `brief/BUILD.md` (section 8, "v1.1 changes"). Keep the existing transport rules: POST, `text/plain`, JSON string body `{action, token, requestId, ...}`, JSON replies `{ok, data}` / `{ok:false, error}`, every write takes a `requestId` (replays return the original reply with `replayed:true`).

## 1. Everything needs a sign in (the Board is no longer public)

- Retire the public GET `getStandings`. `getStandings` becomes a normal POST that needs the token. Any call without a valid token returns `SESSION_EXPIRED`.
- **Decided: the token lasts 5 days (120 hours) for every user.** One sign in covers the whole camp, including the projector. Put the lifetime in the Settings tab (`tokenHours`, 120) and return it from `getConfig`. Keep the 10-wrong-PIN lockout for every account.
- Because a lost phone's token now stays valid for 5 days, please make sure an organizer can revoke access: an inactive user (or a cleared token hash) must make every later call return `FORBIDDEN` straight away, even with an unexpired token. Tell me how an organizer does it in the Sheet.
- `expiresAt` in the sign-in reply stays, so the app never hard-codes the lifetime.

## 2. Adjust points (new)

A game master can add or subtract seeds for one tribe outside any game, with a required reason.

- New action `adjustPoints`: `tribeId`, `delta` (non-zero integer, positive adds, negative subtracts, no maximum for now), `comment` (required, 3 to 200 characters). Reply: `adjustmentId`, `tribeId`, `delta`, and the tribe's new totals.
- New tab `Adjustments`: `adjustmentId`, `day`, `tribeId`, `delta`, `comment`, `enteredBy`, `enteredAt`, `status` (Active or Voided), `voidedBy`, `voidedAt`.
- Totals: add `adjustments` per tribe (sum of Active adjustments) to `getStandings` and `getTally`. Change `subtotal = games + daily + cards + adjustments`. The fruit bonus applies to that subtotal. Please confirm that is how your Standings formulas work, and update them.
- `undoLast` gets `kind: "adjustment"` with optional `adjustmentId` (default: the latest Active adjustment). It marks it Voided and logs a reversal. Nothing is deleted. `NOTHING_TO_UNDO` if none.
- Activity feed: entries of type `adjustment` with a label like "Adjustment: Firm Foundation +15", the comment, who and when. `latestEvent.type` can be `adjustment`.
- Validation errors use `VALIDATION` with a message that names the field.

## 3. Cards: physical cards, flexible play (replaces hands and pending rounds)

New gameplay: the cards are physical. Tribes draw and hold them by hand and can earn extra ones from games, so a tribe may hold more than 3. **The app and backend do not track what tribes hold.** At the end of each day tribes play cards in up to **3 rounds. The turn order is NOT fixed and there is NO pass.** The game master chooses the current round by hand and taps which tribe is playing. A tribe that does not play simply has no play that round. A tribe can also **respond to an attack out of turn** (for example with Shield of Faith); that is entered as a normal play that points at the attack it answers. Each play is sent straight away and takes effect immediately.

Retire (stop requiring or using): `getHands`, `drawHand`, `overwriteCard`, `getRound`, `chooseCard`, `submitRound`, the Hands tab, `inDeck`, and the reasons `ALREADY_DRAWN`, `CARD_ALREADY_PLAYED`, `ACTION_LIMIT`. Do not add `cardTurnOrder`, `NOT_YOUR_TURN` or any pass. Keep the old data if any (do not delete). Keep `CardDefs` (card, kind, targetType, timing, effectText, notes, wording).

**The card list changed on 2026-12-17.** Replace the CardDefs rows with these 13 final cards (wording is final, so set `wording: "ok"` for all). Remove Sunlight, Deep Roots, Small Harvest, Shared Blessings, Rocky Ground, Busy Minds and the old Living Water row; Fruitful Exchange stays and is now a real card. The ids the app uses are in brackets. Target type: none, pick (choose a team), other (another team), all (all other teams).

| id | Card | Kind | Target | Timing / target line | Effect text |
|---|---|---|---|---|---|
| livingwater | Living Waters | power | none | Play at end of day | Restore 50% of the seeds your team lost to attacks today! |
| photosynthesis | Photosynthesis | power | none | Play at end of day | Convert 20 seeds into 1 fruit. |
| goodsoil | Good Soil (+5%) | power | none | Play at end of day | Gain an additional 5% of the seeds earned that day. |
| bettersoil | Better Soil (+10%) | power | none | Play at end of day | Gain an additional 10% of the seeds earned that day. |
| bestsoil | Best Soil (+15%) | power | none | Play at end of day | Gain an additional 15% of the seeds earned that day. |
| shield | Shield of Faith | power | none | Play when attacked | Block any one attack. |
| rains | Rains of Blessings (+8) | power | pick | Play at end of day | Pick a team: both teams gain 8 seeds. |
| reap | Reap What You Sow | power | other | Play when attacked | Another team receives the same attack you received. |
| bird | Bird Is Hungry | attack | other | Target: another team | Steal 5% of the seeds from another team. |
| thorn | Thorn Trap | attack | other | Target: another team | Steal 1 fruit from another team. |
| fruitful | Fruitful Exchange | attack | other | Target: another team | Exchange 1 fruit with another team. |
| storms | Storms | attack | all | Target: all other teams | All other teams give 15 seeds to the team that played this card. |
| wither | Small Wither | attack | other | Target: another team | Choose a team. Reduce the seeds they earn today by 10%. |

The physical print run is 60 cards (40 power, 20 attack). Counts per card: Living Waters 3, Photosynthesis 4, Good Soil 8, Better Soil 6, Best Soil 4, Shield of Faith 5, Rains of Blessings 6, Reap What You Sow 4, Bird Is Hungry 5, Thorn Trap 3, Fruitful Exchange 4, Storms 4, Small Wither 4. The backend does not track copies.

New and changed:

- `getConfig` adds `cardRoundsPerDay` (3) and `tokenHours` (120).
- **Current round, set by hand:** store `currentRound` per day (Settings tab or a `CardDays` tab). New action `setCardRound` (`day?`, `round` 1 to 3), reply `round`. Any signed-in user can call it. It does not need the lock to be long. `getCardDay` returns it so every device agrees.
- `getCardDay` (`day?`, default current): `day`, `round` (current), `rounds`, `plays[{playId, round, tribeId, card, targetTribeId, respondsToPlayId?, enteredBy, enteredAt, status, effects[{tribeId, seeds, suggestedSeeds, flag?}]}]`. No `next`, no `turnOrder`.
- `playCard`: `tribeId`, `card` (a CardDefs name), `targetTribeId?`, `respondsToPlayId?`, and `effects[{tribeId, seeds, suggestedSeeds, flag?}]`. Reply: the play row.
  - The play is stamped with the day's `currentRound`.
  - `respondsToPlayId` must point at a non-voided play of the same day (else `VALIDATION`).
  - Validate: the card exists; target rules by `targetType` (`none` and `all`: no target, `pick` and `other`: one target that is not the player; a response needs no target); every effect tribe exists; seeds are integers (0 allowed).
  - It applies at once: write the play row and its effect rows under the lock, and add each effect's seeds to that tribe's `cards` total.
  - There are no blocks as such. A response is an ordinary play whose effects the game master sets (normally the reverse of the attack's effect on the responder, giving the seeds back to the attacker). Keep `suggestedSeeds` next to the final `seeds`.
  - Rocky Ground is no longer a card, so nothing creates a `halve_next_award` flag now. Keep the flag code and `activeFlags` / `consumeFlags` dormant and do not delete them; the organizer has not decided yet whether to remove them. Tell me what you recommend.
  - Fruit cards: Photosynthesis (20 seeds become 1 fruit), Thorn Trap (steal 1 fruit) and Fruitful Exchange (exchange 1 fruit) change fruit counts. Today the only way to change fruits is awarding them on the Fruits screen. The app records these plays and moves seeds only. Tell me what you recommend for fruit changes (for example a `fruitDelta` per effect row), but do not build it until I confirm.
- `undoLast` with `kind: "play"`: voids the latest non-voided play and its effects, logs a reversal. Refused with `FLAG_ALREADY_USED` only if a flag-creating play already had its flag used (none exist now). If the voided play was an attack that has responses, please tell me what you recommend (void the responses too, or refuse).
- Keep `NOTHING_TO_UNDO`, `FLAG_ALREADY_USED`. `ROUND_CLOSED` is no longer used for plays.
- Activity feed: one `card` entry per play ("Living Water played Bird Is Hungry on Firm Foundation" or "Mighty Wind responded with Shield of Faith"), with the effects.
- Questions for you (reply with a recommendation, do not guess):
  - Reap What You Sow: it is a response that also needs a target. The app sends it as a response play (`respondsToPlayId` = the attack answered, `targetTribeId` = the tribe that gets the same attack), with effects: the responder gets its seeds back and the target loses the same amount. Is that workable in your model?
  - Shield of Faith: a response play with `respondsToPlayId`; the effects reverse the attack's effect on the responder.

- **Percentage base (decided):** the app computes suggested seeds for Soil cards and Bird Is Hungry from the tribe's current subtotal excluding the fruit bonus (`games + daily + cards + adjustments`). The fruit bonus is only an overall multiplier on the final total. No backend change, but never feed the fruit-boosted total into the app's card suggestions: `getStandings` / `getCardDay` must return the pre-bonus subtotal per tribe.

## 4. Live feed for the Board (new)

The Board gets an opt-in Live mode for the card turns. While it is on, the Board checks for new events every 6 seconds, and when a card play arrives it shows an overlay (card sweeps in, tribe name, target, seed changes). It is switched on only for about 30 to 45 minutes at the end of each day, and switches itself off after 45 minutes.

- New action `getLive`: `sinceEventId?`. Reply: `eventId` (latest) and `events[{eventId, type, at, by, label, play?}]` (the newest 10 after `sinceEventId`, oldest first).
- For card events `play` has `playId, tribeId, card, targetTribeId, blockedBy, effects[{tribeId, seeds}]`, so the overlay needs no second call.
- Without `sinceEventId`, return only the latest `eventId` and an empty `events`, so a fresh page never replays old plays.
- It must be very cheap: no lock, no sheet read when nothing changed. Suggestion: keep the latest `eventId` in CacheService or Script Properties, update it on every write, and answer from that when `sinceEventId` equals it.
- Please check your account's Apps Script quotas (consumer or Workspace: executions, total runtime, concurrent executions) against about 10 calls per minute per device for up to 45 minutes a day, plus the normal traffic, and tell me if this fits and what the margin is. Do not assume: look it up. Also say what happens when a quota is hit (error code or HTML page) so the app can show "Reconnecting" instead of failing.
- Add `latestEvent.eventId` to `getStandings` and include `adjustment` and `card` in `latestEvent.type`.

## Reply format

1. The updated contract for sections 1 to 4 (including the 5-day token) (action names, request and response fields, error codes).
2. Sheet changes (new tabs, new columns, formulas).
3. Answers to the questions above.
4. Anything that changes how the screens should work.
5. A short test checklist I can run with two phones (sign in, adjust and undo, play cards in any order across rounds (change the round by hand, play two tribes in the same round), a response to an attack (Shield of Faith) and a Reap What You Sow, undo a play, Live feed latency).
