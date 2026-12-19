---
name: seo-gate-baseline
description: How site.yml's SEO gate finds master's baseline (an actions cache entry per master run), how to tell a compared run from a no-baseline one, and what makes a PR fall back to no-baseline
verified: 2026-12-19
source: "AngleOS/filmkit#259, AngleOS/filmkit#262; .github/workflows/site.yml; AngleOS/seo@877838e action.yml, seo_audit/gate.py; site runs 50426853910, 50449856290, 50450526780, 50453879111"
metadata:
  type: project
---

Each `site.yml` run on master saves the gate's report as the actions cache entry
`seo-audit/filmkit.anglehq.net/<run id>-<attempt>`. A pull request saves nothing; it restores the newest entry under
the `seo-audit/filmkit.anglehq.net/` prefix (a PR can read its base branch's caches) and compares with it.

Read the `SEO gate` step's log line (in the `seo` job, since AngleOS/projects#1762; the `check` job before), not the
step's colour, since both modes pass:

- `SEO gate passed (regressions): …` with `Cache restored from key: seo-audit/filmkit.anglehq.net/<run>-1` means it
  compared with that master run. The job summary then says "Compared with …", not "No base report …".
- `SEO gate passed (no-baseline): …` plus the notice "No base report to compare with" means nothing could fail the run.

Confirmed on 2026-12-19 (filmkit#262): the #261 master push (run 50426853910) found no cache, passed in no-baseline
mode and saved `…/50426853910-1`. The next PR touching `site/`, #264 (run 50449856290), restored that key and passed in
regressions mode. #264's master push saved `…/50450526780-1`, which #269's PR (run 50453879111) compared with.
Every run audited 1 page: the site is one page plus the 404.

**What drops a PR back to no-baseline:** `site.yml` runs on master only when a push touches its `paths:`, and GitHub
evicts a cache entry nobody has read for 7 days. A quiet week can leave PRs ungated without any failure. Run
`site.yml` on master by hand (`workflow_dispatch`) to record a fresh baseline. Changing the gate's `base-url` or `name`
changes the key prefix and starts from no baseline too.
