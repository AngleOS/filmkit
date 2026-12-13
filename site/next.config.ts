import { resolve } from "node:path";
import type { NextConfig } from "next";

// Static export served at the root of filmkit.anglehq.net. SITE_BASE_PATH stays available for a build served under a
// subpath (e.g. a fork's GitHub Pages), while the deployed site uses none.
const basePath = process.env.SITE_BASE_PATH ?? "";
const emptyPolyfill = resolve(import.meta.dirname, "src/lib/empty-polyfill.js");

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  poweredByHeader: false,
  basePath,
  images: { unoptimized: true },
  env: { SITE_BASE_PATH: basePath },
  experimental: {
    // Inline the trimmed Tailwind stylesheet directly into <head> so CSS never blocks first paint.
    inlineCss: true,
    optimizePackageImports: ["@angleos/ui"],
  },
  turbopack: {
    root: import.meta.dirname,
    // Drop Next's legacy ES2019-2023 polyfill-module (flagged as 14 KiB legacy JS); browserslist targets Chrome 120+,
    // Edge 120+, Firefox 115+, Safari 17+ which implement every method natively.
    resolveAlias: {
      "../build/polyfills/polyfill-module": "./src/lib/empty-polyfill.js",
      "../build/polyfills/polyfill-module.js": "./src/lib/empty-polyfill.js",
    },
  },
  webpack(config) {
    config.resolve ??= {};
    config.resolve.alias = {
      ...config.resolve.alias,
      "../build/polyfills/polyfill-module": emptyPolyfill,
      "../build/polyfills/polyfill-module.js": emptyPolyfill,
    };
    return config;
  },
};

export default nextConfig;
