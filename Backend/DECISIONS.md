# Backend decisions (read this before changing anything)

Church youth camp scoreboard, 4D3N, Dec 27-30, about 30 youths, "Seed Collection" game (Mark 4, the sower). The backend is a Google Sheet ("Groupings & Points 2026") plus an Apps Script web app (`Code.gs`). The Angular app is the front end. Last updated 2026-12-20.

## How to work on this folder
- `Code.gs` is pasted by hand into the Sheet's Apps Script editor. Nothing here updates the live backend by itself. After a change: paste, then Deploy, Manage deployments, pencil, New version (never "New deployment", it changes the URL).
- Run the tests before and after any change: `cd test && node run.js`. They run `Code.gs` against an in-memory mock of the Sheet and Apps Script. They have not been run against real Apps Script yet.
- If the mock's Sheet layout and the real Sheet differ, the tests prove nothing. Keep `test/mock.js` in step with the Sheet (tabs, column names, formulas).
- The Sheet's layout is part of the contract. The script finds tabs and columns by name. Never rename a tab or a column or insert a column.
- Only one session edits this folder. The front end asks for backend changes with a change request, not by editing `Code.gs`.

## Scoring
- Everything is **seeds**. Fruits give no seeds: they are **additive multipliers**.
- `subtotal = games + daily + cards + adjustments`. `multiplier = 1 + peaches x 5% + strawberries x 3% + oranges x 1%` (locked 2026-12-20, in Settings L:N). `fruitBonus = ROUND(subtotal x (multiplier - 1))`. `total = subtotal + fruitBonus + finale`. Finale awards are added after the multiplier and are not multiplied.
- Scores are entered as **points, not ranks**, so one game can give more than another. Presets hold suggested points per place; they are blank for now.
- Games are kept as **fine rows**: the Amazing Race has 9 stations under one container row (the container is never scored itself). The cheer competition is one row per day. The skit has its own scoring.
- A game is scored per tribe by default (`mode = tribe`). A group-scored game takes seeds per group (T1A, T1B, ...) and a tribe's score is its two groups added. Group-scored so far: Day 1 Mass Game (`D1_MASS`, decided 2026-12-26; its Presets have 8 places, 60 down to 25 in steps of 5, so a tribe's two groups add up to roughly the old tribe scale). Others are still undecided.
- Fruits follow the camp doc (Overall Game Play, 2026-12-27): no main game gives fruit. The cheers on Days 1 to 3 give 1st a peach and 2nd a strawberry; spiritual engagement on Day 2 gives workshop peaches and oranges during Service 2 (the Day 2 discipline award is dropped); Photosynthesis turns 50 seeds into an orange; Thorn Trap and Fruitful Exchange move fruit. There is no Day 4 fruit judging. Cheer seeds (Presets 60/50/40/30, like a mini game, every day) are entered on Scores; camp comm plans to award them on Day 1 only. The app records cheer fruit against the day's cheer row and other fruit with no game and the reason in the note (`awardFruits` already allows both, so no backend change).
- Ties: tribes with equal totals share a rank. For leaderboard order the tie goes to more game seeds, then the lower tribe number. This is a placeholder.

## One Ledger (decided 2026-12-20)
- Every change to seeds or fruit is **one row in the `Ledger` tab**. Points (per-game view) and Standings are formulas over it. Reason: one place to see everything over time per tribe, hand fixes show up in totals, undo only voids rows, and every write is one append.
- Cost accepted: you cannot type a score into the Points grid. Correct by voiding a row and adding a new one, or add a plus or minus row.
- Never delete or sort Ledger rows. Cancel a row by setting `status` to Voided (blank counts as Active).
- An app overwrite voids the old row and writes a new one whose `supersedes` points at it. Undoing the overwrite brings the old row back. Undoing an award that a later overwrite replaced is refused (`LATER_AWARD_EXISTS`).
- Hand edits do not create feed events, so phones see them on the next `getStandings`.
- Old design (separate Fruits, Adjustments, PlayEffects, Awards tabs) was removed. It lives in git history only.

## 2026-12-26 changes
- Fruits renamed: Peach 5% (was Grape), Strawberry 3% (was Apple), Orange 1% (was Watermelon). API fields are now `peaches`, `strawberries`, `oranges`, and `fruit` values are `peach | strawberry | orange`. Sheet: Settings L:N, Standings columns H:J, Ledger `fruit` values and its dropdown.
- Card amounts: Storms 30 (was 15), Photosynthesis converts 50 seeds (was 20), Rains of Blessings +50 (was +8; the card name is now "Rains of Blessings (+50)"). These live in CardDefs text; the app supplies the suggested seeds, the backend does not hard-code any amount.
- Card amounts in the Sheet (2026-12-27): CardDefs has two columns at the end, `amount` and `fruit`, which `getConfig.cards` passes through so camp comm can change card values without a code change. Values from the camp doc: Storms 20, Small Wither 15%, Living Waters 100% of seeds lost to attacks today, Photosynthesis 25 seeds for a peach, Rains 50, Bird 5%, Soil 5/10/15%. A blank or wrong cell falls back to the app's default (`domain/card-play.ts`), and every suggested number stays editable before a play is sent. A hand edit clears the config cache (onEdit); phones pick it up when the app is opened again.

