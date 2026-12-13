// Writes out/_headers for static hosts (Cloudflare Workers static assets, Netlify, and scripts/serve.mjs).
// - HTML and other paths omit Cache-Control from `/*` so Cloudflare Workers static assets' default
//   (`public, max-age=0, must-revalidate`) applies without being comma-appended to narrower path rules.
// - Content-hashed /_next/static/* chunks, fonts and media get a 1-year immutable lifetime.
// - Stable-name /media/* posters/loops get 30 days (no immutable); /icon.svg and /og.png get 1 day.
// - Agent files (/llms.txt, /llms-full.txt, /.well-known/ard.json) and the global Link: rel="ard" header come from
//   @angleos/ui/agent's agentHeaderRules().
// - CSP hashes every executable inline <script> in the built HTML (coalesced first by coalesceHtmlFiles() so streamed
//   Next.js RSC flight chunks stay well under Cloudflare Wrangler's 2,000-character _headers line limit); style-src
//   allows 'unsafe-inline' because React sets inline aspect-ratio and format-switcher CSS custom properties at runtime.
// - Staging host (filmkit-staging.anglehq.net) gets X-Robots-Tag: noindex.
//   node scripts/headers.mjs [out]
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { agentHeaderRules, headersFile as formatHeaderRules } from "@angleos/ui/agent";

export const STAGING = "filmkit-staging.anglehq.net";
/** Hard line-length limit enforced by Cloudflare Wrangler when parsing `_headers` (`MAX_LINE_LENGTH = 2000`). */
export const MAX_HEADER_LINE_LENGTH = 2000;
/** Cloudflare Web Analytics beacon, auto-injected on the anglehq.net zone (website D-20261208-cloudflare-web-analytics). */
export const ANALYTICS = {
  script: "https://static.cloudflareinsights.com",
  connect: "https://cloudflareinsights.com",
};
export const CACHE = {
  html: "public, max-age=0, must-revalidate",
  immutable: "public, max-age=31536000, immutable",
  media: "public, max-age=2592000",
  icons: "public, max-age=86400",
};

