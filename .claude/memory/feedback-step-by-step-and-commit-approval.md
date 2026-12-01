---
name: feedback-step-by-step-and-commit-approval
description: "Build in small reviewable steps, stop after each, and never commit without the user's explicit approval"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 4c1232a7-8888-45ba-a862-b97a2a078daa
  modified: 2026-12-01T13:35:01.543Z
---

Work one small step at a time and stop after each step with a report (what changed, how it was verified, what was not verified). Never run `git commit` until the user explicitly approves that commit ("commit", "approve", "commit and continue").

**Why:** The user said "do the implementation step by step" and later "don't commit before my approval" while building the core assistant (2026-12-01). They review each step and often ask for explanations before approving.

**How to apply:** After each step: run the relevant checks, then summarise and ask "commit and continue?". Prefer Edit/Write tools over clever shell/node scripts for edits (the user interrupted a node-script edit once); scripts are fine for read-only checks. See [[project-propwise-status]].
