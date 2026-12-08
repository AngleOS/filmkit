// `npm run angle-theme -- <@angleos/brand package> [theme folder] [site folder]`: writes the Angle theme's and site's
// brand from Angle's brand package (AngleOS/design D-004, D-007): the logo SVGs, the Geist fonts, the palette in
// theme.json, tokens.css and site/src/app/globals.css, the marks' path data in brand.js and site/src/lib/angle-brand.ts,
// the site favicon, and the release it came from in .brand-version. The rest of those files is filmkit's own and stays
// as written. The package is a brand-v* release, unpacked (its tarball's package/), or a design checkout's
// packages/brand: the brand package is private and this repo is public, so it's never vendored here
// (D-20261208-50-delegated). A test fails when the committed theme or site brand files differ from what this writes
// from the version's public-subset fixture, and test/brand-copies.test.js when the brand turns up anywhere else.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { applyEdits, modify, parse } from "jsonc-parser";

const THEME = fileURLToPath(new URL("../themes/angle", import.meta.url));
const SITE = fileURLToPath(new URL("../site", import.meta.url));
const FIXTURES = fileURLToPath(new URL("../test/fixtures", import.meta.url));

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

/**
 * Replaces the lines between a file's `angle-theme: <name>` and `angle-theme: end` markers.
 * @param {string} text @param {string} name @param {string} body
 */
function region(text, name, body) {
  const lines = text.split("\n"), start = lines.findIndex((l) => l.includes(`angle-theme: ${name}`));
  const end = lines.findIndex((l, i) => i > start && l.includes("angle-theme: end"));
  if (start < 0 || end < 0) throw new Error(`angle-theme: no "angle-theme: ${name}" … "angle-theme: end" block`);
  return [...lines.slice(0, start + 1), body, ...lines.slice(end)].join("\n");
}

/**
 * Writes the brand into the theme folder (and optionally the site, and the public-subset test fixture into
 * `<fixtures>/angle-brand-<version>`) from the brand package's version (package.json), marks (lib/marks.js), tokens
 * (dist/tokens/angle.tokens.json) and fonts (fonts/).
 * @param {string} pkg the @angleos/brand package's folder
 * @param {string | { theme?: string | null, site?: string | null, fixtures?: string | null }} [target]
 */
