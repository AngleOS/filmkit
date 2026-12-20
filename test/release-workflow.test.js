// Cross-file invariants for release.yml and release-please: publish isolation, exclude-paths vs package.json's files,
// and manifest version = package.json's version.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { workflowFiles } from "../scripts/lint-workflows.js";

const ROOT = new URL("..", import.meta.url);
const read = (/** @type {string} */ path) => readFileSync(new URL(path, ROOT), "utf8");

// KEEP: npm's trusted publisher only trusts release.yml, so no other workflow may run npm publish or request an OIDC
// token. The fleet's `token_permissions` rule accepts `id-token: write` in any job that has a step.
test("only release.yml publishes to npm or asks for an OIDC token", () => {
  for (const file of workflowFiles(fileURLToPath(ROOT))) {
    if (file.endsWith("/release.yml")) continue;
    const source = readFileSync(file, "utf8");
    assert.ok(!/npm publish/.test(source), `${file} runs npm publish`);
    assert.ok(!/id-token:\s*write/.test(source), `${file} asks for id-token: write`);
  }
});

// KEEP: cross-file invariant between release-please-config.json, the repo tree, and package.json's shipped `files`
// (release-please matches exclude-paths as directory prefixes, so non-directories fail and shipped dirs hide releases).
test("release-please's exclude-paths are directories that ship nothing in the npm package", () => {
  const excluded = JSON.parse(read("release-please-config.json")).packages["."]["exclude-paths"];
  const shipped = JSON.parse(read("package.json")).files;
  for (const dir of excluded) {
    assert.ok(statSync(new URL(dir, ROOT)).isDirectory(), `${dir} isn't a directory, so release-please can't exclude it`);
    for (const entry of shipped) {
      assert.ok(!entry.startsWith(`${dir}/`) && entry !== dir, `${dir} holds ${entry}, which ships in the package`);
    }
  }
});

// KEEP: cross-file invariant between .release-please-manifest.json and package.json.
test("the manifest's version is package.json's: only the release PR moves either", () => {
  const manifest = JSON.parse(read(".release-please-manifest.json"));
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(manifest, { ".": pkg.version });
});
