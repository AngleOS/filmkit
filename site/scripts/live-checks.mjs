// Live checks run after `wrangler deploy` in site.yml: first against filmkit-staging.anglehq.net (gating production),
// then against filmkit.anglehq.net. Also provides `--account-id` so wrangler can deploy with a zone-scoped API token
// without calling /memberships, and `--clear-legacy-cname <hostname> <target>` to remove the legacy GitHub Pages CNAME
// before attaching the Workers Custom Domain (Cloudflare error 100117; idempotent no-op once gone). Tries up to
// LIVE_CHECK_TRIES times (default 18), LIVE_CHECK_DELAY_MS ms apart (default 10000), while a newly attached Worker
// custom domain or cert propagates, and counts the deploy as live only after LIVE_CHECK_STABLE passes in a row
// (default 3): during a rollout one fetch can reach an edge with the new build while the next still gets the old
// build's CSP over the new HTML, which blocks the page's hashed inline scripts (filmkit#247).
//   node scripts/live-checks.mjs [out] [https://filmkit.anglehq.net]
//   CLOUDFLARE_API_TOKEN=... node scripts/live-checks.mjs --account-id
//   CLOUDFLARE_API_TOKEN=... node scripts/live-checks.mjs --clear-legacy-cname filmkit.anglehq.net angleos.github.io
import { promises as dns, lookup as systemLookup } from "node:dns";
import { readdir, readFile } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { validateJsonLd } from "@angleos/seo";
import { cspHash, inlineScripts } from "./headers.mjs";
import { applyHeaderRules, DEFAULT_CACHE_CONTROL, parseHeaders } from "./serve.mjs";

export const ZONE = "anglehq.net";
const CF_API = "https://api.cloudflare.com/client/v4";

export const AGENT_FILES = {
  "/llms.txt": "text/plain",
  "/llms-full.txt": "text/plain",
  "/.well-known/ard.json": "application/json",
  "/webmcp.json": "application/json",
};

/** The crawl files the build writes from src/lib/seo.ts; AngleOS/seo's IndexNow step reads the sitemap too. */
export const CRAWL_FILES = {
  "/sitemap.xml": "application/xml",
  "/robots.txt": "text/plain",
};

/**
 * What Google can't use in `html`'s JSON-LD, by validateJsonLd()'s errors: one line per problem, none when it's sound.
 * A page without JSON-LD is a problem too, since the home page's carries the site name Google shows.
 */
export function jsonLdProblems(html) {
  const blocks = [
    ...html.matchAll(
      /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ].map((m) => m[1]);
  if (blocks.length === 0) return ["has no JSON-LD"];
  return blocks.flatMap((text, i) => {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      return [`JSON-LD block ${i + 1} isn't JSON: ${error.message}`];
    }
    return validateJsonLd(data).errors.map((e) => `JSON-LD ${e.path} ${e.message}`);
  });
}

/**
 * The IndexNow key files in `outDir`'s root: `<key>.txt` holding exactly its own name. IndexNow fetches one to prove
 * we control the host before it takes a URL list from the deploy's AngleOS/seo step (filmkit#263).
 */
export async function indexNowKeyFiles(outDir) {
  const keys = [];
  for (const name of await readdir(outDir)) {
    const key = name.match(/^([A-Za-z0-9-]{8,128})\.txt$/)?.[1];
    if (key && (await readFile(join(outDir, name), "utf8")) === key) keys.push(`/${name}`);
  }
  return keys;
}

const BROWSER = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

const DEFAULT_PORT = { "http:": "80", "https:": "443" };

async function cloudflareApi(token, path, { method = "GET", fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${CF_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  }
  return json.result;
}

const normalizeDnsName = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\.$/, "")
    .toLowerCase();

/** Looks up the Cloudflare account ID for `zoneName` using a zone-scoped API token. */
export async function lookupAccountId(token, zoneName = ZONE, fetchImpl = fetch) {
  const zones = await cloudflareApi(token, `/zones?name=${encodeURIComponent(zoneName)}`, {
    fetchImpl,
  });
  const id = zones?.[0]?.account?.id;
  if (!id) throw new Error(`zone ${zoneName} not found (does the token cover it?)`);
  return id;
}

/**
 * Deletes any externally managed CNAME record for `hostname` pointing to `target` in Cloudflare DNS so `wrangler deploy`
 * can attach a Workers Custom Domain (Cloudflare rejects custom domains over existing CNAMEs with code 100117).
 * Idempotent no-op once gone; leaves all other record types and targets untouched.
 */
