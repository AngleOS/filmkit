"use client";

import { registerWebMcpTool } from "@angleos/ui/agent";
import { useEffect } from "react";

// Registers read-only WebMCP tools and section navigation for AI agents in browsers that expose
// document.modelContext (or navigator.modelContext). Without WebMCP support, registers nothing and fetches nothing;
// payloads come from /webmcp.json on first tool call so the page bundle stays small.
export function WebMcpTools() {
  useEffect(() => {
    // Skip DOM scanning and registration setup in browsers without WebMCP modelContext support.
    if (
      !("modelContext" in document && document.modelContext) &&
      !("modelContext" in navigator && navigator.modelContext)
    ) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const dataUrl = `${process.env.SITE_BASE_PATH ?? ""}/webmcp.json`;

    let answers: Promise<Record<string, unknown>> | undefined;
    const answer = (name: string) => async () => {
      answers ??= fetch(dataUrl).then((r) => {
        if (!r.ok) throw new Error(`${dataUrl} returned ${r.status}`);
        return r.json() as Promise<Record<string, unknown>>;
      });
      return (await answers)[name];
    };

    const sections = [
      ...document.querySelectorAll<HTMLElement>("main section[id][aria-labelledby]"),
    ].map((s) => {
      const labelledBy = s.getAttribute("aria-labelledby");
      const title =
        (labelledBy ? document.getElementById(labelledBy)?.textContent?.trim() : "") || s.id;
      return { id: s.id, title };
    });
    const sectionIds = sections.map((s) => s.id);

    registerWebMcpTool(
      {
        name: "get_install_instructions",
        description:
          "How to install Angle Filmkit: the agent prompt, npx command, macOS/Linux and Windows one-liners, and Node/ffmpeg prerequisites.",
        annotations: { readOnlyHint: true },
        execute: answer("get_install_instructions"),
      },
      { signal },
    );

    registerWebMcpTool(
      {
        name: "list_mcp_tools",
        description:
          "Angle Filmkit's six MCP server tools (new_film, check_film, snapshot_film, contact_sheet, render_film, add_claim), setup command and supported agent apps.",
        annotations: { readOnlyHint: true },
        execute: answer("list_mcp_tools"),
      },
      { signal },
    );

    registerWebMcpTool(
      {
        name: "get_workflow",
        description:
          "The six-step Filmkit workflow (Brief, Research, Claims, Build, Check then look, Render), SKILL.md link and the six kit capabilities.",
        annotations: { readOnlyHint: true },
        execute: answer("get_workflow"),
      },
      { signal },
    );

    registerWebMcpTool(
      {
        name: "list_examples",
        description:
          "The teaser and four example films (Infographic, Developer promo, Product promo, 9:16 hook) with aspect ratios and media URLs.",
        annotations: { readOnlyHint: true },
        execute: answer("list_examples"),
      },
      { signal },
    );

    registerWebMcpTool<{ section: string }>(
      {
        name: "navigate_to_section",
        description: `Scrolls this page to one of its sections: ${sections
          .map((s) => `${s.id} (${s.title})`)
          .join(", ")}.`,
        inputSchema: {
          type: "object",
          properties: {
            section: {
              type: "string",
              enum: sectionIds,
              description: "The section's id.",
            },
          },
          required: ["section"],
        },
        execute({ section }) {
          if (typeof section !== "string" || !sectionIds.includes(section)) {
            return {
              ok: false,
              error: `Unknown section. Use one of: ${sectionIds.join(", ")}.`,
            };
          }
          location.hash = section;
          return { ok: true, section, url: location.href };
        },
      },
      { signal },
    );

    return () => controller.abort();
  }, []);

  return null;
}
