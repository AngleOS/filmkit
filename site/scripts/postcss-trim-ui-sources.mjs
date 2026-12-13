// PostCSS plugins that keep `@import "@angleos/ui/styles.css"` and `@import "@angleos/brand/theme.css"`
// intact while trimming unused library CSS from the inlined `<style>` tag:
// 1. `trimUiSources()` (before `@tailwindcss/postcss`): narrows `@angleos/ui/styles.css`'s broad
//    `@source "./dist"` scan to only the `@angleos/ui/dist` modules transitively imported by `site/src`,
//    and replaces the exhaustive responsive `layout-classes.js` matrix with `@source inline(...)` for
//    only the layout prop values actually used in `site/src` (falling back to `layout-classes.js` if any
//    layout prop uses a dynamic expression).
// 2. `pruneUnusedUiCss()` (after `@tailwindcss/postcss`): drops compiled rules for unused `@angleos/ui`
//    component slots (e.g. toaster, sidebar, message-scroller, color-scheme-toggle) and unused
//    `@angleos/brand` theme palettes (only `.angle-night` is used on this site).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";

const UI_IMPORT_RE = /import\s+(type\s+)?\{([^}]+)\}\s+from\s+["']@angleos\/ui["']/g;
const UI_NAMESPACE_IMPORT_RE =
  /import\s+(?!type\b)(?:\*\s+as\s+\w+|\w+)\s+from\s+["']@angleos\/ui["']/;
const BARREL_EXPORT_RE = /export\s+\{([^}]+)\}\s+from\s+["'](\.[^"']+)["']/g;
const RELATIVE_IMPORT_RE = /(?:import|export)\s+[^"']*from\s+["'](\.[^"']+)["']/g;
const DATA_SLOT_RE = /data-slot["':=\s]+["']([a-z0-9-]+)["']/g;
const LAYOUT_TAG_RE = /<(Stack|VStack|HStack|Wrap|Grid)\b([^>]*)>/gs;
const LAYOUT_PROP_RE =
  /(?:^|\s)(?:(grow)(?=\s|\/|$)|(gap|padding|paddingX|paddingY|direction|columns|align|justify|justifyItems)=(?:"([^"]*)"|'([^']*)'|\{\{([^}]*)\}\}|\{([^}]*)\}))/g;
const UNUSED_THEME_CLASSES = [
  ".angle-silver",
  ".angle-pear",
  ".angle-castleton",
  ".angle-jet",
  ".angle-paper",
];

function findPackageRoot(startDir) {
  let dir = resolve(startDir);
  while (true) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`postcss-trim-ui-sources: no package.json above ${startDir}`);
    }
    dir = parent;
  }
}

function walkSourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const PREFIX_BY_PROP = {
  gap: (v) => `gap-(--space-${v})`,
  padding: (v) => `p-(--space-${v})`,
  paddingX: (v) => `px-(--space-${v})`,
  paddingY: (v) => `py-(--space-${v})`,
  direction: (v) => (v === "row" ? "flex-row" : v === "column" ? "flex-col" : null),
  columns: (v) => `grid-cols-${v}`,
  align: (v) => `items-${v}`,
  justify: (v) => `justify-${v}`,
  justifyItems: (v) => `justify-items-${v}`,
};

const RESPONSIVE_PROPS = new Set([
  "gap",
  "padding",
  "paddingX",
  "paddingY",
  "direction",
  "columns",
]);

/**
 * Extracts exact Tailwind classes needed by `<Stack>`, `<VStack>`, `<HStack>`, `<Wrap>`, and `<Grid>`
 * props in `sourceTexts`. Seeds default classes applied by the layout primitives (`HStack`/`Wrap`
 * default `align="center"` -> `items-center`; `Grid` defaults `columns=1` -> `grid-cols-1`). Returns
 * `null` if any layout prop uses a non-literal expression so the caller falls back to scanning
 * `@angleos/ui/dist/lib/layout-classes.js` in full.
 */
