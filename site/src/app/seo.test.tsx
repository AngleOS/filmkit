import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CONTENT_UPDATED, SITE_URL } from "@/lib/content";
import RootLayout, { metadata } from "./layout";
import sitemap from "./sitemap";

// next/font and the PostCSS pipeline only run inside a Next build; the head needs neither.
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "font-sans" } }));
vi.mock("geist/font/mono", () => ({ GeistMono: { variable: "font-mono" } }));
vi.mock("./globals.css", () => ({}));

type Node = Record<string, unknown> & { "@type": string };

/** The JSON-LD nodes in the layout's rendered <head>, as a crawler reads them. */
function jsonLdNodes(): Node[] {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(
      <RootLayout>
        <main />
      </RootLayout>,
    ),
    "text/html",
  );
  return [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
    const parsed: Node | Node[] = JSON.parse(s.textContent ?? "");
    return Array.isArray(parsed) ? parsed : [parsed];
  });
}

describe("search metadata", () => {
  it("names the site in a WebSite node and points both nodes at the hub's Angle Organization", () => {
    const nodes = jsonLdNodes();
    expect(nodes.map((n) => n["@type"]).sort()).toEqual(["SoftwareApplication", "WebSite"]);
    for (const node of nodes) expect(node["@context"]).toBe("https://schema.org");

    const site = nodes.find((n) => n["@type"] === "WebSite");
    expect(site).toMatchObject({ name: "Angle Filmkit", alternateName: "Filmkit", url: SITE_URL });
    // Google shows the WebSite name; it should match the brand in the <title>.
    expect(String(metadata.title)).toContain(site?.name);

    const angle = {
      "@type": "Organization",
      "@id": "https://anglehq.net/#organization",
      name: "Angle",
      url: "https://anglehq.net/",
    };
    expect(site?.publisher).toEqual(angle);
    expect(nodes.find((n) => n["@type"] === "SoftwareApplication")?.author).toEqual(angle);
  });

  it("dates the one sitemap entry with the day the copy last changed", () => {
    const entries = sitemap();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ url: SITE_URL, lastModified: CONTENT_UPDATED });
    expect(CONTENT_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${CONTENT_UPDATED}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
      CONTENT_UPDATED,
    );
    expect(Date.parse(CONTENT_UPDATED)).toBeLessThanOrEqual(Date.now());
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
