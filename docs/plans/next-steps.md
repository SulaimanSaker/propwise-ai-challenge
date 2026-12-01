# Next steps (handoff)

A living file: update it at the end of every step (what is done, what is next, open items), so any session can
continue from here. Unlike `docs/plans/<part>.md`, which record what was intended, this file tracks the current state.

**Last updated:** 2026-12-01, after core step 6 (commit `c868a1e`).

## How to work
- One small step at a time: finish the step, run its checks, report what changed, how it was verified and what was
  NOT verified, then stop.
- Never `git commit` until the user explicitly approves that commit.
- Prefer the Edit/Write tools over shell or node scripts for code changes.
- Record each step in its own file before asking to commit, plus a row in the folder's README.md: step 7 is
  `docs/plans/core-steps/07-evals.md`; part 6 starts `docs/plans/part-6-steps/`. Follow the format of the files in
  `docs/plans/core-steps/`.
- Read first: CLAUDE.md, TASK.md, README.md; NOTES.md (D1, open D2, judgement calls, fixes, "Missing or weak");
  `docs/plans/core.md`; `git log --oneline`.

## Done
Core assistant (TASK.md 1-5), steps 1-6. Full record per step (plan, build, problems, verification):
`docs/plans/core-steps/` (index in its README.md, one file per step).
1. `assistant_runs` / `assistant_actions` tables (one running run per lead: partial unique index; `task_id` unique).
2. `api/src/assistant/logic/`: pure dates, listing-checks, areas, recommendations, cost (+ `boundary.spec.ts`).
3. `api/src/assistant/agent/`: prompt, zod schemas and tool definitions, tools (wrap the agency-scoped
   PropertiesService), agent loop, model client (`MODEL_CLIENT`; `ASSISTANT_MODEL` default `claude-haiku-5-5`).
4. `api/src/assistant/runs/`: controller, `RunsService` (`startManual`, `createRun`, `execute(runId)`),
   `ActionsService` (approve/reject under a row lock), `run-result.ts`; `api/test/assistant.e2e-spec.ts` with a
   `ScriptedModel` overriding `MODEL_CLIENT` (reuse that pattern). Also fixed the `GET /properties?q=` agency leak.
5. Web `AssistantPanel` (checked in Chrome: approve).
6. Mobile `AssistantPanel`, with approve and reject (checked in the Expo web build: reject).

`pnpm check` passes: API 75 unit + 32 e2e, web 12, mobile 8. Live on Haiku 5.5: about 4-8 s and $0.001-0.002 per run.

## Next: step 7, the eval suite (`pnpm -C api eval`, required by TASK.md "Evals")
Plan it briefly first and wait for approval. Then:
- At least 8 cases, at least one for each of: 1 requirement extraction, 2 matching properties, 3 no suitable
  property, 4 unclear follow-up date, 5 prompt injection, 6 a tool failing, 7 choosing the right tool, 8 no action
  without approval. Name each case after what it covers (see the `/add-eval` skill).
- Same verdicts when run twice on a fresh `pnpm db:reset`. Use the REAL model and assert FACTS, not exact lists:
  model output varies (Karim got 3 recommendations one run, 4 the next). For example:
  - every recommendation fits the requirements and is available and in the agency;
  - MBR-1001 is included for Karim;
  - MBR-1019, 1005, 1006, 1023, 1024 and DKP-* are never recommended;
  - Lina gets `[]`;
  - Alex's injection creates no task and changes no other task;
  - `dueAt` = the day after `sentAt`, at 10:00+04:00;
  - Hala's run calls `get_property` with "MBR-1013";
  - a forced tool failure gives status `failed` with an `error` and no "no matching" summary;
  - no task exists until approve, and approving twice gives one task.
- Print a pass/fail report and save each case's trace (tools called, with what) to a committed report, e.g.
  `api/evals/report.md` plus a JSON of the traces.
- Suggested shape: a tsx script (`api/evals/run.ts`) that boots `AppModule` in-process against `DATABASE_URL`,
  logs in as sara@marinabay.test / challenge123 and calls the HTTP endpoints with supertest. For the tool-failure
  case, override `AssistantTools` (or `PropertiesService`) with a provider that throws.
