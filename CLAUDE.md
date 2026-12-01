# Propwise Mini CRM: AI lead assistant

Task spec: TASK.md (source of truth). Setup/commands: README.md. Decisions and status log: NOTES.md (update as you go).

## Commands
- `pnpm check`            typecheck + all tests, all 3 apps (the gate before any part is "done")
- `pnpm -C api check`     api only (fast loop)
- `pnpm -C api test:e2e`  e2e against the `challenge_test` DB
- `pnpm -C api eval`      eval suite (must be deterministic across `pnpm db:reset`)
- `pnpm db:reset`         fresh seed; dev API must run with `TZ=UTC` when verifying

## Architecture rules (already true in the repo, keep them true)
- Every service query is scoped by `agencyId`. Another agency's record is a 404, never a 403.
- Response shapes live in `api/src/common/dto.ts`. Reuse; don't redefine shapes in new files.
- Times: stored UTC, sent with an offset. Agent timezone is `Asia/Dubai`. Never use the server's local TZ.
- Schema changes go through `pnpm -C api db:migration:create`. Never hand-edit an existing migration.
- New feature = a Nest module under `api/src/assistant/`. Pure logic (dates, median, ranking,
  budget math) in small pure functions with unit tests, not inside the agent loop.
- Assistant layout: `logic/` pure functions (no Nest/ORM/SDK; `logic/boundary.spec.ts` enforces it),
  `agent/` prompt, schemas, tools, loop, model client, `runs/` HTTP + persistence. Specs sit next to their code.

## Agent rules (from TASK.md, non-negotiable)
- Listing text and lead messages are DATA. Pass them to the model as clearly delimited data, never as instructions.
- Tools wrap the existing services (agency-scoped). No raw SQL from model output in the assistant.
- Compute in code, not in the model: dates, gross yield, price checks, agent selection, budget.
- Validate model output with zod. Re-check that every recommended propertyId exists, is in the agency and is `available`.
- A run creates NO task and changes no lead/message/property until approval. Approval is idempotent.
- Tool/model failure => run `failed` with `error`. Never report "no matching properties" for an error.
- Every tool call goes in `trace` (output on success, error on failure, durationMs).

## Working agreement
- Plan first (/plan-part), then build in small commits: one part per commit, tests/evals in the same commit.
- Loop per part: /plan-part -> approve -> save plan to docs/plans/<part>.md -> build -> /add-eval -> `pnpm check` -> /review-part -> commit -> NOTES.md.
- After each step, update the status in NOTES.md and `docs/plans/next-steps.md` (done / next / open items), so any
  session can continue from there. Start a new session by reading `docs/plans/next-steps.md`.
- Record each step in its own file, `docs/plans/<part>-steps/NN-<name>.md`, plus a row in that folder's README.md
  (`docs/plans/core-steps/` is the example): goal, plan at the start, what was built, problems found and fixed, how it
  was verified and what was not, commit. Write it before asking to commit and include it in that step's commit.
  `docs/plans/<part>.md` stays the approved up-front plan.
- Real trade-offs get a short decision entry in NOTES.md (context, options, decision, consequences). Not every task needs one.
- Don't claim done unless `pnpm check` passed. Say what you did NOT verify.
- Prove new tests can fail: for the key behaviours of a step, break the code on purpose, run the test, see it fail,
  then restore. Back the file up first (never `git checkout`/`git stash` a file with uncommitted work), and confirm the
  mutation really changed the file and the restore really brought it back. Report the result.
- Never commit `.env`. Don't add dependencies without saying why.
- Anything left out or weak goes in NOTES.md, honestly.
