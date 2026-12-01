---
name: project-temporary-open-items
description: Short-lived items as of 2026-12-01 — dev:api showed Asia/Dubai on /health; dev servers that may be running. Delete each when resolved.
metadata:
  node_type: memory
  type: project
  originSessionId: 6f1f23de-c922-4469-bf21-aaf2f3119ea9
  modified: 2026-12-01T14:08:05.014Z
---

Temporary (delete each line once it no longer holds):
- **TZ on /health:** `pnpm dev:api` reported `Asia/Dubai` on `/health` on this Windows machine, while `TZ=UTC node ...` sees UTC (suspect: nest CLI watcher). Graders run `TZ=UTC pnpm dev:api`, so check before the demo and record the result in NOTES.md "Missing or weak".
- **Servers that may be running:** web :3000 and Expo :8081 (the user's), API watcher :3001, test API :3011 (`TZ=UTC PORT=3011 node api/dist/main`). Ask before stopping any process you didn't start.

**Why:** both affect the next session's work but will stop being true soon.

**How to apply:** check whether each still holds at session start; when one is resolved, delete its line (and this file when empty). See [[feedback-windows-machine-pitfalls]].
