// scripts/lint-workflows.js: a job's own timeout-minutes and SHA-pinned actions, the cases of the hub's
// tests/test_lint.py it was ported from (projects#727), and this repo's workflows held to it.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { lintWorkflows, workflowFiles, workflowProblems } from "../scripts/lint-workflows.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "scripts", "lint-workflows.js");

const WORKFLOW = `name: ci
on:
  push:
    branches: [master]
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      timeout-minutes: \${{ steps.f.outputs.t }}
    steps:
      - uses: actions/checkout@v7
      - name: slow
        timeout-minutes: 5
        run: make
  # a commented job
  tests:
    needs: changes
    runs-on: [self-hosted, ci-light, Linux]
    timeout-minutes: 30
    strategy:
      matrix:
        os: [a, b]
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: github/codeql-action/init@915412ff23e8b7659517e607487dbeae018f2934
      - uses: ./.github/actions/local
      - uses: docker://alpine:3
  release:
    uses: ./.github/workflows/release.yml
    secrets: inherit
  'deploy':
    runs-on: ubuntu-latest
    steps:
      - uses: "actions/github-script@v9"
`;

test("a job needs its own timeout-minutes, and an action a commit SHA with a version comment", () => {
  // Not a step's timeout, nor an output named so; a job calling a reusable workflow can't set one. Local actions and
  // docker images aren't pinned by SHA.
  const got = workflowProblems(WORKFLOW);
  assert.deepEqual(
    got.map(([line, msg]) => [line, msg.startsWith("`") ? msg.split(" ")[0] : msg]),
    [
      [6, "job `changes` has no timeout-minutes"],
      [11, "`actions/checkout@v7`"],
      [25, "`github/codeql-action/init@915412ff23e8b7659517e607487dbeae018f2934`"],
      [31, "job `deploy` has no timeout-minutes"],
      [34, "`actions/github-script@v9`"],
    ],
  );
  assert.match(got[1][1], /not pinned to a commit SHA/);
  assert.match(got[2][1], /no `# <version>` comment/);
});

test("CRLF line endings and a workflow without jobs", () => {
  assert.deepEqual(workflowProblems(WORKFLOW.replaceAll("\n", "\r\n")), workflowProblems(WORKFLOW));
  assert.deepEqual(workflowProblems("name: x\non: push\n"), []);
});

test("this repo's workflows: every job has a timeout and every action is pinned", () => {
  const files = workflowFiles(ROOT);
  assert.ok(files.some((f) => f.endsWith("ci.yml")));
  assert.deepEqual(lintWorkflows(files), []);
  assert.deepEqual(workflowFiles(join(ROOT, "no-such-repo")), []);
});

test("the CLI exits 1 with file:line per finding, 0 on this repo", () => {
  const f = join(mkdtempSync(join(tmpdir(), "filmkit-lint-")), "ci.yml");
  writeFileSync(f, WORKFLOW);
  const bad = spawnSync(process.execPath, [SCRIPT, f], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, new RegExp(`${f.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}:6: job \`changes\` has no timeout-minutes`));
  assert.equal(execFileSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: "utf8" }).trim(), "lint: ok");
});
