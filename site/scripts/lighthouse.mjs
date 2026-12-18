// Lighthouse gate (mobile + desktop) for the built site (served via scripts/serve.mjs under the real out/_headers)
// or a live SITE_ORIGIN. Asserts category scores, cache/render-blocking/legacy-JS/image-delivery/dependency-tree
// insights, and non-vacuous Agentic Browsing audits (llms.txt, ARD schema, and every expected WebMCP tool). On a live
// SITE_ORIGIN a run whose console shows a CSP violation is retried rather than counted: mid-rollout an edge can still
// send the previous build's CSP, which blocks the new HTML's hashed inline scripts (filmkit#247). A violation on the
// last attempt fails the gate.
//   node scripts/lighthouse.mjs
//   SITE_ORIGIN=https://filmkit.anglehq.net node scripts/lighthouse.mjs
import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import desktopConfig from "lighthouse/core/config/desktop-config.js";
import { WEBMCP_TOOL_NAMES } from "../src/lib/agents.ts";
import { resolveAuthoritativeIp } from "./live-checks.mjs";
import { serve } from "./serve.mjs";

const execFileAsync = promisify(execFile);

/** Cloudflare Web Analytics beacon host, mapped to ~NOTFOUND in Chrome so live runs never flake on adblockers. */
const BEACON_HOST = "static.cloudflareinsights.com";

export const BUDGETS = {
  mobile: {
    performance: 0.98,
    accessibility: 1,
    "best-practices": 1,
    seo: 1,
    "agentic-browsing": 1,
  },
  desktop: {
    performance: 1,
    accessibility: 1,
    "best-practices": 1,
    seo: 1,
    "agentic-browsing": 1,
  },
};

export const REQUIRED_INSIGHTS = [
  "cache-insight",
  "render-blocking-insight",
  "legacy-javascript-insight",
  "image-delivery-insight",
  "network-dependency-tree-insight",
];

export const REQUIRED_AGENTIC_AUDITS = [
  "llms-txt",
  "ard-schema",
  "webmcp-registered-tools",
  "webmcp-schema-validity",
];

export const EXPECTED_WEBMCP_TOOLS = [...WEBMCP_TOOL_NAMES];

/** Extracts the WebMCP tool names reported by Lighthouse's `webmcp-registered-tools` audit. */
export function reportedWebMcpTools(lhr) {
  const sections = lhr.audits?.["webmcp-registered-tools"]?.details?.items ?? [];
  return sections.flatMap((section) => section.value?.items ?? []).map((row) => row.tool);
}

/** Returns every non-root request URL in Lighthouse's `network-dependency-tree-insight` chains, or null if malformed. */
export function networkDependencyChildUrls(audit) {
  const tree = (audit?.details?.items ?? []).find((item) => item?.value?.type === "network-tree")
    ?.value?.chains;
  if (!tree || typeof tree !== "object") return [];
  const urls = [];
  const walkChildren = (children) => {
    if (!children || typeof children !== "object") return true;
    for (const node of Object.values(children)) {
      if (typeof node?.url !== "string") return false;
      urls.push(node.url);
      if (!walkChildren(node?.children)) return false;
    }
    return true;
  };
  for (const root of Object.values(tree)) {
    if (!walkChildren(root?.children)) return null;
  }
  return urls;
}

function isBeaconUrl(rawUrl) {
  try {
    return new URL(rawUrl).hostname === BEACON_HOST;
  } catch {
    return false;
  }
}

/**
 * Whether a failing `network-dependency-tree-insight` is caused solely by Cloudflare's edge-injected Web Analytics
 * beacon (`static.cloudflareinsights.com`), with no audit warnings and no non-empty preconnect tables.
 */
export function isOnlyBeaconDependencyChain(audit) {
  const items = audit?.details?.items;
  if (!Array.isArray(items) || audit.warnings?.length) return false;
  for (const item of items) {
    if (item?.value?.type === "table" && (item.value.items?.length ?? 0) > 0) return false;
  }
  const children = networkDependencyChildUrls(audit);
  return Array.isArray(children) && children.length > 0 && children.every(isBeaconUrl);
}

