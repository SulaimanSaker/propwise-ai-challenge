# Core assistant (TASK.md 1-5): step-by-step record

How the approved plan (`docs/plans/core.md`) was built, one step and one commit at a time. Each file covers one step:
the goal, the plan when it started, what was built, problems found on the way, and how it was verified. Each step
was reported, explained on request and approved before its commit.

| Step | File | Commit |
| --- | --- | --- |
| 1 Storage for runs and proposed actions | [01-storage.md](01-storage.md) | `5dae119` |
| 2 Pure logic, computed in code | [02-pure-logic.md](02-pure-logic.md) | `79f3462` |
| 3 Tools, prompt and agent loop | [03-agent.md](03-agent.md) | `c450b4f` |
| Restructure into `logic/` and `agent/` | [03b-restructure.md](03b-restructure.md) | `8d1dcf0` |
| 4 Run and approval endpoints | [04-api.md](04-api.md) | `b98da90` |
| 5 Web AI assistant panel | [05-web.md](05-web.md) | `8313f34` |
| 6 Mobile AI assistant card | [06-mobile.md](06-mobile.md) | `337629f` |
| 7 Eval suite | next (see `docs/plans/next-steps.md`) | |

New steps get their own file here (`07-evals.md`, ...), in the same format, plus a row in this table.

## Housekeeping commits after step 6
- `c868a1e`: NOTES.md. Open decision D2 (React Query vs a small `usePoll` hook, to decide at part 6), the status
  table, open items. Project memory for future sessions.
- `0ea228b`: `docs/plans/next-steps.md` as the living handoff; CLAUDE.md says to update it after every step.
- `3868a57`: NOTES.md "How the AI's work was checked"; pitfalls on this machine; the "prove new tests can fail" rule
  (CLAUDE.md and `/review-part`); `api/scripts/live-run.mjs`.
