// Serves out/ the way Cloudflare Workers static assets will: /x finds x, x.html or x/index.html, unknown paths get
// 404.html with a 404, responses default to `Cache-Control: public, max-age=0, must-revalidate`, `_headers` rules
// mirror Cloudflare's `attachCustomHeaders` semantics (first matching rule replaces the default; subsequent matching
// rules for the same header name comma-append; `! Header` unsets), and compressible text assets go out gzipped.
//   node scripts/serve.mjs [out] [port]
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const DEFAULT_CACHE_CONTROL = "public, max-age=0, must-revalidate";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

/**
 * Parses _headers into [{ pattern, entries, headers }] in file order (supports `*` wildcards and `! Header` unsets).
 * @param {string} text
 * @returns {Array<{ pattern: string, entries: Array<{ unset: boolean, name: string, value?: string }>, headers: Record<string, string> }>}
 */
export function parseHeaders(text) {
  /** @type {Array<{ pattern: string, entries: Array<{ unset: boolean, name: string, value?: string }>, headers: Record<string, string> }>} */
  const rules = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: trimmed, entries: [], headers: {} });
    } else if (rules.length) {
      const rule = rules.at(-1);
      if (trimmed.startsWith("!")) {
        rule.entries.push({ unset: true, name: trimmed.slice(1).trim() });
      } else {
        const i = line.indexOf(":");
        if (i > 0) {
          const name = line.slice(0, i).trim();
          const value = line.slice(i + 1).trim();
          rule.entries.push({ unset: false, name, value });
          rule.headers[name] = value;
        }
      }
    }
  }
  return rules;
}

/** Whether a _headers pattern matches `path` on `hostname`. */
export const matches = (pattern, path, hostname = "localhost") =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(
    pattern.startsWith("https://") ? `https://${hostname}${path}` : path,
  );

/**
 * Applies parsed `_headers` rules to `defaults` with Cloudflare Workers static assets' `attachCustomHeaders`
 * semantics: the first rule setting a header replaces any default, any subsequent matching rule setting the same
 * header comma-appends its value, and `! Header` detaches it.
 * @param {Array<{ pattern: string, entries?: Array<{ unset: boolean, name: string, value?: string }>, headers?: Record<string, string> }>} rules
 * @param {string} path
 * @param {string} [hostname]
 * @param {Record<string, string>} [defaults]
 * @returns {Record<string, string>}
 */
export function applyHeaderRules(rules, path, hostname = "localhost", defaults = {}) {
  const out = new Map();
  const names = new Map();
  for (const [name, value] of Object.entries(defaults)) {
    const lower = name.toLowerCase();
    out.set(lower, value);
    names.set(lower, name);
  }
  const setByRule = new Set();

  for (const rule of rules) {
    if (!matches(rule.pattern, path, hostname)) continue;
    const entries =
      rule.entries ??
      Object.entries(rule.headers ?? {}).map(([name, value]) => ({ unset: false, name, value }));
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      if (entry.unset) {
        out.delete(lower);
        names.delete(lower);
        setByRule.delete(lower);
      } else if (setByRule.has(lower)) {
        out.set(lower, `${out.get(lower)}, ${entry.value}`);
      } else {
        out.set(lower, entry.value);
        names.set(lower, entry.name);
        setByRule.add(lower);
      }
    }
  }

  /** @type {Record<string, string>} */
  const result = {};
  for (const [lower, value] of out) result[names.get(lower)] = value;
  return result;
}

async function existingFile(path) {
  return (await stat(path).catch(() => null))?.isFile() ? path : null;
}

export async function serve(outDir = "out", port = 3000) {
  const rules = parseHeaders(await readFile(join(outDir, "_headers"), "utf8").catch(() => ""));
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);
    const safePath = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
    const base = join(outDir, safePath);
    const found =
      (await existingFile(base)) ??
      (await existingFile(`${base}.html`)) ??
      (await existingFile(join(base, "index.html")));
    const target = found ?? (await existingFile(join(outDir, "404.html")));
    if (!target) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const headers = applyHeaderRules(rules, pathname, url.hostname, {
      "Content-Type": TYPES[extname(target)] ?? "application/octet-stream",
      "Cache-Control": DEFAULT_CACHE_CONTROL,
    });
    let body = await readFile(target);
    if (
      /^(text\/|image\/svg|application\/(xml|manifest|json))/.test(headers["Content-Type"]) &&
      /\bgzip\b/.test(req.headers["accept-encoding"] ?? "")
    ) {
      body = gzipSync(body);
      headers["Content-Encoding"] = "gzip";
    }
    res.writeHead(found ? 200 : 404, headers);
    res.end(req.method === "HEAD" ? undefined : body);
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  return { server, url: `http://127.0.0.1:${actualPort}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? "out";
  const port = Number(process.argv[3] ?? process.env.PORT ?? 3000);
  const { url } = await serve(outDir, port);
  console.log(`serving ${outDir} at ${url}`);
}
