// `npm run angle-theme -- [@angleos/brand package] [theme folder] [site folder]`: builds the Angle theme's and site's
// brand from Angle's brand package (AngleOS/design D-004, D-007), the `@angleos/brand` devDependency unless another
// package folder is named. `npm install` runs it (the prepare script), so a checkout, CI, the site's build and
// `npm publish` all have it; what it writes is gitignored, never committed (D-20261209-angle-theme-from-npm):
// - the theme's base layer, the folder its theme.json extends (themes/angle/brand/): a theme.json with the brand's
//   colours, the logo SVGs and Geist fonts the theme.json names, palette.css (which tokens.css imports) and a brand.js
//   giving the theme's own brand.js the marks' path data as KB.angleMarks;
// - the site's favicon (src/app/icon.svg), its palette (src/app/angle-palette.css, which globals.css imports) and its
//   marks and colours (src/lib/angle-brand.ts).
// Everything else in those folders is filmkit's own. test/brand-copies.test.js fails when the brand turns up in a
// tracked file.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "jsonc-parser";

const THEME = fileURLToPath(new URL("../themes/angle", import.meta.url));
const SITE = fileURLToPath(new URL("../site", import.meta.url));

/** The installed @angleos/brand's folder. */
export function installedBrand() {
  try {
    return dirname(createRequire(import.meta.url).resolve("@angleos/brand/package.json"));
  } catch {
    throw new Error("angle-theme: @angleos/brand isn't installed: run npm install (.npmrc names its registry)");
  }
}

// The theme's colours that are the brand's, by palette name; the rest (text, code) are the Angle app's tokens.
const COLOURS = [
  [["grounds", "ink"], "night"],
  [["grounds", "accent-dark"], "castleton"],
  [["grounds", "jet"], "jet"],
  [["grounds", "paper"], "white"],
  [["accent"], "pear"],
  [["accentOn", "paper"], "castleton"],
  [["text", "onPaper"], "night"],
  [["text", "wordmark"], "white"],
];

// The site's @theme colour tokens that are the brand's; the rest are site surfaces and ink.
const SITE_COLOURS = [
  ["--color-night", "night"],
  ["--color-castleton", "castleton"],
  ["--color-pear", "pear"],
];

/** @param {string[]} paths @returns {number[][]} every point of absolute M/L/C/Z paths, control points too */
function points(paths) {
  return paths.flatMap((d) => {
    if (/[^MLCZ\d\s.-]/.test(d)) throw new Error(`angle-theme: a mark path uses more than absolute M, L, C and Z: ${d.slice(0, 40)}…`);
    const v = d.match(/-?[\d.]+/g)?.map(Number) ?? [];
    return Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);
  });
}

/** @param {number} v */
const n = (v) => String(+v.toFixed(4));

/** @param {string[]} paths @returns {{ x: number, y: number, w: number, h: number }} */
function box(paths) {
  const p = points(paths), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x: +n(x), y: +n(y), w: +n(Math.max(...xs) - x), h: +n(Math.max(...ys) - y) };
}

/** @param {string[]} paths @param {string} fill */
const part = (paths, fill) =>
  paths.length === 1 ? `<path fill="${fill}" d="${paths[0]}"/>` : `<g fill="${fill}">${paths.map((d) => `<path d="${d}"/>`).join("")}</g>`;

/** @param {string[]} paths */
const viewBox = (paths) => {
  const b = box(paths);
  return `${b.x} ${b.y} ${b.w} ${b.h}`;
};

/** @param {string[]} paths @param {string} body */
const svg = (paths, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox(paths)}" role="img" aria-label="Angle"><title>Angle</title>${body}</svg>\n`;

/** @param {Record<string, any>} into @param {string[]} path @param {string} value */
function set(into, path, value) {
  const last = /** @type {string} */ (path.at(-1));
  path.slice(0, -1).reduce((o, k) => (o[k] ??= {}), into)[last] = value;
}

/**
 * Writes the brand from the brand package's version (package.json), marks (lib/marks.js), tokens
 * (dist/tokens/angle.tokens.json) and fonts (fonts/) into the theme's base layer and the site's generated files.
 * @param {string} [pkg] the @angleos/brand package's folder
 * @param {{ theme?: string | null, site?: string | null }} [target] the theme folder and the site, either skipped when null
 */
