# Working on this repo (Claude)

Camp runs 27 to 30 December 2026. During camp, changes are asked for from a phone (Claude Code cloud sessions), with no VS Code. Claude makes the change and reports it. **Commit, push and open a pull request only when the user specifically asks** (for example "commit it", "raise a PR"); a request to make a change is not a request to commit. When asked, Claude picks the files and opens the PR itself; the user reviews and merges on GitHub.

**Merging into `main` deploys the live site** (`.github/workflows/deploy.yml`: unit tests, build, GitHub Pages at https://danielyzl.github.io/BC-youth-camp-2026-scoring-app/). The production build talks to the live Apps Script backend. **A merge that changes `Backend/Code.gs` or `Backend/appsscript.json` also deploys the backend** (`.github/workflows/deploy-backend.yml`: backend tests, `clasp push`, redeploy of the existing deployment, same `/exec` URL).

## Every change, step by step

Steps 1 to 3 for every change; steps 4 to 6 only when the user specifically asks to commit or raise a PR. Never commit on your own initiative.

1. Start from the latest `main`: `git fetch origin` then `git checkout -b camp/<short-name> origin/main`. One branch and one PR per request. If the user names a branch or an open PR to add to, use that instead.
2. Make the change. Keep it to what was asked.
3. Run tests only when the user asks for them, or when the change is major: a refactor across several files, a change to saved data or its format, or a new feature. Then, from `app/`: `npm ci`, `npx ng test --watch=false` and `npx ng build` (backend: `node Backend/test/run.js`). For small edits (wording, styling tweaks, renames in one file, docs) do not test: say it was not tested and offer to test. The deploy runs the unit tests anyway; if one fails, nothing is published and the old site stays up. Then reply with what changed and ask whether to commit and raise a PR.
4. Stage only the files the change needs, by name (`git add <path> ...`). Never `git add -A`, `git add .` or `git commit -a`.
5. Commit (message format below), `git push -u origin <branch>`, then open the PR into `main` (`gh pr create`, or the session's own create-PR action).
6. Reply with the PR link, a one-line summary, and anything the user must do by hand.
7. Never merge a PR, never push to `main`, never force-push, never rewrite pushed history.

## Which files go in a PR

- Only files that belong to the change. Leave unrelated edits out, even if they show in `git status`.
- Never commit: `.claude/settings.local.json`, `.env*`, keys (`*.pem`, `*.key`), `app/dist/`, `node_modules/`, `app/.angular/`, `app/.vscode/`, `Brief/seed-cards-print.pdf`, screenshots or scratch files.
- `app/src/environments/environment.ts` and `environment.development.ts`: keep `useMock: false` and the `apiUrl` as they are unless the user asks. Switching to the mock to try something is fine locally, but never commit `useMock: true`.
- `Backend/Code.gs` runs in Google Apps Script and merging deploys it straight to the live backend. A PR that changes it must say so at the top ("Merging this deploys the backend"). Never change `DEPLOYMENT_ID` in `deploy-backend.yml` or the `scriptId` in `.clasp.json` unless the user asks. Never commit `.clasprc.json`. Keep `Backend/CONTRACT.md`, `app/src/app/core/types.ts` and the mock (`core/api/mock-api.adapter.ts`, `mock-seed.ts`) in step with any contract change.
- If a change needs something only the user can do (edit the Google Sheet, change PINs, renew the `CLASPRC_JSON` secret), put it in the PR description under "To do by hand".

## Commit messages

- Subject: `[Build] <what changed>` (as in the existing history).
- Body: a short line, then one bullet per change. Each bullet on a single line: no hard wrap at 72 characters.
- No `Co-Authored-By` trailer.

## Where things are

- `Backend/CONTRACT.md`: the API contract, the source of truth. `Backend/Code.gs`: the Apps Script backend (tests: `node Backend/test/run.js`).
- `app/`: the Angular app. Screens in `app/src/app/features/`, rules in `app/src/app/domain/`, API and mock in `app/src/app/core/api/`.
- Game rows, presets, tribes and card definitions come from the server (`getConfig`); the mock's copy is in `mock-seed.ts`.
