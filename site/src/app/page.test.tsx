import { existsSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { examples } from "@/lib/content";
import Home from "./page";

describe("the one page", () => {
  it("plays every film as a described loop over its poster, and ships both", () => {
    const { container } = render(<Home />);
    const base = process.env.SITE_BASE_PATH ?? "";
    const shipped = (path: string) => join(process.cwd(), "public", path.slice(base.length));
    const films = [...container.querySelectorAll("video")];
    expect(films).toHaveLength(examples.length + 1);
    for (const film of films) {
      expect(film.getAttribute("aria-label")).toBeTruthy();
      expect(film.muted).toBe(true);
      expect(film.getAttribute("preload")).toBe("none");
      const poster = film.getAttribute("poster") ?? "";
      const loop = film.getAttribute("src") ?? "";
      expect(poster).toMatch(/\.webp$/);
      // a root .gitignore rule once kept every .mp4 out of the deploy
      expect(loop).toMatch(/\.mp4$/);
      for (const file of [shipped(poster), shipped(loop)])
        expect(existsSync(file), file).toBe(true);
    }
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
