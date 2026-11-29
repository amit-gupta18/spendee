export { APP_NAME, APP_TAGLINE } from "@shared/index";

// Baked in at build time. Set NEXT_PUBLIC_API_URL as a Docker build arg for production.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");

export const EXAMPLE_PHRASES = [
  "Momos 200 UPI",
  "Chai 20, samosa 30, auto 80, sab cash",
  "Kal Swiggy pe 249 diye",
  "Dinner 900, teen log the, maine pay kiya",
  "Rahul ko 500 udhaar diye",
  "Swiggy 249, delivery fee 30, platform fee 10",
  "Is hafte khane pe kitna gaya?",
  "App fees mein kitna gaya?",
  "Ankit ne 200 wapas kar diye",
  "Last wala hatao",
];
