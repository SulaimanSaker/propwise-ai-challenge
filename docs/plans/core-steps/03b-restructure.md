# Restructure: `logic/` and `agent/` (`8d1dcf0`)

**Goal.** Keep the folder readable as step 4 and parts 6-10 add files: pure logic, model side, and (later) HTTP and
persistence change for different reasons and are tested differently.

**Built.**
- `git mv` into `logic/` and `agent/`, so history is kept.
- One shared `zodMessage` instead of two copies.
- `logic/boundary.spec.ts`: fails if a `logic/` file imports anything at runtime from outside `logic/` (Nest, ORM,
  SDK). Type-only imports are allowed.
- The layout documented in CLAUDE.md.

**Problems found.** The boundary test caught a slip from the import rewrite: `logic/recommendations.ts` imported its
neighbour as `../logic/listing-checks`. Fixed to `./listing-checks`.

**Verified.**
- No behaviour change: typecheck and all 69 unit tests pass.
- The boundary test fails when a Nest import is added to `logic/cost.ts`.
