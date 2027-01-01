# Family Tree Editor

A browser-based whiteboard for building a family tree. React, Konva, Tailwind
and Vite, with no backend: the tree is saved in the browser's `localStorage`.
Google Drive sync is optional and off as shipped.

`README.md` says how everything behaves, and has the file map. `AUDIT.md` has
both audits and what's left from them. Keep both true when behaviour changes.

## Run, test, deploy

- `npm ci`, then `npm run dev` (port 5173). Node versions are in the README.
- `npm run lint`, `npm test`, `npm run build`: all three must pass.
- One test file: `npm test -- src/App.test.js`. That file is the slowest.
- A pull request into `main` runs lint, tests and build. Merging to `main` runs
  them again and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

**Windows:** open the folder with a capital `C:`. With a lowercase `c:` the
tests may not start ("no tests", or "failed to find the runner").

## The owner's rules

- One branch per batch of work, from an up-to-date `main`.
- Plan before features: give the plan in chat and wait for an OK.
- Write the failing test first, then the fix.
- Commits go under the owner's name, from the git config. No Claude
  attribution in commits or pull requests.
- Never push or merge until the owner says so.
- The saved GitHub sign-in is for git only (fetch, pull, push). Don't use it
  for the GitHub API or anything else.
- Reports go in chat, not in files.
- This repo is public: no emails, local paths or family details in it.

## Where we left off (2027-01-01)

Done:
- Both audits are fixed, apart from "What's left" in `AUDIT.md`.
- Years of birth and death can be marked approximate (PR #14).
- **Add a child** asks who the other parent is, and adding a parent, child or
  sibling copes with the person being deleted in another tab (PR #15).

Open:
- **Branch rule:** make `main` require the `build` check before merging. It's a
  GitHub setting for the owner to change.
- **Finding 21:** sites under one `github.io` address share browser storage.
  Decide on an address for the app before turning on Drive sync.
- **Drive sync:** test a real Google sign-in on two devices. So far it has only
  run against a fake Google.
- **Phone:** test on a real one, including the on-screen keyboard. Only
  emulated so far.
- **Photos on cards:** not started. Plan first.
- **GEDCOM import or export:** an idea only.
