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
| 6 | Fruits | Built: one award with preview, Day 4 categories (one call: 1st a peach, 2nd a strawberry, 3rd an orange), recent awards, undo. Fruits renamed to peach / strawberry / orange on 2026-12-26. No unit tests yet for `domain/fruits.ts` |
| 7 | Cards | Done (v1.1 and v1.2). Values of 2026-12-26: Storms 30 from each other tribe, Rains of Blessings (+50) 50 each, Photosynthesis 50 seeds for 1 fruit |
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
| `.github/workflows/` | GitHub Pages deploy |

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

## Deploy (GitHub Pages)

Every push to `main` (so every merged PR) runs `.github/workflows/deploy.yml`: install, unit tests, build with the repo's base path, add a `404.html` fallback, publish. It takes about a minute; if a unit test fails, nothing is published and the old site stays up. Progress: the repo's **Actions** tab.

Site: https://danielyzl.github.io/BC-youth-camp-2026-scoring-app/

The backend is **not** deployed by this. After a change to `Backend/Code.gs`, paste it into the Apps Script editor and deploy a new version of the existing deployment (Deploy → Manage deployments → Edit → Version: New version), so the `/exec` URL stays the same.

## Changes during camp

Ask Claude Code (phone app or claude.ai/code, this repo). It follows `CLAUDE.md`: a new branch from `main` and the change (tests only for major changes or when asked). It commits and opens a pull request only when asked ("commit it and raise a PR"), with only the files the change needs. Review the PR on GitHub and merge it to deploy. Claude never merges.

## Backend connection

`app/src/environments/environment.ts` (production) and `environment.development.ts` (`npm start`) hold the Apps Script `/exec` URL with `useMock: false`. If the backend is deployed as a new deployment (a new URL), update `apiUrl` in both. Never put usernames, PINs or tokens in these files: sign-in is checked on the backend only. Setting up the Sheet and the Apps Script: `Backend/README.md`.
