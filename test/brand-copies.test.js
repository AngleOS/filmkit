import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Angle's brand reaches this repo one way: scripts/angle-theme.js writes it from an @angleos/brand release
// (AngleOS/design#50). A hand copy of a brand colour, a mark's path data or a brand font anywhere else is one the next
// release leaves stale, so this fails on it, unless the file is allowed below with its reason.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION = readFileSync(new URL("../themes/angle/.brand-version", import.meta.url), "utf8").match(/ (\S+)\n$/)?.[1];
const FIXTURE = `test/fixtures/angle-brand-${VERSION}/`;

// What the generator writes: whole files, and the `angle-theme: <name>` … `angle-theme: end` blocks of the others.
const GENERATED = [FIXTURE, "themes/angle/logo/", "themes/angle/fonts/", "themes/angle/theme.json", "site/src/app/icon.svg", "site/src/lib/angle-brand.ts"];
const BLOCKS = ["themes/angle/tokens.css", "themes/angle/brand.js", "site/src/app/globals.css"];

// Files that may name a brand colour, and why. Never a mark or a font: those come only from the generator.
/** @type {Record<string, string>} */
const ALLOWED = {
  "src/cli/banner.js": "the CLI banner draws in Pear as terminal escape codes, which no theme file can give it",
  "src/brand/write.js": "`filmkit brand`'s fallback accent is the default theme's, before a studio has any theme",
  "themes/paper/theme.json": "the paper theme is filmkit's own light theme, with its colours chosen for paper grounds",
  "brand/films/ex-chart/compositions/chart.html": "a film's composition, which styles its own chart inline",
  "schema/filmkit.schema.json": "Pear as the example in a colour field's description",
  "docs/cli.md": "the documented output of a contrast warning on Pear",
  "docs/themes.md": "Pear as the example in a documented error message",
  "docs/troubleshooting.md": "Pear as the example in a documented error message",
  "test/angle-theme.test.js": "feeds the generator a changed palette",
  "test/brand.test.js": "Pear and Castleton as sample accents",
  "test/check.test.js": "a contrast warning on the default theme's colours",
  "test/contrast.test.js": "contrast ratios of Pear and Night",
  "test/theme.test.js": "what the default theme resolves to",
  "test/brand-copies.test.js": "this guard's own test",
};
// Notes synced from the owner's machines, never shipped or rendered.
const SKIPPED = ["kb/"];

const fixture = JSON.parse(readFileSync(new URL(`../${FIXTURE}dist/tokens/angle.tokens.json`, import.meta.url), "utf8"));
/** The brand's own colours; jet, silver and white are everyone's. */
const HEXES = ["night", "castleton", "pear"].map((k) => fixture.color[k].$value.toLowerCase());
const { ICON_PATHS, WORD_PATHS } = await import(new URL(`../${FIXTURE}lib/marks.js`, import.meta.url).href);
/** Each mark path's moveto and first segment: enough to find a copy, short of the generator's own test's edits. */
const PATHS = [...ICON_PATHS, ...WORD_PATHS].map((/** @type {string} */ d) => d.split(/ (?=[LCZ])/).slice(0, 2).join(" "));
const sha = (/** @type {Buffer} */ b) => createHash("sha256").update(b).digest("hex");
const FONTS = new Set(
  execFileSync("git", ["ls-files", "-z", "themes/angle/fonts"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((f) => /\.(woff2?|ttf|otf)$/.test(f))
    .map((f) => sha(readFileSync(new URL(`../${f}`, import.meta.url)))),
);

/** @param {string} text @returns {string} text without its generated blocks */
const unblocked = (text) => text.replace(/^.*angle-theme: (?!end)[\s\S]*?angle-theme: end.*$/gm, "");

/**
 * Every brand copy in `files` (path → bytes) that the generator didn't write and ALLOWED doesn't explain.
 * @param {Map<string, Buffer>} files @returns {string[]}
 */
function strays(files) {
  const found = [];
  for (const [path, bytes] of files) {
    if (SKIPPED.some((p) => path.startsWith(p)) || GENERATED.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p))) continue;
    if (FONTS.has(sha(bytes)) || /^Geist(Mono)?-.*\.(woff2?|ttf|otf)$/i.test(path.split("/").pop() ?? "")) found.push(`${path}: a brand font`);
    let text = bytes.toString("utf8");
    if (BLOCKS.includes(path)) text = unblocked(text);
    const lower = text.toLowerCase();
    for (const d of PATHS) if (text.includes(d)) found.push(`${path}: the mark path "${d}…"`);
    if (!ALLOWED[path]) for (const hex of HEXES) if (lower.includes(hex)) found.push(`${path}: the brand colour ${hex}`);
  }
  return found;
}

/** @returns {Map<string, Buffer>} every tracked file */
function tracked() {
  const paths = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  return new Map(paths.map((p) => [p, readFileSync(new URL(`../${p}`, import.meta.url))]));
}

test("Angle's colours, marks and fonts appear only where scripts/angle-theme.js writes them, or with a reason", () => {
  const files = tracked();
  assert.deepEqual(strays(files), []);
  for (const path of Object.keys(ALLOWED)) {
    const text = files.get(path)?.toString().toLowerCase() ?? "";
    assert.ok(HEXES.some((hex) => text.includes(hex)), `ALLOWED names ${path}, which has no brand colour: drop it`);
  }
  for (const path of BLOCKS) assert.match(files.get(path)?.toString() ?? "", /angle-theme: (?!end)/, `${path} has a generated block`);
});

test("a brand colour, mark or font copied by hand fails, in a file of its own or outside a generated block", () => {
  const files = tracked(), font = readFileSync(new URL("../themes/angle/fonts/Geist-Regular.woff2", import.meta.url));
  /** @param {string} path @param {string | Buffer} content */
  const plus = (path, content) => strays(new Map([...files, [path, Buffer.from(content)]]));
  assert.deepEqual(plus("src/new.js", 'const accent = "#E3EF26";'), ["src/new.js: the brand colour #e3ef26"]);
  assert.deepEqual(plus("site/src/components/x.tsx", `<path d="${PATHS[0]} C 1 2 3 4 5 6" />`), [`site/src/components/x.tsx: the mark path "${PATHS[0]}…"`]);
  assert.deepEqual(plus("site/public/fonts/Body.woff2", font), ["site/public/fonts/Body.woff2: a brand font"]);
  const css = files.get("themes/angle/tokens.css")?.toString() ?? "";
  assert.deepEqual(plus("themes/angle/tokens.css", `${css}\n.x { color: #145237; }\n`), ["themes/angle/tokens.css: the brand colour #145237"]);
  // An allowed file may name a colour, never a mark.
  assert.deepEqual(plus("src/cli/banner.js", `// ${PATHS[1]}`), [`src/cli/banner.js: the mark path "${PATHS[1]}…"`]);
});