export async function clearLegacyCname(
  token,
  { hostname, target, zoneName = ZONE, fetchImpl = fetch },
) {
  const wantHost = normalizeDnsName(hostname);
  const wantTarget = normalizeDnsName(target);
  if (!wantHost || !wantTarget) {
    throw new Error("clearLegacyCname requires both hostname and target");
  }
  const zones = await cloudflareApi(token, `/zones?name=${encodeURIComponent(zoneName)}`, {
    fetchImpl,
  });
  const zoneId = zones?.[0]?.id;
  if (!zoneId) throw new Error(`zone ${zoneName} not found (does the token cover it?)`);

  const records = await cloudflareApi(
    token,
    `/zones/${encodeURIComponent(zoneId)}/dns_records?name=${encodeURIComponent(wantHost)}&per_page=100`,
    { fetchImpl },
  );
  const legacy = (records ?? []).filter(
    (r) =>
      r.type === "CNAME" &&
      normalizeDnsName(r.name) === wantHost &&
      normalizeDnsName(r.content) === wantTarget,
  );
  const deleted = [];
  for (const record of legacy) {
    await cloudflareApi(
      token,
      `/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(record.id)}`,
      { method: "DELETE", fetchImpl },
    );
    deleted.push({ id: record.id, name: record.name, content: record.content });
  }
  return deleted;
}

async function authoritative(hostname, zone, servers) {
  const resolver = new dns.Resolver({ timeout: 5_000, tries: 2 });
  resolver.setServers(await servers(zone));
  const [v4, v6] = await Promise.all([
    resolver.resolve4(hostname).catch(() => []),
    resolver.resolve6(hostname).catch(() => []),
  ]);
  return [
    ...v4.map((address) => ({ address, family: 4 })),
    ...v6.map((address) => ({ address, family: 6 })),
  ];
}

/** Resolves an IPv4 address for `hostname` directly on `zone`'s authoritative nameservers, or null if not in `zone`. */
export async function resolveAuthoritativeIp(hostname, { zone = ZONE, nameservers } = {}) {
  if (hostname !== zone && !hostname.endsWith(`.${zone}`)) return null;
  const servers = async (z) =>
    nameservers?.[z] ??
    (await Promise.all((await dns.resolveNs(z)).map((ns) => dns.resolve4(ns)))).flat();
  const found = await authoritative(hostname, zone, servers);
  return found.find((a) => a.family === 4)?.address ?? null;
}

/**
 * GET-only fetch that resolves `anglehq.net` hostnames directly on the zone's authoritative nameservers so a freshly
 * provisioned Worker custom domain isn't hidden behind a caching resolver's negative TTL.
 */
export function publicFetch({ nameservers } = {}) {
  const zones = nameservers ? Object.keys(nameservers) : [ZONE];
  const servers = async (zone) =>
    nameservers?.[zone] ??
    (await Promise.all((await dns.resolveNs(zone)).map((ns) => dns.resolve4(ns)))).flat();
  const lookup = (hostname, options, callback) => {
    const zone = zones.find((z) => hostname === z || hostname.endsWith(`.${z}`));
    if (!zone) return systemLookup(hostname, options, callback);
    authoritative(hostname, zone, servers).then((found) => {
      const addresses = found.filter((a) => !options.family || a.family === options.family);
      if (addresses.length === 0) {
        return callback(
          Object.assign(new Error(`${hostname} has no address on ${zone}'s nameservers`), {
            code: "ENOTFOUND",
          }),
        );
      }
      if (options.all) callback(null, addresses);
      else callback(null, addresses[0].address, addresses[0].family);
    }, callback);
  };
  return (url, { headers = {} } = {}) =>
    new Promise((resolve, reject) => {
      const { protocol } = new URL(url);
      const req = (protocol === "https:" ? https : http).get(
        url,
        { headers: { Accept: "*/*", ...headers }, lookup, agent: false, timeout: 15_000 },
        (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("error", reject);
          res.on("end", () => {
            const responseHeaders = new Headers();
            for (let i = 0; i < res.rawHeaders.length; i += 2) {
              responseHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
            }
            const body = Buffer.concat(chunks);
            resolve(
              new Response(body.length ? body : null, {
                status: res.statusCode,
                headers: responseHeaders,
              }),
            );
          });
        },
      );
      req.on("timeout", () =>
        req.destroy(Object.assign(new Error(`${url} timed out`), { code: "ETIMEDOUT" })),
      );
      req.on("error", reject);
    });
}

