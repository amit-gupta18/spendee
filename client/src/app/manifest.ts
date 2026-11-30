import type { MetadataRoute } from "next";
import { APP_NAME, APP_TAGLINE_EN } from "@/lib/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME}: voice expense tracker`,
    short_name: APP_NAME,
    description: APP_TAGLINE_EN,
    start_url: "/",
    display: "standalone",
    background_color: "#f5efe0",
    theme_color: "#f6c445",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
