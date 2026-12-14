---
name: lighthouse-beacon-dependency-tree
description: Cloudflare Web Analytics injects a High-priority module beacon on live anglehq.net pages that makes Lighthouse network-dependency-tree-insight score 0 even when mapped to ~NOTFOUND
verified: 2026-12-14
source: "AngleOS/filmkit#218, AngleOS/filmkit#220; site/scripts/lighthouse.mjs, site/src/lib/site-infra.test.tsx"
metadata:
  type: project
---

On live `anglehq.net` pages, Cloudflare Web Analytics injects `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/...">` into browser HTML responses. Chrome fetches module scripts at `High` priority, and Lighthouse 13.8's `NetworkDependencyTree` insight (`@paulirish/trace_engine`) fails (`score: 0`) whenever any `High`-priority child request hangs off the document — even when `--host-resolver-rules` maps `static.cloudflareinsights.com` to `~NOTFOUND` (`transferSize: 0`, `statusCode: -1`).

`site/scripts/lighthouse.mjs` keeps `network-dependency-tree-insight` strictly enforced (`score === 1`) on local `out/` runs. On live `SITE_ORIGIN` runs (`ignoreBeaconChain`), `isOnlyBeaconDependencyChain()` allows `score !== 1` only when every non-root child node in `network-tree` has exact hostname `static.cloudflareinsights.com`, the audit has no warnings, and there are no non-empty `table` items (such as preconnect candidates); any first-party or other third-party child still fails and prints the offending URL(s).
