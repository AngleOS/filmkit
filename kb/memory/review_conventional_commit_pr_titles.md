---
name: review_conventional_commit_pr_titles
description: Title every PR as a Conventional Commit (type(scope)!: summary) using a valid type, never a prose prefix like "fix master:" or "FilmKit site:"
verified: 2026-12-14
source: "AngleOS/filmkit#218, AngleOS/filmkit#220, AngleOS/filmkit#241"
metadata:
  type: project
---

Write every pull request title as a Conventional Commit: `type(scope)!: summary` (or `type: summary`), where `type` is one of `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, or `chore`, `scope` names the package or area (e.g., `site`, `cli`, `ci`, `kb`), and `!` precedes `:` only on breaking changes. Never put spaces or product names in the `type` position (such as `fix master:` or `FilmKit site:`) and never put version numbers in the title.

**Why:** GitHub squash-merges PRs using the PR title as the commit subject, which release tooling parses to compute versions. agentd's review pass rejects non-Conventional Commit titles as a major finding, adding an extra review round before merge.

**How to check before pushing:** Inspect the title passed to `gh pr create --title` (or `gh pr view --json title`) against `^(feat|fix|perf|refactor|docs|test|build|ci|chore)(\([^)]+\))?!?: .+`. If an already-open PR has an invalid title, fix it with `gh pr edit <number> --title 'type(scope): summary'` — no push is needed.

## Evidence

- 2026-12-12 https://github.com/AngleOS/filmkit/pull/220#pullrequestreview-6310291113 — PR title `FilmKit site: fix desktop Lighthouse preset and live Cloudflare beacon chain` used `FilmKit site` instead of a Conventional Commit type
- 2026-12-12 https://github.com/AngleOS/filmkit/pull/218#pullrequestreview-6310270613 — PR title `fix master: deploy — allow Cloudflare edge beacon in live Lighthouse network-dependency-tree check` used `fix master` instead of a Conventional Commit type (`fix(site): …`)
