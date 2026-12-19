// Cross-file invariants for .github/dependabot.yml against .npmrc and site/pnpm-workspace.yaml (filmkit#207).
// The no-packages.anglehq.net-registry rule lives in `pj audit` `dependabot` (AngleOS/projects#1649). Read by
// indentation, as test/ci-workflow.test.js reads ci.yml.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("..", import.meta.url);
const CONFIG = readFileSync(new URL(".github/dependabot.yml", ROOT), "utf8").split("\n");

/**
 * The lines of top-level block `name:`, up to the next top-level key; none when the file has no such block.
 * @param {string} name
 */
function block(name) {
  const start = CONFIG.indexOf(`${name}:`);
  if (start < 0) return [];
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

const npmUpdates = entries(block("updates"), /^ {2}- /)
  .filter((e) => value(e, "package-ecosystem") === "npm")
  .map((e) => ({ directory: value(e, "directory") ?? "" }));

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

/**
 * The items of a top-level YAML list `key:` in `file`, stripped of quotes and trailing comments.
 * @param {URL} file
 * @param {string} key
 */
function yamlList(file, key) {
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  const start = lines.findIndex((l) => new RegExp(`^${key}:\\s*(?:#.*)?$`).test(l));
  if (start < 0) return [];
  /** @type {string[]} */
  const items = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    if (/^\S/.test(line)) break;
    const match = line.match(/^\s+-\s+(.+?)\s*(?:#.*)?$/);
    if (match) items.push(match[1].replace(/^["']|["']$/g, ""));
  }
  return items;
}

/**
 * Whether a directory's package.json depends on any `@angleos/*` package.
 * @param {string} directory
 */
function usesAngleScope(directory) {
  const file = new URL(`.${directory.replace(/\/?$/, "/")}package.json`, ROOT);
  if (!existsSync(file)) return false;
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  return ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].some((section) =>
    Object.keys(pkg[section] ?? {}).some((name) => name.startsWith("@angleos/")),
  );
}

// FLEET leftover: stays until AngleOS/projects#1762 adds the lockfile-dir coverage rule to pj audit.
test("dependabot.yml has npm updates for / and /site, each with an .npmrc that names Angle's registry", () => {
  assert.deepEqual(npmUpdates.map((u) => u.directory).sort(), ["/", "/site"]);
  for (const u of npmUpdates) assert.deepEqual(npmrcHosts(u.directory), ["packages.anglehq.net"], u.directory);
});

// KEEP: cross-file invariant between dependabot.yml, pnpm-lock.yaml, package.json and pnpm-workspace.yaml (filmkit#207).
test("pnpm directories that depend on @angleos/* exclude it from pnpm's minimumReleaseAge gate", () => {
  const checked = [];
  for (const u of npmUpdates) {
    const dir = `.${u.directory.replace(/\/?$/, "/")}`;
    if (!existsSync(new URL(`${dir}pnpm-lock.yaml`, ROOT)) || !usesAngleScope(u.directory)) continue;
    checked.push(u.directory);
    const exclude = yamlList(new URL(`${dir}pnpm-workspace.yaml`, ROOT), "minimumReleaseAgeExclude");
    assert.ok(
      exclude.includes("@angleos/*"),
      `${u.directory} uses pnpm with @angleos/*; ${dir}pnpm-workspace.yaml must list "@angleos/*" under minimumReleaseAgeExclude so Dependabot's --config.minimum-release-age doesn't reject freshly Renovate-bumped @angleos/* releases`,
    );
  }
  assert.deepEqual(checked, ["/site"]);
});
