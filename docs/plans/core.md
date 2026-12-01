# Plan: core assistant (parts 1-5)

Approved 2026-12-01. Records what was intended; not updated as the code changes.

## 1. Behaviours
- "pulls out what the lead wants: area, bedrooms, budget, property type, buy/rent, ... 'good rental yield'" -> `requirements`.
- "searches ... listings and reads property details through tools you define" -> tools `search_properties`, `get_property`, `get_lead` (conversation + agent timezone), each wrapping the agency-scoped services.
- "picks the listings that really fit, ranks them, says why ... gross yield `annualRentAed / priceAed`" -> `recommendations` + `summary`.
- "drafts a follow-up task. Nothing is saved until Sara approves it" -> `create_follow_up_task` action; approve/reject idempotent, cross-transition 409.
- Contract: POST/GET runs, approve/reject; another agency 404, unknown messageId 404, no inbound message 422, exact failed-run shape.
- Web panel + mobile card (mobile: load latest + start; approve/reject if time).

## 2. Files
- `api/src/assistant/`: module, controller, service, `agent.ts` (loop), `tools.ts`, `schemas.ts` (zod), pure `dates.ts`, `yield.ts`, `validate.ts` + `.spec`s.
- Entities `AssistantRun`, `ProposedAction` + migration; `toAssistantRunDto` in `common/dto.ts`.
- `api/test/assistant.e2e-spec.ts`; web `page.tsx` + mobile `[id].tsx` with api client helpers.

## 3. Code vs. model
- Model: extraction, which tools to call, reasons, summary, task title/notes.
- Code: yield + plausibility; post-filter recommendations (exists, agency, `available`, within budget +/-10%);
  `dueAt` resolved from a model-returned `{kind: tomorrow|in_days|weekday|after_weekend|none|unclear, ...}`
  against the message `sentAt` in Asia/Dubai.

## 4. Risks
- Injection (MBR-1006, MBR-1019): data in `<data>` tags; the model has no write tools.
- Dirty data (MBR-1023 priced 21,500): yield > 15% or < 1% ignored and flagged.
- Tool/model/zod error -> run `failed`. Double approve race: unique `taskId` on the action + row lock.
- Tenant scoping: every lookup by `agencyId` from the JWT. Timezone via `Intl` Asia/Dubai, never server local.

## 5. Tests
- Unit: date resolver (tomorrow, Friday-night UTC = Saturday Dubai, after the weekend, unclear), yield/plausibility, validator.
- e2e (model stubbed via injectable `ModelClient`): run shape, failed shape, 404/422, approve x2 = one task, 409s, cross-agency 404, no task before approval.
- Evals (live model): Karim extraction, Marina match, no fit, unclear date, injection, tool failure (forced throw), right tool, no action without approval.

## Answers folded in
- SDK: `@anthropic-ai/sdk` with a hand-written tool loop (see NOTES.md D1).
- Model: `ASSISTANT_MODEL` env var, default `claude-haiku-5-5`; added to `.env.example`.
- Execution: POST is synchronous (returns the finished run), but persists a `running` row first and finalises it,
  so part 6 / stretch async can reuse the same runner in the background.
