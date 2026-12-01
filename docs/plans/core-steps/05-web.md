# Step 5: web AI assistant panel (`8313f34`)

**Goal.** TASK.md item 5, web: start an analysis; see what was understood, the recommendations and the follow-up with
Approve and Reject; an approved task appears in the Tasks list.

**Built.**
- `web/src/lib/api.ts`: the contract types, plus `listRuns`, `startRun` and `decideAction`.
- `web/src/components/AssistantPanel.tsx`:
  - loads the latest run;
  - "Analyse latest message";
  - shows the requirements, summary, ranked listings (price, yield or "yield unknown") and the follow-up (due date in
    the agent's timezone, "Date unclear" note, Approve/Reject);
  - a failed run is shown as an error, never "Nothing fits";
  - approval warnings, and the tool calls in a collapsible list.
- `page.tsx` passes the token and timezone, and reloads Tasks after an approval.

**Problems found.**
- An edit script was interrupted by the user. The file was checked (unchanged) and the edit redone with plain edits.
- A hydration warning in the browser came from a browser extension (ColorZilla), not our code.

**Verified.**
- 8 component tests with the API mocked.
- In Chrome: started a run on Karim (MBR-1001 first, due 2 Dec 10:00), approved it, saw the task appear, and reloaded
  the page: the approval and the task persisted.
