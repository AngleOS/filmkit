import { validateJsonLd } from "@angleos/seo";
import {
  ARD_PATH,
  agentFiles,
  checkArdManifest,
  checkLlmsTxt,
  LLMS_FULL_TXT_PATH,
  LLMS_TXT_PATH,
} from "@angleos/ui/agent";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebMcpTools } from "@/components/webmcp-tools";
import { agentConfig, WEBMCP_TOOL_NAMES, webMcpData } from "./agents";
import { agentApps, agentPrompt, examples, kit, steps, tools } from "./content";

describe("agent files (@angleos/ui/agent)", () => {
  it("builds valid llms.txt, llms-full.txt and ARD manifest covering site content", () => {
    const files = Object.fromEntries(agentFiles(agentConfig()).map((f) => [f.path, f]));

    const llms = files[LLMS_TXT_PATH];
    if (!llms) throw new Error("missing /llms.txt");
    expect(
      checkLlmsTxt({ status: 200, contentType: llms.headers["Content-Type"], body: llms.body }),
    ).toEqual([]);
    for (const [toolName] of tools) expect(llms.body).toContain(toolName);
    expect(llms.body).toContain("npx -y filmkit setup");

    const full = files[LLMS_FULL_TXT_PATH];
    if (!full) throw new Error("missing /llms-full.txt");
    expect(
      checkLlmsTxt({ status: 200, contentType: full.headers["Content-Type"], body: full.body }),
    ).toEqual([]);
    expect(full.body).toContain(agentPrompt());
    for (const step of steps) expect(full.body).toContain(step.title);
    for (const app of agentApps) expect(full.body).toContain(app);
    for (const item of kit) expect(full.body).toContain(item.title);
    for (const ex of examples) expect(full.body).toContain(ex.title);

    const ard = files[ARD_PATH];
    if (!ard) throw new Error("missing /.well-known/ard.json");
    expect(ard.headers["Access-Control-Allow-Origin"]).toBe("*");
    const check = checkArdManifest(ard.body);
    expect(check.errors).toEqual([]);
    expect(check.warnings).toEqual([]);
    const parsed = JSON.parse(ard.body) as {
      entries: Array<{ identifier: string; data?: Record<string, unknown> }>;
    };
    expect(parsed.entries.map((e) => e.identifier)).toEqual([
      "urn:air:filmkit.anglehq.net:software:application",
      "urn:air:filmkit.anglehq.net:mcp:server",
      "urn:air:filmkit.anglehq.net:skill:filmkit",
    ]);

    // The software entry is read without the page, so its JSON-LD carries its own @context and Angle whole.
    const software = parsed.entries[0]?.data;
    expect(software).toMatchObject({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      author: { "@id": "https://anglehq.net/#organization", name: "Angle" },
    });
    expect(validateJsonLd(software).errors).toEqual([]);
  });

  it("exposes webmcp.json data for every read-only WebMCP tool", () => {
    const data = webMcpData();
    const readOnlyTools = WEBMCP_TOOL_NAMES.filter((name) => name !== "navigate_to_section");
    expect(Object.keys(data).sort()).toEqual([...readOnlyTools].sort());
    expect(data.list_mcp_tools.tools).toHaveLength(tools.length);
    expect(data.get_workflow.steps).toHaveLength(steps.length);
    expect(data.list_examples.examples).toHaveLength(examples.length);
  });
});

describe("WebMcpTools", () => {
  afterEach(() => {
    delete (document as { modelContext?: unknown }).modelContext;
    vi.restoreAllMocks();
  });

  it("registers nothing and fetches nothing without document.modelContext", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { unmount } = render(<WebMcpTools />);
    expect(fetchSpy).not.toHaveBeenCalled();
    unmount();
  });

  it("registers all five tools when modelContext is present and executes them", async () => {
    const registered = new Map<
      string,
      { execute: (input: Record<string, unknown>, opts: { signal?: AbortSignal }) => unknown }
    >();
    const aborted: string[] = [];

    (document as { modelContext?: unknown }).modelContext = {
      registerTool(
        tool: {
          name: string;
          execute: (input: Record<string, unknown>, opts: { signal?: AbortSignal }) => unknown;
        },
        options?: { signal?: AbortSignal },
      ) {
        registered.set(tool.name, tool);
        options?.signal?.addEventListener("abort", () => aborted.push(tool.name));
      },
    };

    const payload = webMcpData();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { unmount } = render(
      <>
        <main>
          <section id="install" aria-labelledby="install-title">
            <h2 id="install-title">Install</h2>
          </section>
        </main>
        <WebMcpTools />
      </>,
    );

    expect([...registered.keys()]).toEqual([...WEBMCP_TOOL_NAMES]);
    // Lazy fetch: nothing fetched until a tool is actually called.
    expect(fetchSpy).not.toHaveBeenCalled();

    const listMcpTools = registered.get("list_mcp_tools");
    const navigateToSection = registered.get("navigate_to_section");
    if (!listMcpTools || !navigateToSection) throw new Error("expected registered tools");

    const mcpResult = await listMcpTools.execute({}, {});
    expect(mcpResult).toEqual(payload.list_mcp_tools);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const navOk = navigateToSection.execute({ section: "install" }, {});
    expect(navOk).toMatchObject({ ok: true, section: "install" });

    const navBad = navigateToSection.execute({ section: "nope" }, {});
    expect(navBad).toMatchObject({ ok: false });

    unmount();
    expect(aborted).toEqual([...WEBMCP_TOOL_NAMES]);
  });
});
