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

### D1: Agent loop on @anthropic-ai/sdk, decisions validated in code
- **Context:** Both the Anthropic SDK and the Vercel AI SDK are installed. TASK.md warns that sampling and forced tool calls changed in the current API. We need a full trace and token usage (part 10).
- **Options:** (a) Vercel AI SDK `generateText` + tools, Propwise's stack. (b) Anthropic SDK with a hand-written tool loop, finishing with a `submit_analysis` tool whose input zod validates.
- **Decision:** (b). Every tool call is under our control for the trace, `usage` is exact per call for the budget, and the docs to check are first-party. Model set by `ASSISTANT_MODEL` (default `claude-haiku-5-5`, cheap for the part 10 budget).
- **Consequences:** About 80 more lines of loop code than (a). The final answer arrives as tool input that zod validates, and code filters the propertyIds again. Moving to the AI SDK later means changing only `agent.ts`. If Haiku extracts badly in evals, that goes in NOTES.md (stretch 4 compares models).

## How I worked with AI tools
- Workflow: `/plan-part` -> approve -> plan saved to `docs/plans/` -> build -> `/add-eval` -> `pnpm check` -> `/review-part` -> commit. See CLAUDE.md and `.claude/`.
- Guard hook (`.claude/hooks/guard.mjs`): blocks `.env` and existing-migration edits, and `git commit` while api typecheck/unit tests fail.
- Code brought in from before today: none.

## Missing or weak
_(be honest)_

## How to run the evals
_(fill in once `pnpm -C api eval` exists)_