export async function angleTheme(pkg, target = THEME) {
  const { theme, site, fixtures } =
    typeof target === "string" ? { theme: target, site: null, fixtures: null } : target;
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

  if (theme) {
    const jsonFile = join(theme, "theme.json");
    let json = readFileSync(jsonFile, "utf8");
    for (const [path, name] of COLOURS) json = applyEdits(json, modify(json, path, colour(name).toLowerCase(), {}));
    writeFileSync(jsonFile, json);
    const { logo, fonts } = parse(json);

    const files = {
      [logo.mark]: iconSvg,
      [logo.onDark]: svg([...icon, ...word], part(icon, night.mark) + part(word, night.word)),
      [logo.onLight]: svg([...icon, ...word], part(icon, light.mark) + part(word, light.word)),
      [logo.wordmark]: svg(word, part(word, "currentColor")),
    };
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(theme, file)), { recursive: true });
      writeFileSync(join(theme, file), text);
    }

    const fontDir = join(theme, fonts.dir ?? "fonts"), families = readdirSync(join(pkg, "fonts"));
    mkdirSync(fontDir, { recursive: true });
    for (const { file } of fonts.faces) {
      const family = families.find((f) => existsSync(join(pkg, "fonts", f, file)));
      if (!family) throw new Error(`angle-theme: the brand has no font ${file}`);
      copyFileSync(join(pkg, "fonts", family, file), join(fontDir, file));
      copyFileSync(join(pkg, "fonts", family, "OFL.txt"), join(fontDir, "OFL.txt"));
    }

    const tokensFile = join(theme, "tokens.css");
    const css = palette.map((k) => `  --angle-${k}: ${colour(k).toLowerCase()};`).join("\n");
    writeFileSync(tokensFile, region(readFileSync(tokensFile, "utf8"), "palette", `:root {\n${css}\n}`));

    // brand.js moves the icon's two pieces apart, so it takes them as two paths. A moveto with nothing after it draws
    // nothing.
    const pieces = icon.flatMap((/** @type {string} */ d) => d.split(/(?=M )/).map((s) => s.trim()).filter((s) => /[LCZ]/.test(s)));
    if (pieces.length !== 2) throw new Error(`angle-theme: the icon has ${pieces.length} pieces, brand.js's lockup animates 2`);
    const all = box([...icon, ...word]);
    const marks = [
      `  const MARK = ${JSON.stringify(pieces, null, 4).replace(/\n\]$/, "\n  ]")};`,
      `  const WORD = ${JSON.stringify(word, null, 4).replace(/\n\]$/, "\n  ]")};`,
      `  const BOX = { x: ${all.x}, y: ${all.y}, w: ${all.w}, h: ${all.h}, mark: ${box(icon).w} };`,
    ].join("\n");
    const brandFile = join(theme, "brand.js");
    writeFileSync(brandFile, region(readFileSync(brandFile, "utf8"), "marks", marks));
    writeFileSync(join(theme, ".brand-version"), `@angleos/brand ${version}\n`);
  }

  if (site) {
    const siteIcon = join(site, "src/app/icon.svg");
    mkdirSync(dirname(siteIcon), { recursive: true });
    writeFileSync(siteIcon, iconSvg);

    const globalsFile = join(site, "src/app/globals.css");
    const siteCss = SITE_COLOURS.map(([prop, name]) => `  ${prop}: ${colour(name).toLowerCase()};`).join("\n");
    writeFileSync(globalsFile, region(readFileSync(globalsFile, "utf8"), "palette", siteCss));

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
        "// Generated by scripts/angle-theme.js from @angleos/brand; do not edit.",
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

  // The test fixture is only what the theme already publishes (the flat palette, the night colourway and the mark
  // paths), never the package's private source or assets, under its version so the committed theme names its input.
  // Writing it from a fixture (the tests do) leaves the fixtures alone.
  const fixture = fixtures && join(fixtures, `angle-brand-${version}`);
  if (fixture && resolve(pkg) !== resolve(fixture)) {
    for (const old of readdirSync(fixtures)) if (old.startsWith("angle-brand-")) rmSync(join(fixtures, old), { recursive: true });
    mkdirSync(join(fixture, "lib"), { recursive: true });
    mkdirSync(join(fixture, "dist/tokens"), { recursive: true });
    writeFileSync(
      join(fixture, "package.json"),
      `${JSON.stringify({ name: "@angleos/brand", version, private: true, type: "module" }, null, 2)}\n`,
    );
    writeFileSync(
      join(fixture, "lib/marks.js"),
      [
        `// The marks as @angleos/brand ${version} ships them in lib/marks.js: what scripts/angle-theme.js reads, nothing more.`,
        `export const ICON_PATHS = ${JSON.stringify(icon, null, 2)};`,
        `export const WORD_PATHS = ${JSON.stringify(word, null, 2)};`,
        "",
      ].join("\n"),
    );
    const nightTokens = tokens.colourway.night;
    const publicTokens = {
      color: Object.fromEntries(palette.map((k) => [k, { $type: "color", $value: tokens.color[k].$value }])),
      colourway: {
        night: {
          $description: nightTokens.$description ?? "the default",
          ...Object.fromEntries(
            ["ground", "mark", "word", "line"]
              .filter((k) => nightTokens[k]?.$value)
              .map((k) => [k, { $type: "color", $value: nightTokens[k].$value }]),
          ),
        },
      },
    };
    writeFileSync(join(fixture, "dist/tokens/angle.tokens.json"), `${JSON.stringify(publicTokens, null, 2)}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pkg, theme, site] = process.argv.slice(2);
  if (!pkg) {
    console.error("usage: npm run angle-theme -- <@angleos/brand package folder: an unpacked brand-v* release or design's packages/brand> [theme folder] [site folder]");
    process.exit(1);
  }
  await angleTheme(pkg, theme ? { theme, site: site ?? null } : { theme: THEME, site: SITE, fixtures: FIXTURES });
}
