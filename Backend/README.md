# Camp Scoreboard: backend setup (Google Sheet + Apps Script)

Backend for the youth camp scoreboard (see DECISIONS.md for the why, CONTRACT.md for the API) (contract v1.4, 2026-12-20). The database is the Google Sheet "Groupings & Points 2026". A small Apps Script web app is the only thing that reads and writes it. The Angular app talks to the script over HTTPS and never touches the Sheet.

```
Angular app  --POST-->  Apps Script web app (/exec URL)  --reads/writes-->  Google Sheet
```

Cost: $0. Nothing to host except the static Angular build.

## 1. What is in this folder

| Path | What it is |
|---|---|
| `Code.gs` | The whole backend. Deployed by `.github/workflows/deploy-backend.yml` on every merge to `main` that changes it (see the main README, Deploy). Pasting it into the editor by hand is only for first-time setup. |
| `appsscript.json` | The script's manifest (time zone, V8, web app access). Pushed with `Code.gs`. |
| `README.md` | This file. |
| `test/` | A test harness that runs `Code.gs` against an in-memory copy of the Sheet. Not needed for setup. |

The API contract (action names, fields, error codes) is `claude/backend-contract-v1.1.md` in the Claude project (it is the v1.3 contract; the file name is old).

## 2. The Sheet tabs (do not rename tabs or columns)

The script finds tabs and columns by name. Renaming one breaks it. The first tab, **Guide**, explains the colours and how to fix things by hand.

| Colour | Tab | Purpose |
|---|---|---|
| Black | Guide | Where to edit by hand, and the tab colour legend. |
| Orange (live) | **Ledger** | The one list of every change: game, daily and finale seeds, card effects, adjustments and fruit awards. One row each. Standings and Points are added up from it. |
| | CardPlays | Who played which card on whom, and which play it answered. Its seed and fruit effects are Ledger rows (`batch_id` = the play id). |
| | CardDays | The current card round for each day. |
| Green (computed) | Points | The per-game view: one row per game, with each tribe's or group's seeds added up from the Ledger. Formulas only. |
| | Standings | Formulas per tribe: games, daily, cards, adjustments, fruit bonus, finale, total, rank. |
| Blue (setup) | Settings | Current day, sign-in hours (`token_hours`, 120), PIN tries, card rounds, tribes, groups, fruit bonus percentages. |
| | Presets | Default seeds per place for each game. |
| | CardDefs | The 13 cards. No stock is tracked: a card can be played again and again; every play is logged. |
| | Users | Accounts: `username` (ignores case and spaces), `display_name`, `new_pin` (type a PIN here, it is cleared once applied), `salt` and `pin_hash` (filled by the script), `active`, `failed_attempts`, `locked`. |
| | Sessions | Sign-ins (only a hash of each token): `expires_at`, `revoked`, `device`. |
| Grey (logs) | Events, AuditLog | Written by the script. Do not edit them. |
| | Grouping | Camper roster template. The script never reads it. |

### The Ledger

One row per change. Columns: `entry_id, timestamp, day, category, game_id, batch_id, tribe_id, group_id, seeds, fruit, fruit_count, status, entered_by, note, suggested_seeds, supersedes`.

- `category` is game, daily, finale, card, adjustment or fruit. `tribe_id` is always filled; `group_id` is only for group-scored games.
- `status` is Active or Voided. A blank status counts as Active, so a row typed by hand needs only day, category, tribe_id and seeds (or fruit and fruit_count).
- To cancel a row set it to Voided. To correct one, void it and add a new row. Never delete or sort rows once camp starts.
- An app overwrite voids the old row and writes a new one whose `supersedes` points at it; undoing the overwrite brings the old row back.
- The previous version of the backend (separate Fruits, Adjustments, PlayEffects and Awards tabs) is kept as `Code.before-ledger.gs` for reference only.

Formula cells (all of Points and Standings) must not be typed over.

## 3. One-time setup

### 3.1 Check the Sheet
1. Open the Sheet and click Share. Under General access it must say **Restricted**. Add only the organizers who need to edit.
2. In Settings, check `current_day`, `token_hours` (120) and `max_pin_tries` (10).