/** Evaluates a single Lighthouse report against its form-factor budgets, insights and agentic assertions. */
export function evaluateReport(
  lhr,
  formFactor,
  { perfWarnOnly = false, ignoreBeaconChain = true } = {},
) {
  const errors = [];
  const warnings = [];
  const budgets = BUDGETS[formFactor];

  for (const [category, minScore] of Object.entries(budgets)) {
    const score = lhr.categories?.[category]?.score;
    if (typeof score !== "number") {
      errors.push(`${formFactor}: category "${category}" missing`);
    } else if (score < minScore) {
      const msg = `${formFactor}: ${category} ${Math.round(score * 100)} < ${Math.round(minScore * 100)}`;
      if (category === "performance" && perfWarnOnly) warnings.push(msg);
      else errors.push(msg);
    }
  }

  for (const id of REQUIRED_INSIGHTS) {
    const audit = lhr.audits?.[id];
    if (!audit) {
      errors.push(`${formFactor}: insight "${id}" missing`);
    } else if (audit.score !== 1) {
      if (id === "network-dependency-tree-insight") {
        // Cloudflare Web Analytics injects `<script src="https://static.cloudflareinsights.com/...">` at the edge on
        // browser requests; Chrome still initiates that request when mapped to ~NOTFOUND, making NetworkDependencyTree
        // fail even when the page's own tree is flat. On live runs (`ignoreBeaconChain`), pass only if every critical
        // child is that beacon, with no warnings and no non-empty preconnect tables.
        if (ignoreBeaconChain && isOnlyBeaconDependencyChain(audit)) {
          continue;
        }
        const children = networkDependencyChildUrls(audit) ?? [];
        const nonBeacon = children.filter((url) => !isBeaconUrl(url));
        const detail = nonBeacon.length > 0 ? `, chains: ${nonBeacon.join(", ")}` : "";
        errors.push(
          `${formFactor}: ${id} failed (score=${audit.score}${audit.displayValue ? `, ${audit.displayValue}` : ""}${detail})`,
        );
        continue;
      }
      errors.push(
        `${formFactor}: ${id} failed (score=${audit.score}${audit.displayValue ? `, ${audit.displayValue}` : ""})`,
      );
    }
  }

  for (const id of REQUIRED_AGENTIC_AUDITS) {
    const audit = lhr.audits?.[id];
    if (!audit || audit.scoreDisplayMode === "notApplicable") {
      errors.push(`${formFactor}: agentic audit "${id}" did not apply`);
    } else if (audit.score !== 1) {
      errors.push(`${formFactor}: agentic audit "${id}" failed (score=${audit.score})`);
    }
  }

  for (const violation of cspViolations(lhr)) {
    errors.push(`${formFactor}: CSP violation: ${violation.slice(0, 300)}`);
  }

  const tools = reportedWebMcpTools(lhr);
  const missingTools = EXPECTED_WEBMCP_TOOLS.filter((name) => !tools.includes(name));
  if (missingTools.length > 0) {
    errors.push(
      `${formFactor}: missing WebMCP tool(s): ${missingTools.join(", ")} (got: ${tools.join(", ") || "none"})`,
    );
  }

  return { errors, warnings };
}

/** Picks the run with the highest performance score (shared runners only ever add CPU contention). */
export function bestRun(runs) {
  return runs.reduce((best, cur) =>
    (cur.categories?.performance?.score ?? -1) > (best.categories?.performance?.score ?? -1)
      ? cur
      : best,
  );
}

/** Formats a Markdown table summarizing mobile and desktop scores and metrics. */
export function formatSummary(results) {
  const pct = (lhr, key) => {
    const score = lhr.categories?.[key]?.score;
    return typeof score === "number" ? String(Math.round(score * 100)) : "—";
  };
  const metric = (lhr, id) => lhr.audits?.[id]?.displayValue ?? "—";
  const rows = [
    "| Form factor | Perf | A11y | Best Practices | SEO | Agentic | LCP | TBT | CLS |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const [label, lhr] of Object.entries(results)) {
    rows.push(
      `| ${label} | ${pct(lhr, "performance")} | ${pct(lhr, "accessibility")} | ${pct(lhr, "best-practices")} | ${pct(lhr, "seo")} | ${pct(lhr, "agentic-browsing")} | ${metric(lhr, "largest-contentful-paint")} | ${metric(lhr, "total-blocking-time")} | ${metric(lhr, "cumulative-layout-shift")} |`,
    );
  }
  return `### Lighthouse\n\n${rows.join("\n")}\n`;
}

