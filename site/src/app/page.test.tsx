import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Tabs, TabsList, TabsTrigger } from "@angleos/ui";
import { checkThemeContrast, checkThemeTokens } from "@angleos/ui/checks";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { examples } from "@/lib/content";
import NotFound from "./not-found";
import Home from "./page";

describe("the one page", () => {
  it("plays every film as a described loop over a responsive poster, and ships all assets", () => {
    const { container } = render(<Home />);
    const base = process.env.SITE_BASE_PATH ?? "";
    const shipped = (path: string) => join(process.cwd(), "public", path.slice(base.length));
    const films = [...container.querySelectorAll("video")];
    expect(films).toHaveLength(examples.length + 1);
    for (const film of films) {
      expect(film.getAttribute("aria-label")).toBeTruthy();
      expect(film.muted).toBe(true);
      expect(film.getAttribute("preload")).toBe("none");
      const loop = film.getAttribute("src") ?? "";
      // a root .gitignore rule once kept every .mp4 out of the deploy
      expect(loop).toMatch(/\.mp4$/);
      expect(existsSync(shipped(loop)), loop).toBe(true);

      const posterImg = film.parentElement?.querySelector("img");
      expect(posterImg).not.toBeNull();
      const src = posterImg?.getAttribute("src") ?? "";
      const srcSet = posterImg?.getAttribute("srcset") ?? "";
      expect(src).toMatch(/\.webp$/);
      expect(srcSet).toContain("w");
      expect(posterImg?.getAttribute("sizes")).toBeTruthy();
      expect(posterImg?.getAttribute("loading")).toBe("lazy");
      expect(existsSync(shipped(src)), src).toBe(true);
      for (const candidate of srcSet.split(",")) {
        const url = candidate.trim().split(/\s+/)[0] ?? "";
        expect(url).toMatch(/\.webp$/);
        expect(existsSync(shipped(url)), url).toBe(true);
      }
    }
  });

  it("supports keyboard navigation across the install tabs", async () => {
    render(<Home />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Your agent",
      "npx",
      "macOS & Linux",
      "Windows",
    ]);
    const [agentTab, npxTab, , winTab] = tabs;
    if (!agentTab || !npxTab || !winTab) throw new Error("expected four install tabs");
    expect(agentTab).toHaveAttribute("aria-selected", "true");

    agentTab.focus();
    fireEvent.keyDown(agentTab, { key: "ArrowRight" });
    await waitFor(() => expect(npxTab).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("npx -y filmkit setup");

    fireEvent.keyDown(npxTab, { key: "End" });
    await waitFor(() => expect(winTab).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("install.ps1");

    fireEvent.keyDown(winTab, { key: "Home" });
    await waitFor(() => expect(agentTab).toHaveAttribute("aria-selected", "true"));
  });

  it("keeps haptics silenced inside InstallTabs without wrapping RootLayout in a client provider", () => {
    const layoutSource = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
    expect(layoutSource).not.toContain("HapticsProvider");

    // Simulate a coarse-pointer phone with navigator.vibrate so @angleos/ui hapticMode() resolves to "vibrate".
    const origMatchMedia = window.matchMedia;
    const origVibrateDesc = Object.getOwnPropertyDescriptor(navigator, "vibrate");
    const vibrateSpy = vi.fn(() => true);
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query === "(pointer: coarse)",
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
    Object.defineProperty(navigator, "vibrate", {
      value: vibrateSpy,
      configurable: true,
      writable: true,
    });

    try {
      // Sanity check: without HapticsProvider enabled={false}, TabsTrigger emits a haptic node here.
      const { container: controlContainer, unmount: unmountControl } = render(
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">A</TabsTrigger>
          </TabsList>
        </Tabs>,
      );
      expect(controlContainer.querySelectorAll('[data-haptic="vibrate"]')).toHaveLength(1);
      unmountControl();

      // With Home's InstallTabs wrapping Tabs in <HapticsProvider enabled={false}>, zero haptics mount or fire.
      const { container } = render(<Home />);
      expect(container.querySelectorAll("[data-haptic]")).toHaveLength(0);
      fireEvent.click(screen.getByRole("tab", { name: "npx" }));
      expect(vibrateSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: origMatchMedia,
      });
      if (origVibrateDesc) Object.defineProperty(navigator, "vibrate", origVibrateDesc);
      else delete (navigator as { vibrate?: unknown }).vibrate;
    }
  });

  it("copies commands through @angleos/ui CopyButton", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Home />);
    const copyButton = screen.getByRole("button", { name: "Copy install command" });
    fireEvent.click(copyButton);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("npx -y filmkit setup"));
  });

  it("loads @angleos/ui styles, cross-document transitions, and a Night theme that passes token and contrast checks", () => {
    const globals = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    const stylesImport = '@import "@angleos/ui/styles.css";';
    const transitionImport = '@import "@angleos/ui/transitions/cross-document.css";';
    expect(globals).toContain(stylesImport);
    expect(globals).toContain(transitionImport);
    expect(globals.indexOf(transitionImport)).toBeGreaterThan(globals.indexOf(stylesImport));
    expect(globals).toContain('@import "@angleos/brand/theme.css";');
    expect(globals).not.toMatch(/--color-muted\s*:/);

    const req = createRequire(import.meta.url);
    const transitionCss = readFileSync(
      req.resolve("@angleos/ui/transitions/cross-document.css"),
      "utf8",
    );
    expect(transitionCss).toContain("prefers-reduced-motion: no-preference");
    expect(transitionCss).toContain("@view-transition");
    expect(transitionCss).toContain("page-navigation");

    const themeCss = readFileSync(req.resolve("@angleos/brand/theme.css"), "utf8");
    expect(checkThemeTokens(themeCss, { extraSelectors: [".angle-night"] })).toEqual([]);
    expect(checkThemeContrast(themeCss, { selectors: [":root", ".dark", ".angle-night"] })).toEqual(
      [],
    );
  });

  it("marks one sticky header for cross-document transitions on home and 404, with an accessible 404 home link", async () => {
    const { container: homeContainer, unmount: unmountHome } = render(<Home />);
    const homeHeaders = homeContainer.querySelectorAll('header[data-page-transition="header"]');
    expect(homeHeaders).toHaveLength(1);
    expect(homeHeaders[0]).toHaveClass("site-header");
    unmountHome();

    const prevBase = process.env.SITE_BASE_PATH;
    process.env.SITE_BASE_PATH = "/filmkit";
    try {
      const { container } = render(<NotFound />);
      const headers = container.querySelectorAll('header[data-page-transition="header"]');
      expect(headers).toHaveLength(1);
      expect(headers[0]).toHaveClass("site-header");
      expect(container.querySelector("main#main")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();

      const homeCta = screen.getByRole("link", { name: "Go to the home page" });
      expect(homeCta.getAttribute("href")).toBe("/filmkit/");
      const brandLink = screen.getByRole("link", { name: "Angle Filmkit, home" });
      expect(brandLink.getAttribute("href")).toBe("/filmkit/");
      const installLink = screen.getByRole("link", { name: "Install" });
      expect(installLink.getAttribute("href")).toBe("/filmkit/#install");

      const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
      expect(
        results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
      ).toEqual([]);
    } finally {
      if (prevBase === undefined) delete process.env.SITE_BASE_PATH;
      else process.env.SITE_BASE_PATH = prevBase;
    }
  }, 20_000);

  it("links Angle's site from the footer with a plain link a crawler follows (website#134)", () => {
    render(<Home />);
    const link = screen.getByRole("link", { name: "Angle" });
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("href", "https://anglehq.net/");
    expect(link).not.toHaveAttribute("rel");
    expect(link.parentElement).toHaveTextContent("Made by Angle: private AI on open models.");
  });

  it("has no axe violations (contrast is Lighthouse's job: jsdom has no layout)", async () => {
    const { container } = render(<Home />);
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
    ).toEqual([]);
    // axe over the whole page takes about 5 s in jsdom on a busy runner, right at vitest's default timeout.
  }, 20_000);
});