const EXECUTABLE = /^(|text\/javascript|application\/javascript|module)$/i;
const FLIGHT_SCRIPT_RE =
  /<script>(\s*(?:\(self\.__next_f=self\.__next_f\|\|\[\]\)|self\.__next_f)\.push\([\s\S]*?)<\/script>/gi;
const FLIGHT_PUSH_RE =
  /^((?:\(self\.__next_f=self\.__next_f\|\|\[\]\)|self\.__next_f)\.push\()(\[[\s\S]*\])\)$/;
const TEXT_ROW_SUFFIX_RE = /(?:^|\n)([0-9a-f]+):T([0-9a-f]+),$/;
const INLINED_STYLE_HREF_RE =
  /<style\b(?=[^>]*\bdata-precedence=)(?=[^>]*\bdata-href=["']([^"']+)["'])[^>]*>/gi;

function serializeFlightString(text) {
  return JSON.stringify([1, text])
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/**
 * Strips redundant RSC Flight `T` (text) rows whose content is already inlined as a `<style data-precedence
 * data-href="...">` tag in the document, and deduplicates any other byte-identical Flight `T` rows.
 *
 * Next.js's `experimental.inlineCss` emits the full compiled CSS into `<head><style data-precedence data-href>`
 * AND twice more into `self.__next_f` (root layout + `global-error`). React 19's `acquireResource` matches the
 * existing `<style data-href>` element in `<head>` and returns it without reading `props.children`, so the
 * Flight copies are pure dead weight during HTML parsing and hydration.
 */
function pruneFlightTextRows(statements, inlinedStyleHrefs) {
  const entries = statements.map((stmt) => {
    const match = stmt.match(FLIGHT_PUSH_RE);
    if (!match) return { stmt, parsed: false, modified: false };
    try {
      const payload = JSON.parse(match[2]);
      if (Array.isArray(payload) && payload[0] === 1 && typeof payload[1] === "string") {
        return { stmt, prefix: match[1], text: payload[1], parsed: true, modified: false };
      }
    } catch {
      // Leave any non-JSON push untouched.
    }
    return { stmt, parsed: false, modified: false };
  });

  // Identify raw `T`-row body chunks up front so neither reference scanning nor `$<id>` rewriting
  // ever touches unescaped UTF-8 text bodies (whose exact byte length is fixed by `T<hexLen>,`).
  const textRows = [];
  const textBodyIndices = new Set();
  for (let i = 0; i < entries.length - 1; i += 1) {
    const header = entries[i];
    const body = entries[i + 1];
    if (!header?.parsed || !body?.parsed) continue;
    const match = header.text.match(TEXT_ROW_SUFFIX_RE);
    if (!match) continue;
    const [, id, hexLen] = match;
    if (Buffer.byteLength(body.text, "utf8") !== Number.parseInt(hexLen, 16)) continue;
    textRows.push({ headerIndex: i, bodyIndex: i + 1, id, suffix: match[0] });
    textBodyIndices.add(i + 1);
    i += 1;
  }

  if (textRows.length === 0) return statements;

  const structureText = entries
    .filter((e, idx) => e.parsed && !textBodyIndices.has(idx))
    .map((e) => e.text)
    .join("\n");

  const isOnlyInlinedStyleChild = (id) => {
    if (inlinedStyleHrefs.size === 0) return false;
    const allRefs = [...structureText.matchAll(new RegExp(`"\\$${id}"`, "g"))];
    if (allRefs.length === 0) return false;
    const styleRefRe = new RegExp(
      `\\["\\$","style",[^\\]]*?"href":"([^"]+)"[^\\]]*?"children":"\\$${id}"\\s*\\}`,
      "g",
    );
    const styleRefs = [...structureText.matchAll(styleRefRe)];
    return (
      styleRefs.length === allRefs.length && styleRefs.every((m) => inlinedStyleHrefs.has(m[1]))
    );
  };

  const seenTextToId = new Map();
  const replacementMap = new Map();
  const drop = new Set();
  const keptTextBodies = new Set();

  for (const { headerIndex, bodyIndex, id, suffix } of textRows) {
    const header = entries[headerIndex];
    const body = entries[bodyIndex];

    if (isOnlyInlinedStyleChild(id)) {
      header.text = header.text.slice(0, header.text.length - suffix.length);
      if (suffix.startsWith("\n")) header.text += "\n";
      header.modified = true;
      if (!header.text) drop.add(headerIndex);
      drop.add(bodyIndex);
      replacementMap.set(id, "");
      continue;
    }

    const existingId = seenTextToId.get(body.text);
    if (existingId) {
      header.text = header.text.slice(0, header.text.length - suffix.length);
      if (suffix.startsWith("\n")) header.text += "\n";
      header.modified = true;
      if (!header.text) drop.add(headerIndex);
      drop.add(bodyIndex);
      replacementMap.set(id, `$${existingId}`);
    } else {
      seenTextToId.set(body.text, id);
      keptTextBodies.add(bodyIndex);
    }
  }

  if (replacementMap.size === 0) return statements;

  const refRe = new RegExp(`"\\$(${[...replacementMap.keys()].join("|")})"`, "g");
  const out = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (drop.has(i)) continue;
    const entry = entries[i];
    if (!entry.parsed || keptTextBodies.has(i)) {
      out.push(entry.stmt);
      continue;
    }
    const rewritten = entry.text.replace(refRe, (_, id) => `"${replacementMap.get(id)}"`);
    if (rewritten === entry.text && !entry.modified) {
      out.push(entry.stmt);
      continue;
    }
    out.push(`${entry.prefix}${serializeFlightString(rewritten)})`);
  }
  return out;
}

/**
 * Coalesces Next.js's streamed inline `self.__next_f.push(...)` `<script>` tags into a single `<script>` tag at the
 * position of the last flight chunk, and prunes redundant Flight `T` text rows for already-inlined stylesheets.
 * Under Node 26 / CI timing Next.js can emit dozens of small flight script tags, whose SHA-256 CSP hashes otherwise
 * push the `Content-Security-Policy` header line past Wrangler's 2,000-char limit.
 */
export function coalesceNextFlightScripts(html) {
  const matches = [...html.matchAll(FLIGHT_SCRIPT_RE)];
  if (matches.length <= 1) return html;
  const inlinedStyleHrefs = new Set([...html.matchAll(INLINED_STYLE_HREF_RE)].map((m) => m[1]));
  const statements = matches.map((m) => m[1].trim().replace(/;+\s*$/, ""));
  const combined = pruneFlightTextRows(statements, inlinedStyleHrefs).join(";\n");
  let seen = 0;
  return html.replace(FLIGHT_SCRIPT_RE, () => {
    seen += 1;
    return seen === matches.length ? `<script>${combined}</script>` : "";
  });
}

/** The body of every executable inline <script> in document order (JSON-LD blocks are skipped). */
export function inlineScripts(html) {
  const scripts = [];
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]*)/i)?.[1] ?? "";
    if (EXECUTABLE.test(type)) scripts.push(body);
  }
  return scripts;
}

