# NOTES

## What I built
_(update per part)_

| Part | Status | Notes |
| --- | --- | --- |
| Core assistant (1-5) | not started | |
| 6 WhatsApp auto-run | not started | |
| 7 Price check | not started | |
| 8 Agent pick | not started | |
| 9 Approval re-check | not started | |
| 10 Spending limit | not started | |
| Stretch | not started | |

## Decisions
_(only real trade-offs: `## D<n>: title` with Context, Options, Decision, Consequences)_

## How I worked with AI tools
- Workflow: `/plan-part` -> approve -> plan saved to `docs/plans/` -> build -> `/add-eval` -> `pnpm check` -> `/review-part` -> commit. See CLAUDE.md and `.claude/`.
- Guard hook (`.claude/hooks/guard.mjs`): blocks `.env` and existing-migration edits, and `git commit` while api typecheck/unit tests fail.
- Code brought in from before today: none.

## Missing or weak
_(be honest)_

## How to run the evals
_(fill in once `pnpm -C api eval` exists)_
