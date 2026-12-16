# App build change request (current version: 2026-12-17)

## Changes in this version (read this first, then edit what you already built)

**2026-12-17** (on top of the 2026-12-16 request below; BUILD.md has the same list at the top of its Change log):
1. **Card list: 13 cards.** Replace `data/cards.json` and anything built from the old 16. Removed: Sunlight, Deep Roots, Small Harvest, Shared Blessings, Rocky Ground, Busy Minds. New: Photosynthesis, Fruitful Exchange. Renamed: Living Waters, Rains of Blessings (`rains`). Wording is final; do not edit it.
2. **Defensive cards are only `shield` and `reap`.** Living Waters is a normal end-of-day card now.
3. **Rocky Ground is removed.** Delete the Scores banner, the halved presets, `rockyHalve`, `rockyGroundFactor`, `activeFlags`, `consumeFlags`, effect `flag` and the `FLAG_ALREADY_USED` handling, and their tests.
4. **Fruit cards (new):** see section 4a below. Reference board: `design/CardsFruit.dc.html`.
5. **Soil base changed:** Good / Better / Best Soil and Small Wither use `todaySeeds` (what the tribe earned today), not the subtotal. Bird Is Hungry still uses the subtotal before fruit bonus.
6. New error reasons to handle on `playCard`: `NO_FRUIT`, `NOT_ENOUGH_SEEDS` (show the message and keep the panel).
Design files that changed since the last request: `Cards.dc.html`, `CardsFruit.dc.html` (new), `Main.dc.html` (Rocky Ground banner removed), `canvas.json`, `PAGE_NOTES.md`. The print sheets `CardSheet*.dc.html` are not part of the app.

**2026-12-16** (the sections below): hidden menu, sign in everywhere, adjust points, flexible card play.

---

# App build change request: 2026-12-16 (v1.1)

Paste this into the Claude Code session that is building the Angular app. First replace `brief/` with the contents of the new build pack (it has an updated `BUILD.md`, updated `design/` files and this file). Then read `brief/BUILD.md` again, in particular the Change log, sections 4, 6.3, 6.5, 6.7 and 8 ("v1.1 changes"), and open the new design files listed below.

Do not rebuild what already works. Make these changes on a new branch, commit after each numbered item, and stop after item 5 to show me. The backend changes in section 8 "v1.1 changes" are PROPOSED and the backend session is confirming them: build against the mock adapter first, keep every action name and field in one place (the API types file and the mock) so that renaming is a small change, and tell me when something in the real reply differs.

Design files that changed or are new (all in `brief/design/`): `Board.dc.html`, `BoardOverlay.dc.html`, `BoardPhone.dc.html`, `BoardPhoneMenu.dc.html`, `BoardPhoneOverlay.dc.html`, `Main.dc.html`, `MainAdjust.dc.html`, `Cards.dc.html`, `CardsSelected.dc.html`, `CardsResponse.dc.html`, `CardsDesktop.dc.html`, `Tally.dc.html`, `PAGE_NOTES.md`. They are prototypes: copy the look, copy and behaviour, not the code.

## 1. Everything signs in (the Board is no longer public)
- Guard every route except Welcome and Sign in, including `/board`. The Board uses the same token as the rest of the app.
- `getStandings` becomes a POST with the token. Remove the public GET path from the API service and the mock.
- If a Board call returns `SESSION_EXPIRED`, go to Sign in with the "Your session ended" notice and return to the Board afterwards. A game master signs in on the projector device.
- **The token lasts 5 days for everyone** (the projector signs in once for the camp). Read the expiry from the sign-in reply (`expiresAt`) and `getConfig.tokenHours`; never hard-code it. Because a lost phone stays signed in for 5 days, add a clear "Sign out" in the app and show "You will be signed out on <day>" in a small line on Sign in's next visit or the profile area if there is one.