/** Returns the CSP violations Chrome logged during a run (`errors-in-console`, then `inspector-issues`). */
export function cspViolations(lhr) {
  const logged = (lhr.audits?.["errors-in-console"]?.details?.items ?? [])
    .map((item) => String(item?.description ?? "").trim())
    .filter((text) => /Content Security Policy/i.test(text));
  if (logged.length > 0) return logged;
  const issues = lhr.audits?.["inspector-issues"]?.details?.items ?? [];
  return issues.some((item) => item?.issueType === "Content security policy")
    ? ["Chrome reported a Content Security Policy issue"]
    : [];
}

const TRANSIENT_LH_ERRORS = /\b(?:NO_NAVSTART|NO_FCP|PROTOCOL_TIMEOUT)\b/;

/** Whether a Lighthouse CLI error is a transient Chrome trace flake worth retrying. */
export function isTransientLighthouseError(error) {
  const text = `${error?.stderr ?? ""}\n${error?.message ?? ""}`;
  return TRANSIENT_LH_ERRORS.test(text);
}

/**
 * Builds the Lighthouse config JSON for a preset. Lighthouse CLI ignores `--preset=desktop` whenever `--config-path`
 * is supplied, so desktop settings are embedded directly in the config file.
 */
export function buildLighthouseConfig(preset) {
  return {
    extends: "lighthouse:default",
    ...(preset === "desktop" ? { settings: desktopConfig.settings } : {}),
    audits: [
      { path: "errors-in-console", options: { ignoredPatterns: ["ERR_NAME_NOT_RESOLVED"] } },
    ],
  };
}

/** Builds the `--chrome-flags` string; single-quotes `--host-resolver-rules` so Lighthouse's yargs parser keeps spaces. */
export function buildChromeFlags({ hostMap } = {}) {
  const rules = [`MAP ${BEACON_HOST} ~NOTFOUND`];
  if (hostMap?.hostname && hostMap?.ip) {
    rules.push(`MAP ${hostMap.hostname} ${hostMap.ip}`);
  }
  return [
    "--headless=new",
    "--no-sandbox",
    "--enable-features=WebMCP",
    `--host-resolver-rules='${rules.join(",")}'`,
  ].join(" ");
}

/**
 * Collects up to `runs` reports from `runOnce(attempt)` within `runs + 2` attempts, retrying transient Chrome trace
 * flakes and, when `live`, CSP violations (after `retryDelayMs`, so a lagging edge can catch up). Returns the best run,
 * or the last attempt's report if it still shows a CSP violation.
 * @param {{preset: keyof typeof BUDGETS, runs: number, runOnce: (attempt: number) => Promise<any>, live?: boolean,
 *   retryDelayMs?: number, sleep?: (ms: number) => Promise<unknown>, log?: Pick<Console, "log" | "warn">}} options
 */
export async function collectRuns({
  preset,
  runs,
  runOnce,
  live = false,
  retryDelayMs = 10_000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = console,
}) {
  const collected = [];
  const maxAttempts = runs + 2;
  let attempt = 0;
  while (collected.length < runs && attempt < maxAttempts) {
    attempt += 1;
    let lhr;
    try {
      lhr = await runOnce(attempt);
    } catch (error) {
      if (isTransientLighthouseError(error) && attempt < maxAttempts) {
        log.warn(
          `${preset} attempt ${attempt}/${maxAttempts}: transient Lighthouse error, retrying`,
        );
        continue;
      }
      throw error;
    }
    if (lhr.runtimeError && TRANSIENT_LH_ERRORS.test(String(lhr.runtimeError.code ?? ""))) {
      if (attempt < maxAttempts) {
        log.warn(
          `${preset} attempt ${attempt}/${maxAttempts}: transient Lighthouse runtimeError (${lhr.runtimeError.code}), retrying`,
        );
        continue;
      }
      throw new Error(`Lighthouse ${preset} runtimeError: ${lhr.runtimeError.code}`);
    }
    const blocked = live ? cspViolations(lhr) : [];
    if (blocked.length > 0) {
      if (attempt === maxAttempts) return lhr;
      log.warn(
        `${preset} attempt ${attempt}/${maxAttempts}: CSP violation (an edge may still serve the previous build's headers), retrying: ${blocked[0].slice(0, 200)}`,
      );
      await sleep(retryDelayMs);
      continue;
    }
    collected.push(lhr);
    const perf = Math.round((lhr.categories?.performance?.score ?? 0) * 100);
    const bench = Math.round(lhr.environment?.benchmarkIndex ?? 0);
    log.log(`${preset} run ${collected.length}/${runs}: perf=${perf}, benchmarkIndex=${bench}`);
    if ((lhr.categories?.performance?.score ?? 0) >= BUDGETS[preset].performance) break;
  }
  if (collected.length === 0) {
    throw new Error(`Lighthouse ${preset}: no successful run after ${attempt} attempts`);
  }
  return bestRun(collected);
}

