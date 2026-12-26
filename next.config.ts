import type { NextConfig } from "next";

// GitHub Pages serves this project under /tetris/. The deploy workflow passes the base path from
// actions/configure-pages; local builds leave it empty and serve from the root.
const basePath = process.env.PAGES_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // Exports merge/index.html, which every static host serves at /merge/.
  trailingSlash: true,
  // For URLs Next.js does not prefix by itself, such as the service worker's.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  images: { unoptimized: true },
};

export default nextConfig;
