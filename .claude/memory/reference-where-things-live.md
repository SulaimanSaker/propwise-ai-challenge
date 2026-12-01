---
name: reference-where-things-live
description: "Map of which repo file holds decisions, judgement calls, eval and part requirements, seed data and fixes, so memory points there instead of copying"
metadata:
  node_type: memory
  type: reference
  originSessionId: 6f1f23de-c922-4469-bf21-aaf2f3119ea9
  modified: 2026-12-01T14:08:01.252Z
---

These live in the repo and are the source of truth; read them there, don't copy them into memory:
- **Decisions D1 (Anthropic SDK loop) and D2 (React Query vs usePoll, open, decide at part 6):** NOTES.md "Decisions".
- **Judgement calls** (around-X ±10%, 10:00 default, listings never recommended): NOTES.md "Judgement calls in the code".
- **Agency-leak fix** (chained `orWhere` in `PropertiesService.search`; nest any OR under the agency filter): NOTES.md "Fixes to the starting code".
- **Step 7 eval requirements** (8 categories, facts to assert): `docs/plans/next-steps.md` "Next".
- **Parts 6-10 key rules:** `docs/plans/next-steps.md` "After step 7"; TASK.md is the source of truth.
- **Seed login, stable ids, which lead tests what:** `docs/plans/next-steps.md` and `seed/*.json`, `api/src/db/stable-id.ts`.
- **What is weak or unverified:** NOTES.md "Missing or weak".
- **Per-step build history:** `docs/plans/core-steps/` (index in its README.md).

**How to apply:** if one of these files and memory disagree, trust the file and fix or delete the memory. See [[project-propwise-status]].
