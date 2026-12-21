---
name: review_tests_fail_when_claim_breaks
description: Make every test fail when the property its name claims breaks; break the code once and watch it go red before pushing
verified: 2026-12-20
source: "AngleOS/filmkit#267, AngleOS/filmkit#273, AngleOS/filmkit#274"
metadata:
  type: project
---

Write each test so that it goes red when the property in its name breaks, in every form that property can break. A
test named for a guarantee must check that guarantee itself, not a neighbour of it. A check on a list or a path must
cover every spelling the real file allows. An invariant between two sets must hold in both directions. Name the test
for what it actually checks when a narrower check is all you can write.

**Why:** filmkit's workflow, release and site tests read YAML, JSON and CSS as text. A narrow regex or a one-way
comparison passes on the input the author wrote and also on the regression the test exists to stop. Reviewers caught
three such tests in one week: a `run:` scan that skipped `- run:` steps, a one-way `exclude-paths` overlap check that
also passed on `"."`, and a test claiming the site imports the transitions that only read the dependency's own CSS.

**How to check before pushing:** for each new or renamed test, make the change it guards against by hand and run
`node --test <file>` (or the site's `pnpm test`): delete the import, add a step in the other YAML style (`- run:` as
well as `name:` then `run:`), put the overlap the other way round, use `"."` or a trailing slash. The test must fail
each time. Revert the change, then compare the test name with the assertions once more.

Prevention: https://github.com/AngleOS/projects/issues/2088

## Evidence

- 2026-12-19 https://github.com/AngleOS/filmkit/pull/274#pullrequestreview-6425758440 — `run:` scan matched only 8-space `run:`, so a `- run:` step bypassed the isolation test; the secret exclusion was checked on `check` only, not on `seo`
- 2026-12-19 https://github.com/AngleOS/filmkit/pull/273#pullrequestreview-6425693207 — test named "ships reduced-motion cross-document transitions" still passed with the site's `@import` deleted
- 2026-12-19 https://github.com/AngleOS/filmkit/pull/267#pullrequestreview-6421914564 — `exclude-paths` invariant checked overlap one way only and passed on `"."` and `"test/"`
