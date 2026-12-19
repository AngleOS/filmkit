import { jsonLd, organization, ref, softwareApplication, website } from "@angleos/seo";
import type { AgentConfig, LlmsFullSection } from "@angleos/ui/agent";
import { ARD_PATH, LLMS_FULL_TXT_PATH } from "@angleos/ui/agent";
import {
  ANGLE_URL,
  agentApps,
  agentPrompt,
  examples,
  installPaths,
  kit,
  REPO_URL,
  SITE_URL,
  steps,
  tools,
} from "./content.ts";

export const SITE_NAME = "Angle Filmkit";

export const SITE_DESCRIPTION =
  "Write a brief; your AI agent builds the film in HTML with Angle Filmkit, looks at its own frames and renders 16:9, 1:1, 4:5 and 9:16 with sound and captions.";

export const WEBMCP_DATA_PATH = "/webmcp.json";

export const WEBMCP_TOOL_NAMES = [
  "get_install_instructions",
  "list_mcp_tools",
  "get_workflow",
  "list_examples",
  "navigate_to_section",
] as const;

const abs = (path: string) => new URL(path, SITE_URL).href;

/**
 * Angle under the @id that AngleOS/website#137 gives the hub's Organization (organization()'s default
 * `<url>#organization`), so search engines merge the two instead of reading another "Angle". The logo, description
 * and sameAs repeat the hub's, for readers that don't follow @id.
 */
export function angleOrganization() {
  return organization({
    name: "Angle",
    url: ANGLE_URL,
    logo: `${ANGLE_URL}icon-512.png`,
    description:
      "Angle is an Oklahoma software engineering firm that builds customer-facing platforms, automation and compliance systems, and custom business software.",
    sameAs: ["https://github.com/AngleOS"],
  });
}

/** Schema.org WebSite JSON-LD: where Google reads the site name it shows in results. */
export function webSiteJsonLd() {
  return website({
    name: SITE_NAME,
    // The npm package and CLI name, which is what people type.
    alternateName: "Filmkit",
    url: SITE_URL,
    publisher: angleOrganization(),
  });
}

/**
 * Schema.org SoftwareApplication JSON-LD for the page and the ARD manifest. The author is Angle whole, since the ARD
 * entry carries this node on its own. No aggregateRating until there are real reviews.
 */
export function softwareApplicationJsonLd() {
  return softwareApplication({
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    applicationCategory: "MultimediaApplication",
    operatingSystem: "macOS, Linux, Windows",
    offers: { price: 0, priceCurrency: "USD" },
    author: angleOrganization(),
    extra: {
      softwareRequirements: "Node.js 20.12+ and ffmpeg",
      codeRepository: REPO_URL,
      license: `${REPO_URL}/blob/master/LICENSE`,
    },
  });
}

/** The home page's JSON-LD: Angle, the site and the app in one @graph, where the app points at Angle's node. */
export function siteJsonLd() {
  const angle = angleOrganization();
  return jsonLd(angle, webSiteJsonLd(), { ...softwareApplicationJsonLd(), author: ref(angle) });
}

/**
 * Config for @angleos/ui/agent's writeAgentFiles(): /llms.txt, /llms-full.txt and /.well-known/ard.json.
 * Derived from content.ts so the agent files and the rendered page stay in lockstep.
 */
