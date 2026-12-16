# Seed Game Scorekeeper

Scoreboard for the BC youth camp 2026, "Rooted and Refresh" (27 to 30 December). Four tribes compete for seeds in games, hold fruits (percentage bonuses) and play cards.

- **Game masters** sign in on their phones to enter results, award fruit and run card rounds.
- **Everyone else** sees the read-only **Board** (projector and phones). Since v1.1 the Board also needs a sign-in: a game master signs in on the projector device.

> **Status (2026-12-17):** brief v1.2. The app runs on a **mock backend** with demo data inside the browser; nothing is shared between devices yet. The Google Sheet + Apps Script backend is built separately.

### Build progress (build order in `Brief/BUILD.md` section 10)

| Step | Screen | Status |
|---|---|---|
| 1 | Skeleton, routes, mock | Done |
| 2 | Board | Partial: Refresh, Live mode and the card overlay work; the projector and phone layouts are still the phase 1 layout |
| 3 | Tally | Partial: totals, breakdown and Activity filter work; group view, undo for each award and the full layout are not built |
| 4 | Sign in | Partial: plain username and PIN form; the keypad, dots and finished wrong-PIN and locked states are not built |
| 5 | Scores | Built (2026-12-17): finishing order, presets, edits, ties, group mode, Amazing Race stations, Award seeds, undo. Adjust points built in v1.1 |
| 6 | Fruits | Built (2026-12-17): one award with preview, Day 4 categories (3 calls, retry only the rest), recent awards, undo |
| 7 | Cards | Done (v1.1 and v1.2) |
| 8 | Test with the real sheet | Not started: `useMock` is still `true` |
| 9 | Dry run of a camp day | Not started |

Games is a "Coming soon" placeholder by design.

## Repository

| Folder | What it holds |
|---|---|
| `app/` | The Angular front end |
| `Brief/` | Build brief (`BUILD.md`), design prototypes and page notes, card data, logo |
| `.github/workflows/` | GitHub Pages deploy |

## Run it locally

Needs Node.js 22.22+ or 24.15+ (or 26).

```bash
cd app
npm install
npm start
```

Open http://localhost:4200.

**Mock sign-in:** usernames `grace` or `sam` with any 4-digit PIN. A PIN starting with 9 shows "Wrong PIN"; `demo-locked` and `demo-inactive` show the locked and inactive states. Demo data is kept per browser tab; clear site data to reset it. The Board (`/board`) needs no sign-in.

Other commands (in `app/`):

| Command | What it does |
|---|---|
| `npx ng test --watch=false` | Unit tests, run once |
| `npm run build` | Production build into `app/dist/seed-scorekeeper/browser/` |

## Deploy (GitHub Pages)

Every push to `main` runs `.github/workflows/deploy.yml`: install, unit tests, build with the repo's base path, add a `404.html` fallback, publish.

One-time setup: repo **Settings → Pages → Source: GitHub Actions**.

Site: `https://<user>.github.io/BC-youth-camp-2026-scoring-app/`

## Connecting the real backend

In `app/src/environments/environment.ts` (and `environment.development.ts` for local runs), set `apiUrl` to the Apps Script `/exec` URL and `useMock` to `false`. Never put usernames, PINs or tokens in these files: sign-in is checked on the backend only. Before go-live, also keep the mock out of the production build (see the TODO in `app/src/app/app.config.ts`).
