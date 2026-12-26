import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { FaviconSync } from "@/components/favicon-sync";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/brand";
import { resolveSiteUrl } from "@/lib/metadata";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: resolveSiteUrl(),
  applicationName: APP_NAME,
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    locale: "en_US",
    url: "/",
    title: APP_NAME,
    description: APP_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: APP_NAME,
    description: APP_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${ibmPlexSans.variable} ${geistMono.variable} md:h-full antialiased`}
    >
      <head>
        <link rel="preconnect" href="https://miro.medium.com" />
        <link rel="dns-prefetch" href="https://miro.medium.com" />
        <link rel="preconnect" href="https://media.wired.com" />
        <link rel="dns-prefetch" href="https://media.wired.com" />
        <link rel="preconnect" href="https://substackcdn.com" />
        <link rel="dns-prefetch" href="https://substackcdn.com" />
        <link rel="preconnect" href="https://platform.theverge.com" />
        <link rel="dns-prefetch" href="https://platform.theverge.com" />
      </head>
      <body className="min-h-dvh md:h-dvh md:overflow-hidden flex flex-col">
        <FaviconSync />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