export function agentConfig(): AgentConfig {
  const prompt = agentPrompt();
  const paths = installPaths(prompt);
  const skillUrl = `${REPO_URL}/blob/master/skills/filmkit/SKILL.md`;

  const fullSections: LlmsFullSection[] = [
    {
      title: "Examples",
      body: [
        "Made with the kit. Every frame. Example data; each film is a few dozen lines of HTML.",
        `Teaser (16:9, 7 s): ${abs("/media/teaser.mp4")}`,
      ],
      links: examples.map((e) => ({
        title: `${e.title} (${e.ratio.replace(" / ", ":")})`,
        url: abs(`/media/${e.id}.mp4`),
        description: e.note,
      })),
    },
    {
      title: "How it works",
      body: `The six-step workflow written down in skills/filmkit/SKILL.md (${skillUrl}).`,
      sections: steps.map((s, i) => ({
        title: `${String(i + 1).padStart(2, "0")} ${s.title}`,
        body: s.body,
      })),
    },
    {
      title: "Built for agents",
      body: [
        "Filmkit is an MCP server, a CLI and a skill. Snapshots and contact sheets come back as images, so the model looks at what it made, catches text collisions in 9:16 and fixes them before render.",
        `Supported agent apps (${agentApps.length}): ${agentApps.join(", ")}.`,
        "Run `filmkit setup` to detect installed agent tools and register the MCP server and skill (keeping a backup of every config). Undo with `filmkit setup --remove`.",
      ],
      links: tools.map(([name, what]) => ({
        title: name,
        url: abs("/#agents"),
        description: what,
      })),
    },
    {
      title: "The kit",
      sections: kit.map((k) => ({
        title: k.title,
        body: k.body,
      })),
    },
    {
      title: "Install",
      body: "Needs Node 20.12+ and ffmpeg; the OS installers handle both.",
      sections: paths.map((p) => ({
        title: p.tab,
        body: [`\`\`\`sh\n${p.command}\n\`\`\``, ...p.notes.map((n) => `- ${n}`)],
      })),
    },
  ];

  return {
    llms: {
      name: SITE_NAME,
      summary: SITE_DESCRIPTION,
      details: `MIT-licensed CLI, MCP server and agent skill from Angle (https://anglehq.net/). Read [llms-full.txt](${abs(LLMS_FULL_TXT_PATH)}) for the full page and install commands as Markdown.`,
      baseUrl: SITE_URL,
      sections: [
        {
          title: "Install",
          links: [
            {
              title: "npx setup",
              url: "/#install",
              description: "Run `npx -y filmkit setup` on any OS with Node 20.12+.",
            },
            {
              title: "Agent install prompt",
              url: `${REPO_URL}/blob/master/docs/install-with-your-agent.md`,
              description:
                "One prompt to paste into Claude Code, Codex, Cursor or any agent with a terminal.",
            },
            {
              title: "macOS and Linux installer",
              url: "https://raw.githubusercontent.com/AngleOS/filmkit/master/install.sh",
              description: "Installs Node and ffmpeg if missing, then runs `filmkit setup`.",
            },
            {
              title: "Windows installer",
              url: "https://raw.githubusercontent.com/AngleOS/filmkit/master/install.ps1",
              description:
                "Installs Node and ffmpeg with winget if missing, then runs `filmkit setup`.",
            },
          ],
        },
        {
          title: "Workflow",
          links: [
            {
              title: "How it works",
              url: "/#how",
              description: "Six steps: Brief, Research, Claims, Build, Check then look, Render.",
            },
            {
              title: "Agent skill (SKILL.md)",
              url: skillUrl,
              description: "The full workflow specification your agent follows.",
            },
          ],
        },
        {
          title: "MCP tools",
          links: tools.map(([name, what]) => ({
            title: name,
            url: "/#agents",
            description: what,
          })),
        },
        {
          title: "The kit",
          links: kit.map((k) => ({
            title: k.title,
            url: "/#kit",
            description: k.body,
          })),
        },
        {
          title: "Examples",
          links: examples.map((e) => ({
            title: `${e.title} (${e.ratio.replace(" / ", ":")})`,
            url: "/#examples",
            description: e.note,
          })),
        },
      ],
      optional: [
        {
          title: "llms-full.txt",
          url: LLMS_FULL_TXT_PATH,
          description: "The complete site copy, install commands and agent prompt as Markdown.",
        },
        {
          title: "ARD manifest",
          url: ARD_PATH,
          description: "Machine-readable Agentic Resource Discovery manifest.",
        },
        {
          title: "GitHub repository",
          url: REPO_URL,
          description: "Source code, templates, themes and example studio.",
        },
        {
          title: "MIT licence",
          url: `${REPO_URL}/blob/master/LICENSE`,
          description: "Filmkit code is MIT-licensed; Angle name and logo are trademarks.",
        },
      ],
    },
    llmsFull: {
      name: SITE_NAME,
      summary: SITE_DESCRIPTION,
      url: SITE_URL,
      details: `Source: ${REPO_URL}.`,
      baseUrl: SITE_URL,
      sections: fullSections,
    },
    ard: {
      publisher: "filmkit.anglehq.net",
      baseUrl: SITE_URL,
      entries: [
        {
          name: "software",
          kind: "application",
          displayName: SITE_NAME,
          type: "application/ld+json",
          description: SITE_DESCRIPTION,
          data: jsonLd(softwareApplicationJsonLd()),
          representativeQueries: [
            "How do AI agents make brand videos from HTML?",
            "Angle Filmkit CLI for 16:9, 1:1, 4:5 and 9:16 videos",
            "Install Angle Filmkit with npx",
          ],
          tags: ["video", "html", "ai-agents", "brand-films", "open-source"],
        },
        {
          name: "mcp",
          kind: "server",
          displayName: "Angle Filmkit MCP server",
          type: "application/mcp-server-card+json",
          description:
            "Stdio MCP server with tools to create, lint, snapshot, inspect contact sheets and render HTML brand films in 16:9, 1:1, 4:5 and 9:16.",
          data: {
            name: "filmkit",
            transport: { type: "stdio", command: "npx", args: ["-y", "filmkit", "mcp"] },
            setupCommand: "npx -y filmkit setup",
            undoCommand: "npx -y filmkit setup --remove",
            tools: tools.map(([name, description]) => ({ name, description })),
            clients: [...agentApps],
          },
          representativeQueries: [
            "Filmkit MCP server tools for video rendering",
            "Which MCP server returns rendered video frames as contact sheets?",
            "Configure Filmkit MCP server in Claude Code or Cursor",
          ],
          tags: ["mcp", "stdio", "video", "contact-sheet", "claude-code"],
        },
        {
          name: "skill",
          kind: "filmkit",
          displayName: "Angle Filmkit agent skill",
          type: 'text/markdown; profile="urn:air:agent-skills"',
          url: skillUrl,
          description:
            "Skill teaching an AI agent the brief, research, claims ledger, build, format check, contact-sheet inspection and render workflow.",
          representativeQueries: [
            "Filmkit SKILL.md agent workflow",
            "How does an AI agent build and review a Filmkit video?",
          ],
          tags: ["agent-skill", "workflow", "claims-ledger", "video"],
        },
      ],
    },
  };
}

