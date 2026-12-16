# Seed Game Scorekeeper: build brief for Claude Code

Build the front end of the camp scoreboard as an Angular app. The backend is a Google Sheet with an Apps Script web app, built in a separate session. This file is the brief. The design is in `design/`.

Read the whole file before writing code. Section 15 lists what is still open: build those parts so they are easy to change.

---

## Change log

Newest first. **When you re-read this file, work through the newest entry first: it lists exactly what to change in code you already built.** Older entries are kept so you can see how a rule got here.

**v1.2 (2026-12-17)**: what to change if you already built v1.1:
1. **Cards: new list of 13** (was 16). Replace `data/cards.json`. Removed: Sunlight, Deep Roots, Small Harvest, Shared Blessings, Rocky Ground, Busy Minds. New: Photosynthesis, Fruitful Exchange. Renamed: Living Water is now Living Waters, Shared Blessings is now Rains of Blessings (id `rains`). Wording is final (from the print PDF), so there are no wording flags. Card text says "team", app screens say "tribe". See section 4, Cards.
2. **Defensive cards are only `shield` and `reap`.** Living Waters is no longer defensive (it restores seeds at the end of the day). Reap What You Sow now also asks for a target tribe.
3. **Fruit cards (new feature):** Photosynthesis gives 1 grape for 20 seeds. Thorn Trap steals 1 fruit (the player picks which of the target's fruits). Fruitful Exchange swaps 1 fruit each way (the player picks both). If a needed fruit does not exist, the play is blocked. Card plays now carry fruit changes and the fruit tally includes them. See section 4, Cards, and section 8, v1.2.
4. **Soil base changed:** Good, Better and Best Soil give 5 / 10 / 15% of the seeds the tribe **earned today** (`todaySeeds`), not the subtotal. Small Wither also uses `todaySeeds`. Bird Is Hungry still uses the current subtotal before fruit bonus.
5. **Rocky Ground is removed everywhere.** Delete the banner on Scores, the halved presets, `rockyHalve`, `rockyGroundFactor`, `activeFlags`, `consumeFlags`, effect `flag` fields and the `FLAG_ALREADY_USED` reason from the app and the contract.
6. Cards screen: new fruit pickers ("Which fruit do you take?" / "Which fruit do you give?") and a blocked state; fruit lines in "Seed and fruit changes". New design board `CardsFruit.dc.html`. Print sheets are `CardSheet1.dc.html` and `CardSheet2.dc.html` (not part of the app).
The prompts for this change are in `prompts/` (each has its own "Changes in this version" part at the top).

**v1.1 (2026-12-16)**: everything signs in (the Board is no longer public); hidden bottom menu with a pull tab on the Board; Live mode and a card played overlay on the Board; Adjust points on Scores; Cards rebuilt as turn-based play with physical cards (no hands, no draws); Tally shows adjustments. Sections 1, 4, 6, 8 and 15 below are updated. Section 8 has a "v1.1 changes" part that the backend session must confirm. The full prompts for this change are in `prompts/`.

## 1. What this is

A scoreboard for a church youth camp (4 days, 27 to 30 December, about 30 youths aged 12 to 18, theme "Rooted and Refresh", theme verse Mark 4:20). Four **tribes** compete for **seeds** in games. Tribes also hold **fruits** (percentage bonuses) and play **cards** (power and attack).

- **Game masters** (organizers) use the app on their phones to enter results, award fruit and run the card rounds. They sign in with a username and a 4-digit PIN.
- The **Board** (a read-only scoreboard shown on a projector or phones) also needs a sign in. A game master signs in on the projector device. Nothing in the app is public except the Welcome page.
- Tribe leaders do not use the app.

Priorities: it must work on a phone on poor Wi-Fi, be hard to get wrong while running a game, and never lose an entry.

## 2. The design folder

`design/` holds the prototype screens (`*.dc.html`), the canvas layout (`canvas.json`) and `PAGE_NOTES.md` (the notes written under each page: purpose, data, behaviour, open questions).

- The `.dc.html` files are **prototypes**: markup plus demo logic with placeholder numbers. Use them as the reference for layout, spacing, copy, states and behaviour. **Do not copy them as code.** Rebuild each screen as Angular components.
- If the files are hard to read, the same designs are in a published canvas (a link may be shared separately). The files here are the source of truth.
- Copy and wording in the prototypes are the intended UI text. Keep it, including sentence case and plain wording.
- `data/cards.json` has the 13 cards (names, effect text, target type, wording status, icon path). The icon paths are placeholder line drawings; replace them if real artwork is supplied.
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

### Totals
```
games      = seeds from tribe-scored games + seeds from group-scored games (sum of both groups)
daily      = daily points
cards      = sum of card seed changes from plays that have been sent
adjust     = sum of active adjustments (one-off additions or subtractions with a reason)
subtotal   = games + daily + cards + adjust  (shown as "Before fruit bonus")
multiplier = 1 + sum(count x bonus) over fruits
bonus      = round(subtotal x (multiplier - 1))
total      = subtotal + bonus + finale
```
- Fruits belong to a **tribe**, not a group. They add no seeds, only the bonus. A tribe's fruit count is its fruit awards plus the fruit changes from card plays (Photosynthesis, Thorn Trap, Fruitful Exchange), so a tribe can never go below 0 of a fruit. Placeholder bonuses: grape 5%, apple 3%, watermelon 1% (additive). Load them from the server config.
- The server computes totals (the backend's Standings). The app **displays** them and may recompute for previews (Fruits screen) using the same formula. Add unit tests for the formula.
- Group view on Tally shows group-scored seeds only (daily, cards and fruits belong to tribes).
- Ties on total share a rank. A sorted leaderboard comes from the server.

### Cards (revised 2026-12-16: physical cards, turn-based)
- 13 cards in `data/cards.json`: 8 power, 5 attack. The final print run is 60 cards: Living Waters 3, Photosynthesis 4, Good Soil 8, Better Soil 6, Best Soil 4, Shield of Faith 5, Rains of Blessings 6, Reap What You Sow 4, Bird Is Hungry 5, Thorn Trap 3, Fruitful Exchange 4, Storms 4, Small Wither 4 (40 power, 20 attack). The app does not track how many of each exist. Card details (kind, target type, timing, effect text, wording) come from `getConfig` (`cardDefs`); `cards.json` is the seed and fallback. Card wording is final and comes from the print PDF (it says "team"; the app screens say "tribe").
- **The cards are physical.** Tribes draw and hold them by hand (and can earn more from games, so a tribe may hold more than 3). **The app does not track hands.** There is no draw, no hand, no "change cards". The app only records plays.
- **Play is at the end of each day, in 3 rounds. The turn order is NOT fixed.** The game master chooses the current round (Round 1, 2 or 3) and taps which tribe is playing. A tribe normally plays one card per round, but the app never forces an order. There is **no pass**: a tribe that does not play simply has no play that round. The game master enters each play and sends it straight away. It applies at once (no "submit round" step).
- **Round is set by hand.** The current round is stored on the server (`setCardRound`) so every device agrees. It is never worked out from the number of plays.
- **Responses:** the two defensive cards (Shield of Faith, Reap What You Sow; ids `shield`, `reap`) have a sub-option like a target: after the card is chosen the panel asks "Which attack is it answering?" and lists the attacks that hit the selected tribe and are not answered yet (newest first, the latest is already selected; tap another to change). It is sent as a normal play with `respondsToPlayId`. The suggested seeds undo what that attack did to the responder (and give it back to the attacker). A response does not count as the tribe's play for the round. If no attack has hit the tribe, the panel says so and the play is recorded with no seed change.
- **Entering a play:** the game master picks the round and the tribe, taps the card (list of 13, filter All/Power/Attack), picks a target if the card needs one, checks the suggested seed changes (every number is editable) and taps Send this play.  There is no limit and no warning: any tribe can play any time. Undo last play takes back the most recent play.
- **Targets:** `none`, `pick` (choose a tribe), `other` (another tribe), `all` (all other tribes).
- **Suggested seed changes** (placeholders, all editable). **Percentage bases (decided):** Bird Is Hungry uses the tribe's current subtotal before fruit bonus. Good / Better / Best Soil and Small Wither use `todaySeeds` (what the tribe earned today). Fruits act only as an overall multiplier on the final total, so cards never use the fruit-boosted number.:
  - Bird Is Hungry: target loses 5% of its current subtotal, the player gains the same.
  - Storms: 15 seeds from each other tribe, to the player.
  - Rains of Blessings: player and chosen tribe +8 each.
  - Good / Better / Best Soil: player gains 5% / 10% / 15% of the seeds the tribe **earned today** (`todaySeeds`: game seeds and daily points entered today; not card changes, adjustments or fruit bonus).
  - Living Waters: player gets back 50% of the seeds the tribe lost to attacks today (sum of its negative effects from today's attack plays).
  - Photosynthesis: player loses 20 seeds and gains 1 **grape** (the highest fruit, fixed for now). Blocked if the tribe has fewer than 20 seeds (its subtotal before fruit bonus).
  - Thorn Trap: target loses 1 fruit and the player gains the same fruit. The player picks which fruit from the ones the target holds. Blocked with a message if the target holds none. No seeds move.
  - Fruitful Exchange: the player gives 1 fruit and takes 1 fruit. The player picks both (from what each tribe holds). Blocked if either tribe holds none. No seeds move.
  - Shield of Faith: a response. Undoes what the chosen attack did to the player (seeds back to the player, off the attacker).
  - Reap What You Sow: a response with a target: the player gets its seeds back and the chosen tribe loses the same amount.
- **Wording:** all 13 cards are final (from the print PDF). Do not change it. There are no "Wording to confirm" or "Rewrite needed" flags any more.
- **Removed cards:** Sunlight, Deep Roots, Small Harvest, Shared Blessings, Rocky Ground, Busy Minds and the old Living Water wording are gone. Photosynthesis uses the Sunlight sun icon. Rains of Blessings uses the old Shared Blessings icon. Fruitful Exchange has a new two-arrows icon.
- **Rocky Ground is removed** (card and all flag code). Do not build a banner, halved presets, `activeFlags` or `consumeFlags`.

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

Routes: `/` Welcome, `/sign-in`, `/scores`, `/fruits`, `/cards`, `/tally`, `/board`. Bottom bar (5 tabs): Scores, Cards, Games, Tally, Board. **Games is a placeholder**: show the tab, route it to a simple "Coming soon" page. Fruits is reached from Scores, not from the bar. The bar is hidden on Welcome, Sign in and Board. Guard every route except Welcome and Sign in. On the Board the bottom bar is replaced by a hidden menu with a pull tab (6.7).

Reference file for each screen is in `design/`. States to cover are listed here.

### 6.1 Welcome (`Welcome.dc.html`)
Cream splash with the logo, the verse (World English Bible, Mark 4:20) with reference, and a "Game master sign in" button.

### 6.2 Sign in (`Gate.dc.html`, `GateExpired.dc.html`, `GateLocked.dc.html`)
- Username field plus a 4-digit PIN with a keypad (dots, delete key). "Sign in" turns on when the username is filled and 4 digits are entered.
- Wrong PIN: dots turn red and the message says "Wrong PIN. N tries left. Delete a digit and try again." Do not count a try until 4 digits are submitted. 10 wrong PINs lock the account: "This account is locked. Ask an organizer to unlock it." The server owns the count; show what it returns.
- Token valid for **5 days (120 hours)** from sign in, for everyone including the projector device. The expiry comes from the server (`expiresAt`); do not hard-code it.
- **Session expired:** when any write returns `SESSION_EXPIRED`, send the user to Sign in with the "Your session ended" notice, username filled in, and **keep whatever they were entering** (draft). After signing in, return to the same screen with the entry intact and let them submit again.
- Small verse at the bottom.

### 6.3 Scores (`Main.dc.html`)
- Game picker, day line and a status pill: **Scored** / **Partly scored** / **Not scored yet** (partial shows e.g. "3 of 9 stations"). A scored game shows "This game is already scored. To score it again, undo the last award first."
- Toggle "4 tribes / 8 groups" shown only if the game's mode allows (the prototype toggle is for demonstration: the real mode comes from the game; keep the toggle out of the production UI unless a game allows both).
- Tiles: tap in finishing order. Tap a placed tile to remove it. Rows underneath keep the **same fixed order as the tiles**; each row shows place (or "tied"), colour bar, name, sub-line (preset, "edited") and a seeds field. Edited fields get a heavier border.
- Group mode: tribe totals box.
- Amazing Race: station strip 1 to 9 (selected, scored and not scored styles), per-tribe sums of scored stations.
- Buttons: **Award seeds** (on when everyone is placed), **Start over**, **Undo last award** (`undoLast` kind `award`; the server voids it and restores the previous values), **Award fruit for this game** (links to Fruits).
- If the server replies `ALREADY_SCORED`, show "Already scored. Undo that award first."
- After Award seeds: confirm with a clear message, clear the form, update the status. Guard against double taps (disable while sending; use a request id).

**Adjust points (new):** the game dropdown has a second group, "Other", with **Adjust points**. It replaces the game form with: tribe tiles (pick one), Add seeds / Take away seeds, a whole number of seeds (at least 1), a required reason (at least 3 characters), a line that previews the tribe's seed total before and after, and **Apply adjustment**. The button is disabled with the reason ("Choose a tribe", "Enter how many seeds", "Add a reason"). Below, "Recent adjustments" (tribe, signed amount, reason, day, time, who) and **Undo last adjustment**. Tribe level only. Adjustments count in the subtotal (before the fruit bonus) and show in Tally. Reference: `MainAdjust.dc.html`.

### 6.4 Fruits (`Fruits.dc.html`)
- Back link to Scores. Switch: **One award** / **Day 4 categories**.
- One award: game, tribe, fruit (grape, apple, watermelon with bonus %), count stepper (1 to 9). A preview line shows the tribe's subtotal, current bonus, bonus after this award and new total. "Award fruit" is disabled with the reason ("Choose a tribe", "Choose a fruit") until valid.
- Day 4 categories: category picker, tap tribes best to worst, each tile shows its place and fruit. "Award fruits" saves 3 awards at once. Start over.
- Recent fruit awards (time, who) and "Undo last fruit award" (`undoLast` kind `fruit`; it shows in Activity as a reversal entry). Day 4 "Award fruits" sends 3 `awardFruits` calls; if one fails, say which were saved and retry only the rest.

### 6.5 Cards (`Cards.dc.html`, `CardsSelected.dc.html`, `CardsResponse.dc.html`, `CardsDesktop.dc.html`)
Flexible play, see section 4. One component, width decides the layout (phone single column; desktop two columns with the round and tribe picker on the left and the play area on the right).
- **Round:** "Round 2 of 3" with three tappable pills (current is filled, a round with plays has a solid outline, an empty one is dashed), and "n of 4 tribes have played". Tapping a pill calls `setCardRound`.
- **Who is playing:** four tribe tiles in a 2 x 2 grid, each showing "Played <card>" or "Not yet this round" for the current round. Tap one to choose. After Send, select the first tribe that has not played this round.
- **Play area:** "<Tribe> plays", then a panel once a card is chosen: card summary, target tiles if needed (or, for a defensive card, the "Which attack is it answering?" list), seed changes (editable numbers; titled "Seed and fruit changes" when a fruit moves, with a non-editable line per tribe such as "+1 apple"), "Recorded as sent by <username>, with the time", **Send this play**, and "Choose a different card". Under it the card list with the All / Power / Attack filter. Each card row shows icon block (green power, blue attack), name, effect text, kind and target, and its wording flag.
- **Fruit cards:** Thorn Trap asks "Which fruit does <target> lose?" (tiles of the fruits the target holds, with counts; preselected when only one). Fruitful Exchange asks "Which fruit do you take?" and "Which fruit do you give?". Photosynthesis needs no picker (1 grape). If a needed fruit does not exist, or the tribe has fewer than 20 seeds for Photosynthesis, a red message says why and the Send button reads "Cannot send this play". Until a fruit is chosen it reads "Choose a fruit first". Design board: `CardsFruit.dc.html`. Fruit holdings come from `getStandings` (`grapes`, `apples`, `watermelons`, which include card fruit changes).
- **After Send:** a status line ("Sent: Living Water played Bird Is Hungry.").
- **Played today:** newest first, with round, time and the seed changes; a response reads "<Tribe> responded with <card>". **Undo last play**. "Full card history is in Tally".
- Errors: `SESSION_EXPIRED` (keep the entry, see section 9), `BUSY` and non-JSON replies (retry with the same `requestId`).

### 6.6 Tally (`Tally.dc.html`)
- Switch: **Seed totals** / **Activity**.
- Totals: Tribes / Groups chips. Ranked rows (rank, "tied", colour bar, name, sub-line, total, bar proportional to the leader). Tap a row to open the breakdown: each game, daily points, card changes, **Adjustments**, "Before fruit bonus", "Fruit bonus" (with "+8% from 1 grape, 1 apple"), finale. Group view: group-scored games only.
- Activity: newest first; each award has an Undo (`undoLast` with `awardId`); filter All / Seeds / Fruits / Cards / Adjust; each entry has title, detail, time and who entered it. Merges game awards, fruit awards and card plays.

### 6.7 Board (`Board.dc.html`, `BoardPhone.dc.html`, `BoardPhoneMenu.dc.html`, `BoardOverlay.dc.html`, `BoardPhoneOverlay.dc.html`)
- **Needs a sign in** like every other screen. Read-only. If a call returns `SESSION_EXPIRED` go to Sign in and return to the Board after.
- One page, two layouts by width. Wide (projector, 1280 x 720): four bars ranked left to right, large seed numbers, name, place, fruits and bonus under each. Narrow (phone): one row per tribe, ranked, with a horizontal bar. Both: "Just in" strip with the latest event of any kind (game award, fruit award, adjustment, card play). Type must stay large enough for a projector (nothing under 20px at 1280 x 720).
- **Refresh** button updates the numbers when tapped. Shows "Updated hh:mm".
- **Live mode (new):** a toggle next to Refresh, off by default. When on, the app asks the backend for new events every 6 seconds (`getLive`, a very small call) and updates itself when something new arrives. It switches itself off after 45 minutes, pauses while the tab is hidden, and the status text reads "Live, checking every 6 seconds". If a check fails, back off (6, 12, 30 seconds) and show "Reconnecting". The Refresh button keeps working. On the projector ask the browser for a screen wake lock while Live is on.
- **Card played overlay (new):** when Live mode receives a card play, dim the screen (about 88% dark), swipe the card in from the right so it slows to rest in the middle (about 1.8 seconds, strong ease-out), then show the tribe banner above ("Living Water plays", or "Living Water responds" for a response; tribe colour) and a small **"Round 2 of 3"** label at the very top (about 24px on the projector, 16px on a phone, not large) and the target and seed changes below. Hold for about 10 seconds or until tapped, then fade. Queue several plays and show them one after another. Only show plays that arrive while Live is on (never replay old events when the page loads or Live is switched on; ignore events older than 60 seconds). Reduced motion: no sweep, just appear. There is no pass, so no pass overlay.
- **Hidden menu (new):** a small pull tab (visible tab 76 x 26, tap area 120 x 44) at the bottom centre. Tap it to slide up the five-tab bar (Scores, Cards, Games, Tally, Board; Board marked current). It closes by itself after about 6 seconds (not while it has focus or the pointer is over it), or when the tab is tapped again, or on Escape. The tab is a real button with `aria-expanded`. The bar is not focusable while hidden. The tab is white with a 1px `#D9DDD0` border and an ink chevron, so it looks joined to the white bar. On the wide layout it is fainter (about 75%) and the bar is at most 640px wide, centred. Respect reduced motion (no slide).

## 7. Architecture

- `core/`: `ApiService` (only place that calls the backend), `AuthService` (token, expiry, sign out), `DraftStore` (keeps unsent entries), config and types.
- `features/<screen>/`: one folder per screen with its components.
- `shared/`: tribe tile, tribe colour pipe, bottom bar, buttons, card face, status pill, empty and error states.
- `domain/`: pure functions with unit tests: `placings`, `presetFor`, `fruitBonus`, `totals`, `resolveRoundEffects`, `groupSums`.
- Retry rules: `BUSY` and non-JSON replies retry with the same `requestId`; keep the `requestId` for the life of one user action.
- API adapters: `HttpApiAdapter` and `MockApiAdapter` behind one interface. Select with an environment flag. The mock holds seeded data that matches the prototype demo (tribe totals 529, 449, 384, 381 etc. are demo numbers only).
- Loading, empty and error states for every screen. Network errors: say what failed and offer Try again; never drop the user's entry.

## 8. Backend contract (v1, agreed with the backend session)

Names below are final unless marked OPEN. The Apps Script (`Code.gs`) is written to match this contract.

### Transport
- One URL: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`. The ID exists only after deploy: keep it in the Angular environment config. The backend redeploys as a NEW VERSION of the same deployment, so the URL does not change.
- **Writes and signed-in reads:** `POST`, `Content-Type: text/plain`, body is a JSON **string** `{ action, token, requestId, ... }`. No custom headers (no `Authorization`; it breaks CORS). The token goes in the body. In Angular: send the body as a string, `responseType: 'text'`, no `withCredentials`, then `JSON.parse` the reply.
- ~~Public Board read~~ (changed in v1.1): the Board now needs the token. `getStandings` becomes a POST with the token (see "v1.1 changes" below).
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
| `getConfig` | POST | none | `day`, `tribes[{tribeId,name}]`, `groups[{groupId,tribeId,name}]`, `games[{gameId,day,category,parentId,rowType,mode,name,sort,scored}]`, `presets[{gameId,mode,place,seeds}]`, `fruitRates{grape,apple,watermelon}`, `cardDefs[{card,kind,targetType,timing,effectText,notes,wording}]` |
| `getStandings` | POST (was public GET, see v1.1) | none | `updatedAt`, `day`, `tribes[{tribeId,name,games,daily,cards,subtotal,grapes,apples,watermelons,multiplier,fruitBonus,finale,total,rank,position,gap}]`, `latestEvent{type,at,by,label}` or `null` |
| `getTally` | POST | `activityLimit?` (default 50) | the same tribe fields as `getStandings`, plus `games[{gameId,name,day,category,mode,scored,tribePts{T1..T4},groupPts{T1A..T4B} or null,awardedBy,awardedAt}]` and `activity[{type,at,by,label,refId}]` |
| `setDay` | POST | `day` (1 to 4) | `day` |
| `awardSeeds` | POST | `gameId`, `results[{entityId,seeds}]` | `awardId`, `gameId`, `mode`, `tribeTotals`, `game` (with new `scored`) |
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
- **undoLast** never deletes.
  - `award`: restores the game's previous values, marks the award Voided and logs a reversal. `awardId` lets the Activity list undo a specific award.
  - `fruit`: appends a negative-count row, so Activity shows a **reversal entry**.
  - `round`: voids the round's plays and effects.
  - Nothing to undo: `CONFLICT` reason `NOTHING_TO_UNDO`.
- **awardFruits** takes one tribe, one fruit and a count. The Day 4 "Award fruits" button sends 3 calls (one per awarded place, each with its own `requestId`). Send them in order; if one fails, show which were saved and let the user retry only the rest.
- **Cards (SUPERSEDED by v1.1 below: hands, draws and pending rounds are retired; keep for the unchanged parts such as wording):**
  - 3 actions per tribe per day are enforced (`CONFLICT` reason `ACTION_LIMIT`; a pass does not count).
  - Attack limits (1 per day, no same target twice, 10% loss cap) are provisional and **not enforced** by the server. Timing windows are not enforced either: the app shows them.
  - `chooseCard` replaces the tribe's Pending play in the open round. A pass is stored as the card `"(pass)"`. `clear: true` removes the choice. The play must use a card in that tribe's hand for the day, and a card already played cannot be played again (`CARD_ALREADY_PLAYED`).
  - Pending plays have no seed effects. **The app computes suggested seed changes** from card rules (percentage bases are undecided, so the rules live in the app); the game master edits them at review; `submitRound` stores the final `seeds` and the `suggestedSeeds`.
  - Blocks (Shield of Faith, Living Water) are ordinary plays. At review, the blocked attack's effect row gets `seeds: 0` and `blockedBy` set to the blocking play's id.
  - `submitRound` needs all 4 tribes to have a play (card or pass), otherwise `NOT_READY`. All plays become Applied together; the round records who submitted it and when. A closed round: `ROUND_CLOSED`.
  - `drawHand` is refused if that tribe already has cards for the day (`ALREADY_DRAWN`). The draw is 3 random cards without repeats from cards with `inDeck`; cards whose wording is pending are excluded by default. `overwriteCard` records who changed it and the old and new card, and is refused if that card was already played.
- **Sign in:** username + 4-digit PIN. The token lasts 5 days (120 hours) from sign in. `WRONG_PIN` returns `triesLeft`. After 10 wrong PINs the account locks (`LOCKED`) until an organizer clears it in the sheet: no timer, even the right PIN is refused. A successful sign in resets the count. Every change is stamped with the username.

### Error codes
`WRONG_PIN` (with `triesLeft`), `LOCKED`, `UNKNOWN_USER`, `SESSION_EXPIRED` (missing, expired or revoked token: go to Sign in and keep what the user was entering), `FORBIDDEN` (inactive account), `VALIDATION`, `CONFLICT` (with `reason`: `ALREADY_SCORED`, `ALREADY_DRAWN`, `ACTION_LIMIT`, `CARD_ALREADY_PLAYED`, `ROUND_CLOSED`, `NOTHING_TO_UNDO`, `NO_FRUIT`, `NOT_ENOUGH_SEEDS`), `NOT_READY`, `BUSY`, `SERVER`.

### Board
`getStandings` alone is enough for the Board. It returns per-tribe fruit counts, subtotal, bonus, total, rank (ties share a rank), the latest event of any kind and `updatedAt`. The script may cache for up to 10 seconds but drops the cache on every write, so a manual Refresh after an award shows the new data. **No constant polling.** v1.1 adds an opt-in Live mode (see below) that polls only a tiny `getLive` call, only while switched on.

### Changes to the screens caused by this contract
- Tally Activity gets a per-award **Undo** and fruit undo shows as a reversal entry.
- Scores shows the "Already scored" state from `scored`.
- Round review uses app-computed suggested seeds that the game master edits.
- `chooseCard` needs the slot, plus pass and clear.
- Cards with pending wording show "wording pending".
- `BUSY` and non-JSON replies retry with the same `requestId`.
- Day 4 fruit award is 3 separate calls (see above).

### v1.1 changes (PROPOSED 2026-12-16: the backend session must confirm)

**1. Everything needs a token.** `getStandings` is now a POST with the token. The public GET is retired. The Board uses the same sign in as everything else. The token lasts 5 days for everyone, so the projector device signs in once for the whole camp. Because a lost phone's token also stays valid for 5 days, an organizer must be able to revoke it (set the user inactive: `FORBIDDEN`).

**2. Adjustments.**

| Action | Request fields | Response `data` |
|---|---|---|
| `adjustPoints` | `tribeId`, `delta` (non-zero integer), `comment` (required, 3 to 200 characters) | `adjustmentId`, `tribeId`, `delta`, tribe totals |
| `undoLast` | `kind: "adjustment"`, `adjustmentId?` | `undone{kind,id}` (marks it Voided and logs a reversal; nothing is deleted) |

- Standings and Tally tribe fields gain `adjustments`, and `subtotal = games + daily + cards + adjustments`. The fruit bonus applies to that subtotal (to confirm).
- Activity entries of type `adjustment` carry the comment, who and when. `latestEvent.type` can be `adjustment`.

**3. Cards: physical cards, turn-based play.** These replace the hands and the pending-round flow.

| Action | Request fields | Response `data` |
|---|---|---|
| `getCardDay` | `day?` | `day`, `round` (the current round set by hand), `rounds` (3), `plays[{playId,round,tribeId,card,targetTribeId,respondsToPlayId?,enteredBy,enteredAt,status,effects[{tribeId,seeds,suggestedSeeds,fruit?,fruitDelta?}]}]` |
| `setCardRound` | `day?`, `round` (1 to 3) | `round` |
| `playCard` | `tribeId`, `card`, `targetTribeId?`, `respondsToPlayId?`, `effects[{tribeId,seeds,suggestedSeeds,fruit?,fruitDelta?}]` | the play row |
| `undoLast` | `kind: "play"` | `undone{kind,id}` (voids the latest play and its effects, including fruit changes) |

- Retired for the app: `getHands`, `drawHand`, `overwriteCard`, `getRound`, `chooseCard`, `submitRound`; the reasons `ALREADY_DRAWN`, `CARD_ALREADY_PLAYED`, `ACTION_LIMIT`; the `inDeck` field. The app does not track what tribes hold.
- `getConfig` adds `cardRoundsPerDay` (3) and `tokenHours` (120). There is no turn order.
- `playCard` takes effect immediately and is stamped with the current round. There is no pass, no turn order and no limit on plays per round.
- A response play has `respondsToPlayId` pointing at an earlier play of the same day. Its effects are normal rows (the app suggests the reverse of the attack).
- The app still works out the suggested seeds (base decided: current subtotal excluding fruit); the game master edits them; the server stores both.

**4. Live feed for the Board.**

| Action | Request fields | Response `data` |
|---|---|---|
| `getLive` | `sinceEventId?` | `eventId` (latest), `events[{eventId,type,at,by,label,play?}]` (newest 10 after `sinceEventId`) |

- `play` (for card events) has `playId`, `tribeId`, `card`, `targetTribeId`, `blockedBy`, `effects[{tribeId,seeds}]`, so the overlay needs no second call.
- Without `sinceEventId` it returns only the latest `eventId` and no events, so a fresh page never replays old plays.
- It must be very cheap: no lock, answer from a cached counter when nothing is new. The app calls it every 6 seconds only while Live mode is on, then calls `getStandings` once when events arrive.

### v1.2 changes (PROPOSED 2026-12-17: the backend session must confirm)
- **Remove Rocky Ground:** drop `activeFlags`, `consumeFlags`, `rockyGroundFactor`, effect `flag`, and the `FLAG_ALREADY_USED` reason.
- **Fruit from cards:** a `playCard` effect row may carry `fruit` (`"grape" | "apple" | "watermelon"`) and `fruitDelta` (a signed integer, usually +1 or -1) next to `seeds`. Fruit counts in `getStandings` / `getTally` (`grapes`, `apples`, `watermelons`) and the fruit bonus include them. `undoLast` kind `play` reverses the fruit rows as well. The Activity entry for the play lists the fruit changes.
- **Server checks on `playCard`:** a fruit row with a negative `fruitDelta` is refused with `CONFLICT` reason `NO_FRUIT` if that tribe does not hold that fruit (counting earlier plays). Photosynthesis (`card` `Photosynthesis`) is refused with `CONFLICT` reason `NOT_ENOUGH_SEEDS` if the tribe's subtotal before fruit bonus is under 20. The app blocks these first, so the server check is a safety net.
- **`todaySeeds`:** `getStandings` and `getCardDay` return per tribe `todaySeeds` = game seeds and daily points entered today (voided rows excluded; not cards, adjustments or fruit bonus). The app uses it for Good / Better / Best Soil and Small Wither.
- **`cardDefs`:** the 13 cards in `data/cards.json`; `wording` is `"ok"` for all. Remove `inDeck`.

## 9. Sign in, token and drafts
- Keep the token and its expiry in storage; clear on expiry. Check expiry before writes and handle `SESSION_EXPIRED` from the server anyway.
- Keep drafts (for example the half-entered Scores order and seeds) in `sessionStorage` keyed by screen, so a forced re-sign-in loses nothing.
- Signing out clears the token but not the draft until it is submitted or discarded.

## 10. Build order (with checks)
1. Project skeleton: routes, tokens, fonts, shared pieces, mock adapter. Check: every route renders with mock data.
2. Board (phone and projector) against `getStandings`. Check: manual refresh works, no timers while Live is off.
3. Tally: totals, breakdowns, Activity.
4. Welcome and Sign in with all three states and the draft keeping. Check: expiry returns to the same entry.
5. Scores: order, presets, ties, edits, group mode, Amazing Race stations, award and undo.
6. Fruits: one award and Day 4 categories, undo.
7. Cards: draw, override, rounds, review, submit.
8. Test with the real sheet: two or three people awarding at once; slow network; phone browser; projector.
9. Dry run of a full camp day.

Priority if time runs short: Board, Tally, Sign in and Scores first. Cards can run on paper with game masters typing card seed changes in Scores until step 7.

## 11. Testing
- Unit tests for everything in `domain/`: ties and competition ranking, presets per position, edit that only applies at its position, fruit bonus (example: 3 grapes + 1 apple on a subtotal of 100 gives a multiplier of 1.18 and a bonus of +18 with the sheet's own placeholder rates of 5%, 3%), totals, group sums, round effects with a shield.
- Component tests for Scores (order, ties, disabled states), Cards (round readiness) and Sign in (tries, lock, expiry).
- A smoke test that runs through the whole flow on the mock adapter.

## 12. Accessibility and copy
- Labels on every control; state announced for toggles (`aria-pressed`), live status for success and error messages.
- Plain words. Name an action the same everywhere ("Award seeds", "Award fruit", "Submit round"). Errors say what went wrong and what to do.

## 13. Deployment
Build to static files and host on any static host (for example GitHub Pages). Set the backend URL in an environment file. Every page except Welcome and Sign in requires sign-in. Keep a paper backup plan in case the church Wi-Fi fails. The whole app, including the Board, needs a sign in.

## 14. Do not
- Do not store or hard-code rankings, PINs or tokens in source.
- Do not poll the backend. Refresh only on a button tap or an explicit action.
- Do not add custom headers to backend calls.
- Do not invent card wording for cards marked "Wording to confirm" or "Rewrite needed".
- Do not use tribe colours for anything but tribes.

## 15. Open decisions (keep easy to change)
- Real group names; which games are group-scored.
- Real fruit bonus percentages; fruit caps per tribe or per day; which games besides Day 4 give fruit; ties in a Day 4 category; whether a game master can change the fruit for a place.
- Real card artwork (the icons are placeholder line drawings) and timing values.
- - Final colours; whether the logo gets a transparent background.
- The Games tab (placeholder).
- ~~Carry-over~~ no longer applies: cards are physical and the app does not track hands.
- Card limits the server does not enforce yet (attack limits, timing windows): decide whether the app should warn.
- ~~Turn order~~ decided: not fixed, rounds set by hand.
- Responses are plays with `respondsToPlayId`.
- ~~Projector token~~ decided: 5 days for everyone.
- ~~Pass overlay~~ decided: no pass. The overlay stays about 10 seconds.
- Limit on the size of a single points adjustment, and whether adjustments count before the fruit bonus (now: yes).

### Decided in the app build (v1.1, 2026-12-16; the backend should confirm the starred ones)
- \* `getLive` card events: the app also reads `play.round` (for "Round 2 of 3") and `play.respondsToPlayId` (for "responds"). Without them the overlay leaves out the round label and says "plays".
- \* Activity entries: the app reads an optional `day`. Adjustment entries carry `tribeId`, `delta` and `comment`. An entry that was undone carries `voided: true`, so "Recent adjustments" leaves it out. Card plays have activity type `card`.
- \* `undoLast { kind: "adjustment" }` takes `adjustmentId` to undo a specific one. "Last" means the latest row written, not the latest timestamp.
- The server's `card` field is the card name. The two defensive cards are matched through the `cards.json` ids (`shield`, `reap`).
- Sign out sits in a line at the bottom of every working screen ("Signed in as Grace. You will be signed out on Tue 1 Jan, 21:30.") and on Sign in when you are already signed in. The Board has no sign-out of its own.
- The wide layout starts at 900px: Board menu (fainter tab, 640px bar), Live status wording, wake lock, and the two-column Cards page.
- Tally Activity: undo (reversal) entries show only under All.
- Cards: changing the round clears a half-entered play (as in the prototype). The overlay reuses the Cards card face, scaled up on the projector.
- Adjustment reason: the field stops at 200 characters.
- 13 cards (2026-12-17): the app matches a card by its `cards.json` name or id, and also by the name with a trailing tag removed ("Good Soil (+5%)" -> "Good Soil"), because the backend card list writes the tag after some names.
- Living Waters' base counts the tribe's negative seed effects from today's attack plays that are not undone. Responses, power cards (such as Photosynthesis) and lost fruit are not counted (decided 2026-12-17).
- Small Wither: only the target loses seeds (10% of its `todaySeeds`); nobody gains them.
- Reap What You Sow: the panel shows "Which attack is it answering?" first, then "Choose the tribe that receives the same attack."
- Cards no longer show a wording tag (all wording is final). `wording` stays in the contract.
- The mock's demo plays use current cards (Good Soil, Rains of Blessings, Thorn Trap) with the same totals. Rocky Ground and all flag code are removed from the app and the mock (v1.2).
- v1.2 fruit cards (2026-12-17):
  - Shield of Faith and Reap What You Sow also reverse fruit (decided): the responder gets back each fruit the attack moved, and the attacker (Shield) or the chosen tribe (Reap) gets the same change the responder had. If that tribe does not hold the fruit, the play is blocked: "<Tribe> has no <fruit> to lose. This play cannot be sent."
  - Effect rows: a fruit change goes on the tribe's seed row when it has one (Photosynthesis: `seeds: -20, fruit: "grape", fruitDelta: 1`), otherwise on its own row with `seeds: 0`. Fruitful Exchange sends four fruit rows.
  - The app reads `todaySeeds` from `getStandings` (not `getCardDay`). The mock counts the current camp day's game and daily rows.
  - The mock's Activity label adds the fruit changes in brackets ("Mighty Wind played Thorn Trap on Firm Foundation (Firm Foundation −1 grape, Mighty Wind +1 grape)"). The Cards log and the Board overlay list them too.
  - Fruit pickers show "Grape (+5%)" and "<Tribe> holds n" as white tiles with an ink border when chosen, as in the design.
