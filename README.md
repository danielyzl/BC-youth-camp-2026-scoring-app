# Seed Game Scorekeeper

Scoreboard for the BC youth camp 2026, "Rooted and Refresh" (27 to 30 December). Four tribes compete for seeds in games, hold fruits (percentage bonuses) and play cards.

- **Game masters** sign in on their phones to enter results, award fruit and run card rounds.
- **Everyone else** sees the public, read-only **Board** (projector and phones). No sign-in.

> **Status:** phase 1 of the build (app skeleton). The app runs on a **mock backend** with demo data inside the browser; nothing is shared between devices yet. The Google Sheet + Apps Script backend is built separately.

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
