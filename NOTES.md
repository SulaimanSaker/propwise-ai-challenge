# NOTES

## What I built
_(update per part)_

| Part | Status | Notes |
| --- | --- | --- |
| Core assistant (1-5) | API done (steps 1-4); web, mobile, evals next | Live on Haiku 5.5: ~4-8 s and ~$0.001-0.002 per run |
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

## Missing or weak
_(be honest)_

## How to run the evals
_(fill in once `pnpm -C api eval` exists)_