/** Whether a CSP source list permits loading `url` on `page`. */
export function allows(sources, url, page) {
  const target = new URL(url, page);
  const self = new URL(page);
  const { protocol, hostname, pathname } = target;
  const port = target.port || DEFAULT_PORT[protocol];
  const schemeOk = (want) => protocol === want || (want === "http:" && protocol === "https:");
  return sources.some((source) => {
    if (source === "'self'") return target.origin === self.origin;
    if (source === "*") return /^(https?|ftp):$/.test(protocol);
    if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) return schemeOk(source.toLowerCase());
    const m = source.match(
      /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d+|\*))?(\/[^?#]*)?$/i,
    );
    if (!m) return false;
    const [, scheme, wildcard, host, sourcePort, path] = m;
    const want = scheme ? `${scheme.toLowerCase()}:` : self.protocol;
    if (!schemeOk(want)) return false;
    if (wildcard ? !hostname.endsWith(`.${host.toLowerCase()}`) : hostname !== host.toLowerCase()) {
      return false;
    }
    if (sourcePort !== "*" && (sourcePort ?? DEFAULT_PORT[protocol]) !== port) return false;
    return !path || (path.endsWith("/") ? pathname.startsWith(path) : pathname === path);
  });
}

/** Returns descriptions of any `<script>` in `html` that `policy` would block. */
export function blockedScripts(html, policy, page) {
  if (!policy) return [];
  const directives = new Map(
    policy
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...v]) => [name.toLowerCase(), v]),
  );
  const sources = directives.get("script-src") ?? directives.get("default-src");
  if (!sources) return [];
  const blocked = [];
  for (const [, src] of html.matchAll(/<script\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)[^>]*>/gi)) {
    if (!allows(sources, src, page)) {
      blocked.push(`loads <script src="${src}">, which the CSP's script-src doesn't allow`);
    }
  }
  const unsafeInline =
    sources.includes("'unsafe-inline'") && !sources.some((s) => /^'(sha\d+|nonce)-/.test(s));
  for (const body of inlineScripts(html)) {
    const hash = cspHash(body);
    if (!unsafeInline && !sources.includes(hash)) {
      blocked.push(
        `runs an inline script (${hash}) the CSP's script-src doesn't allow: ${body.trim().slice(0, 60)}`,
      );
    }
  }
  return blocked;
}

/** Runs every live check once against `origin`, comparing against built `outDir`. */
export async function check({ outDir, origin, fetchImpl = publicFetch() }) {
  const failures = [];
  const base = origin.replace(/\/$/, "");
  const hostname = new URL(base).hostname;
  const get = (path, extra = {}) =>
    fetchImpl(`${base}${path}`, {
      redirect: "manual",
      headers: { "Cache-Control": "no-cache", ...extra },
    });

  const rules = parseHeaders(await readFile(join(outDir, "_headers"), "utf8"));
  const headersFor = (path) =>
    applyHeaderRules(rules, path, hostname, { "Cache-Control": DEFAULT_CACHE_CONTROL });
  const assertHeaders = (path, response) => {
    for (const [name, value] of Object.entries(headersFor(path))) {
      const got = response.headers.get(name);
      if (got !== value) {
        failures.push(`${path} ${name}: ${got === null ? "missing" : `"${got}"`}, want "${value}"`);
      }
    }
  };

  const builtHtml = await readFile(join(outDir, "index.html"), "utf8");
  const home = await get("/");
  if (home.status !== 200) failures.push(`/ answered ${home.status}, not 200`);
  const homeHtml = await home.text();
  for (const problem of jsonLdProblems(homeHtml)) failures.push(`/ ${problem}`);
  if (homeHtml !== builtHtml) {
    failures.push(
      "/ differs from the built index.html: something rewrites the page on the way out",
    );
  }
  assertHeaders("/", home);
  const wantHome = headersFor("/");
  if (!wantHome["X-Robots-Tag"] && home.headers.get("x-robots-tag")) {
    failures.push(`/ sent unexpected X-Robots-Tag: ${home.headers.get("x-robots-tag")}`);
  }

  const browser = await get("/", BROWSER);
  const policy = browser.headers.get("content-security-policy");
  for (const problem of blockedScripts(await browser.text(), policy, `${base}/`)) {
    failures.push(`/ as a browser gets it ${problem}`);
  }

  const staticAsset = builtHtml.match(/(?:href|src)=["'](\/_next\/static\/[^"'\s<>)]+)["']/)?.[1];
  if (!staticAsset) {
    failures.push("could not find a /_next/static/* asset in index.html");
  } else {
    const assetRes = await get(staticAsset);
    if (assetRes.status !== 200)
      failures.push(`${staticAsset} answered ${assetRes.status}, not 200`);
    assertHeaders(staticAsset, assetRes);
  }

  const files = {
    ...AGENT_FILES,
    ...CRAWL_FILES,
    ...Object.fromEntries((await indexNowKeyFiles(outDir)).map((path) => [path, "text/plain"])),
  };
  for (const [path, type] of Object.entries(files)) {
    const expected = await readFile(join(outDir, path.slice(1)), "utf8");
    const res = await get(path);
    if (res.status !== 200) failures.push(`${path} answered ${res.status}, not 200`);
    if ((await res.text()) !== expected) failures.push(`${path} differs from the built file`);
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.toLowerCase().startsWith(type)) {
      failures.push(`${path} Content-Type: "${ct}", want "${type}..."`);
    }
    assertHeaders(path, res);
  }

  const missing = await get("/does-not-exist-check");
  if (missing.status !== 404)
    failures.push(`/does-not-exist-check answered ${missing.status}, not 404`);
  const built404 = await readFile(join(outDir, "404.html"), "utf8");
  if ((await missing.text()) !== built404) {
    failures.push("/does-not-exist-check did not return the built 404.html");
  }

  return failures;
}

