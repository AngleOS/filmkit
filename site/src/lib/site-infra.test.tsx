import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CACHE,
  coalesceNextFlightScripts,
  cspHash,
  headersFile,
  inlineScripts,
  MAX_HEADER_LINE_LENGTH,
  STAGING,
} from "../../scripts/headers.mjs";
import {
  EXPECTED_WEBMCP_TOOLS,
  evaluateReport,
  isTransientLighthouseError,
  REQUIRED_AGENTIC_AUDITS,
  REQUIRED_INSIGHTS,
} from "../../scripts/lighthouse.mjs";
import {
  blockedScripts,
  check,
  clearLegacyCname,
  LEGACY_PAGES_TARGET,
  lookupAccountId,
  PROD_HOST,
} from "../../scripts/live-checks.mjs";
import {
  applyHeaderRules,
  DEFAULT_CACHE_CONTROL,
  parseHeaders,
  serve,
} from "../../scripts/serve.mjs";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("_headers, flight coalescing and serve.mjs", () => {
  it("coalesces many streamed Next.js flight scripts into one script while preserving non-flight scripts", () => {
    const chunks = [
      "<script>(self.__next_f=self.__next_f||[]).push([0])</script>",
      ...Array.from(
        { length: 40 },
        (_, i) => `<script>self.__next_f.push([1,"chunk-${i}"])</script>`,
      ),
    ];
    const html = `<!doctype html><html><head><script type="application/ld+json">{"@type":"SoftwareApplication"}</script></head><body><script id="_R_">(globalThis["TURBOPACK"]=[]).push({})</script>${chunks.join("")}</body></html>`;

    const coalesced = coalesceNextFlightScripts(html);
    const scripts = inlineScripts(coalesced);
    // Only _R_ and the single coalesced __next_f script remain; JSON-LD is skipped.
    expect(scripts).toHaveLength(2);
    expect(scripts[0]).toContain('globalThis["TURBOPACK"]');
    expect(scripts[1]).toContain("(self.__next_f=self.__next_f||[]).push([0])");
    expect(scripts[1]).toContain('self.__next_f.push([1,"chunk-0"])');
    expect(scripts[1]).toContain('self.__next_f.push([1,"chunk-39"])');

    const text = headersFile({ scripts: scripts.map(cspHash) });
    for (const line of text.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(MAX_HEADER_LINE_LENGTH);
    }
  });

  it("rejects _headers output with any line longer than Wrangler's 2,000-char limit", () => {
    const tooManyHashes = Array.from({ length: 40 }, (_, i) => cspHash(`script-${i}`));
    expect(() => headersFile({ scripts: tooManyHashes })).toThrow(/2000-char limit/);
  });

  it("emits immutable cache for /_next/static/* without duplicate Cache-Control on /*, ARD headers and staging noindex", () => {
    const hash = cspHash("self.__next_f.push([1])");
    const text = headersFile({ scripts: [hash] });
    const rules = parseHeaders(text);

    // `/*` must not set Cache-Control, otherwise Cloudflare Workers comma-appends it onto narrower rules.
    const rootRule = rules.find((r) => r.pattern === "/*");
    expect(rootRule?.headers["Cache-Control"]).toBeUndefined();

    const headersFor = (path: string, host = "filmkit.anglehq.net") =>
      applyHeaderRules(rules, path, host, { "Cache-Control": DEFAULT_CACHE_CONTROL });

    const home = headersFor("/");
    expect(home["Cache-Control"]).toBe(CACHE.html);
    expect(home.Link).toBe('</.well-known/ard.json>; rel="ard"');
    expect(home["Content-Security-Policy"]).toContain(hash);
    expect(home["Content-Security-Policy"]).toContain("https://static.cloudflareinsights.com");
    expect(home["X-Robots-Tag"]).toBeUndefined();

    expect(headersFor("/_next/static/chunks/app.js")["Cache-Control"]).toBe(CACHE.immutable);
    expect(headersFor("/media/teaser.webp")["Cache-Control"]).toBe(CACHE.media);
    expect(headersFor("/icon.svg")["Cache-Control"]).toBe(CACHE.icons);
    expect(headersFor("/og.png")["Cache-Control"]).toBe(CACHE.icons);
    expect(headersFor("/.well-known/ard.json")["Access-Control-Allow-Origin"]).toBe("*");
    expect(headersFor("/llms.txt")["Content-Type"]).toBe("text/plain; charset=utf-8");
    expect(headersFor("/", STAGING)["X-Robots-Tag"]).toBe("noindex");
  });

  it("mirrors Cloudflare Workers append-on-duplicate semantics when two _headers rules set the same header", () => {
    const duplicateRules = parseHeaders(`/*
  Cache-Control: public, max-age=0, must-revalidate

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
`);
    const merged = applyHeaderRules(duplicateRules, "/_next/static/chunks/a.js", "localhost", {
      "Cache-Control": DEFAULT_CACHE_CONTROL,
    });
    expect(merged["Cache-Control"]).toBe(
      "public, max-age=0, must-revalidate, public, max-age=31536000, immutable",
    );
  });

  it("serves static files with _headers rules, gzip and 404 page, and passes live-checks even with CSS url()", async () => {
    const dir = await mkdtemp(join(tmpdir(), "filmkit-site-"));
    tempDirs.push(dir);
    await mkdir(join(dir, "_next/static/chunks"), { recursive: true });
    await mkdir(join(dir, ".well-known"), { recursive: true });

    const scriptBody = "self.__next_f.push([1])";
    // Include an unquoted CSS url(/_next/static/...) before <script src=...> so live-checks proves it reads href/src.
    const html = `<!doctype html><html><head><style>@font-face{src:url(/_next/static/media/fake.woff2)}</style><script src="/_next/static/chunks/a.js"></script><script>${scriptBody}</script></head><body>ok</body></html>`;
    await writeFile(join(dir, "index.html"), html);
    await writeFile(join(dir, "404.html"), "<!doctype html><html><body>404</body></html>");
    await writeFile(join(dir, "_next/static/chunks/a.js"), "console.log(1);");
    await writeFile(join(dir, "llms.txt"), "# Angle Filmkit\n");
    await writeFile(join(dir, "llms-full.txt"), "# Angle Filmkit full\n");
    await writeFile(join(dir, ".well-known/ard.json"), '{"entries":[]}\n');
    await writeFile(join(dir, "webmcp.json"), "{}\n");
    await writeFile(join(dir, "_headers"), headersFile({ scripts: [cspHash(scriptBody)] }));

    const { server, url } = await serve(dir, 0);
    try {
      const failures = await check({ outDir: dir, origin: url, fetchImpl: fetch });
      expect(failures).toEqual([]);

      // A response that differs from the built index.html (e.g. edge HTML rewriting) must fail live-checks.
      const tamperedFetch: typeof fetch = async (input, init) => {
        const res = await fetch(input, init);
        if (String(input) === `${url}/`) {
          return new Response(`${await res.text()}<!-- tampered -->`, {
            status: res.status,
            headers: res.headers,
          });
        }
        return res;
      };
      const afterTamper = await check({ outDir: dir, origin: url, fetchImpl: tamperedFetch });
      expect(afterTamper.some((f) => f.includes("differs from the built index.html"))).toBe(true);
    } finally {
      server.close();
    }
  });

  it("detects unhashed inline scripts and disallowed external scripts under CSP", () => {
    const policy =
      "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com 'sha256-abc'";
    const clean =
      '<script src="/_next/static/a.js"></script><script src="https://static.cloudflareinsights.com/beacon.min.js"></script>';
    expect(blockedScripts(clean, policy, "https://filmkit.anglehq.net/")).toEqual([]);

    const dirty = '<script src="https://evil.example/x.js"></script><script>alert(1)</script>';
    const blocked = blockedScripts(dirty, policy, "https://filmkit.anglehq.net/");
    expect(blocked).toHaveLength(2);
  });
});