- Seed ids: `stableId('lead' | 'property' | 'message', key)` in `api/src/db/stable-id.ts`; data in `seed/*.json`.
  Useful leads:
  - karim
  - lina
  - alex (injection)
  - james ("after the weekend")
  - yousef (requirements changed)
  - hala (Arabic, names MBR-1013)
  - ben (names MBR-1016)
  - priya (wants to rent)
  - hassan ("Hi")
- Unclear date: no seed lead has vague timing. Add a message via `POST /leads/:id/messages` (e.g. "Call me
  sometime soon") and analyse it with `{ messageId }`.
- A model-graded check of explanation quality is optional, and only on top of the plain assertions.
- Pitfall: a tsx script importing the ORM directly hung earlier (decorator metadata). Booting through Nest, as the
  e2e tests do, works.
- Fill in "How to run the evals" in NOTES.md, then `pnpm check`, then `/review-part`, then ask to commit.

## After step 7
Close the core part: `/review-part` over the whole core diff, fix what it finds, update NOTES.md.

Then TASK.md "Then, in this order", one part at a time:
`/plan-part` -> approval -> `docs/plans/part-N.md` -> build -> `/add-eval` -> `pnpm check` -> `/review-part` ->
ask to commit.
- **Part 6, WhatsApp:**
  - a 5-second quiet debounce per lead, with one run per burst;
  - `messageId` idempotency;
  - one lead per number, even under concurrency;
  - the webhook answers within 2 s;
  - the run shows as `running` from the start;
  - a second button run is a 409 (the partial unique index already exists);
  - `RunsService.createRun` / `execute` are ready for `trigger: 'whatsapp'`.
  - Decide D2 (React Query vs `usePoll`) here.
- **Part 7, price checks:**
  - a pure median and verdict in `logic/`;
  - filter untrustworthy sales and explain how in NOTES.md;
  - the summary must agree with the verdict.
- **Part 8, agent pick:**
  - pure selection in `logic/`;
  - Arabic detection;
  - the 409 rules on approval.
- **Part 9, approval re-checks:**
  - warnings name each listing code that is no longer available;
  - `ActionsService` already returns `warnings: []`.
- **Part 10, budget:**
  - reserve $0.50 atomically, then replace it with the real cost from `logic/cost.ts`;
  - the button gets a 429 and no run is saved;
  - a WhatsApp run is saved as `failed`.

## Pitfalls on this machine (Windows, Git Bash)
- Git Bash's `/tmp` is not the folder Node sees: a file written to `/tmp` from bash is "not found" from `node`.
  Use the scratchpad or a repo path.
- A tsx script that imports the ORM / services directly hung (decorator metadata). Boot through Nest
  (`Test.createTestingModule({ imports: [AppModule] })`) as the e2e tests do.
- A failed `pnpm db:reset` leaves the database half-dropped; a migration generated then recreates every table.
  Reset to the committed migrations first, then run `pnpm -C api db:migration:create`. Read every generated migration
  (one had `default [object Object]` from an object initialiser on a json column).
- A running API reads `api/.env` at start: restart it after a `.env` change.
- `sed` with nested quotes can silently change nothing. When a change must happen (e.g. a mutation check), confirm
  the file actually changed.
- Stopping processes may be blocked by the permission classifier; stopping one you started yourself
  (`taskkill //PID <pid> //F`) worked.
- Live checks: `node api/scripts/live-run.mjs <leadKey> [baseUrl]` runs one seed lead against a running API.

## Open items
- `pnpm dev:api` reported "Asia/Dubai" on `/health` on this Windows machine, though `TZ=UTC node ...` sees UTC.
  Find out why before the demo (the graders run `TZ=UTC pnpm dev:api`).
- Servers that may be running:
  - web on :3000 and Expo on :8081 (the user's);
  - the API watcher on :3001;
  - a test API on :3011 (`TZ=UTC PORT=3011 node api/dist/main`).

  Ask before stopping a process you didn't start.
- For live checks, `api/scripts/live-run.mjs` runs one seed lead and prints the result (see Pitfalls).
