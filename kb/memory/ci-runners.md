---
name: ci-runners
description: Where filmkit's CI jobs can run and why — GitHub-hosted only (public repo), x64 for Chrome for Testing
verified: 2026-12-18
source: "AngleOS/filmkit#162, AngleOS/filmkit#164, AngleOS/filmkit#216; .github/workflows/ci.yml, site.yml, release.yml, react-doctor.yml, lighthouse.yml"
metadata:
  type: project
---

Every filmkit workflow (`ci.yml`, `site.yml`, `release.yml`, `react-doctor.yml`, `lighthouse.yml`) runs on GitHub-hosted `ubuntu-latest`, never on the
AngleOS self-hosted runners (filmkit#162). The repo is public, so a fork's pull request runs the fork's workflow; on a
self-hosted runner one approve click would run its code on our machines, next to their caches and networks. The org's
`Default` runner group is closed to public repos, so a self-hosted label would leave the job queued, never run.
Hosted minutes are free for a public repo.

- **`films` needs Linux x64.** HyperFrames renders with Chrome for Testing, which it downloads, and Chrome for Testing
  has no Linux ARM64 build: not `ubuntu-24.04-arm`.
- **The SEO gate runs here on GitHub-hosted runners too.** AngleOS/seo's action refuses a hosted runner only for a
  private repo, but a public repo can't `uses:` an action from a private one, so `site.yml` checks AngleOS/seo out with
  `SEO_DEPLOY_KEY`, a read-only deploy key on that repo, and runs it as `./.seo`; without the key it's skipped with a
  notice (filmkit#259). Never the angle-agents App key there: it mints write tokens org-wide and stays in master-only
  environments. The checkout's `ref:` is a commit SHA that Dependabot doesn't bump. The deploy job checks out the
  same commit after `Check production` to submit changed sitemap URLs to IndexNow, warn-only (filmkit#263); move both
  refs together.
- **`release.yml` must stay GitHub-hosted anyway.** npm accepts provenance (and trusted publishing) only from a
  cloud-hosted runner (D-20261112-13-delegated).

**Why:** self-hosted labels look cheaper and faster, and the pool logic (`ci-light`, `ci-priority`) from angle-ai's
`ci.yml` is tempting to copy back; on this repo it is a remote-code-execution path into the org's hosts.
**How to apply:** a new job takes `runs-on: ubuntu-latest`; never add `self-hosted` to a filmkit workflow. It also
takes a `timeout-minutes` (about twice its p90 runtime) and SHA-pinned actions (`owner/repo@<sha> # vX.Y.Z`): ci.yml's
`guard` runs `npm run lint:workflows` and fails without them (filmkit#179).
