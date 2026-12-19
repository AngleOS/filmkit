import { afterEach, describe, expect, it, vi } from "vitest";
import { pageJsonLd, SITE_DESCRIPTION, SITE_NAME } from "@/lib/agents";
import { SITE_URL } from "@/lib/content";
import sitemap from "./sitemap";

// The SEO gate's warnings (AngleOS/seo, filmkit#259), which site.yml runs on the built site.
describe("search metadata", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps the meta description inside the 50 to 160 characters Google shows", () => {
    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(50);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("names the site in a WebSite node beside the SoftwareApplication", () => {
    const ld = pageJsonLd();
    expect(ld["@context"]).toBe("https://schema.org");
    expect(ld["@graph"].map((node) => node["@type"])).toEqual(["WebSite", "SoftwareApplication"]);
    expect(ld["@graph"][0]).toMatchObject({
      name: SITE_NAME,
      alternateName: "Filmkit",
      url: SITE_URL,
    });
  });

  it("dates every sitemap URL with the build day", () => {
    vi.useFakeTimers({ now: new Date("2026-12-18T23:59:00Z") });
    expect(sitemap()).toEqual([
      { url: SITE_URL, lastModified: "2026-12-18", changeFrequency: "weekly", priority: 1 },
    ]);
  });
});
