# Seed Game Scorekeeper

Scoreboard for the BC youth camp 2026, "Rooted and Refresh" (27 to 30 December). Four tribes compete for seeds in games, hold fruits (peach +5%, strawberry +3%, orange +1% bonus each) and play cards.

- **Game masters** sign in on their phones to enter results, award fruit and run card rounds.
- **Everyone else** sees the read-only **Board** (projector and phones). Since v1.1 the Board also needs a sign-in: a game master signs in on the projector device.

> **Status (2026-12-27):** the app talks to the **live backend** (Google Sheet + Apps Script, contract in `Backend/CONTRACT.md`), both on the deployed site and in `npm start`. The mock backend with demo data is still used by the unit tests and can be switched on locally (see below). During camp, changes are made from a phone through Claude Code: see `CLAUDE.md`.

### Build progress (build order in `Brief/BUILD.md` section 10)

| Step | Screen | Status |
|---|---|---|
| 1 | Skeleton, routes, mock | Done |
| 2 | Board | Partial: Refresh, Live mode and the card overlay work; the projector and phone layouts are still the phase 1 layout |
| 3 | Tally | Partial: totals, breakdown and Activity filter work; group view, undo for each award and the full layout are not built |
| 4 | Sign in | Partial: plain username and PIN form; the keypad, dots and finished wrong-PIN and locked states are not built |
| 5 | Scores | Built: finishing order, presets, edits, ties, group mode (Mass Game is group-scored), Award seeds, undo, Adjust points. The Amazing Race is scored as one total placing (`D3_RACE_TOTAL`, its own status); the race container and its 9 stations are not offered (2026-12-26). No unit tests yet for `domain/scoring.ts` |
| 6 | Fruits | Built to the camp doc (2026-12-27): no main game gives fruit. One ad hoc form: what it is for (cheers Days 1 to 3, Day 2 workshop peach, Service 2 orange, Other), tribe, fruit, count, with preview, recent awards, undo. The reason is the note; cheer fruit is recorded against the day's cheer row. Seeds are always awarded on Scores. Photosynthesis gives an orange. Unit tests in `domain/fruits.spec.ts` |
| 7 | Cards | Done (v1.1 and v1.2). Values of 2026-12-26: Storms 30 from each other tribe, Rains of Blessings (+50) 50 each, card amounts come from CardDefs `amount` and `fruit` in the Sheet (2026-12-27: Storms 20, Small Wither 15%, Living Waters all seeds lost, Photosynthesis 25 seeds for a peach), with defaults in `domain/card-play.ts` |
| 8 | Test with the real sheet | Live since 2026-12-19 (`useMock: false`; reads checked against the deployed backend with a test account). The 2026-12-26 changes (fruit names, Mass Game by group, `D3_RACE_TOTAL`, card values) were checked on the mock only. Still to do: keep the mock out of the production bundle (TODO in `app.config.ts`) |
| 9 | Dry run of a camp day | Not started |

Games is a "Coming soon" placeholder by design.

## Repository

| Folder | What it holds |
|---|---|
| `app/` | The Angular front end |
| `Backend/` | Apps Script backend (`Code.gs`), API contract (`CONTRACT.md`), design decisions, setup guide and tests |
| `CLAUDE.md` | How Claude makes changes: branch, change, test only major changes, and only when asked, commit the needed files and open a PR |
| `Brief/` | Build brief (`BUILD.md`), design prototypes and page notes, card data, logo |
| `.github/workflows/` | `deploy.yml`: GitHub Pages deploy of the front end. `deploy-backend.yml`: Apps Script deploy of the backend |
| `.clasp.json`, `.claspignore` | Which Apps Script project clasp pushes to, and which files (only `Backend/Code.gs` and `Backend/appsscript.json`) |

## Run it locally

Needs Node.js 22.22+ or 24.15+ (or 26).

```bash
cd app
npm install
npm start
```

Open http://localhost:4200. This uses the **live backend**: sign in with a real account from the Users tab, and anything you enter changes the real Sheet.

**To try things on the mock instead:** set `useMock: true` in `app/src/environments/environment.development.ts` (never commit that change). Mock sign-in: usernames `grace` or `sam` with any 4-digit PIN. A PIN starting with 9 shows "Wrong PIN"; `demo-locked` and `demo-inactive` show the locked and inactive states. Demo data is kept per browser tab; clear site data to reset it. Every screen, the Board included, needs a sign-in.

