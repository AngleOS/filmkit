// Contract: agentd's landing chain dispatches filmkit's ci.yml on master as its control run (projects#1065) and judges
// that run on the jobs a push runs. Read by indentation, as scripts/lint-workflows.js reads workflows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const CI = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8").split("\n");

/**
 * The lines of top-level block `name:`, up to the next top-level key.
 * @param {string} name
 */
function block(name) {
  const start = CI.indexOf(`${name}:`);
  assert.ok(start >= 0, `ci.yml has no top-level \`${name}:\``);
  const end = CI.findIndex((l, i) => i > start && /^[A-Za-z]/.test(l));
  return CI.slice(start + 1, end < 0 ? undefined : end);
}

// KEEP: agentd's landing chain dispatches ci.yml on master (lib/angleops/agentd/chain.py:dispatch_default_ci).
test("ci.yml can be dispatched and a dispatched run runs every job a push runs", () => {
  const events = block("on")
    .filter((l) => /^ {2}[a-z_]+:/.test(l))
    .map((l) => l.trim().replace(/:.*/, ""));
  assert.ok(events.includes("workflow_dispatch"), "ci.yml must keep workflow_dispatch for agentd's control run");

  const ifs = block("jobs").filter((l) => /^ {4}if:/.test(l));
  assert.ok(ifs.length > 0);
  for (const l of ifs) {
    const named = [...l.matchAll(/github\.event_name\s*[!=]=\s*'([a-z_]+)'/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(named)], named.length ? ["pull_request"] : [], l.trim());
  }
});
