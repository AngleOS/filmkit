---
type: decision
id: D-20261218-release-please
date: 2026-12-18
---
## D-20261218-release-please · Release filmkit to npm from Conventional Commits with release-please

- **Decision:** release-please (`release-please-config.json`, `.release-please-manifest.json`; release-type `node`,
  `bump-minor-pre-major`, tags `v<version>`) keeps one release PR open from the squash titles on master. It bumps
  `package.json` and writes `CHANGELOG.md`. Commits that touch only `site/`, `kb/`, `.github/` or `test/` stay out
  of it. Merging the release PR tags the version, makes the GitHub Release, and publishes to npm.
  - **Root files:** `exclude-paths` matches only directories, so a site or CI commit that also touches a root file
    such as `.gitleaksignore` still counts (filmkit#264 cut a spurious 0.4.0 PR, filmkit#266, that way). Its PR body
    gets a `BEGIN_COMMIT_OVERRIDE` block with a non-releasing type (`chore`, `ci`).
  - **One workflow:** the release-please job and the publish job are both in `.github/workflows/release.yml`, on
    `push: master`. npm's trusted publisher for filmkit names that file, so the publish can't move. `publish` runs when
    release-please reports `release_created`, not on the tag's push. It keeps the tag/version check, `npm ci`,
    `npm test`, `ubuntu-latest` and `id-token: write`.
  - **Auth:** release-please uses an angle-agents App token minted from `ANGLE_AGENTS_APP_KEY`, a secret of the
    master-only `release` environment, as design does (design `D-20261212-release-please`). A release PR opened with
    `GITHUB_TOKEN` starts no workflow, so it would never get the `ci-ok` check the ruleset requires.
  - **The first release:** the user-facing PRs between 0.1.0 and this one had non-conventional titles (`brand: …`,
    `tour: …`), which release-please skips. filmkit#248's PR body carries a `BEGIN_COMMIT_OVERRIDE` block listing them
    as `feat`/`fix` commits, so the first release PR is 0.2.0 with their changelog.
- **Why:** 0.1.0 was the only version on npm a month after it shipped. Nothing in the repo made a `v*` tag, so
  nothing merged after it reached `npx filmkit`.
- **Alternatives:** a separate `release-please.yml` that tags with the App token so `release.yml`'s `push: tags` runs
  (design's layout): two files to keep in step for one package, for the same result. `GITHUB_TOKEN` for release-please:
  no CI on the release PR, so it could not merge.
- **Supersedes:** the "only on v* tags" trigger in `D-20261112-13-delegated`; the GitHub-hosted runner and provenance
  stand. [filmkit#248](https://github.com/AngleOS/filmkit/issues/248).
