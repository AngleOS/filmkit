// .github/workflows/release.yml and release-please's config: npm's trusted publisher for filmkit names release.yml, so
// the publish stays in that file, on a GitHub-hosted runner with `id-token: write`, behind the tag/version check, and
// runs only when release-please has just cut a release. Read by indentation, as scripts/lint-workflows.js reads
// workflows.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { workflowFiles } from "../scripts/lint-workflows.js";

const ROOT = new URL("..", import.meta.url);
const read = (/** @type {string} */ path) => readFileSync(new URL(path, ROOT), "utf8");
const RELEASE = read(".github/workflows/release.yml").split("\n");

/**
 * The lines of `name:` at `indent` spaces, up to the next key at that indent or less.
 * @param {string[]} lines
 * @param {string} name
 * @param {number} indent
 */
function block(lines, name, indent) {
  const start = lines.indexOf(`${" ".repeat(indent)}${name}:`);
  assert.ok(start >= 0, `release.yml has no \`${name}:\` at indent ${indent}`);
  const end = lines.findIndex((l, i) => i > start && new RegExp(`^ {0,${indent}}[A-Za-z]`).test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

const job = (/** @type {string} */ name) => block(block(RELEASE, "jobs", 0), name, 2);

test("release.yml runs release-please on master pushes, and nothing else triggers it", () => {
  const on = block(RELEASE, "on", 0);
  const events = on.filter((l) => /^ {2}[a-z_]+:/.test(l)).map((l) => l.trim().replace(/:.*/, ""));
  assert.deepEqual(events.sort(), ["push", "workflow_dispatch"]);
  assert.ok(on.includes("    branches: [master]"));
  assert.ok(!on.some((l) => /tags:/.test(l)), "a tag trigger would publish a second time");
});

test("release-please opens its PR with the App token, so the release PR runs ci.yml for ci-ok", () => {
  const rp = job("release-please");
  assert.ok(rp.includes("    environment: release"));
  assert.ok(rp.includes("    if: github.ref == 'refs/heads/master'"));
  assert.ok(rp.some((l) => /uses: googleapis\/release-please-action@/.test(l)));
  assert.ok(rp.includes("          token: ${{ steps.app.outputs.token }}"));
  assert.ok(rp.includes("      release_created: ${{ steps.release.outputs.release_created }}"));
  assert.ok(rp.includes("      tag_name: ${{ steps.release.outputs.tag_name }}"));
});

test("publish runs only on a release just created, GitHub-hosted, with id-token: write and the tag/version check", () => {
  const publish = job("publish");
  assert.ok(publish.includes("    needs: release-please"));
  assert.ok(publish.includes("    if: needs.release-please.outputs.release_created == 'true'"));
  assert.ok(publish.includes("    runs-on: ubuntu-latest"));
  assert.ok(publish.some((l) => /^ {6}id-token: write\b/.test(l)));
  assert.ok(publish.includes("          ref: ${{ needs.release-please.outputs.tag_name }}"));
  assert.ok(publish.includes("          TAG: ${{ needs.release-please.outputs.tag_name }}"));
  const steps = publish.filter((l) => /^ {6}- /.test(l) || /^ {8}run: \|/.test(l)).map((l) => l.trim());
  const at = (/** @type {string} */ s) => steps.findIndex((l) => l.includes(s));
  const check = at("name: the tag is package.json's version");
  assert.ok(check >= 0, "no tag/version check");
  assert.ok(publish.some((l) => l.includes(`[ "$TAG" = "v$version" ]`)));
  assert.ok(check < at("run: npm ci") && at("run: npm ci") < at("run: npm test"));
  assert.ok(at("run: npm test") < at("run: npm publish --access public"));
});

test("only release.yml publishes to npm or asks for an OIDC token", () => {
  for (const file of workflowFiles(fileURLToPath(ROOT))) {
    if (file.endsWith("/release.yml")) continue;
    const source = readFileSync(file, "utf8");
    assert.ok(!/npm publish/.test(source), `${file} runs npm publish`);
    assert.ok(!/id-token:\s*write/.test(source), `${file} asks for id-token: write`);
  }
});

test("release-please tags v<version>, the tag the publish checks, and keeps site/, kb/ and test/ out of the changelog", () => {
  const config = JSON.parse(read("release-please-config.json"));
  assert.deepEqual(Object.keys(config.packages), ["."]);
  const root = config.packages["."];
  assert.equal(root["release-type"], "node");
  assert.equal(root["package-name"], "filmkit");
  assert.equal(root["include-component-in-tag"], false); // else the tag is filmkit-v<version>
  assert.notEqual(root["include-v-in-tag"], false);
  assert.equal(root["bump-minor-pre-major"], true);
  for (const dir of ["site", "kb", ".github", "test"]) {
    assert.ok(root["exclude-paths"].includes(dir), `${dir} isn't excluded`);
  }
});

// release-please drops a commit only when every file it touches is under an excluded path, and it matches a path as
// a directory prefix (`${path}/`), so a root file such as .gitleaksignore can't be excluded and an excluded path that
// holds shipped files would hide real package changes from the release.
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

test("the manifest's version is package.json's: only the release PR moves either", () => {
  const manifest = JSON.parse(read(".release-please-manifest.json"));
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(manifest, { ".": pkg.version });
});