describe("lighthouse gate evaluation", () => {
  function passingReport() {
    const audits: Record<string, unknown> = {};
    for (const id of REQUIRED_INSIGHTS)
      audits[id] = { score: 1, scoreDisplayMode: "metricSavings" };
    for (const id of REQUIRED_AGENTIC_AUDITS) audits[id] = { score: 1, scoreDisplayMode: "binary" };
    audits["webmcp-registered-tools"] = {
      score: 1,
      scoreDisplayMode: "informative",
      details: {
        items: [{ value: { items: EXPECTED_WEBMCP_TOOLS.map((tool) => ({ tool })) } }],
      },
    };
    return {
      categories: {
        performance: { score: 1 },
        accessibility: { score: 1 },
        "best-practices": { score: 1 },
        seo: { score: 1 },
        "agentic-browsing": { score: 1 },
      },
      audits,
    };
  }

  it("passes when categories, insights and all agentic audits pass", () => {
    expect(evaluateReport(passingReport(), "mobile")).toEqual({ errors: [], warnings: [] });
    expect(evaluateReport(passingReport(), "desktop")).toEqual({ errors: [], warnings: [] });
  });

  it("fails on failing insights, notApplicable agentic audits or missing WebMCP tools", () => {
    const report = passingReport();
    report.audits["cache-insight"] = { score: 0.5, displayValue: "Est savings of 324 KiB" };
    report.audits["llms-txt"] = { score: null, scoreDisplayMode: "notApplicable" };
    report.audits["webmcp-registered-tools"] = { score: 1, details: { items: [] } };

    const { errors } = evaluateReport(report, "mobile");
    expect(errors.some((e) => e.includes("cache-insight"))).toBe(true);
    expect(errors.some((e) => e.includes('llms-txt" did not apply'))).toBe(true);
    expect(errors.some((e) => e.includes("missing WebMCP tool"))).toBe(true);
  });

  it("treats perfWarnOnly as warning for performance only, never for insights or a11y", () => {
    const report = passingReport();
    report.categories.performance.score = 0.94;
    report.audits["render-blocking-insight"] = { score: 0 };

    const { errors, warnings } = evaluateReport(report, "mobile", { perfWarnOnly: true });
    expect(warnings).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("render-blocking-insight");
  });

  it("identifies transient Chrome trace flakes (NO_NAVSTART/NO_FCP/PROTOCOL_TIMEOUT) for retry", () => {
    expect(
      isTransientLighthouseError({
        stderr: "Runtime error encountered: Something went wrong (NO_NAVSTART)",
      }),
    ).toBe(true);
    expect(isTransientLighthouseError(new Error("PROTOCOL_TIMEOUT waiting for page"))).toBe(true);
    expect(isTransientLighthouseError(new Error("ECONNREFUSED 127.0.0.1:3000"))).toBe(false);
  });
});

