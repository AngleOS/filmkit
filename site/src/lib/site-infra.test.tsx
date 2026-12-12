import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CACHE, cspHash, headersFile, STAGING } from "../../scripts/headers.mjs";
import {
  EXPECTED_WEBMCP_TOOLS,
  evaluateReport,
  REQUIRED_AGENTIC_AUDITS,
  REQUIRED_INSIGHTS,
} from "../../scripts/lighthouse.mjs";
import { blockedScripts, check } from "../../scripts/live-checks.mjs";
import { matches, parseHeaders, serve } from "../../scripts/serve.mjs";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("_headers and serve.mjs", () => {
  it("emits immutable cache for /_next/static/*, short-lived HTML, ARD headers and staging noindex", () => {
    const hash = cspHash("self.__next_f.push([1])");
    const text = headersFile({ scripts: [hash] });
    const rules = parseHeaders(text);
    const headersFor = (path: string, host = "filmkit.anglehq.net") =>
      Object.assign(
        {},
        ...rules.filter((r) => matches(r.pattern, path, host)).map((r) => r.headers),
      );

    const home = headersFor("/");
    expect(home["Cache-Control"]).toBe(CACHE.html);
    expect(home.Link).toBe('</.well-known/ard.json>; rel="ard"');
    expect(home["Content-Security-Policy"]).toContain(hash);
    expect(home["Content-Security-Policy"]).toContain("https://static.cloudflareinsights.com");
    expect(home["X-Robots-Tag"]).toBeUndefined();

    expect(headersFor("/_next/static/chunks/app.js")["Cache-Control"]).toBe(CACHE.immutable);
    expect(headersFor("/media/teaser.webp")["Cache-Control"]).toBe(CACHE.media);
    expect(headersFor("/.well-known/ard.json")["Access-Control-Allow-Origin"]).toBe("*");
    expect(headersFor("/llms.txt")["Content-Type"]).toBe("text/plain; charset=utf-8");
    expect(headersFor("/", STAGING)["X-Robots-Tag"]).toBe("noindex");
  });

  it("serves static files with _headers rules, gzip and 404 page, and passes live-checks", async () => {
    const dir = await mkdtemp(join(tmpdir(), "filmkit-site-"));
    tempDirs.push(dir);
    await mkdir(join(dir, "_next/static/chunks"), { recursive: true });
    await mkdir(join(dir, ".well-known"), { recursive: true });

    const scriptBody = "self.__next_f.push([1])";
    const html = `<!doctype html><html><head><script src="/_next/static/chunks/a.js"></script><script>${scriptBody}</script></head><body>ok</body></html>`;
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
});
