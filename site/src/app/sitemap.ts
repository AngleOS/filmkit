import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/content";

export const dynamic = "force-static";

// The build day: site.yml builds and deploys only on pushes its paths filter matches (the site and its dependencies),
// so the build day is close to the page's last change.
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date().toISOString().slice(0, 10);
  return [{ url: SITE_URL, lastModified, changeFrequency: "weekly", priority: 1 }];
}
