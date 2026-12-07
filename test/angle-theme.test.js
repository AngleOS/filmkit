import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { angleTheme } from "../scripts/angle-theme.js";

const THEME = fileURLToPath(new URL("../themes/angle", import.meta.url));
const FIXTURE = fileURLToPath(new URL("fixtures/angle-brand", import.meta.url));

// The fixture is @angleos/brand's layout with only what the theme already publishes; its fonts are the theme's, so
// the repo doesn't carry the font files twice.
function brand() {
  const dir = mkdtempSync(join(tmpdir(), "angle-brand-"));
  cpSync(FIXTURE, dir, { recursive: true });
  cpSync(join(THEME, "fonts"), join(dir, "fonts/geist"), { recursive: true });
  return dir;
}

/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dir.length + 1)).sort();

// Copy only the hand-maintained files updated in place so logo/ and fonts/ are generated from scratch and stray files
// committed under either directory fail the diff.
/** @param {string} pkg */
async function generate(pkg) {
  const out = mkdtempSync(join(tmpdir(), "angle-theme-"));
  for (const file of ["theme.json", "tokens.css", "brand.js"]) copyFileSync(join(THEME, file), join(out, file));
  await angleTheme(pkg, out);
  return out;
}

test("the committed angle theme is what scripts/angle-theme.js writes from the brand package", async () => {
  const out = await generate(brand());
  assert.deepEqual(files(out), files(THEME));
  for (const f of files(THEME)) assert.ok(readFileSync(join(out, f)).equals(readFileSync(join(THEME, f))), `themes/angle/${f} is stale: npm run angle-theme -- <@angleos/brand>`);
});

test("a change to the brand's palette, marks and fonts reaches the theme's colours, logos, lockup and fonts", async () => {
  const pkg = brand(), tokens = join(pkg, "dist/tokens/angle.tokens.json"), marks = join(pkg, "lib/marks.js");
  writeFileSync(tokens, readFileSync(tokens, "utf8").replace("#E3EF26", "#ABCDEF").replace("#07120F", "#112233"));
  writeFileSync(marks, readFileSync(marks, "utf8").replace("M 108.28125 58.160156", "M 108.5 58.160156"));
  writeFileSync(join(pkg, "fonts/geist/Geist-Regular.woff2"), "font-bytes");
  const out = await generate(pkg);
  const theme = JSON.parse(readFileSync(join(out, "theme.json"), "utf8"));
  assert.equal(theme.accent, "#abcdef");
  assert.equal(theme.grounds.ink, "#112233");
  assert.equal(theme.text.onPaper, "#112233");
  assert.match(readFileSync(join(out, "logo/angle-icon.svg"), "utf8"), /fill="#ABCDEF"/);
  assert.match(readFileSync(join(out, "logo/angle-logo-on-night.svg"), "utf8"), /<path fill="#ABCDEF"[^>]*\/><g fill="#FFFFFF">/);
  assert.match(readFileSync(join(out, "logo/angle-logo-on-light.svg"), "utf8"), /<path fill="#112233"[^>]*\/><g fill="#112233">/);
  assert.match(readFileSync(join(out, "tokens.css"), "utf8"), /--angle-pear: #abcdef;/);
  assert.match(readFileSync(join(out, "tokens.css"), "utf8"), /--angle-night: #112233;/);
  assert.equal(readFileSync(join(out, "fonts/Geist-Regular.woff2"), "utf8"), "font-bytes");
  const brandJs = readFileSync(join(out, "brand.js"), "utf8");
  assert.match(brandJs, /"M 108\.5 58\.160156/);
  assert.doesNotMatch(brandJs, /"M 108\.28125 58\.160156/);
});

test("the generator names what the brand package lacks", async () => {
  const noColour = brand();
  writeFileSync(join(noColour, "dist/tokens/angle.tokens.json"), JSON.stringify({ color: {}, colourway: {} }));
  await assert.rejects(generate(noColour), /the brand has no colour "night"/);

  const noFont = brand();
  rmSync(join(noFont, "fonts/geist/Geist-Regular.woff2"));
  await assert.rejects(generate(noFont), /the brand has no font Geist-Regular\.woff2/);
});
