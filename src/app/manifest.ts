import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lumen Tetris",
    short_name: "Lumen",
    description: "Neon-drenched Tetris that merges WebGL lightscapes with responsive audio.",
    start_url: "./",
    display: "standalone",
    background_color: "#010208",
    theme_color: "#010208",
    orientation: "any",
    icons: [
      {
        src: "pwa-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
  };
}
