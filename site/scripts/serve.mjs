// Serves out/ the way Cloudflare Workers static assets will: /x finds x, x.html or x/index.html, unknown paths get
// 404.html with a 404, every response carries the headers out/_headers gives its host and path, and compressible text
// assets go out gzipped so Lighthouse measures real transfer sizes and cache lifetimes.
//   node scripts/serve.mjs [out] [port]
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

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

/** Parses _headers into [{ pattern, headers }] in file order (supports `*` wildcards). */
export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: {} });
    else if (rules.length) {
      const i = line.indexOf(":");
      if (i > 0) rules.at(-1).headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}

/** Whether a _headers pattern matches `path` on `hostname`. */
export const matches = (pattern, path, hostname = "localhost") =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(
    pattern.startsWith("https://") ? `https://${hostname}${path}` : path,
  );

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
    const headers = { "Content-Type": TYPES[extname(target)] ?? "application/octet-stream" };
    for (const rule of rules) {
      if (matches(rule.pattern, pathname, url.hostname)) Object.assign(headers, rule.headers);
    }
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