Other commands (in `app/`):

| Command | What it does |
|---|---|
| `npx ng test --watch=false` | Unit tests, run once |
| `npm run build` | Production build into `app/dist/seed-scorekeeper/browser/` |
| `node ../Backend/test/run.js` | Backend tests (against a mock of the Sheet) |

## Deploy

Repo: `danielyzl/BC-youth-camp-2026-scoring-app`. A merge into `main` deploys both halves; no PC is needed.

| What | Workflow | Runs when | Deploys to |
|---|---|---|---|
| Front end | `deploy.yml` | every push to `main` | GitHub Pages |
| Backend | `deploy-backend.yml` | a push to `main` that changes `Backend/Code.gs`, `Backend/appsscript.json`, `.clasp.json`, `.claspignore` or the workflow itself | The Apps Script project bound to the Sheet |

### Front end (GitHub Pages)


Every push to `main` (so every merged PR) runs `.github/workflows/deploy.yml`: install, unit tests, build with the repo's base path, add a `404.html` fallback, publish. It takes about a minute; if a unit test fails, nothing is published and the old site stays up. Progress: the repo's **Actions** tab.

Site: https://danielyzl.github.io/BC-youth-camp-2026-scoring-app/

### Backend (Apps Script, through clasp)

`deploy-backend.yml` runs the backend tests, then `clasp push --force` (replaces the script's code with `Backend/Code.gs` and `Backend/appsscript.json`), then `clasp deploy -i <deployment ID>`, which makes a new version and points the **existing** deployment at it, so the `/exec` URL never changes.

- Script ID: `1vo24eS1IM2PUZG4ITfiAcKcWIY95Rb6Mp3g2ispbruXImPZ2ySf994EK` (in `.clasp.json`)
- Deployment ID (the one the app calls, named v1.4.5 in Manage deployments): `AKfycbxrttoLx9TpsWYJXkSQE9Durf4hthPbp2x1ZGgtKbZvqiWh5vOu54O40EItcAeKbMum`
- Login: the repo secret `CLASPRC_JSON` holds the contents of `~/.clasprc.json` from `npx @google/clasp login`. Never commit `.clasprc.json` (it is in `.gitignore`).

**The repo is the only source of truth for the backend.** Do not edit code in the Apps Script editor, and do not use Deploy > New deployment there: the next push overwrites editor edits, and a new deployment has a new URL the app does not call.

### If a deploy fails

1. On GitHub (phone browser or app): the repo's **Actions** tab, open the red run, open the failed step. Or ask Claude: `gh run list` and `gh run view <id> --log-failed`.
2. Nothing is published when a step fails before the last one: a failed test leaves the old site or the old backend in place.
3. Common causes: a failing unit or backend test (fix the code); `invalid_grant` or `Request had insufficient authentication scopes` in the clasp steps (the login expired or was revoked: on a PC run `npx @google/clasp login`, then `gh secret set CLASPRC_JSON < ~/.clasprc.json`); `User has not enabled the Apps Script API` (turn it on at script.google.com/home/usersettings).
4. To run a deploy again without a new commit: Actions tab, pick the workflow, **Run workflow** (or `gh workflow run deploy-backend.yml`).
5. Emergency rollback of the backend from the editor: Deploy > Manage deployments > v1.4.5 > Edit > pick the previous version > Deploy.

## Changes during camp

Ask Claude Code (phone app or claude.ai/code, this repo). It follows `CLAUDE.md`: a new branch from `main` and the change (tests only for major changes or when asked). It commits and opens a pull request only when asked ("commit it and raise a PR"), with only the files the change needs. Review the PR on GitHub and merge it to deploy. Claude never merges.

## Backend connection

`app/src/environments/environment.ts` (production) and `environment.development.ts` (`npm start`) hold the Apps Script `/exec` URL with `useMock: false`. If the backend is ever deployed as a new deployment (a new URL), update `apiUrl` in both and `DEPLOYMENT_ID` in `.github/workflows/deploy-backend.yml`. Never put usernames, PINs or tokens in these files: sign-in is checked on the backend only. Setting up the Sheet and the Apps Script: `Backend/README.md`.
