import type { MetadataRoute } from "next";

/** Lets the shop add iPhoniq to a phone's home screen and open it full screen, like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "iPhoniq",
    short_name: "iPhoniq",
    description: "Phone stock, sales and bills, tracked by IMEI.",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f3f7",
    theme_color: "#15143b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
