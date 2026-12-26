# Working on this repo (Claude)

Camp runs 27 to 30 December 2026. During camp, changes are asked for from a phone (Claude Code cloud sessions), with no VS Code. Claude makes the change, commits it, pushes a branch and opens the pull request itself. The user reviews and merges on GitHub.

**Merging into `main` deploys the live site** (`.github/workflows/deploy.yml`: unit tests, build, GitHub Pages at https://danielyzl.github.io/BC-youth-camp-2026-scoring-app/). The production build talks to the live Apps Script backend.

## Every change, step by step

1. Start from the latest `main`: `git fetch origin` then `git checkout -b camp/<short-name> origin/main`. One branch and one PR per request. If the user names a branch or an open PR to add to, use that instead.
2. Make the change. Keep it to what was asked.
3. Before pushing, from `app/`: `npm ci`, `npx ng test --watch=false` and `npx ng build`. The deploy runs the same tests, so a failure would block the deploy after merge. If a test fails, fix it or say so plainly in the PR and in the reply.
4. Stage only the files the change needs, by name (`git add <path> ...`). Never `git add -A`, `git add .` or `git commit -a`.
5. Commit (message format below), `git push -u origin <branch>`, then open the PR into `main` (`gh pr create`, or the session's own create-PR action).
6. Reply with the PR link, a one-line summary, and anything the user must do by hand.
7. Never merge a PR, never push to `main`, never force-push, never rewrite pushed history.

## Which files go in a PR

- Only files that belong to the change. Leave unrelated edits out, even if they show in `git status`.
- Never commit: `.claude/settings.local.json`, `.env*`, keys (`*.pem`, `*.key`), `app/dist/`, `node_modules/`, `app/.angular/`, `app/.vscode/`, `Brief/seed-cards-print.pdf`, screenshots or scratch files.
- `app/src/environments/environment.ts` and `environment.development.ts`: keep `useMock: false` and the `apiUrl` as they are unless the user asks. Switching to the mock to try something is fine locally, but never commit `useMock: true`.
- `Backend/Code.gs` runs in Google Apps Script: merging does NOT deploy it. A PR that changes it must say, at the top, that the user has to paste `Code.gs` into the Apps Script editor and deploy a new version of the existing deployment (Deploy > Manage deployments > Edit > Version: New version), so the `/exec` URL stays the same. Keep `Backend/CONTRACT.md`, `app/src/app/core/types.ts` and the mock (`core/api/mock-api.adapter.ts`, `mock-seed.ts`) in step with any contract change.
- If a change needs something only the user can do (edit the Google Sheet, change PINs, deploy Apps Script), put it in the PR description under "To do by hand".

## Commit messages

- Subject: `[Build] <what changed>` (as in the existing history).
- Body: a short line, then one bullet per change. Each bullet on a single line: no hard wrap at 72 characters.
- No `Co-Authored-By` trailer.

## Where things are

- `Backend/CONTRACT.md`: the API contract, the source of truth. `Backend/Code.gs`: the Apps Script backend (tests: `node Backend/test/run.js`).
- `app/`: the Angular app. Screens in `app/src/app/features/`, rules in `app/src/app/domain/`, API and mock in `app/src/app/core/api/`.
- Game rows, presets, tribes and card definitions come from the server (`getConfig`); the mock's copy is in `mock-seed.ts`.
