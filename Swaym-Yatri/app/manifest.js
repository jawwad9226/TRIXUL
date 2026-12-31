export default function manifest() {
  return {
    name: "Swaym Yatri",
    short_name: "Swaym Yatri",
    description: "Check live bus arrivals, seat availability, and trip fares.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f3ed",
    theme_color: "#2c6d4f",
    icons: [
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
      {
        src: "/favicon.png",
        sizes: "48x48",
        type: "image/png",
      },
    ],
  }
}
