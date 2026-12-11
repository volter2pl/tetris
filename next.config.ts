import type { NextConfig } from "next";

// GitHub Pages serves this project under /tetris/. The deploy workflow passes the base path from
// actions/configure-pages; local builds leave it empty and serve from the root.
const basePath = process.env.PAGES_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  images: { unoptimized: true },
};

export default nextConfig;
