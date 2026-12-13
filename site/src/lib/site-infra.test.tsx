import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseChromeFlags } from "lighthouse/cli/run.js";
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
  buildChromeFlags,
  buildLighthouseConfig,
  EXPECTED_WEBMCP_TOOLS,
  evaluateReport,
  isOnlyBeaconDependencyChain,
  isTransientLighthouseError,
  REQUIRED_AGENTIC_AUDITS,
  REQUIRED_INSIGHTS,
} from "../../scripts/lighthouse.mjs";
import { blockedScripts, check, clearLegacyCname } from "../../scripts/live-checks.mjs";
import trimUiSources, {
  extractUsedLayoutClasses,
  pruneUnusedUiCss,
  resolveUsedUiDistFiles,
} from "../../scripts/postcss-trim-ui-sources.mjs";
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

  it("prunes already-inlined stylesheet T-rows and deduplicates identical non-style Flight T-rows", () => {
    const css = "body{background:#091412;color:#f5f7f6}/*padding*/".repeat(50);
    const cssHex = Buffer.byteLength(css, "utf8").toString(16);
    const prompt = "Install Angle Filmkit for me and set it up with my brand.";
    const promptHex = Buffer.byteLength(prompt, "utf8").toString(16);

    const pushes = [
      `<script>(self.__next_f=self.__next_f||[]).push([0])</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, `1:"$Sreact.fragment"\n2:T${cssHex},`])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, css])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, `3:["$","style","0",{"precedence":"next","href":"/_next/static/chunks/app.css","children":"$2"}]\n26:T${cssHex},`])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, css])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, `a:["$","style","1",{"precedence":"next","href":"/_next/static/chunks/app.css","children":"$26"}]\n4a:T${promptHex},`])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, prompt])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, `4b:T${promptHex},`])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, prompt])})</script>`,
      `<script>self.__next_f.push(${JSON.stringify([1, `5:["$","p",null,{"children":["$4a","$4b"]}]\n`])})</script>`,
    ];
    const html = `<!doctype html><html><head><style data-precedence="next" data-href="/_next/static/chunks/app.css">${css}</style></head><body>${pushes.join("")}</body></html>`;

    const coalesced = coalesceNextFlightScripts(html);
    const scripts = inlineScripts(coalesced);
    expect(scripts).toHaveLength(1);
    const flight = scripts[0] ?? "";

    // Both redundant copies of the already-inlined CSS are stripped from the Flight script.
    expect(flight).not.toContain("background:#091412");
    expect(flight).toContain('\\"href\\":\\"/_next/static/chunks/app.css\\",\\"children\\":\\"\\"');
    // The non-style prompt T-row is preserved once and the duplicate reference points at $4a.
    expect(flight.split(prompt)).toHaveLength(2);
    expect(flight).toContain('[\\"$4a\\",\\"$4a\\"]');
    // The `<style>` tag itself in `<head>` stays untouched.
    expect(coalesced).toContain(
      `<style data-precedence="next" data-href="/_next/static/chunks/app.css">${css}</style>`,
    );
  });

  it("keeps < escaped in re-serialized Flight chunks and leaves kept T-row bodies untouched", () => {
    const css = "body{background:#091412}";
    const cssHex = Buffer.byteLength(css, "utf8").toString(16);
    // Prose T-row contains a literal `"$2"` matching the pruned style ID `2`, plus `</script>`.
    const keptBody = 'Cost is "$2" and tag is </script> inside raw prose.';
    const keptHex = Buffer.byteLength(keptBody, "utf8").toString(16);

    const escapeScript = (s: string) => s.replaceAll("<", "\\u003c");
    const pushes = [
      `<script>(self.__next_f=self.__next_f||[]).push([0])</script>`,
      `<script>self.__next_f.push(${escapeScript(JSON.stringify([1, `2:T${cssHex},`]))})</script>`,
      `<script>self.__next_f.push(${escapeScript(JSON.stringify([1, css]))})</script>`,
      `<script>self.__next_f.push(${escapeScript(
        JSON.stringify([
          1,
          `3:["$","style","0",{"precedence":"next","href":"/_next/static/chunks/app.css","children":"$2"}]\n4:["$","p",null,{"children":"</script><!--safe-->"}]\n4a:T${keptHex},`,
        ]),
      )})</script>`,
      `<script>self.__next_f.push(${escapeScript(JSON.stringify([1, keptBody]))})</script>`,
      `<script>self.__next_f.push(${escapeScript(JSON.stringify([1, `5:["$","code",null,{"children":"$4a"}]\n`]))})</script>`,
    ];
    const html = `<!doctype html><html><head><style data-precedence="next" data-href="/_next/static/chunks/app.css">${css}</style></head><body>${pushes.join("")}</body></html>`;

    const coalesced = coalesceNextFlightScripts(html);
    const scripts = inlineScripts(coalesced);
    // Must stay one intact `<script>` — no raw `</script>` breakout!
    expect(scripts).toHaveLength(1);
    const flight: string = scripts[0] ?? "";
    expect(flight).not.toContain("</script>");
    expect(flight).not.toContain("<!--");
    expect(flight).toContain("\\u003c/script>");
    // Style T-row `2` was pruned even though kept prose body contained literal `"$2"`.
    expect(flight).not.toContain("background:#091412");
    expect(flight).toContain('\\"href\\":\\"/_next/static/chunks/app.css\\",\\"children\\":\\"\\"');
    // Kept T-row body still contains literal `"$2"` and its exact declared byte length.
    expect(flight).toContain(`4a:T${keptHex},`);
    const keptPush = flight
      .split(";\n")
      .map((s) => s.match(/push\((\[[\s\S]*\])\)$/)?.[1])
      .filter((s): s is string => Boolean(s))
      .map((s) => JSON.parse(s) as [number, string?])
      .find(([, text]) => typeof text === "string" && text.includes("raw prose"));
    expect(keptPush?.[1]).toBe(keptBody);
    expect(Buffer.byteLength(keptPush?.[1] ?? "", "utf8")).toBe(Number.parseInt(keptHex, 16));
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

  it("clears only the legacy GitHub Pages CNAME record and is a no-op once gone", async () => {
    const calls: { method: string; url: string }[] = [];
    let records = [
      {
        id: "rec-cname",
        type: "CNAME",
        name: "filmkit.anglehq.net",
        content: "AngleOS.github.io.",
      },
      { id: "rec-other", type: "CNAME", name: "filmkit.anglehq.net", content: "other.example.com" },
      { id: "rec-txt", type: "TXT", name: "filmkit.anglehq.net", content: "angleos.github.io" },
      { id: "rec-a", type: "A", name: "filmkit.anglehq.net", content: "104.21.94.211" },
    ];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ method, url });
      if (method === "GET" && url.includes("/zones?name=anglehq.net")) {
        return new Response(JSON.stringify({ success: true, result: [{ id: "zone-1" }] }), {
          status: 200,
        });
      }
      if (method === "GET" && url.includes("/zones/zone-1/dns_records?name=filmkit.anglehq.net")) {
        return new Response(JSON.stringify({ success: true, result: records }), { status: 200 });
      }
      if (method === "DELETE" && url.endsWith("/zones/zone-1/dns_records/rec-cname")) {
        records = records.filter((r) => r.id !== "rec-cname");
        return new Response(JSON.stringify({ success: true, result: { id: "rec-cname" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ success: false, errors: [{ message: "unexpected" }] }), {
        status: 500,
      });
    };

    const deleted = await clearLegacyCname("tok", {
      hostname: "filmkit.anglehq.net",
      target: "angleos.github.io",
      fetchImpl,
    });
    expect(deleted).toEqual([
      { id: "rec-cname", name: "filmkit.anglehq.net", content: "AngleOS.github.io." },
    ]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(records.map((r) => r.id)).toEqual(["rec-other", "rec-txt", "rec-a"]);

    // Second run is an idempotent no-op with zero DELETE requests.
    const second = await clearLegacyCname("tok", {
      hostname: "filmkit.anglehq.net",
      target: "angleos.github.io",
      fetchImpl,
    });
    expect(second).toEqual([]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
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

  it("quotes --host-resolver-rules so Lighthouse parseChromeFlags preserves full MAP rules", () => {
    const base = parseChromeFlags(buildChromeFlags());
    expect(base).toContain("--host-resolver-rules=MAP static.cloudflareinsights.com ~NOTFOUND");

    const pinned = parseChromeFlags(
      buildChromeFlags({ hostMap: { hostname: "filmkit.anglehq.net", ip: "104.21.94.211" } }),
    );
    expect(pinned).toContain(
      "--host-resolver-rules=MAP static.cloudflareinsights.com ~NOTFOUND,MAP filmkit.anglehq.net 104.21.94.211",
    );
  });

  it("embeds Lighthouse desktop settings in the desktop config so --config-path never masks --preset=desktop", () => {
    const mobile = buildLighthouseConfig("mobile");
    expect(mobile.extends).toBe("lighthouse:default");
    expect(mobile.settings).toBeUndefined();
    expect(mobile.audits).toEqual([
      { path: "errors-in-console", options: { ignoredPatterns: ["ERR_NAME_NOT_RESOLVED"] } },
    ]);

    const desktop = buildLighthouseConfig("desktop");
    expect(desktop.extends).toBe("lighthouse:default");
    expect(desktop.settings?.formFactor).toBe("desktop");
    expect(desktop.settings?.screenEmulation?.mobile).toBe(false);
    expect(desktop.settings?.screenEmulation?.width).toBe(1350);
    expect(desktop.settings?.throttling?.cpuSlowdownMultiplier).toBe(1);
    expect(desktop.audits).toEqual(mobile.audits);
  });

  it("allows network-dependency-tree-insight score=0 only when the sole child is Cloudflare's edge beacon", () => {
    const makeTree = (
      children: Record<string, unknown>,
      { warnings, extraItems = [] }: { warnings?: string[]; extraItems?: unknown[] } = {},
    ) => ({
      score: 0,
      ...(warnings ? { warnings } : {}),
      details: {
        type: "list",
        items: [
          {
            type: "list-section",
            value: {
              type: "network-tree",
              chains: {
                doc: {
                  url: "https://filmkit.anglehq.net/",
                  children,
                },
              },
            },
          },
          ...extraItems,
        ],
      },
    });

    // Edge-injected Cloudflare Web Analytics beacon only -> passes on live runs, fails when ignoreBeaconChain=false.
    const beaconOnly = passingReport();
    beaconOnly.audits["network-dependency-tree-insight"] = makeTree({
      beacon: {
        url: "https://static.cloudflareinsights.com/beacon.min.js/vce701823e78",
        children: {},
      },
    });
    expect(isOnlyBeaconDependencyChain(beaconOnly.audits["network-dependency-tree-insight"])).toBe(
      true,
    );
    expect(evaluateReport(beaconOnly, "mobile")).toEqual({ errors: [], warnings: [] });
    expect(evaluateReport(beaconOnly, "desktop")).toEqual({ errors: [], warnings: [] });
    expect(evaluateReport(beaconOnly, "mobile", { ignoreBeaconChain: false }).errors).toHaveLength(
      1,
    );

    // Beacon PLUS a first-party critical dependency -> must still fail and name the first-party URL.
    const mixed = passingReport();
    mixed.audits["network-dependency-tree-insight"] = makeTree({
      beacon: { url: "https://static.cloudflareinsights.com/beacon.min.js/v1", children: {} },
      css: { url: "https://filmkit.anglehq.net/_next/static/chunks/app.css", children: {} },
    });
    const mixedVerdict = evaluateReport(mixed, "mobile");
    expect(mixedVerdict.errors).toHaveLength(1);
    expect(mixedVerdict.errors[0]).toContain("network-dependency-tree-insight");
    expect(mixedVerdict.errors[0]).toContain(
      "https://filmkit.anglehq.net/_next/static/chunks/app.css",
    );

    // Lookalike hostname or nested non-beacon descendant -> must fail.
    const lookalike = passingReport();
    lookalike.audits["network-dependency-tree-insight"] = makeTree({
      spoof: { url: "https://static.cloudflareinsights.com.evil.example/x.js", children: {} },
    });
    expect(evaluateReport(lookalike, "desktop").errors).toHaveLength(1);

    const nested = passingReport();
    nested.audits["network-dependency-tree-insight"] = makeTree({
      beacon: {
        url: "https://static.cloudflareinsights.com/beacon.min.js/v1",
        children: {
          other: { url: "https://cdn.example.com/extra.js", children: {} },
        },
      },
    });
    expect(evaluateReport(nested, "desktop").errors).toHaveLength(1);

    // Missing details / empty children / warnings / non-empty preconnect table -> fail closed.
    const empty = passingReport();
    empty.audits["network-dependency-tree-insight"] = { score: 0 };
    expect(evaluateReport(empty, "mobile").errors).toHaveLength(1);

    const warned = passingReport();
    warned.audits["network-dependency-tree-insight"] = makeTree(
      { beacon: { url: "https://static.cloudflareinsights.com/beacon.min.js/v1", children: {} } },
      { warnings: ["More than 4 preconnect connections were found."] },
    );
    expect(evaluateReport(warned, "mobile").errors).toHaveLength(1);

    const preconnect = passingReport();
    preconnect.audits["network-dependency-tree-insight"] = makeTree(
      { beacon: { url: "https://static.cloudflareinsights.com/beacon.min.js/v1", children: {} } },
      {
        extraItems: [
          {
            type: "list-section",
            title: "Preconnect candidates",
            value: {
              type: "table",
              items: [{ origin: "https://cdn.example.com", wastedMs: 320 }],
            },
          },
        ],
      },
    );
    expect(isOnlyBeaconDependencyChain(preconnect.audits["network-dependency-tree-insight"])).toBe(
      false,
    );
    expect(evaluateReport(preconnect, "mobile").errors).toHaveLength(1);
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

describe("reusable Lighthouse gate config and workflow", () => {
  it("enforces every WebMCP tool and tightened insight rules in site/lighthouse.config.json", async () => {
    const cfg = JSON.parse(await readFile(join(process.cwd(), "lighthouse.config.json"), "utf8"));
    expect(cfg.agentReadiness?.requiredTools).toEqual(EXPECTED_WEBMCP_TOOLS);
    for (const id of [
      "render-blocking-insight",
      "cache-insight",
      "legacy-javascript-insight",
      "image-delivery-insight",
    ]) {
      expect(cfg.insights?.[id]).toMatchObject({ level: "error", maxNumericValue: 0 });
    }
  });

  it("wires .github/workflows/lighthouse.yml to serve gzipped out/ via serve.mjs and block on failures", async () => {
    const workflow = await readFile(
      join(process.cwd(), "../.github/workflows/lighthouse.yml"),
      "utf8",
    );
    expect(workflow).toContain("serve-command: node scripts/serve.mjs out 4173");
    expect(workflow).toContain("base-url: http://127.0.0.1:4173");
    expect(workflow).toContain("ready-pattern: serving");
    expect(workflow).toContain("config-path: lighthouse.config.json");
    expect(workflow).toContain("blocking: true");
    expect(workflow).toContain(`runs-on: '"ubuntu-latest"'`);
    expect(workflow).not.toMatch(/^\s*serve-dir:/m);
  });
});

describe("PostCSS @angleos/ui CSS trimming", () => {
  it("resolves only the transitive @angleos/ui dist modules used by site/src and extracts layout classes", () => {
    const resolved = resolveUsedUiDistFiles(process.cwd());
    expect(resolved).not.toBeNull();
    if (!resolved) return;

    const relFiles = resolved.files.map((f) => f.slice(resolved.uiDir.length + 1));
    expect(relFiles).toContain("dist/components/tabs.js");
    expect(relFiles).toContain("dist/components/copy-button.js");
    expect(relFiles).not.toContain("dist/components/sidebar.js");
    expect(relFiles).not.toContain("dist/lib/layout-classes.js");
    expect(relFiles.some((f) => f.startsWith("dist/ai/"))).toBe(false);

    expect(resolved.layoutClasses).toContain("items-center");
    expect(resolved.layoutClasses).toContain("grid-cols-1");
    expect(resolved.layoutClasses).toContain("lg:gap-(--space-3xl)");
    expect(resolved.layoutClasses).toContain("sm:grid-cols-2");

    // `<Grid justify=...>` maps to `justify-items-*`, while flex primitives map to `justify-*`.
    expect(extractUsedLayoutClasses(['<Grid justify="center" />'])).toContain(
      "justify-items-center",
    );
    expect(extractUsedLayoutClasses(['<HStack justify="between" />'])).toContain("justify-between");

    // Dynamic layout props safely fall back to null (full layout-classes.js scan).
    expect(extractUsedLayoutClasses(["<VStack gap={dynamicGap} />"])).toBeNull();
  });

  it("compiles globals.css with unused @angleos/ui utilities, slots and palettes removed", async () => {
    const req = createRequire(import.meta.url);
    const twPath = req.resolve("@tailwindcss/postcss");
    const tailwind = req(twPath);
    const postcss = createRequire(twPath)("postcss");
    const globalsPath = join(process.cwd(), "src/app/globals.css");
    const globalsCss = await readFile(globalsPath, "utf8");

    const trimmed = await postcss([trimUiSources(), tailwind(), pruneUnusedUiCss()]).process(
      globalsCss,
      { from: globalsPath },
    );
    // Distinct `from` path in the same directory avoids @tailwindcss/postcss's per-file scanner cache.
    const untrimmed = await postcss([tailwind()]).process(globalsCss, {
      from: join(process.cwd(), "src/app/__untrimmed-globals__.css"),
    });

    // Trimmed CSS is under 40% of the un-trimmed stylesheet while retaining every rule the site uses.
    expect(untrimmed.css.length).toBeGreaterThan(200_000);
    expect(trimmed.css.length).toBeLessThan(untrimmed.css.length * 0.4);
    expect(trimmed.css).toContain(".angle-night");
    expect(trimmed.css).toContain(".items-center");
    expect(trimmed.css).toContain(".gap-\\(--space-md\\)");
    expect(trimmed.css).toContain("tabs-list");
    expect(trimmed.css).not.toContain('[data-slot="toaster"]');
    expect(trimmed.css).not.toContain('[data-slot="sidebar"]');
    expect(trimmed.css).not.toContain(".angle-silver");
    expect(trimmed.css).not.toContain(".angle-paper");
  });
});
