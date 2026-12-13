import type { MetadataRoute } from "next";

/**
 * Web app manifest — makes the site installable and is the base the Android app (Trusted Web Activity) is built from.
 * Colours follow the brand: maroon toolbar, ivory splash.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "RishteyZindagi — Indian & NRI Matrimony",
    short_name: "RishteyZindagi",
    description: "Find a meaningful connection. Verified Indian and NRI matrimonial profiles since 2016.",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFFDF8",
    theme_color: "#A51E3B",
    lang: "en-IN",
    categories: ["lifestyle", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Messages", url: "/dashboard/messages", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Matches", url: "/dashboard/matches", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Search", url: "/search", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