export async function angleTheme(pkg = installedBrand(), { theme = THEME, site = SITE } = {}) {
  const meta = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  if (meta.name !== "@angleos/brand" || typeof meta.version !== "string") {
    throw new Error(`angle-theme: ${pkg} is not an @angleos/brand package (its package.json names ${meta.name}@${meta.version})`);
  }
  const { version } = meta;
  const { ICON_PATHS: icon, WORD_PATHS: word } = await import(pathToFileURL(resolve(pkg, "lib/marks.js")).href);
  const tokens = JSON.parse(readFileSync(join(pkg, "dist/tokens/angle.tokens.json"), "utf8"));
  /** @param {string} name */
  const colour = (name) => {
    const c = tokens.color[name]?.$value;
    if (!c) throw new Error(`angle-theme: the brand has no colour "${name}"`);
    return c;
  };
  /** @param {string} name @returns {{ mark: string, word: string }} */
  const colourway = (name) => {
    const c = tokens.colourway[name];
    if (!c) throw new Error(`angle-theme: the brand has no colourway "${name}"`);
    /** @param {string} v */
    const ref = (v) => colour(v.replace(/^\{color\.(.+)\}$/, "$1"));
    return { mark: ref(c.mark.$value), word: ref(c.word.$value) };
  };

  // The icon on its own takes the default colourway's mark; on light the lockup is Night all over (the brand's
  // mono-night, which its tokens leave out with the other colourways for photos).
  const light = { mark: colour("night"), word: colour("night") }, night = colourway("night");
  const palette = Object.keys(tokens.color).filter((k) => typeof tokens.color[k].$value === "string");
  const iconSvg = svg(icon, part(icon, night.mark));
  const from = `@angleos/brand ${version}, written by scripts/angle-theme.js`;

  if (theme) {
    const own = parse(readFileSync(join(theme, "theme.json"), "utf8"));
    if (typeof own.extends !== "string" || !own.extends.startsWith("./")) {
      throw new Error(`angle-theme: ${join(theme, "theme.json")} should extend its brand layer, a folder of its own such as "./brand"`);
    }
    // Written whole each time, so nothing an older release wrote stays behind.
    const out = resolve(theme, own.extends);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });

    /** @type {Record<string, any>} */
    const values = { description: `Angle's brand from ${from}: the base layer of the theme beside it. Don't edit.` };
    for (const [path, name] of COLOURS) set(values, path, colour(name).toLowerCase());
    writeFileSync(join(out, "theme.json"), `${JSON.stringify(values, null, 2)}\n`);

    const { logo, fonts } = own;
    const files = {
      [logo.mark]: iconSvg,
      [logo.onDark]: svg([...icon, ...word], part(icon, night.mark) + part(word, night.word)),
      [logo.onLight]: svg([...icon, ...word], part(icon, light.mark) + part(word, light.word)),
      [logo.wordmark]: svg(word, part(word, "currentColor")),
    };
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(out, file)), { recursive: true });
      writeFileSync(join(out, file), text);
    }

    const fontDir = join(out, fonts.dir ?? "fonts"), families = readdirSync(join(pkg, "fonts"));
    mkdirSync(fontDir, { recursive: true });
    for (const { file } of fonts.faces) {
      const family = families.find((f) => existsSync(join(pkg, "fonts", f, file)));
      if (!family) throw new Error(`angle-theme: the brand has no font ${file}`);
      copyFileSync(join(pkg, "fonts", family, file), join(fontDir, file));
      copyFileSync(join(pkg, "fonts", family, "OFL.txt"), join(fontDir, "OFL.txt"));
    }

    const css = palette.map((k) => `  --angle-${k}: ${colour(k).toLowerCase()};`).join("\n");
    writeFileSync(join(out, "palette.css"), `/* Angle's palette from ${from}. Don't edit. */\n:root {\n${css}\n}\n`);

    // The theme's brand.js moves the icon's two pieces apart, so it takes them as two paths. A moveto with nothing
    // after it draws nothing.
    const pieces = icon.flatMap((/** @type {string} */ d) => d.split(/(?=M )/).map((s) => s.trim()).filter((s) => /[LCZ]/.test(s)));
    if (pieces.length !== 2) throw new Error(`angle-theme: the icon has ${pieces.length} pieces, brand.js's lockup animates 2`);
    const all = box([...icon, ...word]);
    writeFileSync(
      join(out, "brand.js"),
      [
        `// Angle's marks from ${from}, for the lockup the theme's own brand.js draws: the icon's two pieces, the`,
        "// wordmark's letters, and the lockup's box in the marks' own units (`mark` is the icon's width). Don't edit.",
        "window.KB = {",
        "  ...window.KB,",
        "  angleMarks: {",
        `    mark: ${JSON.stringify(pieces, null, 6).replace(/\n\]$/, "\n    ]")},`,
        `    word: ${JSON.stringify(word, null, 6).replace(/\n\]$/, "\n    ]")},`,
        `    box: { x: ${all.x}, y: ${all.y}, w: ${all.w}, h: ${all.h}, mark: ${box(icon).w} },`,
        "  },",
        "};",
        "",
      ].join("\n"),
    );
  }

  if (site) {
    const siteIcon = join(site, "src/app/icon.svg");
    mkdirSync(dirname(siteIcon), { recursive: true });
    writeFileSync(siteIcon, iconSvg);

    const siteCss = SITE_COLOURS.map(([prop, name]) => `  ${prop}: ${colour(name).toLowerCase()};`).join("\n");
    writeFileSync(join(site, "src/app/angle-palette.css"), `/* Angle's palette from ${from}. Don't edit. */\n@theme {\n${siteCss}\n}\n`);

    const colorsTs = palette
      .map((k) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(colour(k).toLowerCase())},`)
      .join("\n");
    /** @param {string[]} items */
    const listTs = (items) => items.map((d) => `  ${JSON.stringify(d)},`).join("\n");
    const siteBrand = join(site, "src/lib/angle-brand.ts");
    mkdirSync(dirname(siteBrand), { recursive: true });
    writeFileSync(
      siteBrand,
      [
        `// Angle's marks and colours from ${from}. Don't edit.`,
        "export const BRAND_COLORS = {",
        colorsTs,
        "} as const;",
        "",
        "export const ICON_PATHS = [",
        listTs(icon),
        "] as const;",
        "",
        "export const WORD_PATHS = [",
        listTs(word),
        "] as const;",
        "",
        `export const MARK_VIEWBOX = ${JSON.stringify(viewBox(icon))};`,
        `export const LOCKUP_VIEWBOX = ${JSON.stringify(viewBox([...icon, ...word]))};`,
        "",
      ].join("\n"),
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pkg, theme, site] = process.argv.slice(2);
  try {
    await angleTheme(pkg || undefined, theme ? { theme, site: site ?? null } : {});
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