- Amazing Race total placing (2026-12-26): new game `D3_RACE_TOTAL` ("Amazing Race: Total Placing", day 3, scored per tribe, presets 160 / 130 / 100 / 70 from the planning doc). It is a normal item, not a child of the `D3_RACE` container, so the app can score only this and skip the 9 stations. Use the total or the stations, not both, or the Race is counted twice. The station rows and their presets (18 / 14 / 11 / 8) stay in the Sheet unused.

## Cards
- Cards are **physical**. The app only records plays. There is no hand tracking, no stock (a card can come back), no turn order and no pass.
- Up to 3 rounds per day, and the current round is set by hand (CardDays). A play is stamped with the day's current round.
- A play applies **immediately**. A response is an ordinary play with `respondsToPlayId` (Shield of Faith, Reap What You Sow). Target rules follow the card's `targetType`, responses included.
- Rocky Ground and all flags are **removed completely**; requests that send them are refused.
- Fruit can never go below 0 (`NO_FRUIT`). A play that spends seeds to gain a fruit (Photosynthesis) needs enough subtotal (`NOT_ENOUGH_SEEDS`); the check is on the effect row, not the card name.
- Undoing a play that has responses is refused (`HAS_RESPONSES`) unless `voidResponses:true`.

## Sign-in and security
- Everything except `signIn` needs a token, including the projector's `getStandings`. The `/exec` URL is public (it is in the front-end code), so the token check is the only protection. The Sheet's General access must stay **Restricted**.
- Username plus PIN. Usernames ignore **case and all spaces** (CR7, 2026-12-20): the key is `username.replace(/\s+/g,'').toLowerCase()` on both sides, so "Grace Tan" in the Sheet matches "gracetan" from the app. Two Users rows with the same key are the same account, and `checkSetup` reports them. A PIN is 4 to 12 characters.
- PINs are typed into `Users.new_pin`, then Camp menu, Apply new PINs. The script stores a salted hash (salt plus a secret kept in Script Properties) and clears `new_pin`. Never delete the secret: every PIN would stop working. The same secret protects the session token hashes.
- 10 wrong PINs lock the account until an organizer clears `locked` and sets `failed_attempts` to 0 (or applies a new PIN). Locking is stored in the Sheet.
- A sign-in lasts 120 hours (`token_hours`) for every user, including the projector. Revoke with Users `active` = FALSE, Sessions `revoked` = TRUE, or Camp menu, Sign everyone out.
- There are no roles: every signed-in user can call every action. Security is kept light on purpose (youth camp).

## Transport and reliability
- `POST` with `Content-Type: text/plain` and a JSON string body (avoids the browser preflight request that Apps Script web apps cannot answer). Replies are HTTP 200 with `{ok, data}` or `{ok:false, error}`. A non-JSON reply means a server error, so the app shows "Reconnecting".
- Every write carries a `requestId`. A repeat returns the original reply with `replayed:true` (6 hour cache, with the AuditLog as a backstop). Writes run under a script lock; a timeout answers `BUSY`.
- Live updates: the `Events` tab plus a cached latest event id, so `getLive` reads no sheet when nothing changed. Apps Script's daily web-app limits are not published. The app's Live mode switches itself off after 15 minutes and the Board refreshes standings every 10 minutes when Live is off, so the soak test the day before camp is 15-minute Live sessions on every device plus an idle Board.

## Resetting test data
- Camp menu, Reset camp data (for testing): asks you to type RESET, then clears Ledger, CardPlays, Events and AuditLog rows, sets card rounds and `current_day` back to 1, and clears the script's cached latest event id. It keeps Users (and PINs), Sessions, Settings, Presets, CardDefs, Points and Standings.
- Do not clear Events by hand: the script caches the latest event id for hours, so open phones would stop updating. If a phone's `sinceEventId` is ahead of the server, `getLive` answers `truncated:true` so the app reloads.

## Still open
- Real group names (they are placeholders "Group A/B"), and which games are group-scored.
- Presets seed values, the tie rule, and whether `setDay` is an app button or a hand edit in Settings.
- Shapes of `getTally`, `awardFruits`, `getFeed`, `setDay` and `awardSeeds` were checked by the front end against Code.gs on 2026-12-20; recheck against live replies.
- Create the real accounts, deploy, and run the two-phone test and the 15-minute Live sessions plus idle Board on real Apps Script.