describe("wrangler.jsonc", () => {
  it("configures filmkit-site and filmkit-site-staging static assets cleanly", async () => {
    const raw = await readFile(join(process.cwd(), "wrangler.jsonc"), "utf8");
    const stripped = raw.replace(/^\s*\/\/.*$/gm, "");
    const cfg = JSON.parse(stripped);
    expect(cfg.name).toBe("filmkit-site");
    expect(cfg.workers_dev).toBe(false);
    expect(cfg.preview_urls).toBe(false);
    expect(cfg.routes).toEqual([{ pattern: "filmkit.anglehq.net", custom_domain: true }]);
    expect(cfg.env.staging.name).toBe("filmkit-site-staging");
    expect(cfg.env.staging.routes).toEqual([
      { pattern: "filmkit-staging.anglehq.net", custom_domain: true },
    ]);
    expect(cfg.assets.directory).toBe("./out");
    expect(cfg.assets.not_found_handling).toBe("404-page");
  });

  it("clears only the legacy GitHub Pages CNAME in site.yml after staging passes and before production deploy", async () => {
    const workflow = await readFile(
      join(process.cwd(), "..", ".github/workflows/site.yml"),
      "utf8",
    );
    const checkStagingIdx = workflow.indexOf("Check staging");
    const clearCnameIdx = workflow.indexOf("node scripts/live-checks.mjs --clear-legacy-cname");
    const deployProdIdx = workflow.indexOf('pnpm exec wrangler deploy --env ""');

    expect(checkStagingIdx).toBeGreaterThan(-1);
    expect(clearCnameIdx).toBeGreaterThan(checkStagingIdx);
    expect(deployProdIdx).toBeGreaterThan(clearCnameIdx);

    const clearStep = workflow.slice(checkStagingIdx, deployProdIdx);
    expect(clearStep).toMatch(
      /CLOUDFLARE_API_TOKEN:\s*\$\{\{\s*secrets\.CLOUDFLARE_API_TOKEN\s*\}\}/,
    );
  });
});

