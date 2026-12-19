import { robotsTxt as buildRobotsTxt, sitemap } from "@angleos/seo";
import { CONTENT_UPDATED, SITE_URL } from "./content.ts";

/** /sitemap.xml: one URL, dated with the day the copy last changed. sitemap() throws on a lastmod in the future. */
export function sitemapXml() {
  return sitemap([{ loc: SITE_URL, lastmod: CONTENT_UPDATED }]);
}

/** /robots.txt: every crawler in, pointed at the sitemap. */
export function robotsTxt() {
  return buildRobotsTxt({ sitemaps: ["/sitemap.xml"], baseUrl: SITE_URL });
}
