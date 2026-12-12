---
name: pnpm-minimum-release-age
description: site/pnpm-workspace.yaml excludes @angleos/* from minimumReleaseAgeExclude so Dependabot's 72 h --config.minimum-release-age doesn't reject freshly Renovate-bumped @angleos/ui on unrelated /site updates
verified: 2026-12-11
source: "AngleOS/filmkit#207; site/pnpm-workspace.yaml, .github/dependabot.yml, test/dependabot.test.js"
metadata:
  type: project
---

Dependabot runs `pnpm update <dep>@<ver> --lockfile-only --config.minimum-release-age=4320` (72 h) in `/site`. Because
pnpm 10 has no `trustLockfile` (added in pnpm 11.3), every dependency in `site/package.json` is checked against the
72 h window, not just the package being updated. Self-hosted Renovate bumps `@angleos/ui` within hours of release, so
every unrelated `/site` update failed with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` (`update_not_possible`).

`site/pnpm-workspace.yaml` sets `minimumReleaseAgeExclude: ["@angleos/*"]`. Keep it there rather than in `site/.npmrc`
(Dependabot regenerates `.npmrc` and pnpm 11+ ignores non-registry `.npmrc` settings) or `site/package.json` (pnpm 10
ignores `pnpm.minimumReleaseAgeExclude` in `package.json`). No `packages:` key is needed; `pnpm install --frozen-lockfile`
and `site/package.json`'s `pnpm.overrides` work unchanged, and Dependabot's file fetcher skips workspace member scanning
when `packages` is absent.
