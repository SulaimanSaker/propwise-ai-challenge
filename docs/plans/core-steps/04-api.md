# Step 4: run and approval endpoints (`b98da90`)

**Goal.** The API contract from TASK.md, end to end: start, list and read runs; approve and reject actions.

**Plan.**
- A synchronous POST that saves a `running` row first and then finalises it, so part 6 can reuse the same runner in
  the background.
- Response shapes in `common/dto.ts`.
- e2e tests with only the model scripted.

**Built** (`api/src/assistant/runs/`, `assistant.module.ts`).
- **`runs.controller.ts`**: the five endpoints. A malformed id is a 400.
- **`runs.service.ts`**:
  - Picks the message: the given one, otherwise the latest inbound. Unknown message 404; a message from Sara 422;
    a lead with no inbound message 422.
  - Saves the run as `running`; the unique index turns a second start into a 409.
  - Runs the agent and saves `completed`, or `failed` with the empty shape.
  - On startup, marks leftover `running` runs failed, so a crash cannot block a lead forever.
- **`run-result.ts`**: checks the model's analysis against the database (area names, listings, the Dubai-time due
  date). When it drops a pick, it adds "Left out by the system checks: ..." to the summary.
- **`actions.service.ts`**: approve and reject under a row lock.
  - Approving twice returns the same task.
  - Approving a rejected action, or rejecting an approved one, is a 409.
  - `warnings: []`, ready for part 9.
- `toAssistantRunDto` and `toProposedActionDto` added to `common/dto.ts`.

**Problems found.**
- **Security bug in the starting code.** `GET /properties?q=` showed other agencies' listings: Sara searching "DKP"
  saw all six Desert Key listings.
  - The e2e test found it, because `get_property` by code goes through that search.
  - Cause: chained `.orWhere()` gave `(agency AND title) OR area OR ...`.
  - Fixed with one grouped `$or` under the agency filter. A regression test in `test/app.e2e-spec.ts` was shown to
    fail on the old code. Recorded in NOTES.md.
- **`ANTHROPIC_API_KEY` was empty**, so the first live run failed. It failed correctly: a `failed` run with an honest
  error. The user added the key.
- **`pnpm dev:api` reported `Asia/Dubai`** instead of UTC. A separate UTC instance on port 3011 was used for live
  checks. Still open (see `docs/plans/next-steps.md`).

**Live runs on Haiku 5.5** (10 seed leads, about 4-8 s and $0.001-0.002 each). Karim, Lina, Alex (injection ignored
and reported), James ("after the weekend"), Yousef (newer message wins), Hala (Arabic, named code), Ben, Priya (rent),
Hassan ("Hi") all behaved correctly. Three prompt fixes came from reading the results, each re-run and confirmed:
1. "Around 2M" was searched up to exactly 2M, missing the best-yield MBR-1001. Now the model searches ±10%.
2. "Lake view" was taken from a listing description. Now requirements come only from what the lead wrote.
3. Timing and repeated facts leaked into `preferences`.

**Verified.**
- 10 e2e tests: real HTTP, tools and database, scripted model. They cover:
  - only fitting, available listings of the agency survive: the injected MBR-1019, the sold MBR-1005, DKP-2001 and
    the duplicate MBR-1024 are dropped;
  - nothing changes before approval;
  - 5 simultaneous approvals give one task;
  - reject rules and cross-agency 404s;
  - message rules (404, 400, 422);
  - the failed-run shape;
  - a model-caused tool error goes in the trace;
  - two simultaneous starts give one 409.
- `pnpm check`: API 75 unit and 32 e2e, web and mobile unchanged.