### 3.2 Add the script
1. In the Sheet, click Extensions, then Apps Script.
2. Delete the placeholder code, paste all of `Code.gs`, and click Save.

### 3.3 Give the script permission
1. In the function dropdown choose `checkSetup` and click Run.
2. The first run asks for permission. Click Review permissions, choose your account, then Advanced, then "Go to (project name) (unsafe)", then Allow. The warning appears because the script is your own and has not been through Google's review.
3. It will list the empty Users tab as a problem. That is expected until the next step.
4. Reload the Sheet. A **Camp** menu appears next to Help.

### 3.4 Create the accounts and PINs
1. In the Users tab, type one row per person. Fill `username`, `display_name`, `new_pin` and `active` (TRUE). Leave `salt` and `pin_hash` empty. The first three columns are plain text, so a PIN like 0123 keeps its zero.

| username | display_name | new_pin | salt | pin_hash | active | failed_attempts | locked |
|---|---|---|---|---|---|---|---|
| alex | Alex | 4821 | | | TRUE | 0 | FALSE |

2. Click **Camp, then Apply new PINs** (or run `applyPins` in the Apps Script editor). The script scrambles each PIN with a random salt and a secret kept in Script Properties, saves only the scrambled version, and **clears `new_pin`**. The secret is created the first time you run it. Never delete it: without it every PIN stops working.
3. Check the Users tab: `new_pin` is empty and `salt` and `pin_hash` are filled.
4. User names ignore case and spaces, so "Wei Ling" and "weiling" are the same account (don't add both). A PIN is 4 to 12 characters. Give the projector its own account, and add one spare account.

**Add or change a PIN later (also unlocks the account):** type the new PIN in `new_pin` on that person's row and click Camp, then Apply new PINs. It also resets `failed_attempts` and `locked`.

### 3.5 Check everything is in place
Choose `checkSetup` and click Run. It lists any missing tab, missing column or missing setting in the log (View, then Logs, or Executions). Fix anything it lists.

### 3.6 Deploy as a web app
1. Click Deploy, then New deployment. Click the gear next to "Select type" and choose Web app.
2. Description: `camp scoreboard v1.4`.
3. **Execute as: Me.** **Who has access: Anyone.**
4. Click Deploy and copy the Web app URL. It ends in `/exec`.
5. Put the URL in the Angular environment file as `apiUrl`.

### 3.7 Updating the code later
Saving the script does **not** update the live web app. After any change:
1. Deploy, then Manage deployments.
2. Click the pencil on the existing deployment.
3. Version: **New version**, then Deploy.

Do not use "New deployment" for updates, because it creates a different URL.

## 4. Security: what to know

- The `/exec` URL is not secret. It is visible in the front-end code. It is not the Sheet's address and gives no access to the Sheet.
- The script runs as you, so its checks are the only protection. **Every call except `signIn` needs a valid token**, including the Board's `getStandings`. The old public GET is gone.
- A token lasts 5 days (`token_hours`). A lost phone stays signed in until the token expires, so use the revoke steps in Section 6.
- No names of youths are ever returned. The Grouping tab (the roster) is never read.
- Sign-in is username plus PIN. After 10 wrong PINs the account locks until an organizer unlocks it (Section 6). A short PIN is weak by nature, so the lock and the secret are what protect it. PINs are stored scrambled (salt plus a secret that is not in the Sheet), so a copy of the Sheet does not reveal them. A PIN is readable only for the moment between typing it in `new_pin` and clicking Apply new PINs.
- A stranger who guesses a username can lock that account by typing 10 wrong PINs. Use usernames that are not obvious and keep one spare account.
- Anyone who can edit the Sheet can edit the script and read Script Properties. Share edit access only with organizers you trust.
- Text that begins with `=`, `+`, `-` or `@` (for example an adjustment comment) is stored as plain text, so it cannot become a formula.
- The Live feed polls often. Do not post the app link publicly.

### Resetting between tests
Camp menu, then **Reset camp data (for testing)**, then type RESET. Use it as often as you like while testing, and once more the day before camp. It keeps Users, Sessions, Settings, Presets and CardDefs.

## 5. During camp

- **Day change:** a game master uses the app's day control, or edit `current_day` in Settings.
- **Card round:** the app's round control sets it (the CardDays tab shows it).
- **Check a number:** Standings is computed by formulas. AuditLog shows every change and who made it.
- **Undo:** use Undo in the app. Do not delete rows in the log tabs (ids are numbered by row).
- **Do not** type into grey formula cells, rename tabs, or delete rows.
- **Manual edits to Users, Sessions or Settings** take effect straight away (the script clears its caches when you edit by hand). Hand edits to the Ledger can take up to 10 seconds to show on the Board, and they do not appear in the live feed.

## 6. Locked phones, locked accounts, revoking access

**Unlock an account** (after 10 wrong PINs): open Users, clear `locked`, set `failed_attempts` to 0.

**Reset a forgotten PIN or unlock an account:** type a new PIN in `new_pin` and click Camp, then Apply new PINs.

**A phone was lost, or someone should lose access** (every later call returns `FORBIDDEN`, even with an unexpired token):
- One person: Users tab, set `active` to FALSE. They also cannot sign in again. Set it back to TRUE to restore.
- One device: Sessions tab, set `revoked` to TRUE on that row (the `device` and `username` columns help find it).
- Everybody: run `revokeAllSessions` from the editor, or set `revoked` to TRUE down the whole Sessions column. Everyone signs in again.

On the Live feed the change can take up to 60 seconds; on every other call it applies at once.

## 7. If the Wi-Fi or the script fails

- Keep the paper backup: a printed score sheet per game with the four tribes and a column for seeds. Enter everything into the Sheet afterwards.
- If the app shows errors but the Sheet is fine, check Deploy, then Manage deployments, and confirm the deployment is active with "Execute as: Me" and "Anyone".
- If every call returns an HTML page instead of data, the URL in `apiUrl` is wrong, the deployment was replaced, or a Google quota was hit. The app should show "Reconnecting" and retry more slowly.
- Errors are listed under Executions in the Apps Script editor.

**Quotas:** Google's quota page lists limits for triggers and services, but I could not find a published daily request limit for web apps. Before camp, run 15-minute Live sessions on all devices plus an idle Board (the app turns Live off after 15 minutes) and check Executions for failures. Quota errors show as "Service invoked too many times" or "Service using too much computer time for one day" in the log.

## 8. Test checklist (two phones, before camp)

Use two phones signed in as two different game masters. Test on mobile data and on the church Wi-Fi.

**Sign-in and access**
- [ ] Sign in on both phones. A wrong PIN shows the tries left.
- [ ] The Board needs a sign-in too (no public page).
- [ ] Set the second phone's user `active` to FALSE: its next tap goes back to sign-in. Set it back to TRUE.
- [ ] Ten wrong PINs on a test account lock it; clearing `locked` and `failed_attempts` unlocks it.

**Scores**
- [ ] Phone A awards a game. Phone B cannot award the same game ("already scored").
- [ ] A group-scored game adds up by tribe (set one game's `mode` to `group` to test, then set it back).
- [ ] Undo on phone A restores the previous values.
- [ ] Adjust points with a comment, then undo it. The total and the feed follow.

**Cards (change the round by hand)**
- [ ] Play two tribes in the same round, in any order.
- [ ] A Shield of Faith response to an attack, and a Reap What You Sow with a target.
- [ ] Photosynthesis, a Thorn Trap and a Fruitful Exchange: the fruit counts and the bonus change, then undo each and they come back.
- [ ] A play that would take a fruit below 0 is refused.
- [ ] Undo a play. Undoing an attack with responses asks first.

**Live feed**
- [ ] Turn Live on at the Board. A play on phone A shows up on the Board within about 10 seconds.
- [ ] Airplane mode for 20 seconds on the Board: it shows "Reconnecting" and catches up.

**Connection**
- [ ] Airplane mode, tap Award, reconnect and retry: seeds are counted once.
- [ ] Both phones award different games at the same moment. Both are saved.

**After the test**
- [ ] Click Camp, then Reset camp data (for testing), and type RESET. It clears Ledger, CardPlays, Events and AuditLog, and sets the day and card rounds back to 1. Accounts and PINs are kept. Do not clear those tabs by hand (the live feed would stop updating on open phones).
- [ ] Reset `current_day` to 1 in Settings.
