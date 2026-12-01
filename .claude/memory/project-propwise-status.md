---
name: project-propwise-status
description: Where the Propwise AI assistant build stands and what is next (as of 2026-12-01)
metadata:
  node_type: memory
  type: project
  originSessionId: 4c1232a7-8888-45ba-a862-b97a2a078daa
  modified: 2026-12-01T13:37:54.113Z
---

As of 2026-12-01: core assistant steps 1-6 committed (DB tables, pure logic, agent loop, run/approve endpoints + e2e, web panel, mobile card). Next: step 7 eval suite (`pnpm -C api eval`), then /review-part, then parts 6-10 in TASK.md order.

**Why:** 4-hour assessment graded on how far it got and how well each part works; evals are required.

**How to apply:** Start from `docs/plans/next-steps.md` (the living handoff: done / next / open items, updated after every step). Then read NOTES.md (decisions D1, open D2 React Query, "Missing or weak") and docs/plans/core.md before continuing. Open item: `pnpm dev:api` reported Asia/Dubai instead of UTC on /health on this Windows machine. Follow [[feedback-step-by-step-and-commit-approval]].
