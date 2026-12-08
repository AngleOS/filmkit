import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { angleTheme } from "../scripts/angle-theme.js";

const THEME = fileURLToPath(new URL("../themes/angle", import.meta.url));
const SITE = fileURLToPath(new URL("../site", import.meta.url));
const FIXTURES = fileURLToPath(new URL("fixtures", import.meta.url));
// The release the committed theme was written from, which names its fixture.
const VERSION = readFileSync(join(THEME, ".brand-version"), "utf8").match(/^@angleos\/brand (\d+\.\d+\.\d+)\n$/)?.[1];
const FIXTURE = join(FIXTURES, `angle-brand-${VERSION}`);
const SITE_FILES = ["src/app/icon.svg", "src/app/globals.css", "src/lib/angle-brand.ts"];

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

// Copy only the hand-maintained files updated in place so logo/, fonts/, site/src/app/icon.svg and
// site/src/lib/angle-brand.ts are generated from scratch and stray files committed under logo/ or fonts/ fail the diff.
/** @param {string} pkg */
async function generate(pkg) {
  const theme = mkdtempSync(join(tmpdir(), "angle-theme-"));
  for (const file of ["theme.json", "tokens.css", "brand.js"]) copyFileSync(join(THEME, file), join(theme, file));
  const site = mkdtempSync(join(tmpdir(), "angle-site-"));
  mkdirSync(dirname(join(site, "src/app/globals.css")), { recursive: true });
  copyFileSync(join(SITE, "src/app/globals.css"), join(site, "src/app/globals.css"));
  await angleTheme(pkg, { theme, site });
  return { theme, site };
}

test("the committed angle theme and site brand files are what scripts/angle-theme.js writes from the brand package", async () => {
  assert.deepEqual(readdirSync(FIXTURES).filter((f) => f.startsWith("angle-brand-")), [`angle-brand-${VERSION}`], "one fixture, the release themes/angle/.brand-version names");
  const { theme, site } = await generate(brand());
  assert.deepEqual(files(theme), files(THEME));
  for (const f of files(THEME)) assert.ok(readFileSync(join(theme, f)).equals(readFileSync(join(THEME, f))), `themes/angle/${f} is stale: npm run angle-theme -- <@angleos/brand>`);
  assert.deepEqual(files(site), [...SITE_FILES].sort());
  for (const f of SITE_FILES) assert.ok(readFileSync(join(site, f)).equals(readFileSync(join(SITE, f))), `site/${f} is stale: npm run angle-theme -- <@angleos/brand>`);
});

test("a change to the brand's palette, marks and fonts reaches the theme and site brand files", async () => {
  const pkg = brand(), tokens = join(pkg, "dist/tokens/angle.tokens.json"), marks = join(pkg, "lib/marks.js");
  writeFileSync(tokens, readFileSync(tokens, "utf8").replace("#E3EF26", "#ABCDEF").replace("#07120F", "#112233").replace("#145237", "#224433"));
  writeFileSync(marks, readFileSync(marks, "utf8").replace("M 108.28125 58.160156", "M 108.5 58.160156"));
  writeFileSync(join(pkg, "fonts/geist/Geist-Regular.woff2"), "font-bytes");
  const { theme: out, site } = await generate(pkg);
  const theme = JSON.parse(readFileSync(join(out, "theme.json"), "utf8"));
  assert.equal(theme.accent, "#abcdef");
  assert.equal(theme.grounds.ink, "#112233");
  assert.equal(theme.grounds["accent-dark"], "#224433");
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

  assert.ok(readFileSync(join(site, "src/app/icon.svg")).equals(readFileSync(join(out, "logo/angle-icon.svg"))));
  const globals = readFileSync(join(site, "src/app/globals.css"), "utf8");
  assert.match(globals, /--color-night: #112233;/);
  assert.match(globals, /--color-castleton: #224433;/);
  assert.match(globals, /--color-pear: #abcdef;/);
  const siteBrand = readFileSync(join(site, "src/lib/angle-brand.ts"), "utf8");
  assert.match(siteBrand, /pear: "#abcdef"/);
  assert.match(siteBrand, /night: "#112233"/);
  assert.match(siteBrand, /"M 108\.5 58\.160156/);
  assert.doesNotMatch(siteBrand, /"M 108\.28125 58\.160156/);
});

test("fixture sync writes only the public subset and round-trips cleanly", async () => {
  const pkg = brand();
  const tokensPath = join(pkg, "dist/tokens/angle.tokens.json");
  const fullTokens = JSON.parse(readFileSync(tokensPath, "utf8"));
  fullTokens.color["pear-scale"] = { "500": { $type: "color", $value: "#E3EF26" } };
  fullTokens.colourway.paper = { ground: { $type: "color", $value: "{color.white}" } };
  writeFileSync(tokensPath, JSON.stringify(fullTokens, null, 2));
  writeFileSync(join(pkg, "README.md"), "private readme");
  writeFileSync(join(pkg, "lib/cli.js"), "// private cli");

  const fixtures = mkdtempSync(join(tmpdir(), "angle-fixtures-"));
  mkdirSync(join(fixtures, "angle-brand-0.0.1"));
  writeFileSync(join(fixtures, "other.json"), "{}");
  await angleTheme(pkg, { theme: null, site: null, fixtures });
  assert.deepEqual(readdirSync(fixtures).sort(), [`angle-brand-${VERSION}`, "other.json"], "the old release's fixture goes");
  const synced = join(fixtures, `angle-brand-${VERSION}`);
  assert.deepEqual(files(synced), ["dist/tokens/angle.tokens.json", "lib/marks.js", "package.json"]);
  assert.equal(existsSync(join(synced, "README.md")), false);
  assert.equal(existsSync(join(synced, "lib/cli.js")), false);
  const syncedTokens = JSON.parse(readFileSync(join(synced, "dist/tokens/angle.tokens.json"), "utf8"));
  assert.equal("pear-scale" in syncedTokens.color, false);
  assert.deepEqual(Object.keys(syncedTokens.colourway), ["night"]);

  cpSync(join(THEME, "fonts"), join(synced, "fonts/geist"), { recursive: true });
  const { theme, site } = await generate(synced);
  for (const f of files(THEME)) assert.ok(readFileSync(join(theme, f)).equals(readFileSync(join(THEME, f))));
  for (const f of SITE_FILES) assert.ok(readFileSync(join(site, f)).equals(readFileSync(join(SITE, f))));
});

test("the generator names what the brand package lacks", async () => {
  const notBrand = brand();
  writeFileSync(join(notBrand, "package.json"), JSON.stringify({ name: "@angleos/ui", version: "1.0.0" }));
  await assert.rejects(generate(notBrand), /is not an @angleos\/brand package \(its package.json names @angleos\/ui@1\.0\.0\)/);

  const noColour = brand();
  writeFileSync(join(noColour, "dist/tokens/angle.tokens.json"), JSON.stringify({ color: {}, colourway: {} }));
  await assert.rejects(generate(noColour), /the brand has no colour "night"/);

  const noColourway = brand();
  writeFileSync(
    join(noColourway, "dist/tokens/angle.tokens.json"),
    JSON.stringify({ color: { night: { $value: "#07120F" } }, colourway: {} }),
  );
  await assert.rejects(generate(noColourway), /the brand has no colourway "night"/);

  const noFont = brand();
  rmSync(join(noFont, "fonts/geist/Geist-Regular.woff2"));
  await assert.rejects(generate(noFont), /the brand has no font Geist-Regular\.woff2/);
});
