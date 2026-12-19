import { validateJsonLd } from "@angleos/seo";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CONTENT_UPDATED, SITE_URL } from "@/lib/content";
import { robotsTxt, sitemapXml } from "@/lib/seo";
import RootLayout, { metadata } from "./layout";

// next/font and the PostCSS pipeline only run inside a Next build; the head needs neither.
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "font-sans" } }));
vi.mock("geist/font/mono", () => ({ GeistMono: { variable: "font-mono" } }));
vi.mock("./globals.css", () => ({}));

type Node = Record<string, unknown> & { "@type": string; "@id"?: string };

/** The JSON-LD documents in the layout's rendered <head>, as a crawler reads them. */
function jsonLdDocuments(): Array<Record<string, unknown>> {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(
      <RootLayout>
        <main />
      </RootLayout>,
    ),
    "text/html",
  );
  return [...doc.head.querySelectorAll('script[type="application/ld+json"]')].map((s) =>
    JSON.parse(s.textContent ?? ""),
  );
}

describe("search metadata", () => {
  it("puts Angle, the site and the app in one @graph, with the site and app pointing at the hub's Angle", () => {
    const docs = jsonLdDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.["@context"]).toBe("https://schema.org");
    const nodes = docs[0]?.["@graph"] as Node[];
    expect(nodes.map((n) => n["@type"])).toEqual([
      "Organization",
      "WebSite",
      "SoftwareApplication",
    ]);
    const byType = (type: string) => nodes.find((n) => n["@type"] === type);

    const angleId = "https://anglehq.net/#organization";
    expect(byType("Organization")).toMatchObject({
      "@id": angleId,
      name: "Angle",
      url: "https://anglehq.net/",
    });

    const site = byType("WebSite");
    expect(site).toMatchObject({ name: "Angle Filmkit", alternateName: "Filmkit", url: SITE_URL });
    // Google shows the WebSite name; it should match the brand in the <title>.
    expect(String(metadata.title)).toContain(site?.name);
    expect(site?.publisher).toEqual({ "@id": angleId });

    const app = byType("SoftwareApplication");
    expect(app).toMatchObject({
      name: "Angle Filmkit",
      url: SITE_URL,
      offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
      author: { "@id": angleId },
    });
    expect(app).not.toHaveProperty("aggregateRating");
  });

  it("passes Google's rich-result rules, warning only about the ratings there are no reviews for yet", () => {
    const { errors, warnings } = validateJsonLd(jsonLdDocuments());
    expect(errors).toEqual([]);
    expect(warnings.map((w) => w.path)).toEqual(["SoftwareApplication.aggregateRating"]);
  });

  it("dates the one sitemap URL with the day the copy last changed", () => {
    expect(CONTENT_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${CONTENT_UPDATED}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
      CONTENT_UPDATED,
    );
    expect(Date.parse(CONTENT_UPDATED)).toBeLessThanOrEqual(Date.now());

    const xml = new DOMParser().parseFromString(sitemapXml(), "application/xml");
    const urls = [...xml.getElementsByTagName("url")];
    expect(urls).toHaveLength(1);
    expect(urls[0]?.getElementsByTagName("loc")[0]?.textContent).toBe(SITE_URL);
    expect(urls[0]?.getElementsByTagName("lastmod")[0]?.textContent).toBe(CONTENT_UPDATED);
    // Google ignores both; Next's own sitemap wrote them.
    expect(sitemapXml()).not.toMatch(/changefreq|priority/);
  });

  it("lets every crawler in and points it at the sitemap", () => {
    expect(robotsTxt()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
  });

  it("keeps every description short enough that Google shows it whole", () => {
    const descriptions = [
      metadata.description,
      metadata.openGraph?.description,
      metadata.twitter?.description,
    ];
    for (const d of descriptions) {
      expect(typeof d).toBe("string");
      // Google cuts result snippets at about 160 characters.
      expect((d as string).length).toBeLessThanOrEqual(160);
    }
  });
});
