import { existsSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { examples } from "@/lib/content";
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

  it("supports keyboard navigation across the install tabs", () => {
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

    fireEvent.keyDown(agentTab, { key: "ArrowRight" });
    expect(npxTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("npx -y filmkit setup");

    fireEvent.keyDown(npxTab, { key: "End" });
    expect(winTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("install.ps1");

    fireEvent.keyDown(winTab, { key: "Home" });
    expect(agentTab).toHaveAttribute("aria-selected", "true");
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
