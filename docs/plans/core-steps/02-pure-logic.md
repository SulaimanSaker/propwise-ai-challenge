# Step 2: pure logic, computed in code (`79f3462`)

**Goal.** Everything CLAUDE.md says to "compute in code, not in the model", as small pure functions with unit tests.

**Plan.** One file per concern, each test built around a real seed or TASK.md case.

**Built** (now in `api/src/assistant/logic/`).
- **`dates.ts`**: turns what the lead asked for (`tomorrow`, `after_weekend`, `weekday`, `in_days`, `date`, `unclear`,
  `none`) into a `dueAt` with the offset.
  - Counts from the message's `sentAt`, in `Asia/Dubai`. Default time 10:00.
  - Never uses the server's timezone.
- **`listing-checks.ts`**:
  - gross yield (`rent / price`);
  - untrustworthy data: MBR-1023 priced at AED 21,500, price per sqft out of range, yield outside 1-15%;
  - duplicates: MBR-1024 repeats MBR-1001.
- **`areas.ts`**: "JLT", "the Marina" and Arabic names mapped to listing area names.
- **`recommendations.ts`**: the final filter on the model's picks.
  - A pick must exist in the agency, be `available` and be trustworthy, and not be a duplicate.
  - It must fit the area, bedrooms, type and budget (±10% only for "around").
  - Nothing for a lead who wants to rent; at most 5.
- **`cost.ts`**: USD per call from token usage (Haiku 5.5 rates, cache rates, long-context rate). An unknown model is
  charged the highest known rate, never less.

**Verified.**
- 40 new unit tests, typecheck.
- Mutation check: using the server's timezone, removing the `available` check and removing the typo-price check
  together made 5 tests fail. Restoring the files brought all 40 back to passing.
