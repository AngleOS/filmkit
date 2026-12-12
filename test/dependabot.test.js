// .github/dependabot.yml against the committed .npmrc files, pnpm release-age config and Dependabot's config schema.
// Dependabot rejects the whole file when a `registries:` entry lacks the credential its type requires (filmkit#201), so
// Angle's public registry, which the .npmrc files use, is declared org-wide as an anonymous registry rather than here
// (filmkit#197). Read by indentation, as test/ci-workflow.test.js reads ci.yml.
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

const registries = entries(block("registries"), /^ {2}[\w-]+:\s*$/).map((e) => ({
  name: e[0].trim().replace(/:$/, ""),
  type: value(e, "type"),
  has: (/** @type {string} */ key) => value(e, key) !== undefined,
}));

// Dependabot's options reference, "type and authentication details": each alternative is a set of keys that must all
// be present. The rows for the types this repo could use.
/** @type {Record<string, string[][]>} */
const CREDENTIALS = {
  "npm-registry": [["username", "password"], ["token"], ["tenant-id", "client-id"]],
  "docker-registry": [["username", "password"], ["tenant-id", "client-id"]],
  git: [["username", "password"], ["tenant-id", "client-id"]],
};

const npmUpdates = entries(block("updates"), /^ {2}- /)
  .filter((e) => value(e, "package-ecosystem") === "npm")
  .map((e) => {
    const start = e.findIndex((l) => /^ {4}registries:/.test(l));
    const after = start < 0 ? [] : e.slice(start + 1);
    // The list ends at the next key: `ignore:` below holds `- ` items of its own.
    const end = after.findIndex((l) => !/^ {6}- /.test(l));
    const names = end < 0 ? after : after.slice(0, end);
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

test("dependabot.yml has npm updates for / and /site, each with an .npmrc that names Angle's registry", () => {
  assert.deepEqual(npmUpdates.map((u) => u.directory).sort(), ["/", "/site"]);
  for (const u of npmUpdates) assert.deepEqual(npmrcHosts(u.directory), ["packages.anglehq.net"], u.directory);
});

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

test("every declared registry carries the credential Dependabot requires for its type", () => {
  for (const r of registries) {
    const sets = CREDENTIALS[r.type ?? ""];
    assert.ok(sets, `registry ${r.name} has type ${r.type}, which this test has no credential row for`);
    assert.ok(
      sets.some((keys) => keys.every(r.has)),
      `registry ${r.name} (${r.type}) needs ${sets.map((k) => k.join(" + ")).join(", or ")}; Dependabot rejects it without`,
    );
  }
});

test("every registry an update names is declared", () => {
  const declared = new Set(registries.map((r) => r.name));
  for (const u of npmUpdates) for (const n of u.registries) assert.ok(declared.has(n), `${u.directory} names ${n}`);
});

test("each declared registry is named by an update, so none is dead config", () => {
  const used = new Set(npmUpdates.flatMap((u) => u.registries));
  for (const r of registries) assert.ok(used.has(r.name), `registry ${r.name} isn't named by any update`);
});
