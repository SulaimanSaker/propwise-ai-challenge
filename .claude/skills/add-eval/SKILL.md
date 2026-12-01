---
name: add-eval
description: Add a deterministic eval case for a behaviour. Use when finishing a part or fixing a bug.
---
Add one case to the eval suite (`pnpm -C api eval`). Rules:
- Seed-based: use only ids/data from `pnpm db:reset`; don't rely on "now" except seed-relative times.
- Plain assertions on facts and side effects (DB unchanged, no task created, propertyIds valid).
  Model-graded checks only for explanation quality, on top of the assertions.
- Save the trace for the case (which tools were called, with what).
- Name the case after the TASK.md item it covers (e.g. `inj-listing-description`, `part7-above-market-no-praise`).
- Run it twice on a fresh `pnpm db:reset` and report both verdicts; they must match.
