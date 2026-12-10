// .github/dependabot.yml against the committed .npmrc files. Dependabot's proxy lets an update job reach only the
// default public registries and the ones declared under `registries:` and named by that update; a registry set only in
// an .npmrc is refused ("egress not allowlisted"), and the npm jobs fail (filmkit#197). Read by indentation, as
// test/ci-workflow.test.js reads ci.yml.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("..", import.meta.url);
const CONFIG = readFileSync(new URL(".github/dependabot.yml", ROOT), "utf8").split("\n");

/**
 * The lines of top-level block `name:`, up to the next top-level key.
 * @param {string} name
 */
function block(name) {
  const start = CONFIG.indexOf(`${name}:`);
  assert.ok(start >= 0, `dependabot.yml has no top-level \`${name}:\``);
  const end = CONFIG.findIndex((l, i) => i > start && /^[A-Za-z]/.test(l));
  return CONFIG.slice(start + 1, end < 0 ? undefined : end);
}

/**
 * Splits a block's lines into its entries: a mapping's `  key:` children, or a list's `  - ` items.
 * @param {string[]} lines
 * @param {RegExp} head
 */
function entries(lines, head) {
  /** @type {string[][]} */
  const out = [];
  for (const l of lines) {
    if (head.test(l)) out.push([l]);
    else if (out.length && /^ {3,}\S/.test(l)) out[out.length - 1].push(l);
  }
  return out;
}

/** @param {string[]} lines @param {string} key */
const value = (lines, key) =>
  lines
    .map((l) => l.match(new RegExp(`^\\s*(?:- )?${key}:\\s*(.*)$`))?.[1])
    .find((v) => v !== undefined)
    ?.replace(/\s+#.*$/, "")
    .replace(/^["']|["']$/g, "");

/** @param {string} url */
const host = (url) => new URL(url).host;

const registries = entries(block("registries"), /^ {2}[\w-]+:\s*$/).map((e) => ({
  name: e[0].trim().replace(/:$/, ""),
  type: value(e, "type"),
  url: value(e, "url"),
}));

const npmUpdates = entries(block("updates"), /^ {2}- /)
  .filter((e) => value(e, "package-ecosystem") === "npm")
  .map((e) => {
    const start = e.findIndex((l) => /^ {4}registries:/.test(l));
    const names = start < 0 ? [] : e.slice(start + 1).filter((l) => /^ {6}- /.test(l));
    return { directory: value(e, "directory") ?? "", registries: names.map((l) => l.trim().slice(2).trim()) };
  });

/**
 * The registry hosts a directory's .npmrc sends a scope (or everything) to.
 * @param {string} directory
 */
function npmrcHosts(directory) {
  const file = new URL(`.${directory.replace(/\/?$/, "/")}.npmrc`, ROOT);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.match(/^\s*(?:@[\w-]+:)?registry\s*=\s*(\S+)/)?.[1])
    .filter((u) => u !== undefined)
    .map(host);
}

test("dependabot.yml has npm updates for / and /site, each with an .npmrc that names a registry", () => {
  assert.deepEqual(npmUpdates.map((u) => u.directory).sort(), ["/", "/site"]);
  for (const u of npmUpdates) assert.ok(npmrcHosts(u.directory).length > 0, `${u.directory} has no .npmrc registry`);
});

test("every registry an npm update's .npmrc uses is declared under `registries:` and named by that update", () => {
  for (const u of npmUpdates) {
    for (const h of npmrcHosts(u.directory)) {
      const declared = registries.filter((r) => r.type === "npm-registry" && r.url && host(r.url) === h);
      assert.ok(declared.length > 0, `no npm-registry under \`registries:\` has the host ${h} (${u.directory}/.npmrc)`);
      assert.ok(
        declared.some((r) => u.registries.includes(r.name)),
        `the npm update for ${u.directory} doesn't list ${declared.map((r) => r.name).join(" or ")} in its registries`,
      );
    }
  }
});

test("each declared registry is named by an update, so none is dead config", () => {
  const used = new Set(npmUpdates.flatMap((u) => u.registries));
  for (const r of registries) assert.ok(used.has(r.name), `registry ${r.name} isn't named by any update`);
});
