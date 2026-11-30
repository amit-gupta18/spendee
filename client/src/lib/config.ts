export { APP_NAME, APP_TAGLINE, APP_TAGLINE_EN, EXAMPLE_PHRASES } from "@shared/index";

// Baked in at build time. Set NEXT_PUBLIC_API_URL as a Docker build arg for production.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");
