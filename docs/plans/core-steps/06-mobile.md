# Step 6: mobile AI assistant card (`337629f`)

**Goal.** TASK.md item 5, mobile: show the same result for the lead. Starting a run, Approve and Reject are a bonus;
all three were built.

**Built.**
- `mobile/src/lib/api.ts`: the same types and calls as web.
- `mobile/src/components/AssistantPanel.tsx`: the web panel's features in React Native, including Approve and Reject.
- `[id].tsx`: passes the token and timezone, and reloads Tasks after an approval.

**Problems found.** An `act(...)` warning in one test: this version of the testing library expects `fireEvent` to be
awaited. Fixed, and the warning is gone.

**Verified.**
- 6 component tests.
- In the Expo web build: started a run on Fatima (Arabic; "غداً" became 2 Dec 10:00; summary in English), rejected
  it, and Tasks stayed empty.
- Not checked on a phone or emulator.