/**
 * Runs `checkOnce` up to `tries` times, `delayMs` apart, and resolves true once it has passed `stable` times in a row.
 * Any failure resets the count.
 */
export async function waitUntilLive({
  label,
  checkOnce,
  tries,
  stable,
  delayMs,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = console.log,
}) {
  if (!(Number.isInteger(stable) && stable >= 1 && Number.isInteger(tries) && tries >= stable)) {
    throw new Error(
      `${label}: need whole numbers 1 <= LIVE_CHECK_STABLE (${stable}) <= LIVE_CHECK_TRIES (${tries})`,
    );
  }
  let streak = 0;
  for (let attempt = 1; attempt <= tries; attempt++) {
    let failures;
    try {
      failures = await checkOnce();
    } catch (error) {
      failures = [error instanceof Error ? error.message : String(error)];
    }
    if (failures.length === 0) {
      streak += 1;
      log(`${label}: ok (attempt ${attempt}/${tries}, ${streak}/${stable} in a row)`);
      if (streak >= stable) return true;
    } else {
      streak = 0;
      log(`${label} attempt ${attempt}/${tries} failed:`);
      for (const f of failures) log(`  - ${f}`);
    }
    if (attempt < tries) await sleep(delayMs);
  }
  return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--account-id")) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!token) {
      console.error("CLOUDFLARE_API_TOKEN is not set");
      process.exit(1);
    }
    console.log(await lookupAccountId(token));
    process.exit(0);
  }

  const clearIdx = process.argv.indexOf("--clear-legacy-cname");
  if (clearIdx !== -1) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!token) {
      console.error("CLOUDFLARE_API_TOKEN is not set");
      process.exit(1);
    }
    const hostname = process.argv[clearIdx + 1];
    const target = process.argv[clearIdx + 2];
    if (!hostname || !target) {
      console.error("usage: live-checks.mjs --clear-legacy-cname <hostname> <target>");
      process.exit(1);
    }
    const deleted = await clearLegacyCname(token, { hostname, target });
    if (deleted.length === 0) {
      console.log(`ok: no legacy CNAME ${hostname} -> ${target}`);
    } else {
      for (const record of deleted) {
        console.log(`deleted legacy CNAME ${record.name} -> ${record.content} (${record.id})`);
      }
    }
    process.exit(0);
  }

  const outDir = process.argv[2] ?? "out";
  const origin = process.argv[3] ?? "https://filmkit.anglehq.net";
  const live = await waitUntilLive({
    label: `live-checks(${origin})`,
    checkOnce: () => check({ outDir, origin }),
    tries: Number(process.env.LIVE_CHECK_TRIES ?? 18),
    stable: Number(process.env.LIVE_CHECK_STABLE ?? 3),
    delayMs: Number(process.env.LIVE_CHECK_DELAY_MS ?? 10_000),
  });
  process.exit(live ? 0 : 1);
}
