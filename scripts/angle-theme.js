// `npm run angle-theme -- <@angleos/brand package> [theme folder]`: writes the Angle theme's brand from Angle's brand
// package (AngleOS/design D-004): the logo SVGs, the Geist fonts, the palette in theme.json and tokens.css, and the
// marks' path data in brand.js. The rest of those files is filmkit's own and stays as written. A test fails when the
// committed theme differs from what this writes.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { applyEdits, modify, parse } from "jsonc-parser";

const THEME = fileURLToPath(new URL("../themes/angle", import.meta.url));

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

/** @param {string[]} paths @param {string} body */
const svg = (paths, body) => {
  const b = box(paths);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" role="img" aria-label="Angle"><title>Angle</title>${body}</svg>\n`;
};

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
 * Writes the brand into the theme folder from the brand package's marks (lib/marks.js), tokens
 * (dist/tokens/angle.tokens.json) and fonts (fonts/).
 * @param {string} pkg the @angleos/brand package's folder
 * @param {string} [theme] the theme's folder
 */
export async function angleTheme(pkg, theme = THEME) {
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

  const jsonFile = join(theme, "theme.json");
  let json = readFileSync(jsonFile, "utf8");
  for (const [path, name] of COLOURS) json = applyEdits(json, modify(json, path, colour(name).toLowerCase(), {}));
  writeFileSync(jsonFile, json);
  const { logo, fonts } = parse(json);

  // The icon on its own takes the default colourway's mark; on light the lockup is Night all over (the brand's
  // mono-night, which its tokens leave out with the other colourways for photos).
  const night = colourway("night"), light = { mark: colour("night"), word: colour("night") };
  const files = {
    [logo.mark]: svg(icon, part(icon, night.mark)),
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

  const palette = Object.keys(tokens.color).filter((k) => typeof tokens.color[k].$value === "string");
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
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pkg, theme] = process.argv.slice(2);
  if (!pkg) {
    console.error("usage: npm run angle-theme -- <@angleos/brand package folder> [theme folder]");
    process.exit(1);
  }
  await angleTheme(pkg, theme);
}