export const cspHash = (body) =>
  `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;

export function csp({ scripts = [] } = {}) {
  return [
    "default-src 'self'",
    ["script-src 'self'", ANALYTICS.script, ...scripts].join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "media-src 'self'",
    "font-src 'self'",
    `connect-src 'self' ${ANALYTICS.connect}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/** Builds the _headers text from the collected inline script hashes and enforces Wrangler's 2,000-char line limit. */
export function headersFile(hashes = {}) {
  const agentRules = agentHeaderRules({ linkHeader: true });
  const globalAgentHeaders = {};
  const pathAgentRules = [];
  for (const rule of agentRules) {
    if (rule.path === "/*") Object.assign(globalAgentHeaders, rule.headers);
    else pathAgentRules.push(rule);
  }

  // Do not set Cache-Control on `/*`: Cloudflare Workers static assets comma-append duplicate header rules instead of
  // overriding them, and already default every unmatched path to `public, max-age=0, must-revalidate`.
  const rules = [
    {
      path: "/*",
      headers: {
        "Content-Security-Policy": csp(hashes),
        "Strict-Transport-Security": "max-age=31536000",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy":
          "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
        "Cross-Origin-Opener-Policy": "same-origin",
        ...globalAgentHeaders,
      },
    },
    {
      path: "/_next/static/*",
      headers: { "Cache-Control": CACHE.immutable },
    },
    {
      path: "/media/*",
      headers: { "Cache-Control": CACHE.media },
    },
    {
      path: "/icon.svg",
      headers: { "Cache-Control": CACHE.icons },
    },
    {
      path: "/og.png",
      headers: { "Cache-Control": CACHE.icons },
    },
    ...pathAgentRules,
    {
      path: "/webmcp.json",
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    },
    {
      path: `https://${STAGING}/*`,
      headers: { "X-Robots-Tag": "noindex" },
    },
  ];

  const text = formatHeaderRules(rules);
  for (const [index, line] of text.split("\n").entries()) {
    if (line.length > MAX_HEADER_LINE_LENGTH) {
      throw new Error(
        `_headers line ${index + 1} is ${line.length} chars, exceeding Cloudflare Wrangler's ${MAX_HEADER_LINE_LENGTH}-char limit`,
      );
    }
  }
  return text;
}

async function htmlFiles(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".html"))
    .map((e) => join(e.parentPath, e.name));
}

/** Coalesces streamed Next.js flight `<script>` tags across all exported HTML files under `outDir`. */
export async function coalesceHtmlFiles(outDir) {
  let updated = 0;
  for (const file of await htmlFiles(outDir)) {
    const before = await readFile(file, "utf8");
    const after = coalesceNextFlightScripts(before);
    if (after !== before) {
      await writeFile(file, after);
      updated += 1;
    }
  }
  return updated;
}

/** Scans out/*.html, computes inline script hashes and writes out/_headers. */
export async function writeHeaders(outDir) {
  const scripts = new Set();
  for (const file of await htmlFiles(outDir)) {
    const html = await readFile(file, "utf8");
    for (const body of inlineScripts(html)) scripts.add(cspHash(body));
  }
  const hashes = { scripts: [...scripts].sort() };
  const text = headersFile(hashes);
  await writeFile(join(outDir, "_headers"), text);
  const maxLineLength = Math.max(...text.split("\n").map((l) => l.length));
  return { ...hashes, maxLineLength };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? "out";
  await coalesceHtmlFiles(outDir);
  const { scripts, maxLineLength } = await writeHeaders(outDir);
  console.log(
    `${outDir}/_headers: ${scripts.length} script hash(es), longest line ${maxLineLength} chars`,
  );
}
