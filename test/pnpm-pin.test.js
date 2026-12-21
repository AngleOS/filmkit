// Node 25+ ships without corepack, so CI installs pnpm by version by hand. A copy left on an older pnpm rewrites the
// site lockfile differently: pnpm 10.27.0 drops the `libc:` fields that newer pnpm writes (filmkit#269, #271).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = (/** @type {string} */ path) => readFileSync(new URL(path, root), "utf8");

test("every pnpm install in CI and the lockfile generator uses site/package.json's packageManager pin", () => {
  const pin = JSON.parse(read("site/package.json")).packageManager;
  assert.match(pin, /^pnpm@\d+\.\d+\.\d+$/);

  const files = [
    ".angle/generators.toml",
    ...readdirSync(new URL(".github/workflows/", root)).map((f) => `.github/workflows/${f}`),
  ];
  const uses = files.flatMap((f) => [...read(f).matchAll(/\bpnpm@[\w.-]+/g)].map((m) => ({ f, version: m[0] })));
  assert.ok(uses.some((u) => u.f.endsWith("site.yml")), "site.yml installs pnpm by version");
  for (const { f, version } of uses) assert.equal(version, pin, f);
});