async function runPreset({ url, preset, runs, outDir, configPath, hostMap, live }) {
  const lhBin = resolve("node_modules/.bin/lighthouse");
  const chromeFlags = buildChromeFlags({ hostMap });
  return collectRuns({
    preset,
    runs,
    live,
    runOnce: async (attempt) => {
      const reportPath = join(outDir, `${preset}-run-${attempt}.json`);
      await execFileAsync(
        lhBin,
        [
          url,
          "--output=json",
          `--output-path=${reportPath}`,
          `--config-path=${configPath}`,
          `--chrome-flags=${chromeFlags}`,
          "--quiet",
        ],
        {
          env: process.env.CHROME_PATH
            ? { ...process.env, CHROME_PATH: process.env.CHROME_PATH }
            : process.env,
        },
      );
      return JSON.parse(await readFile(reportPath, "utf8"));
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = resolve("lighthouse-reports");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const mobileConfigPath = join(outDir, "lh-config-mobile.json");
  const desktopConfigPath = join(outDir, "lh-config-desktop.json");
  await writeFile(mobileConfigPath, JSON.stringify(buildLighthouseConfig("mobile")));
  await writeFile(desktopConfigPath, JSON.stringify(buildLighthouseConfig("desktop")));

  const liveOrigin = process.env.SITE_ORIGIN;
  const local = liveOrigin ? null : await serve("out", 0);
  const origin = (liveOrigin ?? local.url).replace(/\/$/, "");
  const liveHost = liveOrigin ? new URL(origin).hostname : null;
  const liveIp = liveHost ? await resolveAuthoritativeIp(liveHost).catch(() => null) : null;
  const hostMap = liveHost && liveIp ? { hostname: liveHost, ip: liveIp } : undefined;
  const runs = Number(process.env.LH_RUNS ?? 3);
  const perfWarnOnly = Boolean(process.env.LH_PERF_WARN_ONLY);
  const ignoreBeaconChain = Boolean(liveOrigin);

  try {
    const mobile = await runPreset({
      url: `${origin}/`,
      preset: "mobile",
      runs,
      outDir,
      configPath: mobileConfigPath,
      hostMap,
      live: Boolean(liveOrigin),
    });
    const desktop = await runPreset({
      url: `${origin}/`,
      preset: "desktop",
      runs,
      outDir,
      configPath: desktopConfigPath,
      hostMap,
      live: Boolean(liveOrigin),
    });

    const summary = formatSummary({ Mobile: mobile, Desktop: desktop });
    console.log(`\n${summary}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    }

    const mobileVerdict = evaluateReport(mobile, "mobile", { perfWarnOnly, ignoreBeaconChain });
    const desktopVerdict = evaluateReport(desktop, "desktop", { perfWarnOnly, ignoreBeaconChain });
    const warnings = [...mobileVerdict.warnings, ...desktopVerdict.warnings];
    const errors = [...mobileVerdict.errors, ...desktopVerdict.errors];

    for (const warning of warnings) console.warn(`WARN: ${warning}`);
    for (const error of errors) console.error(`ERROR: ${error}`);
    if (errors.length > 0) process.exit(1);
  } finally {
    local?.server.close();
  }
}