export function extractUsedLayoutClasses(sourceTexts) {
  const classes = new Set([
    "flex",
    "flex-col",
    "flex-row",
    "flex-wrap",
    "grid",
    "grid-cols-1",
    "items-center",
  ]);
  for (const text of sourceTexts) {
    for (const [, tag, attrs] of text.matchAll(LAYOUT_TAG_RE)) {
      const withoutClassName = attrs
        .replace(/\bclassName\s*=\s*(?:"[^"]*"|'[^']*'|\{`[^`]*`\}|\{[^}]*\})/g, "")
        .replace(/\baria-[a-z-]+\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\})/g, "");
      for (const [, growProp, prop, dq, sq, objBody, expr] of withoutClassName.matchAll(
        LAYOUT_PROP_RE,
      )) {
        if (growProp) {
          classes.add("min-w-0");
          classes.add("grow");
          continue;
        }
        const build =
          prop === "justify" && tag === "Grid" ? PREFIX_BY_PROP.justifyItems : PREFIX_BY_PROP[prop];
        if (!build) continue;
        const literal = dq ?? sq;
        if (literal !== undefined) {
          const cls = build(literal);
          if (!cls) return null;
          classes.add(cls);
          continue;
        }
        if (objBody !== undefined) {
          if (!RESPONSIVE_PROPS.has(prop)) return null;
          const entries = objBody
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          for (const entry of entries) {
            const m = entry.match(/^(base|sm|md|lg|xl)\s*:\s*(?:"([^"]+)"|'([^']+)'|(\d+))$/);
            if (!m) return null;
            const bp = m[1];
            const val = m[2] ?? m[3] ?? m[4];
            const baseCls = build(val);
            if (!baseCls) return null;
            classes.add(bp === "base" ? baseCls : `${bp}:${baseCls}`);
          }
          continue;
        }
        if (expr === undefined) return null;
        const trimmed = expr.trim();
        if (/^\d+$/.test(trimmed)) {
          const cls = build(trimmed);
          if (!cls) return null;
          classes.add(cls);
          continue;
        }
        return null;
      }
    }
  }
  return [...classes].sort();
}

/**
 * Returns the realpath root of `@angleos/ui`, the sorted transitive closure of `dist/*.js` files
 * imported by `siteRoot/src` (excluding tests), any narrowed layout classes, and all `data-slot`
 * names referenced by `siteRoot/src` or the used `@angleos/ui` files. Returns `null` if any source
 * file uses a namespace/default import from `@angleos/ui` so trimming safely degrades to a no-op.
 */
export function resolveUsedUiDistFiles(siteRoot = process.cwd()) {
  const requireFromSite = createRequire(join(siteRoot, "package.json"));
  const uiDir = dirname(requireFromSite.resolve("@angleos/ui/package.json"));
  const srcDir = join(siteRoot, "src");

  const srcFiles = walkSourceFiles(srcDir);
  const srcTexts = srcFiles.map((file) => readFileSync(file, "utf8"));

  const importedSymbols = new Set();
  for (const text of srcTexts) {
    if (UI_NAMESPACE_IMPORT_RE.test(text)) return null;
    for (const [, isTypeOnly, specifiers] of text.matchAll(UI_IMPORT_RE)) {
      if (isTypeOnly) continue;
      for (const raw of specifiers.split(",")) {
        const trimmed = raw.trim();
        if (!trimmed || /^type\s+/.test(trimmed)) continue;
        const symbol = trimmed.split(/\s+as\s+/)[0]?.trim();
        if (symbol) importedSymbols.add(symbol);
      }
    }
  }

  const indexPath = join(uiDir, "dist/index.js");
  const indexText = readFileSync(indexPath, "utf8");
  const symbolToFile = new Map();
  for (const [, specifiers, target] of indexText.matchAll(BARREL_EXPORT_RE)) {
    const resolved = resolve(dirname(indexPath), target);
    for (const raw of specifiers.split(",")) {
      const parts = raw.trim().split(/\s+as\s+/);
      const exported = (parts[1] ?? parts[0])?.trim();
      if (exported) symbolToFile.set(exported, resolved);
    }
  }

  const visited = new Set();
  const queue = [];
  for (const symbol of importedSymbols) {
    const target = symbolToFile.get(symbol);
    if (!target) {
      throw new Error(`postcss-trim-ui-sources: could not resolve @angleos/ui export "${symbol}"`);
    }
    queue.push(target);
  }

  const usedSlots = new Set();
  for (const text of srcTexts) {
    for (const [, slot] of text.matchAll(DATA_SLOT_RE)) usedSlots.add(slot);
  }

  while (queue.length > 0) {
    const file = queue.shift();
    if (!file || visited.has(file) || !existsSync(file)) continue;
    visited.add(file);
    const text = readFileSync(file, "utf8");
    for (const [, slot] of text.matchAll(DATA_SLOT_RE)) usedSlots.add(slot);
    for (const [, target] of text.matchAll(RELATIVE_IMPORT_RE)) {
      queue.push(resolve(dirname(file), target));
    }
  }

  const layoutClassesPath = join(uiDir, "dist/lib/layout-classes.js");
  const layoutClasses = extractUsedLayoutClasses(srcTexts);
  if (layoutClasses !== null) {
    visited.delete(layoutClassesPath);
  }

  return { uiDir, files: [...visited].sort(), layoutClasses, usedSlots };
}