describe("Cloudflare API helpers in live-checks.mjs", () => {
  function fakeCloudflare(initialRecords: Array<Record<string, unknown>>) {
    const records = [...initialRecords];
    const calls: Array<{ method: string; url: string; auth: string | null }> = [];
    const fetchImpl: typeof fetch = async (input, init = {}) => {
      const url = String(input);
      const method = (init.method ?? "GET").toUpperCase();
      const auth = new Headers(init.headers).get("Authorization");
      calls.push({ method, url, auth });

      if (method === "GET" && url.includes("/zones?name=anglehq.net")) {
        return Response.json({
          success: true,
          result: [{ id: "zone-1", name: "anglehq.net", account: { id: "acct-42" } }],
        });
      }
      if (method === "GET" && url.includes("/zones/zone-1/dns_records")) {
        const parsed = new URL(url);
        const name = parsed.searchParams.get("name")?.toLowerCase();
        const type = parsed.searchParams.get("type")?.toUpperCase();
        const result = records.filter(
          (r) =>
            (!name || String(r.name).toLowerCase().replace(/\.$/, "") === name) &&
            (!type || String(r.type).toUpperCase() === type),
        );
        return Response.json({ success: true, result });
      }
      if (method === "DELETE" && url.includes("/zones/zone-1/dns_records/")) {
        const id = url.split("/").pop();
        const idx = records.findIndex((r) => r.id === id);
        if (idx === -1) {
          return Response.json(
            { success: false, errors: [{ code: 81044, message: "Record not found" }] },
            { status: 404 },
          );
        }
        const [removed] = records.splice(idx, 1);
        return Response.json({ success: true, result: { id: removed?.id } });
      }
      return Response.json(
        { success: false, errors: [{ message: `unexpected ${method} ${url}` }] },
        { status: 404 },
      );
    };
    return { fetchImpl, records, calls };
  }

  it("looks up the Cloudflare account ID from the anglehq.net zone", async () => {
    const { fetchImpl } = fakeCloudflare([]);
    await expect(lookupAccountId("tok-1", "anglehq.net", fetchImpl)).resolves.toBe("acct-42");
  });

  it("deletes the legacy filmkit.anglehq.net -> angleos.github.io CNAME and is idempotent on repeat runs", async () => {
    const { fetchImpl, records, calls } = fakeCloudflare([
      {
        id: "rec-pages",
        type: "CNAME",
        name: `${PROD_HOST}.`,
        content: `${LEGACY_PAGES_TARGET.toUpperCase()}.`,
        proxied: false,
      },
      {
        id: "rec-other-host",
        type: "CNAME",
        name: "docs.anglehq.net",
        content: LEGACY_PAGES_TARGET,
        proxied: false,
      },
      {
        id: "rec-other-target",
        type: "CNAME",
        name: PROD_HOST,
        content: "something-else.example.com",
        proxied: false,
      },
    ]);

    const first = await clearLegacyCname("tok-secret", { fetchImpl });
    expect(first).toEqual([
      {
        id: "rec-pages",
        name: `${PROD_HOST}.`,
        content: `${LEGACY_PAGES_TARGET.toUpperCase()}.`,
      },
    ]);
    expect(records.map((r) => r.id)).toEqual(["rec-other-host", "rec-other-target"]);
    expect(calls.every((c) => c.auth === "Bearer tok-secret")).toBe(true);

    // Repeat deploy: legacy record is gone, so no DELETE call is made.
    const deleteCountBefore = calls.filter((c) => c.method === "DELETE").length;
    const second = await clearLegacyCname("tok-secret", { fetchImpl });
    expect(second).toEqual([]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(deleteCountBefore);
  });

  it("throws a descriptive error when Cloudflare rejects a DNS lookup or delete", async () => {
    const failingFetch: typeof fetch = async () =>
      Response.json(
        { success: false, errors: [{ code: 10000, message: "Authentication error" }] },
        { status: 403 },
      );
    await expect(clearLegacyCname("bad-token", { fetchImpl: failingFetch })).rejects.toThrow(
      /403.*Authentication error/,
    );
  });
});