## 2. Hidden bottom menu with a pull tab (Board only)
Reference: `Board.dc.html`, `BoardPhoneMenu.dc.html`.
- A pull tab at the bottom centre: visible tab 76 x 26 px, **white with a 1px `#D9DDD0` border (no bottom border) and an ink `#1D2318` chevron, so it looks joined to the white bar** (rounded top), tap area 120 x 44 px, a real `<button>` with `aria-expanded`, `aria-controls` and a label ("Show menu" or "Hide menu").
- Tap to slide up the five-tab bar (Scores, Cards, Games, Tally, Board), 68 px high, Board marked current. Games stays a placeholder route.
- The bar closes by itself after about 6 seconds, but not while it has keyboard focus or the pointer is over it. It also closes on the tab, on Escape, and after choosing a destination.
- While hidden the bar must not be focusable (use `visibility: hidden` after the transition, or `inert`). When opened with the keyboard, move focus to the first link; on close return it to the tab.
- Wide layout (projector): tab at about 75% opacity, bar at most 640 px wide and centred. Narrow layout: full width.
- Reserve 34 px (phone) and 40 px (projector) of bottom padding so the tab never covers content. Respect `env(safe-area-inset-bottom)`. Respect reduced motion (no slide).
- The other screens keep their normal bottom bar (phone) and top navigation (desktop). Make the menu a shared component so the bar markup exists once.

## 3. Scores: Adjust points
Reference: `Main.dc.html` (the "Other" group in the game dropdown), `MainAdjust.dc.html`.
- Add an "Other" group to the game dropdown with **Adjust points**. Choosing it replaces the game form (status pill, toggle, tiles, rows, award buttons) with the adjustment form.
- Fields: tribe tiles (pick one, tap again to clear), segmented "Add seeds / Take away seeds", whole number of seeds (at least 1), reason (required, at least 3 and at most 200 characters, a real `<label>`), a preview line "Living Water seed total: 490 to 510" using the tribe's current subtotal, then **Apply adjustment**. The button is disabled with the reason ("Choose a tribe", "Enter how many seeds", "Add a reason").
- Calls: `adjustPoints { tribeId, delta, comment }` (delta is signed from the toggle), with a `requestId` created when the user first taps the button and reused for retries. Disable the button while sending. On success show "Saved: Living Water +20 seeds.", clear the form, refresh the recent list and the totals.
- "Recent adjustments" below: the latest few `adjustment` entries from the activity feed (tribe colour bar, "Firm Foundation +15", the reason, day, time, who). **Undo last adjustment** calls `undoLast { kind: "adjustment" }`.
- Tribe level only. Keep the draft (tribe, sign, amount, reason) if the session expires, like the other forms.
- Tally: add the "Adjustments" line to a tribe's breakdown (between Card changes and Before fruit bonus), add the **Adjust** filter chip to Activity, and make the "Before fruit bonus" subtotal include adjustments.
- Pure functions with tests: signed delta from toggle and amount, validation, preview.

