// @vitest-environment node
// Uses the node environment because wrangler loads esbuild (incompatible with jsdom's Uint8Array),
// and the .tsx extension so root `node --test` does not pick it up on Node 22+.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";

describe("telemetry opt-outs (filmkit#284)", () => {
  it("disables Wrangler usage metrics for both production and staging in wrangler.jsonc", () => {
    const config = join(process.cwd(), "wrangler.jsonc");
    const production = unstable_readConfig({ config, env: "" });
    const staging = unstable_readConfig({ config, env: "staging" });
    expect(production.send_metrics).toBe(false);
    expect(staging.send_metrics).toBe(false);
  });

  it("disables Next.js telemetry on every next invocation in package.json without DO_NOT_TRACK or DISABLE_TELEMETRY", async () => {
    const pkg = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    const nextScripts: string[] = [];
    for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
      expect(
        script,
        `package.json script ${name} must not set DO_NOT_TRACK or DISABLE_TELEMETRY`,
      ).not.toMatch(/\b(?:DO_NOT_TRACK|DISABLE_TELEMETRY)\b/);
      for (const seg of script.split(/\s*(?:&&|\|\||;)\s*/)) {
        if (!/(?:^|\s)next(?:\s|$)/.test(seg)) continue;
        nextScripts.push(name);
        expect(
          seg,
          `package.json script ${name} runs next without NEXT_TELEMETRY_DISABLED=1`,
        ).toMatch(/(?:^|\s)NEXT_TELEMETRY_DISABLED=1(?=\s)(?:.*\s)next(?:\s|$)/);
      }
    }
    expect(nextScripts).toContain("dev");
    expect(nextScripts).toContain("build");
    expect(nextScripts).toContain("typecheck");
  });
});
