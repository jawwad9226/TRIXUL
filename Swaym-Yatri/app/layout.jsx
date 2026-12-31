import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google"
import "leaflet/dist/leaflet.css"
import "./globals.css"
import GuideProvider from "@/components/GuideProvider"

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

export const metadata = {
  title: "Swaym Yatri | Live bus tracker",
  description: "Check live bus arrivals, seat availability, and trip fares.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Swaym Yatri",
  },
  icons: {
    icon: "/favicon.png",
    apple: "/icon-512.png",
  },
}

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#183d2c",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${jakarta.variable}`} data-scroll-behavior="smooth">
      <body>
        <GuideProvider>{children}</GuideProvider>
      </body>
    </html>
  )
}