## 4. Cards: rebuild as flexible play (no fixed order, no pass)
Reference: `Cards.dc.html`, `CardsSelected.dc.html`, `CardsResponse.dc.html`, `CardsDesktop.dc.html`, and BUILD.md sections 4 and 6.5. The gameplay changed: the cards are physical, so **delete the hands**. The turn order is **not fixed**, rounds are **set by hand**, and there is **no pass**.
- Remove: draw, "Draw today's 3 cards", the hand strip, "Change cards", per-tribe ready chips, the round review and "Submit round", and any code or types for `getHands`, `drawHand`, `overwriteCard`, `getRound`, `chooseCard`, `submitRound`. Do not build a turn order, `NOT_YOUR_TURN`, a pass button or blocks menus.
- State: `round` comes from the server (`getCardDay.round`); the game master changes it with the three tappable pills (`setCardRound`). Which tribe is playing is local UI state. "n of 4 tribes have played" counts the non-response plays in the current round. A small pure function `roundSummary(plays, round)` returns, per tribe, what it played in that round, with tests.
- Page content, top to bottom (phone), as in the design: "Round 2 of 3" with three pills and "n of 4 tribes have played"; "Who is playing?" with four tribe tiles (2 x 2, each showing "Played <card>" or "Not yet this round"); "<Tribe> plays" and the selected-card panel (target tiles when the card needs one; for a defensive card instead a list "Which attack is it answering?" of the unanswered attacks that hit the selected tribe, newest first with the latest preselected; seed changes with editable numbers, "Recorded as sent by <username>, with the time", **Send this play**, "Choose a different card"); the card list with All / Power / Attack filter; "Played today" with **Undo last play**. On the wide layout it is two columns: round, tribe tiles and log on the left, the play area on the right.
- After Send, select the first tribe that has not played this round (or stay on the same tribe if all have).
- Card list: all 13 cards from `cardDefs` (final wording from the print PDF, see BUILD.md section 4), kind (power green `#457B53`, attack blue `#44566F`), effect text, kind and target. Icons: the line drawings in `data/cards.json` (placeholders). Every card is selectable. All wording is final, so there are no wording flags. Do not change card wording.
- Suggested changes in one pure function `suggestEffects(card, playerId, targetId, totals, todaySeeds, fruitByTribe, todaysPlays)` with tests (all editable placeholders): Bird Is Hungry 5% of the target's subtotal (player gains the same), Storms 15 from each other tribe to the player, Rains of Blessings +8 to the player and the chosen tribe, Good / Better / Best Soil 5 / 10 / 15% of the player's **`todaySeeds`**, Living Waters +50% of the seeds the player's tribe lost to attacks today (sum of its negative effects from today's attack plays), Small Wither -10% of the target's `todaySeeds`, Photosynthesis, Thorn Trap and Fruitful Exchange as in 4a. **Percentage bases (decided):** Bird Is Hungry uses the tribe's current subtotal excluding the fruit bonus (the "Before fruit bonus" figure); Soil and Wither use `todaySeeds` from `getStandings` / `getCardDay`. Fruits are only an overall multiplier on the final total.
- Responses: the cards `shield` and `reap` are the defensive ones (a constant list). Choosing one shows the "Which attack is it answering?" list. `reap` also shows target tiles (the tribe that gets the same attack). A second pure function `suggestResponse(card, original, responderId, targetId)`: if the original attack took seeds from the responder, for `shield` suggest the same amount back to the responder and the same amount off the attacker; for `reap` suggest the same amount back to the responder and off the chosen target; otherwise 0 and "recorded only". The game master can edit every number. Send with `respondsToPlayId` (and `targetTribeId` for `reap`).
- Calls: `getCardDay` on load and after every change; `setCardRound { round }`; `playCard { tribeId, card, targetTribeId?, respondsToPlayId?, effects[] }` with a `requestId` for each user action; `undoLast { kind: "play" }`. Handle `SESSION_EXPIRED` (keep the entry), `BUSY` and non-JSON replies (retry with the same `requestId`).
- After Send: show "Sent: Living Water played Bird Is Hungry." (or "responded with"), clear the panel. The log reads "<Tribe> played <card>" or "<Tribe> responded with <card>".
- Note for the team: a tribe can hold more than 3 cards. The app never asks what a tribe holds and has no pass.

## 4a. Fruit cards (new 2026-12-17)
Reference: `design/CardsFruit.dc.html` (Fruitful Exchange) and BUILD.md sections 4 and 6.5. Fruit holdings (`grapes`, `apples`, `watermelons`) come from `getStandings` and already include card fruit changes.
- **Photosynthesis:** player's effect row `seeds: -20`, `fruit: "grape"`, `fruitDelta: +1` (the highest fruit, fixed for now; keep the fruit in one constant so it can change). Blocked if the tribe's subtotal before fruit bonus is under 20.
- **Thorn Trap:** after choosing the target, show "Which fruit does <target> lose?" as tiles of the fruits the target holds (name, bonus %, "<Tribe> holds n"). Preselect when there is only one. Effect rows: target `fruit X, fruitDelta -1`; player `fruit X, fruitDelta +1`. No seeds move.
- **Fruitful Exchange:** after choosing the target, show "Which fruit do you take?" (the target's fruits) and "Which fruit do you give?" (the player's fruits). Four fruit rows: give G (player -1, target +1), take T (target -1, player +1). Preselect when only one option exists. No seeds move.
- **Blocked:** if a needed fruit does not exist (the target holds none; for the exchange the player or the target holds none), do not allow Send. Show a red message "<Tribe> has no fruit to steal." (or "...to swap." / "<Tribe> has no fruit to give.") and set the button text to "Cannot send this play". With no fruit chosen yet the button reads "Choose a fruit first". Also send-time errors `NO_FRUIT` / `NOT_ENOUGH_SEEDS` use the same message area.
- The "Seed changes" panel is titled "Seed and fruit changes" when a fruit moves and shows one read-only line per tribe (for example "+1 apple"). The seed numbers stay editable; the fruit lines are not editable.
- The Activity entry and the card log text list the fruit change, e.g. "Spiritual Fervour -1 apple, Living Water +1 apple".
- `suggestEffects` returns `{tribeId, seeds, suggestedSeeds, fruit?, fruitDelta?}`; add a pure `fruitOptions(card, playerId, targetId, fruitByTribe)` and `fruitBlockMessage(...)`, both with tests (no fruit, one fruit, several fruits, Photosynthesis under 20 seeds).
- Mock adapter: store fruit rows with the play, include them in the standings fruit counts, reverse them on undo.

