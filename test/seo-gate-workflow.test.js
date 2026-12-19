// site.yml runs AngleOS/seo's SEO gate on the built site (filmkit#259). AngleOS/seo is private and filmkit public, so
// the check job checks the action out with a read-only deploy key and runs it locally, on a GitHub-hosted runner, and
// skips it with a notice where the key isn't (fork and Dependabot PRs). Read by indentation, as lint-workflows.js does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const SITE = readFileSync(new URL("../.github/workflows/site.yml", import.meta.url), "utf8");

/** The `check` job's lines, up to the next job. */
function checkJob() {
  const lines = SITE.split("\n");
  const start = lines.indexOf("  check:");
  assert.ok(start >= 0, "site.yml has a check job");
  const end = lines.findIndex((l, i) => i > start && /^ {2}[A-Za-z0-9_-]+:/.test(l));
  return lines.slice(start, end).join("\n");
}

/**
 * The step whose first line matches `head`, up to the next step.
 * @param {string} job
 * @param {RegExp} head
 */
function step(job, head) {
  const steps = job.split(/\n(?= {6}- )/);
  const found = steps.find((s) => head.test(s));
  assert.ok(found, `check job has a step matching ${head}`);
  return `${found}\n`;
}

test("site.yml runs on pull requests and master pushes, its check job on a GitHub-hosted runner", () => {
  assert.match(SITE, /^ {2}pull_request:\n/m);
  assert.match(SITE, /^ {2}push:\n {4}branches: \[master\]/m);
  assert.match(checkJob(), /^ {4}runs-on: ubuntu-latest$/m);
  assert.doesNotMatch(SITE, /self-hosted/);
});

test("the gate runs from a pinned AngleOS/seo checkout on site/out, after the build, without an artifact", () => {
  const job = checkJob();
  const gate = step(job, /name: SEO gate\n/);
  assert.match(gate, /uses: \.\/\.seo\n/);
  assert.match(gate, /target: site\/out\n/);
  assert.match(gate, /base-url: https:\/\/filmkit\.anglehq\.net\/\n/);
  assert.doesNotMatch(gate, /upload:/);
  assert.ok(job.indexOf("run: pnpm build") < job.indexOf("name: SEO gate\n"), "the gate runs after the build");

  const checkout = step(job, /repository: AngleOS\/seo/);
  assert.match(checkout, /ref: [0-9a-f]{40} {3}# Dependabot doesn't bump a checkout ref/);
  assert.match(checkout, /path: \.seo\n/);
  assert.match(checkout, /persist-credentials: false/);
});

test("only a read-only deploy key reaches AngleOS/seo, and the gate is skipped with a notice without it", () => {
  const job = checkJob();
  assert.match(job, /SEO_KEY_SET: \$\{\{ secrets\.SEO_DEPLOY_KEY != '' \}\}/);
  const checkout = step(job, /repository: AngleOS\/seo/);
  assert.match(checkout, /id: seo-checkout\n/);
  assert.match(checkout, /if: \$\{\{ env\.SEO_KEY_SET == 'true' \}\}/);
  assert.match(checkout, /ssh-key: \$\{\{ secrets\.SEO_DEPLOY_KEY \}\}/);
  assert.match(step(job, /name: SEO gate\n/), /if: \$\{\{ steps\.seo-checkout\.outcome == 'success' \}\}/);
  const skipped = step(job, /name: SEO gate skipped/);
  assert.match(skipped, /if: \$\{\{ env\.SEO_KEY_SET != 'true' \}\}/);
  assert.match(skipped, /::notice title=SEO gate::/);
  assert.equal(SITE.match(/SEO_DEPLOY_KEY \}\}/g)?.length, 1, "the key itself reaches the checkout only");
  // The angle-agents App key mints write tokens for every org repo: master-only environments, never a PR job.
  assert.doesNotMatch(job, /ANGLE_AGENTS_APP_KEY|create-github-app-token/);
});
