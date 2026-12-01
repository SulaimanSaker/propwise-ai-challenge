# NOTES

## What I built
_(update per part)_

| Part | Status | Notes |
| --- | --- | --- |
| Core assistant (1-5) | API, web and mobile done (steps 1-6); evals (step 7) next | Live on Haiku 5.5: ~4-8 s and ~$0.001-0.002 per run. Web checked in Chrome (approve), mobile in the Expo web build (reject) |
| 6 WhatsApp auto-run | not started | |
| 7 Price check | not started | |
| 8 Agent pick | not started | |
| 9 Approval re-check | not started | |
| 10 Spending limit | not started | |
| Stretch | not started | |

## Decisions
_(only real trade-offs: `## D<n>: title` with Context, Options, Decision, Consequences)_

### D1: Agent loop on @anthropic-ai/sdk, decisions validated in code
- **Context:** Both the Anthropic SDK and the Vercel AI SDK are installed. TASK.md warns that sampling and forced tool calls changed in the current API. We need a full trace and token usage (part 10).
- **Options:** (a) Vercel AI SDK `generateText` + tools, Propwise's stack. (b) Anthropic SDK with a hand-written tool loop, finishing with a `submit_analysis` tool whose input zod validates.
- **Decision:** (b). Every tool call is under our control for the trace, `usage` is exact per call for the budget, and the docs to check are first-party. Model set by `ASSISTANT_MODEL` (default `claude-haiku-5-5`, cheap for the part 10 budget).
- **Consequences:** About 80 more lines of loop code than (a). The final answer arrives as tool input that zod validates, and code filters the propertyIds again. Moving to the AI SDK later means changing only `agent.ts`. If Haiku extracts badly in evals, that goes in NOTES.md (stretch 4 compares models).

### D2 (open, decide at part 6): React Query in the assistant panels?
- **Context:** Both `AssistantPanel`s (web, mobile) load the latest run once with `useEffect` and call back to the page to
  reload tasks after an approval. Part 6 (WhatsApp runs shown as `running`) and stretch 1 (async runs, live trace) need the
  panel to poll a running run until it finishes.
- **Options:** (a) `@tanstack/react-query` in both apps, scoped to the assistant panel and the tasks query:
  `refetchInterval` while `running`, `invalidateQueries` after approval, less loading/busy state; costs a dependency and a
  provider in two apps, a test wrapper, and a second data-loading style next to the pages' `useEffect`; set `retry: false`
  so 409/429 show at once. (b) A ~15-line `usePoll` hook used only while `running`: no dependency, enough for part 6.
- **Leaning:** (a) if stretch 1 is in reach, (b) otherwise. Not now: the panels work and are tested; the time goes to the
  required evals and parts 6-10 first. Whichever is chosen lands as its own commit.

### Judgement calls in the code (not full decisions, but worth knowing)
- "Around X" lets a listing be 10% over or under X; an exact budget ("under 900k") gets no slack. The prompt tells the model
  to search that same range (the first live run missed MBR-1001 at 2.05M because the model searched up to exactly 2M).
- A follow-up with a day but no time is due at 10:00 in the agent's timezone.
- Listings never recommended: price < AED 100k, or < 300 / > 15,000 AED per sqft (MBR-1023 at AED 21,500), or a later copy of
  the same unit (same building, type, bedrooms, size, price: MBR-1024 repeats MBR-1001). A yield outside 1-15% is shown as
  unknown, but the listing can still fit. A listing with no rent estimate can fit; its yield is unknown.
- When code drops one of the model's picks, the summary gets a "Left out by the system checks: ..." sentence, so the
  summary never contradicts the recommendations.
- Requirements and preferences come only from what the lead wrote, never from a listing (a live run took "lake view"
  from MBR-1013's description; the prompt now forbids it).

## Fixes to the starting code
- **`GET /properties?q=` leaked other agencies' listings.** `PropertiesService.search` chained `.orWhere()` after the
  agency filter, giving `(agency AND title) OR area OR building OR reference`: Sara searching "DKP" saw all of Desert Key's
  listings. Found by the assistant e2e test (`get_property` by code goes through this search). Fixed by grouping the
  text matches in one `$or` under the agency filter; regression test in `test/app.e2e-spec.ts` (fails on the old code).

## How I worked with AI tools
- Workflow: `/plan-part` -> approve -> plan saved to `docs/plans/` -> build -> `/add-eval` -> `pnpm check` -> `/review-part` -> commit. See CLAUDE.md and `.claude/`.
- Guard hook (`.claude/hooks/guard.mjs`): blocks `.env` and existing-migration edits, and `git commit` while api typecheck/unit tests fail.
- Code brought in from before today: none.
- Step by step: each core step was planned, built, checked and explained before I approved its commit
  (`git log` shows one commit per step). The approved plan is in `docs/plans/core.md`; the living handoff for the next
  session is `docs/plans/next-steps.md`.

### How the AI's work was checked (core part)
- **Proving the tests can fail.** Tests that pass on the first run prove little, so the code was broken on purpose and the
  tests had to fail: dates using the server's timezone, no `available` check, no typo-price check (5 failures);
  a broken tool treated as the model's mistake (1); data blocks without `<`/`>` escaping (2); a runtime Nest import in
  `logic/` (the boundary test). One mutation silently did not apply (shell quoting); it was noticed and redone rather
  than counted as a pass.
- **An e2e test found a security bug in the starting code:** `GET /properties?q=` showed other agencies' listings
  (see "Fixes to the starting code"). The regression test was shown to fail on the old code.
- **Generated code was read, not trusted:** the first generated migration had `default [object Object]`; a migration
  generated against a half-reset database tried to recreate every table. Both were deleted (never applied) and redone.
- **The boundary test caught my own slip:** an import rewrite pointed `logic/recommendations.ts` out of its folder and back.
- **Live runs on the real model changed the prompt:** 10 seed leads run through Haiku 5.5. Three fixes came from reading
  the results: "around 2M" was searched too narrowly (missed the best-yield MBR-1001), a preference was taken from a
  listing description ("lake view"), and timing leaked into preferences. Each fix was re-run and confirmed.
- **Checked in the real UI:** web approve in Chrome (task appears, survives a reload), mobile reject in the Expo web
  build (no task). A hydration warning was traced to a browser extension, not our code.
- **Honest about what was not verified:** listed after every step and in "Missing or weak".

## Missing or weak
_(be honest)_
- **Open: the API started with `pnpm dev:api` reported `Asia/Dubai` on `/health` on this Windows laptop**, although
  `TZ=UTC node ...` and `TZ=UTC pnpm -C api exec node ...` both see UTC. Not yet explained (the nest CLI watcher?).
  The assistant never uses the server's timezone (dates are computed in code from `sentAt` in `Asia/Dubai`, with a unit
  test that changes `process.env.TZ`), but the graders start the API with `TZ=UTC`: check before the demo.
- Mobile checked in the Expo web build, not on a phone or emulator.
- Model output varies a little between runs (Karim got 3 recommendations one time, 4 the next, all fitting): evals must
  assert facts (every recommendation fits, MBR-1001 included, nothing invalid), not exact lists.
- The panel shows "up to AED 2,000,000" for "around 2M": the contract has no "approximate" flag.

## How to run the evals
_(fill in once `pnpm -C api eval` exists)_
