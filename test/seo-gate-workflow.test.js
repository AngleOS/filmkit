// site.yml runs AngleOS/seo's SEO gate on the built site (filmkit#259). AngleOS/seo is private and filmkit public, so
// the check job checks the action out with a read-only deploy key and runs it locally, on a GitHub-hosted runner, and
// skips it with a notice where the key isn't (fork and Dependabot PRs). After production is live, the deploy job runs
// the same action to submit changed URLs to IndexNow (filmkit#263). Read by indentation, as lint-workflows.js does.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const SITE = readFileSync(new URL("../.github/workflows/site.yml", import.meta.url), "utf8");
const PUBLIC = new URL("../site/public/", import.meta.url);

/**
 * A job's lines, up to the next job.
 * @param {string} name
 */
function job(name) {
  const lines = SITE.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.ok(start >= 0, `site.yml has a ${name} job`);
  const end = lines.findIndex((l, i) => i > start && /^ {2}[A-Za-z0-9_-]+:/.test(l));
  return lines.slice(start, end === -1 ? undefined : end).join("\n");
}

const checkJob = () => job("check");
const deployJob = () => job("deploy");

/**
 * The step whose first line matches `head`, up to the next step.
 * @param {string} job
 * @param {RegExp} head
 */
function step(job, head) {
  const steps = job.split(/\n(?= {6}- )/);
  const found = steps.find((s) => head.test(s));
  assert.ok(found, `the job has a step matching ${head}`);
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
  assert.equal(
    SITE.match(/SEO_DEPLOY_KEY \}\}/g)?.length,
    2,
    "the key itself reaches the two AngleOS/seo checkouts only",
  );
  for (const j of [checkJob(), deployJob()]) {
    assert.equal(j.match(/SEO_DEPLOY_KEY \}\}/g)?.length, 1);
    assert.match(step(j, /ssh-key: \$\{\{ secrets\.SEO_DEPLOY_KEY \}\}/), /repository: AngleOS\/seo\n/);
  }
  // The angle-agents App key mints write tokens for every org repo: master-only environments, never a PR job.
  assert.doesNotMatch(job, /ANGLE_AGENTS_APP_KEY|create-github-app-token/);
});

/** The one IndexNow key file in site/public: `<key>.txt` holding its key and nothing else. */
function keyFile() {
  const files = readdirSync(PUBLIC).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  assert.equal(files.length, 1, "site/public has one IndexNow key file");
  const key = files[0].slice(0, -".txt".length);
  return { key, body: readFileSync(new URL(files[0], PUBLIC), "utf8") };
}

test("site/public serves an IndexNow key file holding exactly its 32-hex key", () => {
  const { key, body } = keyFile();
  assert.equal(body, key, "no newline or whitespace: IndexNow compares the body with the key");
});

test("the PR gate checks the key file, and both jobs run the same AngleOS/seo commit", () => {
  const { key } = keyFile();
  const gate = step(checkJob(), /name: SEO gate\n/);
  assert.match(gate, new RegExp(`indexnow-key: ${key}\\b`));
  assert.doesNotMatch(gate, /indexnow:/, "a PR never submits to IndexNow");
  const refs = [checkJob(), deployJob()].map(
    (j) => step(j, /repository: AngleOS\/seo/).match(/ref: ([0-9a-f]{40})/)?.[1],
  );
  assert.ok(refs[0]);
  assert.equal(refs[1], refs[0]);
});

test("the deploy job submits to IndexNow on master after production passes, and never fails the deploy", () => {
  const { key } = keyFile();
  const deploy = deployJob();
  assert.match(
    deploy,
    /^ {4}if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/master'$/m,
  );
  assert.match(deploy, /SEO_KEY_SET: \$\{\{ secrets\.SEO_DEPLOY_KEY != '' \}\}/);

  const checkout = step(deploy, /repository: AngleOS\/seo/);
  assert.match(checkout, /id: seo-checkout\n/);
  assert.match(checkout, /if: \$\{\{ env\.SEO_KEY_SET == 'true' \}\}/);
  assert.match(checkout, /path: \.seo\n/);
  assert.match(checkout, /persist-credentials: false/);
  assert.match(checkout, /continue-on-error: true/);

  const indexnow = step(deploy, /name: IndexNow\n/);
  assert.match(indexnow, /if: \$\{\{ steps\.seo-checkout\.outcome == 'success' \}\}/);
  assert.match(indexnow, /uses: \.\/\.seo\n/);
  assert.match(indexnow, /target: site\/out\n/);
  assert.match(indexnow, /base-url: https:\/\/filmkit\.anglehq\.net\/\n/);
  assert.match(indexnow, /indexnow: 'true'\n/);
  assert.match(indexnow, new RegExp(`indexnow-key: ${key}\\n`));
  assert.match(indexnow, /fail-on: never\n/);
  assert.match(indexnow, /save-baseline: 'false'\n/);
  assert.match(indexnow, /continue-on-error: true/);

  const at = (s) => deploy.indexOf(s);
  assert.ok(at("name: Check production\n") >= 0);
  assert.ok(at("name: Check production\n") < at("repository: AngleOS/seo"), "only once production is live");
  assert.ok(at("repository: AngleOS/seo") < at("name: IndexNow\n"));
});
