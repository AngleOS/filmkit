import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { angleTheme, installedBrand } from "../scripts/angle-theme.js";
import { loadTheme } from "../src/theme.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const THEME = join(ROOT, "themes/angle");
const SITE = join(ROOT, "site");
// The theme's own files; everything else the generator writes into brand/ and the site.
const OWN = ["theme.json", "tokens.css", "brand.js"];
const LAYER = ["brand.js", "fonts/Geist-Bold.woff2", "fonts/Geist-Medium.woff2", "fonts/Geist-Regular.woff2", "fonts/Geist-SemiBold.woff2", "fonts/GeistMono-Medium.woff2", "fonts/GeistMono-Regular.woff2", "fonts/OFL.txt", "logo/angle-icon.svg", "logo/angle-logo-on-light.svg", "logo/angle-logo-on-night.svg", "logo/angle-wordmark.svg", "palette.css", "theme.json"];
const SITE_FILES = ["src/app/angle-palette.css", "src/app/icon.svg", "src/lib/angle-brand.ts"];

// The parts of the installed @angleos/brand the generator reads, copied so a test can change them.
function brand() {
  const pkg = installedBrand(), dir = mkdtempSync(join(tmpdir(), "angle-brand-"));
  for (const part of ["package.json", "lib/marks.js", "dist/tokens/angle.tokens.json", "fonts/geist"]) cpSync(join(pkg, part), join(dir, part), { recursive: true });
  return dir;
}

/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dir.length + 1)).sort();

/** The theme's own files in a temp folder, with a site beside it. @param {string} pkg */
async function generate(pkg) {
  const theme = mkdtempSync(join(tmpdir(), "angle-theme-"));
  for (const file of OWN) copyFileSync(join(THEME, file), join(theme, file));
  const site = mkdtempSync(join(tmpdir(), "angle-site-"));
  await angleTheme(pkg, { theme, site });
  return { theme, site };
}

test("the brand layer and the site's brand files are what the generator writes from the installed @angleos/brand, and git ignores them", async () => {
  const { theme, site } = await generate(installedBrand());
  assert.deepEqual(files(join(theme, "brand")), LAYER);
  for (const f of LAYER) assert.ok(readFileSync(join(theme, "brand", f)).equals(readFileSync(join(THEME, "brand", f))), `themes/angle/brand/${f} is stale: npm install`);
  assert.deepEqual(files(site), SITE_FILES);
  for (const f of SITE_FILES) assert.ok(readFileSync(join(site, f)).equals(readFileSync(join(SITE, f))), `site/${f} is stale: npm install`);
  const written = [...LAYER.map((f) => `themes/angle/brand/${f}`), ...SITE_FILES.map((f) => `site/${f}`)];
  const ignored = execFileSync("git", ["check-ignore", "--no-index", ...written], { cwd: ROOT, encoding: "utf8" }).trim().split("\n");
  assert.deepEqual(ignored, written);
  assert.equal(execFileSync("git", ["ls-files", "themes/angle/brand", ...SITE_FILES.map((f) => `site/${f}`)], { cwd: ROOT, encoding: "utf8" }), "");
});

test("the generator leaves the theme's own files alone, writes its brand layer whole, and the theme is that layer under them", async () => {
  const theme = mkdtempSync(join(tmpdir(), "angle-theme-"));
  for (const file of OWN) copyFileSync(join(THEME, file), join(theme, file));
  mkdirSync(join(theme, "brand/logo"), { recursive: true });
  writeFileSync(join(theme, "brand/logo/old.svg"), "<svg/>");
  await angleTheme(installedBrand(), { theme, site: null });
  for (const file of OWN) assert.ok(readFileSync(join(theme, file)).equals(readFileSync(join(THEME, file))), file);
  assert.deepEqual(files(join(theme, "brand")), LAYER, "an older release's files go");

  // The brand's colours are the layer's alone: one set in the theme's own theme.json would hide the brand's.
  const own = JSON.parse(readFileSync(join(THEME, "theme.json"), "utf8"));
  const layer = JSON.parse(readFileSync(join(theme, "brand/theme.json"), "utf8"));
  for (const [key, value] of Object.entries(layer)) {
    if (key === "description") continue;
    if (typeof value === "string") assert.equal(own[key], undefined, key);
    else for (const sub of Object.keys(value)) assert.equal(own[key]?.[sub], undefined, `${key}.${sub}`);
  }
  const angle = loadTheme(tmpdir(), "angle");
  assert.deepEqual(angle.dirs, [join(THEME, "brand"), THEME]);
  assert.equal(angle.values.accent, layer.accent);
  assert.equal(angle.values.text.ink, own.text.ink);
});

