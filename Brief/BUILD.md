# Seed Game Scorekeeper: build brief for Claude Code

Build the front end of the camp scoreboard as an Angular app. The backend is a Google Sheet with an Apps Script web app, built in a separate session. This file is the brief. The design is in `design/`.

Read the whole file before writing code. Section 15 lists what is still open: build those parts so they are easy to change.

---

## 1. What this is

A scoreboard for a church youth camp (4 days, 27 to 30 December, about 30 youths aged 12 to 18, theme "Rooted and Refresh", theme verse Mark 4:20). Four **tribes** compete for **seeds** in games. Tribes also hold **fruits** (percentage bonuses) and play **cards** (power and attack).

- **Game masters** (organizers) use the app on their phones to enter results, award fruit and run the card rounds. They sign in with a username and a 4-digit PIN.
- **Everyone else** sees only the **Board**, a public read-only scoreboard shown on a projector and on phones. No sign-in.
- Tribe leaders do not use the app.

Priorities: it must work on a phone on poor Wi-Fi, be hard to get wrong while running a game, and never lose an entry.

## 2. The design folder

`design/` holds the prototype screens (`*.dc.html`), the canvas layout (`canvas.json`) and `PAGE_NOTES.md` (the notes written under each page: purpose, data, behaviour, open questions).

- The `.dc.html` files are **prototypes**: markup plus demo logic with placeholder numbers. Use them as the reference for layout, spacing, copy, states and behaviour. **Do not copy them as code.** Rebuild each screen as Angular components.
- If the files are hard to read, the same designs are in a published canvas (a link may be shared separately). The files here are the source of truth.
- Copy and wording in the prototypes are the intended UI text. Keep it, including sentence case and plain wording.
- `data/cards.json` has the 16 cards (names, effect text, target type, wording status, icon path). The icon paths are placeholder line drawings; replace them if real artwork is supplied.
- `assets/camp-logo.png` is the camp logo (green on cream).

## 3. Stack and rules

- Angular, latest stable. Standalone components, signals for state, strict TypeScript, the built-in router, reactive forms only where useful.
- Plain SCSS with CSS custom properties for the tokens in section 5. No UI component library.
- Mobile first. Design width 390px. Every tap target at least 44px high. Visible keyboard focus. Respect reduced motion. Text contrast must stay readable on a projector.
- No analytics, no third-party trackers. Fonts: Bricolage Grotesque (Google Fonts, weights 400 to 800). Self-host if easy.
- Static build. Deploys as plain files (see section 13).
- Keep the API behind one service (section 8) with a **mock adapter** so every screen can be built and tested before the real backend is ready.
- Never hard-code a PIN or any secret in the source. The prototype has a test PIN in its sign-in page; the real check happens only on the server.

## 4. Domain model and rules

### Tribes and groups
- 4 tribes, ids `T1` to `T4`:

| id | Name | Colour |
|---|---|---|
| T1 | Living Water | blue |
| T2 | Spiritual Fervour | red |
| T3 | Firm Foundation | green |
| T4 | Mighty Wind | ochre |

- Each tribe has 2 groups, ids `T1A`, `T1B`, ... `T4B`, named "Group A" and "Group B" for now (placeholders; real names will be supplied). Load names from the server config, never from constants.
- Display order in tile grids (colour aesthetics): Spiritual Fervour, Living Water, Mighty Wind, Firm Foundation.

### Games and scoring modes
- Each game has a `mode`: `tribe` (4 results) or `group` (8 results). All games are `tribe` for now. Support both.
- Games are listed from the server (id, day, name, mode, status, stations for Amazing Race). The prototype uses: Mass Game, Mini Night Game, Dirty Games, Night Games, Amazing Race (9 stations), Mini Game, Finale. The server is the authority.
- Amazing Race has a parent row and 9 stations. **Each station is scored on its own** like a game. The parent shows the sum.
- **Scored status per game:** `none`, `partial` or `full`. Show it on Scores (section 6.3).

