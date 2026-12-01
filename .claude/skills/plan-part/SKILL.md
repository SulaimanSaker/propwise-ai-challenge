---
name: plan-part
description: Plan one TASK.md part (core assistant or parts 6-10) before coding. Use at the start of each part.
disable-model-invocation: true
---
Read the TASK.md section for the given part ($ARGUMENTS), plus the API contract and "Rules the assistant must follow".

Do NOT write code. Output a plan of at most 25 lines:
1. Behaviours to deliver (one bullet per requirement, quoted from TASK.md)
2. Files to create/change
3. What is computed in code vs. by the model
4. Risks/edge cases (concurrency, retries, tenant scoping, dirty data, injection)
5. Test plan: unit, e2e, and the eval case(s) to add
6. Open questions for me

If the plan involves a real trade-off (more than one reasonable approach), also draft a decision entry for NOTES.md:
`## D<n>: <title>` with Context, Options, Decision, Consequences (5-8 lines). Skip this when there is no real choice.

Stop and wait for approval. Do not write any file before I approve.

After I approve, save the approved plan (without the "Open questions" section, with any answers folded in) to
`docs/plans/<part>.md`, where `<part>` is `core` or `part-N`. Add the decision entry, if any, to NOTES.md under "Decisions".
Don't update the plan file later as the code changes; it records what was intended. The plan file is committed with the part.
