import { sitemapXml } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  return new Response(sitemapXml(), { headers: { "Content-Type": "application/xml" } });
}