### Seeds and placings
- Seeds are raw points. No maximum. They can differ between games.
- **Placings are never stored.** Work them out from seeds each time using competition ranking: `place = 1 + number of entries with more seeds`. Equal seeds share a place (1st, 2nd, 2nd, 4th). Show shared places as "tied".
- **Presets:** the server holds preset seeds per game (or station), per mode, per place. When the game master taps the finishing order, fill each entry's seeds from the preset for the position it was tapped in. Every number stays editable. An edited number only applies to the position it was typed for: if the order changes and the entry moves to another position, take the preset for the new position again.
- Entries that are not placed yet show "not placed yet" and a disabled seeds field.
- **Group mode:** show 8 entries, two per tribe. Under them show "Tribe totals from this game" (the sum of each tribe's two groups; show "1 of 2 groups placed" while partial).
- **Rocky Ground flag:** if a tribe has an active flag, show a banner on Scores and halve that tribe's preset seeds (factor 0.5; rounding is OPEN, use a single function so it can change). The game master can still edit the number. The flag is marked Used by listing it in `consumeFlags` on `awardSeeds`; undoing that award makes it Active again.

### Totals
```
games      = seeds from tribe-scored games + seeds from group-scored games (sum of both groups)
daily      = daily points
cards      = sum of applied card seed changes
subtotal   = games + daily + cards          (shown as "Before fruit bonus")
multiplier = 1 + sum(count x bonus) over fruits
bonus      = round(subtotal x (multiplier - 1))
total      = subtotal + bonus + finale
```
- Fruits belong to a **tribe**, not a group. They add no seeds, only the bonus. Placeholder bonuses: grape 5%, apple 3%, watermelon 1% (additive). Load them from the server config.
- The server computes totals (the backend's Standings). The app **displays** them and may recompute for previews (Fruits screen) using the same formula. Add unit tests for the formula.
- Group view on Tally shows group-scored seeds only (daily, cards and fruits belong to tribes).
- Ties on total share a rank. A sorted leaderboard comes from the server.

### Cards
- 16 cards in `data/cards.json`: 10 power, 6 attack. Card details (kind, target type, timing, effect text, wording, inDeck) come from `getConfig` (`cardDefs`); `cards.json` is the seed and fallback.
- **Wording flags:** Sunlight, Deep Roots, Reap What You Sow show a "Wording to confirm" tag. Thorn Trap, Small Wither, Busy Minds show "Rewrite needed". **Do not invent wording.** Fruitful Exchange exists in the backend list but has no wording and is excluded from the deck (`inDeck` false); it is not in `cards.json`. Add it when its text is supplied.
- Target types: `none`, `pick` (choose a tribe), `other` (another tribe), `all` (all other tribes).
- Timing values from the server: start of day, before a segment, reactive, end of day. The footers on the card faces in the prototype are placeholders until the server supplies timing.
- **Hands:** each tribe has one hand of 3 cards per day. A tribe draws once per day, then the hand is locked. Offer "Draw today's 3 cards" only when the tribe has no hand. A game master can overwrite any card ("Change cards"); mark it "Changed by a game master" and record who. The draw is 3 random cards without repeats from cards with `inDeck`, done on the server. Cards whose wording is still pending are out of the deck by default. Carry-over of a card to the next day is OPEN (section 15).
- **Rounds:** play is round based, not one play at a time.
  1. Each tribe chooses ONE card to play this round, or passes. Saved as Pending.
  2. When all 4 tribes are ready, "Review round" turns on. Until then show who is still waiting. A tribe that has not drawn cannot be ready.
  3. Review shows each play with one seed-change row per affected tribe. Every number is editable. Plays blocked by a Shield of Faith or Living Water show "Blocked by ..." with no change.
  4. "Submit round" applies all plays at once and records who submitted it and when. Declined is not used.
- **Default seed changes** in review (placeholders, all editable; percentage base is OPEN, make it one function):
  - Bird Is Hungry: target loses 5% of its total, player gains the same.
  - Storms: every other tribe gives 5 seeds to the player (one row per tribe; a tribe that blocked it gives nothing).
  - Small Harvest: player +10. Shared Blessings: player and chosen tribe +8 each.
  - Good / Better / Best Soil: player gains 5% / 10% / 15% of the base (tribe total for now).
  - Rocky Ground: no seeds now, sets the Rocky Ground flag on the target.
  - Thorn Trap, Busy Minds, Small Wither and the other cards: logged only, no seed change.
  - A play on a tribe that chose Shield of Faith or Living Water is blocked.
- **Tribe card state:** one of Ready, Passing, Needs a play, Not drawn yet.

### Day 4 fruit categories
Three categories are ranked: Spiritual Engagement, Cheers & Energy, Discipline. 1st gets a grape, 2nd an apple, 3rd a watermelon, last gets none. Tied placings in a category are OPEN.

## 5. Design tokens

| Token | Value |
|---|---|
| App ground | `#F5F6F1` |
| Ink | `#1D2318` |
| Divider | `#D9DDD0` |
| Muted text | `#5A6354` |
| Hint text | `#3C4436` |
| Dashed / input border | `#8A9381` |
| Track (bar background) | `#E6E9DF` |
| Error | `#B3321F` |
| Welcome / Board / Sign in cream | `#ECE5D4` |
| Logo green | `#457B53`; deep green text `#2F5A3C` |
| Attack card colour | `#44566F` |
| Tribe red / blue / ochre / green | `#D2573F` / `#2D4A9C` / `#E0A030` (dark text) / `#2F6B2F` |

- Font: Bricolage Grotesque. Page titles 30px/800, body 16px, small 13 to 15px. Sentence case. No all caps labels.
- Tribe colours are **only** for tribes. Cards must not use them. Power cards use logo green, attack cards use the attack blue.
- Ranked tiles are filled with the tribe colour; unplaced tiles are white with a solid tribe-colour border. Ochre uses dark text.
- Final colours will be revisited: keep them as tokens in one file.
- Corners: 12 to 16px on controls, 18px on panels. Buttons 56px high for primary actions.

## 6. Screens

Routes: `/` Welcome, `/sign-in`, `/scores`, `/fruits`, `/cards`, `/tally`, `/board`. Bottom bar (5 tabs): Scores, Cards, Games, Tally, Board. **Games is a placeholder**: show the tab, route it to a simple "Coming soon" page. Fruits is reached from Scores, not from the bar. The bar is hidden on Welcome, Sign in and Board (projector). Guard all game master routes; Welcome and Board are public.

Reference file for each screen is in `design/`. States to cover are listed here.

### 6.1 Welcome (`Welcome.dc.html`)
Cream splash with the logo, the verse (World English Bible, Mark 4:20) with reference, and a "Game master sign in" button.

### 6.2 Sign in (`Gate.dc.html`, `GateExpired.dc.html`, `GateLocked.dc.html`)
- Username field plus a 4-digit PIN with a keypad (dots, delete key). "Sign in" turns on when the username is filled and 4 digits are entered.
- Wrong PIN: dots turn red and the message says "Wrong PIN. N tries left. Delete a digit and try again." Do not count a try until 4 digits are submitted. 10 wrong PINs lock the account: "This account is locked. Ask an organizer to unlock it." The server owns the count; show what it returns.
- Token valid for 24 hours from sign in.
- **Session expired:** when any write returns `SESSION_EXPIRED`, send the user to Sign in with the "Your session ended" notice, username filled in, and **keep whatever they were entering** (draft). After signing in, return to the same screen with the entry intact and let them submit again.
- Small verse at the bottom.

### 6.3 Scores (`Main.dc.html`)
- Game picker, day line and a status pill: **Scored** / **Partly scored** / **Not scored yet** (partial shows e.g. "3 of 9 stations"). A scored game shows "This game is already scored. To score it again, undo the last award first."
- Rocky Ground banner when a flag is active (from `activeFlags`). Send the flag id in `consumeFlags` when awarding.
- Toggle "4 tribes / 8 groups" shown only if the game's mode allows (the prototype toggle is for demonstration: the real mode comes from the game; keep the toggle out of the production UI unless a game allows both).
- Tiles: tap in finishing order. Tap a placed tile to remove it. Rows underneath keep the **same fixed order as the tiles**; each row shows place (or "tied"), colour bar, name, sub-line (preset, "edited", "halved by Rocky Ground") and a seeds field. Edited fields get a heavier border.
- Group mode: tribe totals box.
- Amazing Race: station strip 1 to 9 (selected, scored and not scored styles), per-tribe sums of scored stations.
- Buttons: **Award seeds** (on when everyone is placed), **Start over**, **Undo last award** (`undoLast` kind `award`; the server voids it and restores the previous values), **Award fruit for this game** (links to Fruits).
- If the server replies `ALREADY_SCORED`, show "Already scored. Undo that award first."
- After Award seeds: confirm with a clear message, clear the form, update the status. Guard against double taps (disable while sending; use a request id).

### 6.4 Fruits (`Fruits.dc.html`)
- Back link to Scores. Switch: **One award** / **Day 4 categories**.
- One award: game, tribe, fruit (grape, apple, watermelon with bonus %), count stepper (1 to 9). A preview line shows the tribe's subtotal, current bonus, bonus after this award and new total. "Award fruit" is disabled with the reason ("Choose a tribe", "Choose a fruit") until valid.
- Day 4 categories: category picker, tap tribes best to worst, each tile shows its place and fruit. "Award fruits" saves 3 awards at once. Start over.
- Recent fruit awards (time, who) and "Undo last fruit award" (`undoLast` kind `fruit`; it shows in Activity as a reversal entry). Day 4 "Award fruits" sends 3 `awardFruits` calls; if one fails, say which were saved and retry only the rest.

### 6.5 Cards (`Cards.dc.html`, `CardsDesktop.dc.html`)
- Phone: tribe chips (2 by 2) with status; a horizontal scroll-snap strip for the selected tribe's hand. Desktop (width over about 900px): top text nav, 4 tribe chips in a row, hand shown as a wrapped grid. One component, driven by width.
- Card face (Option B colour block): 340px high, 3px outline, coloured block at the top with kind label, tag and a large icon, white body with name, effect text and a wording tag if needed, dashed footer with timing or target.
- Not drawn: "Draw today's 3 cards" (`drawHand`; refused with `ALREADY_DRAWN` if drawn elsewhere, then reload). Drawn: "Drawn for Day N. One draw per tribe a day." with a lock icon. "Change cards" / "Done" override mode with a per-card selector.
- Choose, pass and clear all use `chooseCard` (with the card's `slot`). Per card: "Choose this card" -> for `pick`/`other` choose a target tribe -> "Choose for this round". "Pass this round" / "Change" for the selected tribe.
- Round panel: "Round N: x of 4 tribes ready", per tribe what they chose or what they are waiting for, "Review round" (disabled with "Waiting for ..." text).
- Review panel: plays with editable seed changes, blocked plays, net change per tribe, "Recorded as submitted by <username>", **Submit round**, **Back to choices**.
- "Played today" list with seed changes; "Full card history is in Tally".

### 6.6 Tally (`Tally.dc.html`)
- Switch: **Seed totals** / **Activity**.
- Totals: Tribes / Groups chips. Ranked rows (rank, "tied", colour bar, name, sub-line, total, bar proportional to the leader). Tap a row to open the breakdown: each game, daily points, card changes, "Before fruit bonus", "Fruit bonus" (with "+8% from 1 grape, 1 apple"), finale. Group view: group-scored games only.
- Activity: newest first; each award has an Undo (`undoLast` with `awardId`); filter All / Seeds / Fruits / Cards; each entry has title, detail, time and who entered it. Merges game awards, fruit awards and card plays.

### 6.7 Board (`Board.dc.html`, `BoardPhone.dc.html`)
- Public, read-only, no sign-in. **Manual Refresh button only. No polling or auto refresh** (protects the Apps Script daily limits). Show "Updated hh:mm".
- One page, two layouts by width. Wide (projector, 1280 x 720): four bars ranked left to right, large seed numbers, name, place, fruits and bonus under each. Narrow (phone): one row per tribe, ranked, with a horizontal bar. Both: "Just in" strip with the latest event of any kind (game award, fruit award, submitted card round).
- Type must stay large enough for a projector (nothing under 20px at 1280 x 720).

## 7. Architecture

- `core/`: `ApiService` (only place that calls the backend), `AuthService` (token, expiry, sign out), `DraftStore` (keeps unsent entries), config and types.
- `features/<screen>/`: one folder per screen with its components.
- `shared/`: tribe tile, tribe colour pipe, bottom bar, buttons, card face, status pill, empty and error states.
- `domain/`: pure functions with unit tests: `placings`, `presetFor`, `rockyHalve`, `fruitBonus`, `totals`, `resolveRoundEffects`, `groupSums`.
- Retry rules: `BUSY` and non-JSON replies retry with the same `requestId`; keep the `requestId` for the life of one user action.
- API adapters: `HttpApiAdapter` and `MockApiAdapter` behind one interface. Select with an environment flag. The mock holds seeded data that matches the prototype demo (tribe totals 529, 449, 384, 381 etc. are demo numbers only).
- Loading, empty and error states for every screen. Network errors: say what failed and offer Try again; never drop the user's entry.

## 8. Backend contract (v1, agreed with the backend session)

Names below are final unless marked OPEN. The Apps Script (`Code.gs`) is written to match this contract.

### Transport
- One URL: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`. The ID exists only after deploy: keep it in the Angular environment config. The backend redeploys as a NEW VERSION of the same deployment, so the URL does not change.
- **Writes and signed-in reads:** `POST`, `Content-Type: text/plain`, body is a JSON **string** `{ action, token, requestId, ... }`. No custom headers (no `Authorization`; it breaks CORS). The token goes in the body. In Angular: send the body as a string, `responseType: 'text'`, no `withCredentials`, then `JSON.parse` the reply.
- **Public Board read:** `GET ?action=getStandings`, no token.
- Replies are JSON text: `{ ok: true, data }` or `{ ok: false, error: { code, message, ... } }`. Apps Script always answers HTTP 200.
- A script crash or wrong URL returns an **HTML page, not JSON**. Treat any non-JSON reply as `SERVER`.
- Dates are ISO strings in UTC. IDs: tribes `T1`..`T4`, groups `T1A`..`T4B`, `gameId` as in the sheet. Fruit values: `"grape" | "apple" | "watermelon"`. `scored`: `"none" | "partial" | "full"`.
- Expect 1 to 3 seconds per call, longer after the script has been idle. **Every screen needs a loading state.**
- Tribe id to name mapping comes from `getConfig` / `getStandings` (currently T1 Living Water, T2 Spiritual Fervour, T3 Firm Foundation, T4 Mighty Wind). Never hard-code it.

### Writes and retries
Every write needs a `requestId` (client-made UUID). A retry with the same `requestId` returns the original reply with `replayed: true`, so a retry never double-applies. Generate the ID once per user action (when the button is first tapped) and reuse it for every retry of that action.
- `BUSY` (the write lock timed out) and non-JSON replies: **retry with the same `requestId`** (a few tries with a short pause, then show "Try again").
- Writes are serialised on the server; the app should also disable the button while a write is in flight.

### Actions

| Action | Method | Request fields (besides action, token, requestId) | Response `data` |
|---|---|---|---|
| `signIn` | POST, no token | `username`, `pin` | `token`, `expiresAt`, `username`, `displayName` |
| `signOut` (optional) | POST | none | `{}` |
| `getConfig` | POST | none | `day`, `tribes[{tribeId,name}]`, `groups[{groupId,tribeId,name}]`, `games[{gameId,day,category,parentId,rowType,mode,name,sort,scored}]`, `presets[{gameId,mode,place,seeds}]`, `fruitRates{grape,apple,watermelon}`, `rockyGroundFactor`, `cardDefs[{card,kind,targetType,timing,effectText,notes,wording,inDeck}]`, `activeFlags[{flagId,tribeId,type,sourcePlayId}]` |
| `getStandings` | GET, public | none | `updatedAt`, `day`, `tribes[{tribeId,name,games,daily,cards,subtotal,grapes,apples,watermelons,multiplier,fruitBonus,finale,total,rank,position,gap}]`, `latestEvent{type,at,by,label}` or `null` |
| `getTally` | POST | `activityLimit?` (default 50) | the same tribe fields as `getStandings`, plus `games[{gameId,name,day,category,mode,scored,tribePts{T1..T4},groupPts{T1A..T4B} or null,awardedBy,awardedAt}]` and `activity[{type,at,by,label,refId}]` |
| `setDay` | POST | `day` (1 to 4) | `day` |
| `awardSeeds` | POST | `gameId`, `results[{entityId,seeds}]`, `consumeFlags[]` | `awardId`, `gameId`, `mode`, `tribeTotals`, `game` (with new `scored`) |
| `awardFruits` | POST | `gameId`, `tribeId`, `fruit`, `count`, `note?` | `awardId` |
| `undoLast` | POST | `kind` (`"award"` or `"fruit"` or `"round"`), `awardId?` | `undone{kind,id}` |
| `getHands` | POST | `day?` (default current) | `hands[{day,tribeId,slot,card,changedBy,changedAt}]` |
| `drawHand` | POST | `tribeId`, `day?` | `hand[{slot,card}]` |
| `overwriteCard` | POST | `tribeId`, `day`, `slot`, `card` | the updated hand row |
| `getRound` | POST | none | `round{round,day,status}`, `plays[{playId,tribeId,slot,card,targetTribeId,status,enteredBy,enteredAt}]`, `ready{T1..T4}`, `allReady` |
| `chooseCard` | POST | `tribeId`, then `slot` + `card` + `targetTribeId?`, OR `pass: true`, OR `clear: true` | the play row |
| `submitRound` | POST | `round`, `effects[{playId,tribeId,seeds,suggestedSeeds,flag?,blockedBy?}]` | `round{status:"Submitted",submittedBy,submittedAt}`, `tribes[...]` |

Notes on fields:
- `getConfig` needs a sign-in. **Welcome and the Board use only `getStandings`** (it carries tribe names).
- `games` includes categories `"game"`, `"daily"` and `"finale"`. Amazing Race stations are game rows with `parentId: "D3_RACE"`; the parent row has `rowType: "container"` and its `scored` is derived from its stations. Stations are `gameId` `D3_RACE_1` to `D3_RACE_9` (no separate station number). Container rows cannot be awarded.
- `mode` is `"tribe"` or `"group"` per game (all `"tribe"` for now). Daily and finale rows have no presets.
- `wording` on a card is `"ok" | "to_confirm" | "rewrite"`. Show **"wording pending"** for the last two (the prototype's two tags, "Wording to confirm" and "Rewrite needed", can stay as separate texts; both mean pending).
- `getRound` opens a round automatically if none is open for the current day.

### Behaviour the app must follow
- **awardSeeds:** `results` must contain all 4 tribe entries (tribe-mode) or all 8 group entries (group-mode). Seeds are integers (0 allowed, no maximum). It is rejected if the game already has any value: `CONFLICT` with reason `ALREADY_SCORED`. Show **"Already scored. Undo that award first."** Use the `scored` value from config to show this state before the user tries.
- **Rocky Ground: the server does NOT halve seeds.** The app shows the active flag (from `activeFlags`), halves the preset seeds itself using `rockyGroundFactor`, lets the game master edit the numbers, and lists the flag id in `consumeFlags` so the server marks it Used. Undoing that award makes the flag Active again.
- **undoLast** never deletes.
  - `award`: restores the game's previous values, marks the award Voided and logs a reversal. `awardId` lets the Activity list undo a specific award.
  - `fruit`: appends a negative-count row, so Activity shows a **reversal entry**.
  - `round`: voids the round's plays and effects. Refused (`FLAG_ALREADY_USED`) if one of its Rocky Ground flags was already used.
  - Nothing to undo: `CONFLICT` reason `NOTHING_TO_UNDO`.
- **awardFruits** takes one tribe, one fruit and a count. The Day 4 "Award fruits" button sends 3 calls (one per awarded place, each with its own `requestId`). Send them in order; if one fails, show which were saved and let the user retry only the rest.
- **Cards:**
  - 3 actions per tribe per day are enforced (`CONFLICT` reason `ACTION_LIMIT`; a pass does not count).
  - Attack limits (1 per day, no same target twice, 10% loss cap) are provisional and **not enforced** by the server. Timing windows are not enforced either: the app shows them.
  - `chooseCard` replaces the tribe's Pending play in the open round. A pass is stored as the card `"(pass)"`. `clear: true` removes the choice. The play must use a card in that tribe's hand for the day, and a card already played cannot be played again (`CARD_ALREADY_PLAYED`).
  - Pending plays have no seed effects. **The app computes suggested seed changes** from card rules (percentage bases are undecided, so the rules live in the app); the game master edits them at review; `submitRound` stores the final `seeds` and the `suggestedSeeds`.
  - Blocks (Shield of Faith, Living Water) are ordinary plays. At review, the blocked attack's effect row gets `seeds: 0` and `blockedBy` set to the blocking play's id.
  - Rocky Ground writes an effect row for the target with `seeds: 0` and `flag: "halve_next_award"`.
  - `submitRound` needs all 4 tribes to have a play (card or pass), otherwise `NOT_READY`. All plays become Applied together; the round records who submitted it and when. A closed round: `ROUND_CLOSED`.
  - `drawHand` is refused if that tribe already has cards for the day (`ALREADY_DRAWN`). The draw is 3 random cards without repeats from cards with `inDeck`; cards whose wording is pending are excluded by default. `overwriteCard` records who changed it and the old and new card, and is refused if that card was already played.
- **Sign in:** username + 4-digit PIN. The token lasts 24 hours from sign in. `WRONG_PIN` returns `triesLeft`. After 10 wrong PINs the account locks (`LOCKED`) until an organizer clears it in the sheet: no timer, even the right PIN is refused. A successful sign in resets the count. Every change is stamped with the username.

### Error codes
`WRONG_PIN` (with `triesLeft`), `LOCKED`, `UNKNOWN_USER`, `SESSION_EXPIRED` (missing, expired or revoked token: go to Sign in and keep what the user was entering), `FORBIDDEN` (inactive account), `VALIDATION`, `CONFLICT` (with `reason`: `ALREADY_SCORED`, `ALREADY_DRAWN`, `ACTION_LIMIT`, `CARD_ALREADY_PLAYED`, `ROUND_CLOSED`, `NOTHING_TO_UNDO`, `FLAG_ALREADY_USED`), `NOT_READY`, `BUSY`, `SERVER`.

### Board
`getStandings` alone is enough for the Board. It returns per-tribe fruit counts, subtotal, bonus, total, rank (ties share a rank), the latest event of any kind and `updatedAt`. The script may cache for up to 10 seconds but drops the cache on every write, so a manual Refresh after an award shows the new data. **No polling.**

### Changes to the screens caused by this contract
- Tally Activity gets a per-award **Undo** and fruit undo shows as a reversal entry.
- Scores shows the "Already scored" state from `scored`, and the Rocky Ground flow uses `consumeFlags`.
- Round review uses app-computed suggested seeds that the game master edits.
- `chooseCard` needs the slot, plus pass and clear.
- Cards with pending wording show "wording pending".
- `BUSY` and non-JSON replies retry with the same `requestId`.
- Day 4 fruit award is 3 separate calls (see above).

## 9. Sign in, token and drafts
- Keep the token and its expiry in storage; clear on expiry. Check expiry before writes and handle `SESSION_EXPIRED` from the server anyway.
- Keep drafts (for example the half-entered Scores order and seeds) in `sessionStorage` keyed by screen, so a forced re-sign-in loses nothing.
- Signing out clears the token but not the draft until it is submitted or discarded.

## 10. Build order (with checks)
1. Project skeleton: routes, tokens, fonts, shared pieces, mock adapter. Check: every route renders with mock data.
2. Board (phone and projector) against `getStandings`. Check: manual refresh works, no timers.
3. Tally: totals, breakdowns, Activity.
4. Welcome and Sign in with all three states and the draft keeping. Check: expiry returns to the same entry.
5. Scores: order, presets, ties, edits, group mode, Rocky Ground, Amazing Race stations, award and undo.
6. Fruits: one award and Day 4 categories, undo.
7. Cards: draw, override, rounds, review, submit.
8. Test with the real sheet: two or three people awarding at once; slow network; phone browser; projector.
9. Dry run of a full camp day.

Priority if time runs short: Board, Tally, Sign in and Scores first. Cards can run on paper with game masters typing card seed changes in Scores until step 7.

## 11. Testing
- Unit tests for everything in `domain/`: ties and competition ranking, presets per position, edit that only applies at its position, Rocky halving, fruit bonus (example: 3 grapes + 1 apple on a subtotal of 100 gives a multiplier of 1.18 and a bonus of +18 with the sheet's own placeholder rates of 5%, 3%), totals, group sums, round effects with a shield.
- Component tests for Scores (order, ties, disabled states), Cards (round readiness) and Sign in (tries, lock, expiry).
- A smoke test that runs through the whole flow on the mock adapter.

## 12. Accessibility and copy
- Labels on every control; state announced for toggles (`aria-pressed`), live status for success and error messages.
- Plain words. Name an action the same everywhere ("Award seeds", "Award fruit", "Submit round"). Errors say what went wrong and what to do.

## 13. Deployment
Build to static files and host on any static host (for example GitHub Pages). Set the backend URL in an environment file. The Board link is public; Scores, Fruits, Cards and Tally require sign-in. Keep a paper backup plan in case the church Wi-Fi fails.

## 14. Do not
- Do not store or hard-code rankings, PINs or tokens in source.
- Do not poll the backend. Refresh only on a button tap or an explicit action.
- Do not add custom headers to backend calls.
- Do not invent card wording for cards marked "Wording to confirm" or "Rewrite needed".
- Do not use tribe colours for anything but tribes.

## 15. Open decisions (keep easy to change)
- Real group names; which games are group-scored.
- Percentage-card base (tribe total vs that day's seeds) and Bird Is Hungry's 5% base.
- Rocky Ground rounding.
- Real fruit bonus percentages; fruit caps per tribe or per day; which games besides Day 4 give fruit; ties in a Day 4 category; whether a game master can change the fruit for a place.
- Wording for Thorn Trap, Small Wither, Busy Minds, Sunlight, Deep Roots, Reap What You Sow; the missing card Fruitful Exchange; real card artwork and timing values.
- - Final colours; whether the logo gets a transparent background.
- The Games tab (placeholder).
- Carry-over: the rule lets a tribe carry 1 card to the next day, but a hand is 3 slots. Either allow a 4th slot for a carried card or drop carry-over (not modelled yet).
- Card limits the server does not enforce yet (attack limits, timing windows): decide whether the app should warn.
- The 3-actions-per-tribe-per-day limit versus one play per round: how many rounds a day (the app just shows `ACTION_LIMIT` if hit).
- `rockyGroundFactor` rounding (the app applies it).