/** Read-only payloads returned by the browser WebMCP tools, written to /webmcp.json at build time. */
export function webMcpData() {
  const prompt = agentPrompt();
  return {
    get_install_instructions: {
      paths: installPaths(prompt),
      prerequisites:
        "Node 20.12+ and ffmpeg (installed automatically by install.sh and install.ps1).",
      repoUrl: REPO_URL,
      url: abs("/#install"),
    },
    list_mcp_tools: {
      setupCommand: "npx -y filmkit setup",
      undoCommand: "npx -y filmkit setup --remove",
      tools: tools.map(([name, description]) => ({ name, description })),
      supportedApps: [...agentApps],
      url: abs("/#agents"),
    },
    get_workflow: {
      skillPath: "skills/filmkit/SKILL.md",
      skillUrl: `${REPO_URL}/blob/master/skills/filmkit/SKILL.md`,
      steps: steps.map((s) => ({ ...s })),
      kit: kit.map((k) => ({ ...k })),
      url: abs("/#how"),
    },
    list_examples: {
      teaser: {
        ratio: "16 / 9",
        duration: "7 s",
        poster: abs("/media/teaser.webp"),
        video: abs("/media/teaser.mp4"),
      },
      examples: examples.map((e) => ({
        ...e,
        poster: abs(`/media/${e.id}.webp`),
        video: abs(`/media/${e.id}.mp4`),
      })),
      url: abs("/#examples"),
    },
  };
}
