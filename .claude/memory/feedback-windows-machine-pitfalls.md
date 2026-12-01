---
name: feedback-windows-machine-pitfalls
description: "Pitfalls hit on this Windows/Git Bash machine — /tmp mismatch, tsx+ORM hang, half-reset DB migrations, silent sed no-ops, killing processes"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 6f1f23de-c922-4469-bf21-aaf2f3119ea9
  modified: 2026-12-01T14:08:13.292Z
---

- Git Bash `/tmp` is not the folder Node sees; use the scratchpad or a repo path.
- A tsx script importing the ORM/services directly hangs (no decorator metadata). Boot through Nest (`Test.createTestingModule({ imports: [AppModule] })`) like the e2e tests and the eval harness.
- A failed `pnpm db:reset` leaves the DB half-dropped, and a migration generated then recreates every table. Reset to the committed migrations first, then `pnpm -C api db:migration:create`. Read every generated migration (one had `default [object Object]` from a json-column initialiser).
- A running API reads `api/.env` at start: restart it after a `.env` change.
- `sed` with nested quotes can silently change nothing; confirm the file actually changed (critical for mutation checks). Long multi-heredoc bash commands can also fail to parse here; use the Write tool for files.
- Stopping processes may be blocked by the permission classifier; `taskkill //PID <pid> //F` works on a process you started yourself. Ask before stopping one you didn't start ([[project-temporary-open-items]]).

**Why:** each cost time in earlier sessions.

**How to apply:** Check this before scripting, migrations, or mutation tests.