function toPosixRelative(fromDir, target) {
  const rel = relative(fromDir, target).replaceAll("\\", "/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

export default function trimUiSources() {
  return {
    postcssPlugin: "filmkit-trim-ui-sources",
    Once(root, { AtRule }) {
      const fromFile = root.source?.input?.file;
      if (!fromFile) return;
      const fromDir = dirname(fromFile);
      let uiImportNode;
      root.walkAtRules("import", (rule) => {
        if (/["']@angleos\/ui\/styles\.css["']/.test(rule.params)) {
          uiImportNode = rule;
        }
      });
      if (!uiImportNode) return;

      const siteRoot = findPackageRoot(fromDir);
      const resolved = resolveUsedUiDistFiles(siteRoot);
      if (!resolved) return;
      const { uiDir, files, layoutClasses } = resolved;
      const distRel = toPosixRelative(fromDir, join(uiDir, "dist"));
      const nodes = [
        new AtRule({ name: "source", params: `not "${distRel}"` }),
        ...files.map(
          (file) => new AtRule({ name: "source", params: `"${toPosixRelative(fromDir, file)}"` }),
        ),
      ];
      if (layoutClasses && layoutClasses.length > 0) {
        nodes.push(new AtRule({ name: "source", params: `inline("${layoutClasses.join(" ")}")` }));
      }
      let anchor = uiImportNode;
      for (const node of nodes) {
        anchor.after(node);
        anchor = node;
      }
    },
  };
}
trimUiSources.postcss = true;

const SELECTOR_SLOT_RE = /\[data-slot=["']?([a-z0-9-]+)["']?\]/g;

function selectorHasUnusedSlot(selector, usedSlots) {
  const matches = [...selector.matchAll(SELECTOR_SLOT_RE)];
  return matches.length > 0 && matches.some(([, slot]) => !usedSlots.has(slot));
}

function selectorIsUnusedTheme(selector) {
  return UNUSED_THEME_CLASSES.some((cls) => selector.includes(cls));
}

export function pruneUnusedUiCss() {
  return {
    postcssPlugin: "filmkit-prune-unused-ui-css",
    Once(root) {
      const fromFile = root.source?.input?.file;
      if (!fromFile?.endsWith("globals.css")) return;
      const siteRoot = findPackageRoot(dirname(fromFile));
      const resolved = resolveUsedUiDistFiles(siteRoot);
      if (!resolved) return;
      const { usedSlots } = resolved;

      root.walkRules((rule) => {
        const kept = rule.selectors.filter(
          (sel) => !selectorIsUnusedTheme(sel) && !selectorHasUnusedSlot(sel, usedSlots),
        );
        if (kept.length === 0) {
          rule.remove();
        } else if (kept.length !== rule.selectors.length) {
          rule.selectors = kept;
        }
      });

      // Remove @media/@supports/@starting-style/@layer wrappers left empty after pruning.
      let removed = true;
      while (removed) {
        removed = false;
        root.walkAtRules((atRule) => {
          if (atRule.nodes && atRule.nodes.length === 0) {
            atRule.remove();
            removed = true;
          }
        });
      }
    },
  };
}
pruneUnusedUiCss.postcss = true;
