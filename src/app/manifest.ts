import type { MetadataRoute } from "next";

/**
 * The staff app as an installable "Barber Master" icon. Scoped to /app so the public Client
 * pages (/b, /m) are never part of it and never get the staff start_url.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Barber Master",
    short_name: "Barber Master",
    description: "Your barbershop's day, on your phone.",
    id: "/app",
    start_url: "/app/day",
    scope: "/app",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f0f0f",
    theme_color: "#0f0f0f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
