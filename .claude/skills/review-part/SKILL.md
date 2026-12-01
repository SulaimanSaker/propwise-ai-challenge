---
name: review-part
description: Independent adversarial review of the current diff against TASK.md rules. Use after finishing a part, before committing.
context: fork
disable-model-invocation: true
---
Review `git diff` (staged + unstaged) as a skeptical reviewer who has not seen the implementation reasoning. Do not edit code.

Check, citing file:line:
- Tenant scoping: any query/tool reachable without agencyId? Cross-agency ids -> 404?
- Approval gate: can a run create/change a task, lead, message or property? Approve twice = one task?
- Injection: is listing/message text ever placed where it could act as an instruction?
- Honest failures: any catch that turns an error into "nothing found"?
- Recommendations: ids validated as existing, same agency, `available`?
- Dates: computed in code in Asia/Dubai? Weekend and "unclear" handled?
- Concurrency/idempotency: duplicate messageId, parallel runs, budget race, check-then-act without a lock/transaction?
- Contract: shapes match TASK.md and api/src/common/dto.ts; trace has output/error/durationMs.
- Tests/evals: does each new behaviour have an assertion that would fail if it broke? For the 3 most important new
  behaviours, name the smallest code change that would break each (e.g. "drop the `status !== 'available'` check")
  and the test that would catch it, or say that none would. Check the builder's report for a mutation check of each.

Report: BLOCKERS / SHOULD FIX / NITS. Be concrete; write "none" for a section that is clean.
