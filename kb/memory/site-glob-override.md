---
name: site-glob-override
description: Resolved (filmkit#203) — @lhci/cli was replaced by lighthouse 13.8 directly, so site/package.json no longer needs the rimraf 3 -> glob 14 override
verified: 2026-12-12
source: "AngleOS/filmkit#165, AngleOS/filmkit#166, AngleOS/filmkit#203; site/package.json, site/pnpm-lock.yaml"
metadata:
  type: project
---

**Resolved in `filmkit#203`:** `site/package.json` replaced `@lhci/cli` 0.16.1 with `lighthouse` `^13.8.0` directly (`site/scripts/lighthouse.mjs`), removing `chrome-launcher` 0.13 / `rimraf` 3 / `glob` 7 and dropping the `pnpm.overrides` `"rimraf@3>glob": "^14.0.6"` entry.

Previously, `@lhci/cli` 0.16.1 pulled `chrome-launcher` ^0.13.4 → `rimraf` 3 → `glob` 7 (GHSA-c6wh-w8c3-cv3g), which broke Dependabot security updates (`filmkit#165`) and required the `pnpm.overrides` workaround (`filmkit#166`).
