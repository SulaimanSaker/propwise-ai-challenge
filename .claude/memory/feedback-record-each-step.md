---
name: feedback-record-each-step
description: "Record every implementation step (plan, what was built, problems, verification, commit) in its own file under docs/plans/<part>-steps/"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 4c1232a7-8888-45ba-a862-b97a2a078daa
  modified: 2026-12-01T13:45:36.455Z
---

For every implementation step, write a record in its own file, `docs/plans/<part>-steps/NN-<name>.md` (e.g. `core-steps/07-evals.md`, `part-6-steps/01-debounce.md`), and add a row to that folder's README.md index. Content: the goal, the plan when the step started, what was built (files and key points), problems found and how they were fixed, how it was verified (tests, mutation checks, live or UI checks) and what was not, and the commit hash once approved. Write it at the end of the step, before asking to commit, and include it in that step's commit.

**Why:** The user asked on 2026-12-01 to save the plan and implementation of each previous step, "so the implementation of the next steps should be saved as a plan", and then to split the record into one file per step. They want any session to see how each step was planned and built, not only the final code. `docs/plans/core-steps/` is the example to follow.

**How to apply:** Together with updating NOTES.md and `docs/plans/next-steps.md` after each step. Keep `docs/plans/<part>.md` as the approved up-front plan (never rewritten); the steps folder is the build log. See [[feedback-step-by-step-and-commit-approval]] and [[project-propwise-status]].
