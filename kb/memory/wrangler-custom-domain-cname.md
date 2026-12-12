---
name: wrangler-custom-domain-cname
description: Cloudflare Workers Custom Domains rejects unproxied CNAMEs with 100117 even when wrangler sends override_existing_dns_record=true
---

When moving `filmkit.anglehq.net` from GitHub Pages to Cloudflare Workers static assets (`filmkit#215`), `wrangler deploy --env ""` failed in CI with Cloudflare error `100117` (`Hostname 'filmkit.anglehq.net' already has externally managed DNS records (A, CNAME, etc)`), even though Wrangler 4.173.1 sets `override_existing_dns_record: true` when stdout is not a TTY.

Cloudflare's `/workers/scripts/{name}/domains/records` endpoint refuses to silently replace an existing unproxied (DNS-only) CNAME like `filmkit.anglehq.net -> angleos.github.io`. Deleting only that legacy CNAME via the Cloudflare DNS API (`site/scripts/live-checks.mjs --clear-legacy-cname`, gated behind `Check staging` in `.github/workflows/site.yml`) unblocks the cut-over and becomes an idempotent no-op on every later deploy.
