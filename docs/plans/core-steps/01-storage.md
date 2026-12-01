# Step 1: storage for runs and proposed actions (`5dae119`)

**Goal.** Somewhere to keep a run and what it proposes, so runs can be read again (`GET .../runs`) and approved later,
without a run changing anything else.

**Plan.** Two tables: one row per analysis, and one per proposed action with its own approval status, so approving
locks one row. Rules that must hold under concurrency are enforced by the database, not by check-then-insert code.

**Built.**
- `api/src/entities/assistant-run.entity.ts`: `assistant_runs`.
  - Holds the analysed message(s), trigger, status/error, `requirements`, `recommendations`, `summary`,
    `price_checks`, `trace` (JSON), token counts and `cost_usd`.
  - Also defines the contract types and `EMPTY_REQUIREMENTS` used by failed runs.
- `api/src/entities/assistant-action.entity.ts`: `assistant_actions`, with type, status, payload (the task, plus the
  recommended property ids for part 9), `task_id`, and who decided and when.
- Generated migration `Migration20261201120418.ts`; entities registered.
- Database-enforced rules:
  - a partial unique index allows one `running` run per lead (the part 6 409);
  - `task_id` is unique, so approving twice can never create two tasks.

**Problems found.**
- The first generated migration had `default [object Object]` on `requirements`: an object initialiser on a json
  column. The default was removed.
- The failed reset left the database half-dropped. The next generated migration tried to recreate every table.
- Both bad files were deleted (never applied or committed). The database was reset on the committed migrations and
  the migration generated again: it creates only the two new tables.

**Verified.** `pnpm db:reset` applies it; typecheck; the existing 4 unit and 21 e2e tests pass (e2e runs the migration
on `challenge_test`). The tables were not used yet: exercised from step 4.

Also committed here: the approved plan `docs/plans/core.md` and decision D1 in NOTES.md.
