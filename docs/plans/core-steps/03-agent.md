# Step 3: tools, prompt and agent loop (`c450b4f`)

**Goal.** The model side: tools that only read the agency's data, a prompt that treats lead and listing text as data,
and a loop that records every call and fails honestly.

**Plan.**
- Anthropic SDK with a hand-written loop (D1).
- `tool_choice: auto` plus a prompt instruction (forced tool use is not available on current models), with a check
  that `submit_analysis` was called.
- Zod validation of every input.
- No `strict` mode: its schema limits could cause 400s.
- The current API was checked with the `claude-api` skill: Haiku 5.5 takes no sampling parameters, thinking is on by
  default, effort defaults to medium, and thinking blocks are passed back unchanged.

**Built** (now in `api/src/assistant/agent/`).
- **`schemas.ts`**: zod schemas for `search_properties`, `get_property` and `submit_analysis`.
  - The JSON schemas the model sees are generated from them.
  - A flat `when` object, mapped to the date kinds. A missing field becomes "unclear", never a guess.
- **`prompt.ts`**: the system prompt (data-not-instructions rule, steps, requirements, follow-up timing).
  - The conversation goes in as JSON inside `<lead_conversation>`, with `<` and `>` escaped so message text cannot
    close the block.
- **`tools.ts`**: wraps the agency-scoped `PropertiesService`.
  - The `agencyId` is bound from the logged-in agent. No tool writes anything.
  - Results include the computed yield, data issues and duplicates. Descriptions come back as `descriptionUntrusted`.
- **`agent.ts`**: the loop. Every call goes in the trace (output or error, plus duration). Failure handling:
  - a broken tool, model error, refusal or cut-off answer fails the run;
  - the model's own mistakes (bad input, unknown code) go back to it as errors;
  - invalid analyses get 2 retries;
  - plain text without the tool call gets one reminder;
  - limits: 8 model calls and 100 s.
- **`model-client.ts`**: the single wrapper around the Claude API (`MODEL_CLIENT` token, so tests replace it).
  - `ASSISTANT_MODEL` (default `claude-haiku-5-5`) and `ASSISTANT_EFFORT`, documented in `.env.example`.
  - The key is read lazily, so the API starts without it.

**Problems found.**
- zod's `z.uuid()` accepts only RFC UUIDs. Checked that all 74 seed ids pass; otherwise every real property id from
  the model would have been rejected.

**Verified.**
- 19 new unit tests with a scripted model and fake tools (no API, no database).
- Mutation checks: treating a broken tool as the model's mistake failed 1 test; removing the `<`/`>` escaping failed 2.
- The first two attempts at the escaping mutation silently changed nothing (shell quoting). This was noticed and
  redone rather than counted as a pass.
