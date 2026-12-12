// Writes out/_headers for static hosts (Cloudflare Workers static assets, Netlify, and scripts/serve.mjs).
// - Content-hashed /_next/static/* chunks, fonts and media get a 1-year immutable lifetime.
// - Stable-name /media/* posters/loops get 30 days (no immutable); /icon.svg and /og.png get 1 day.
// - HTML and other paths default to public, max-age=0, must-revalidate so deploys take effect immediately.
// - Agent files (/llms.txt, /llms-full.txt, /.well-known/ard.json) and the global Link: rel="ard" header come from
//   @angleos/ui/agent's agentHeaderRules().
// - CSP hashes every executable inline <script> in the built HTML (Next's RSC flight payloads); style-src allows
//   'unsafe-inline' because React sets inline aspect-ratio and format-switcher CSS custom properties at runtime.
// - Staging host (filmkit-staging.anglehq.net) gets X-Robots-Tag: noindex.
//   node scripts/headers.mjs [out]
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { agentHeaderRules, headersFile as formatHeaderRules } from "@angleos/ui/agent";

export const STAGING = "filmkit-staging.anglehq.net";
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

/** Builds the _headers text from the collected inline script hashes. */
export function headersFile(hashes = {}) {
  const agentRules = agentHeaderRules({ linkHeader: true });
  const globalAgentHeaders = {};
  const pathAgentRules = [];
  for (const rule of agentRules) {
    if (rule.path === "/*") Object.assign(globalAgentHeaders, rule.headers);
    else pathAgentRules.push(rule);
  }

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
        "Cache-Control": CACHE.html,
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

  return formatHeaderRules(rules);
}

async function htmlFiles(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".html"))
    .map((e) => join(e.parentPath, e.name));
}

/** Scans out/*.html, computes inline script hashes and writes out/_headers. */
export async function writeHeaders(outDir) {
  const scripts = new Set();
  for (const file of await htmlFiles(outDir)) {
    const html = await readFile(file, "utf8");
    for (const body of inlineScripts(html)) scripts.add(cspHash(body));
  }
  const hashes = { scripts: [...scripts].sort() };
  await writeFile(join(outDir, "_headers"), headersFile(hashes));
  return hashes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? "out";
  const { scripts } = await writeHeaders(outDir);
  console.log(`${outDir}/_headers: ${scripts.length} script hash(es)`);
}