## 5. Board: Live mode and the card played overlay
Reference: `Board.dc.html`, `BoardOverlay.dc.html`, `BoardPhoneOverlay.dc.html`.
- Add a **Live** toggle beside Refresh (off by default, `aria-pressed`, label "Live off" / "Live on", a dot). Status text: "Live, checking every 6 seconds" (projector) or "Live, every 6 seconds" (phone), otherwise "Updated hh:mm".
- When Live is on: call `getLive { sinceEventId }` every 6 seconds (use the latest `eventId` from the first call or from `getStandings.latestEvent.eventId`). When `events` is not empty, call `getStandings` once and update the bars and the "Just in" strip. Switch Live off after 45 minutes. Pause while the tab is hidden (Page Visibility) and make one call when it returns. On failure back off 6, 12, then 30 seconds and show "Reconnecting". On `SESSION_EXPIRED` stop and go to Sign in. On the wide layout request a screen wake lock while Live is on and release it when it is off.
- Overlay for `card` events with a `play`: dark layer (about 88%), the card sweeps in from the right and slows to rest in the middle (about 1.8 seconds, `cubic-bezier(.08,.75,.15,1)`), then a small **"Round 2 of 3"** label at the very top (about 24px on the projector, 16px on a phone, bold, cream `#ECE5D4`, not large), the tribe banner above the card ("Living Water plays", or "Living Water responds" for a response; tribe colour) and below it the target ("on Firm Foundation") and the seed changes ("Living Water +20 seeds, Firm Foundation -20 seeds"). Hold about 10 seconds or until tapped, then fade. Queue plays that arrive together and show them one after another. Card face = the same face as the design (kind block with icon, name, effect text, dashed footer with the target). There is no pass, so no pass overlay. The overlay stays about 10 seconds (decided).
- Only plays that arrive while Live is on are shown: never replay events when the page loads or Live is switched on, and ignore events older than 60 seconds. Reduced motion: no sweep, the card just appears. The overlay is a `dialog` with a label and can be dismissed with Escape or a tap.
- Make the overlay a standalone component fed by an `events$` stream so it can be tested with the mock adapter. Add a "simulate play" helper to the mock adapter (a dev-only button or a console function) so Live and the overlay can be tried without the backend.

## Also
- Update the mock adapter: adjustments, plays with rounds and responses, `setCardRound`, `getLive`, an events counter.
- Update the types file for every new field. Keep `BUILD.md` in `brief/` as the source of truth; if you make a decision that the brief does not cover, add it to its section 15 and tell me.
- Tests: `roundSummary`, `suggestEffects`, `suggestResponse`, `fruitOptions`, `fruitBlockMessage`, adjustment validation and preview, live polling (fake timers: starts, backs off, stops at 45 minutes, pauses on hidden), overlay queue, menu close rules. A smoke test through sign in, adjust and undo, play cards in any order across rounds, play each fruit card (fruit counts and bonus change; undo restores them) including a response, and a Live overlay on the mock.
- Accessibility checks for the new pieces: tab, label, `aria-expanded`, focus return, dialog label, live status text announced politely (`aria-live="polite"` for "Sent: ...", "Saved: ...", "Reconnecting").

## Acceptance
- No route except Welcome and Sign in works without a token, including the Board.
- Board: tab opens and closes the menu by touch, mouse and keyboard; Live on, simulate a play, overlay appears once, queues a second, and does not replay when toggled off and on.
- Scores: adjust and undo update Tally and the Board after a refresh.
- Cards: change the round by hand; any tribe can play in any order; there is no limit or warning on plays per round; a response undoes the attack's effect; undo takes back the last play. There is no pass anywhere.
- No hand, draw or round-submit code left.
- Fruit cards: Photosynthesis adds a grape and takes 20 seeds; Thorn Trap and Fruitful Exchange show the fruit pickers; a target with no fruit blocks the play with a message; the Tally and Board fruit counts and bonus update; undo reverses it.
- No Rocky Ground code, banner, flag field or test is left.
