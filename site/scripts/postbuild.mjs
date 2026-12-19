// Post-build step for the static export (site/out):
// 1. Writes /llms.txt, /llms-full.txt and /.well-known/ard.json via @angleos/ui/agent/build.
// 2. Writes /webmcp.json for the page's WebMCP tools.
// 3. Coalesces streamed Next.js flight <script> tags (and prunes redundant already-inlined stylesheet T-rows)
//    so CSP script hashes stay under Wrangler's 2,000-char line limit and `/` stays small.
// 4. Fails the build when index.html's JSON-LD has anything Google can't use (validateJsonLd() errors).
// 5. Writes _headers with long cache lifetimes for /_next/static/*, Link: rel="ard", CORS on ard.json and CSP.
//   node scripts/postbuild.mjs [out]
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeAgentFiles } from "@angleos/ui/agent/build";
import { agentConfig, webMcpData } from "../src/lib/agents.ts";
import { coalesceHtmlFiles, writeHeaders } from "./headers.mjs";
import { jsonLdProblems } from "./live-checks.mjs";

export async function postbuild(outDir = "out") {
  const written = await writeAgentFiles(outDir, agentConfig());

  const webmcpPath = join(outDir, "webmcp.json");
  await writeFile(webmcpPath, `${JSON.stringify(webMcpData(), null, 2)}\n`);
  written.push(webmcpPath);

  const coalesced = await coalesceHtmlFiles(outDir);
  const problems = jsonLdProblems(await readFile(join(outDir, "index.html"), "utf8"));
  if (problems.length > 0) throw new Error(`index.html:\n  ${problems.join("\n  ")}`);
  const hashes = await writeHeaders(outDir);
  return { written, coalesced, hashes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? "out";
  const { written, coalesced, hashes } = await postbuild(outDir);
  console.log(
    `postbuild(${outDir}): wrote ${written.length} agent files, coalesced ${coalesced} HTML file(s), wrote _headers (${hashes.scripts.length} script hashes, longest line ${hashes.maxLineLength} chars)`,
  );
}
