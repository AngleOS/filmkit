// Security and cross-file invariants for AngleOS/seo and IndexNow in site.yml (filmkit#259, filmkit#263):
// secret isolation (deploy key only reaches AngleOS/seo checkouts; no App key on PRs; no self-hosted runners on a
// public repo), key agreement across site/public/<key>.txt and both jobs, and deploy-only IndexNow after production.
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

/** The one IndexNow key file in site/public: `<key>.txt` holding its key and nothing else. */
function keyFile() {
  const files = readdirSync(PUBLIC).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  assert.equal(files.length, 1, "site/public has one IndexNow key file");
  const key = files[0].slice(0, -".txt".length);
  return { key, body: readFileSync(new URL(files[0], PUBLIC), "utf8") };
}

// KEEP: public repo runner isolation and secret scoping in site.yml (filmkit#162, filmkit#259).
test("only the AngleOS/seo checkouts receive SEO_DEPLOY_KEY, PR check never sees App credentials, and no job runs self-hosted", () => {
  assert.doesNotMatch(SITE, /self-hosted/);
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
  assert.doesNotMatch(checkJob(), /ANGLE_AGENTS_APP_KEY|create-github-app-token/);
});

// KEEP: IndexNow validates site/public/<key>.txt verbatim against the submitted key.
test("site/public serves an IndexNow key file holding exactly its 32-hex key", () => {
  const { key, body } = keyFile();
  assert.equal(body, key, "no newline or whitespace: IndexNow compares the body with the key");
});

// KEEP: cross-file invariant between site/public/<key>.txt and site.yml's check and deploy jobs.
test("both jobs agree on site/public's IndexNow key and pin the same AngleOS/seo commit, and only deploy submits", () => {
  const { key } = keyFile();
  const gate = step(checkJob(), /name: SEO gate\n/);
  assert.match(gate, new RegExp(`indexnow-key: ${key}\\b`));
  assert.doesNotMatch(gate, /indexnow:/, "a PR never submits to IndexNow");

  const refs = [checkJob(), deployJob()].map(
    (j) => step(j, /repository: AngleOS\/seo/).match(/ref: ([0-9a-f]{40})/)?.[1],
  );
  assert.ok(refs[0]);
  assert.equal(refs[1], refs[0]);

  const deploy = deployJob();
  assert.match(
    deploy,
    /^ {4}if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/master'$/m,
  );
  const indexnow = step(deploy, /name: IndexNow\n/);
  assert.match(indexnow, /indexnow: 'true'\n/);
  assert.match(indexnow, new RegExp(`indexnow-key: ${key}\\n`));
  assert.match(indexnow, /fail-on: never\n/);
  assert.match(indexnow, /continue-on-error: true/);
  assert.match(step(deploy, /repository: AngleOS\/seo/), /continue-on-error: true/);
  const checkProd = deploy.indexOf("name: Check production\n");
  assert.ok(
    checkProd >= 0 && checkProd < deploy.indexOf("name: IndexNow\n"),
    "IndexNow runs only after production passes live checks",
  );
});
