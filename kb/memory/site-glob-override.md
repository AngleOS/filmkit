---
name: site-glob-override
description: site/package.json overrides rimraf 3's glob to 14 so @lhci/cli's chrome-launcher stops pulling the flagged glob 7; drop it when @lhci/cli leaves chrome-launcher 0.13
verified: 2026-12-07
source: "AngleOS/filmkit#165, AngleOS/filmkit#166; site/package.json, site/pnpm-lock.yaml"
metadata:
  type: project
---

`@lhci/cli` 0.16.1 (the latest) takes `chrome-launcher` ^0.13.4, which takes `rimraf` 3, which takes `glob` 7. Glob's
advisory GHSA-c6wh-w8c3-cv3g covers every version up to 14.0.5 and no glob 7 is patched, so Dependabot's security update
for `/site` fails with `security_update_not_possible` and the `Dependabot` run on `master` goes red (filmkit#165).

`site/package.json` sets `pnpm.overrides` `"rimraf@3>glob": "^14.0.6"`. Glob 14's CommonJS build still gives rimraf 3
`hasMagic` and `sync`, and chrome-launcher removes its `mkdtemp` profile dir, a path without glob characters, so rimraf
never calls the callback-style `glob()` that glob 14 dropped.

Drop the override once `@lhci/cli` moves to a `chrome-launcher` without `rimraf` 3 (`pnpm why glob` in `site/`).
A transitive bump that stays inside its parent's range (minimatch 11.0.8 → 11.0.10 under glob 14) needs no override:
edit the lockfile entry. `pnpm update <pkg> --depth Infinity` also re-resolves unrelated packages.
