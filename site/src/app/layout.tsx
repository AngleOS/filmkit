import { HapticsProvider } from "@angleos/ui";
import { ARD_PATH, ardLinkProps } from "@angleos/ui/agent";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { WebMcpTools } from "@/components/webmcp-tools";
import { SITE_DESCRIPTION, softwareApplicationJsonLd } from "@/lib/agents";
import { BRAND_COLORS } from "@/lib/angle-brand";
import { asset, SITE_URL } from "@/lib/content";
import "./globals.css";

const description = SITE_DESCRIPTION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Angle Filmkit: your agent makes the film",
  description,
  alternates: { canonical: SITE_URL },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Angle Filmkit",
    title: "Angle Filmkit: your agent makes the film",
    description,
    images: [
      {
        url: `${SITE_URL}og.png`,
        width: 1920,
        height: 1080,
        alt: "Angle Filmkit: your agent makes the film.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Angle Filmkit",
    description,
    images: [`${SITE_URL}og.png`],
  },
};

export const viewport: Viewport = {
  themeColor: BRAND_COLORS.night,
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const jsonLd = JSON.stringify(softwareApplicationJsonLd());
  return (
    <html lang="en" className={`dark angle-night ${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <link {...ardLinkProps(asset(ARD_PATH))} />
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static build-time JSON-LD object
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {/* Content site stays silent on phones once selection controls default to haptics on (AngleOS/design#180). */}
        <HapticsProvider enabled={false}>{children}</HapticsProvider>
        <WebMcpTools />
      </body>
    </html>
  );
}