test("a change to the brand's palette, marks and fonts reaches the brand layer and the site", async () => {
  const pkg = brand(), tokens = join(pkg, "dist/tokens/angle.tokens.json"), marks = join(pkg, "lib/marks.js");
  writeFileSync(tokens, readFileSync(tokens, "utf8").replace("#E3EF26", "#ABCDEF").replace("#07120F", "#112233").replace("#145237", "#224433"));
  writeFileSync(marks, readFileSync(marks, "utf8").replace("M 108.28125 58.160156", "M 108.5 58.160156"));
  writeFileSync(join(pkg, "fonts/geist/Geist-Regular.woff2"), "font-bytes");
  const { theme, site } = await generate(pkg);
  const out = join(theme, "brand");
  const layer = JSON.parse(readFileSync(join(out, "theme.json"), "utf8"));
  assert.equal(layer.accent, "#abcdef");
  assert.equal(layer.grounds.ink, "#112233");
  assert.equal(layer.grounds["accent-dark"], "#224433");
  assert.equal(layer.text.onPaper, "#112233");
  assert.match(readFileSync(join(out, "logo/angle-icon.svg"), "utf8"), /fill="#ABCDEF"/);
  assert.match(readFileSync(join(out, "logo/angle-logo-on-night.svg"), "utf8"), /<path fill="#ABCDEF"[^>]*\/><g fill="#FFFFFF">/);
  assert.match(readFileSync(join(out, "logo/angle-logo-on-light.svg"), "utf8"), /<path fill="#112233"[^>]*\/><g fill="#112233">/);
  assert.match(readFileSync(join(out, "palette.css"), "utf8"), /--angle-pear: #abcdef;/);
  assert.match(readFileSync(join(out, "palette.css"), "utf8"), /--angle-night: #112233;/);
  assert.equal(readFileSync(join(out, "fonts/Geist-Regular.woff2"), "utf8"), "font-bytes");
  const brandJs = readFileSync(join(out, "brand.js"), "utf8");
  assert.match(brandJs, /"M 108\.5 58\.160156/);
  assert.doesNotMatch(brandJs, /"M 108\.28125 58\.160156/);

  assert.ok(readFileSync(join(site, "src/app/icon.svg")).equals(readFileSync(join(out, "logo/angle-icon.svg"))));
  const palette = readFileSync(join(site, "src/app/angle-palette.css"), "utf8");
  assert.match(palette, /--color-night: #112233;/);
  assert.match(palette, /--color-castleton: #224433;/);
  assert.match(palette, /--color-pear: #abcdef;/);
  const siteBrand = readFileSync(join(site, "src/lib/angle-brand.ts"), "utf8");
  assert.match(siteBrand, /pear: "#abcdef"/);
  assert.match(siteBrand, /night: "#112233"/);
  assert.match(siteBrand, /"M 108\.5 58\.160156/);
  assert.doesNotMatch(siteBrand, /"M 108\.28125 58\.160156/);
});

test("the generator names what the brand package or the theme lacks", async () => {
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

  const theme = mkdtempSync(join(tmpdir(), "angle-theme-"));
  writeFileSync(join(theme, "theme.json"), JSON.stringify({ name: "angle" }));
  await assert.rejects(angleTheme(brand(), { theme, site: null }), /theme\.json should extend its brand layer, a folder of its own such as "\.\/brand"/);
});
