import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { notFound } from 'next/navigation';
import "../globals.css";
import { PinchZoomDisabler } from "@/components/layout/pinch-zoom-disabler";
import { AssistantProvider } from "@/components/assistant/assistant-provider";
import { isAiAssistantEnabled } from "@/lib/server/ai-usage";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const productionUrl = "https://appgridly.com";
const openGraphImagePath = "/opengraph-image-gridly-2026-11.png";

function withProtocol(url: string) {
  return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

function getMetadataBase() {
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.VERCEL_URL ??
    productionUrl;

  return new URL(withProtocol(appUrl));
}

function getOpenGraphImageUrl() {
  return new URL(openGraphImagePath, getMetadataBase());
}

const metadataBase = getMetadataBase();
const openGraphImageUrl = getOpenGraphImageUrl();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase,
  applicationName: "Gridly",
  title: {
    default: "Gridly",
    template: "%s · Gridly",
  },
  description: "Finanzas personales mes a mes y evolución multi-año desde la web, el asistente IA, Telegram o MCP.",
  keywords: ["finanzas personales", "ahorro", "gastos", "ingresos", "nóminas", "asistente IA", "MCP", "Telegram"],
  referrer: "origin-when-cross-origin",
  creator: "Gridly",
  publisher: "Gridly",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Gridly",
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Gridly",
    title: "Gridly",
    description: "Finanzas personales mes a mes y evolución multi-año desde la web, el asistente IA, Telegram o MCP.",
    locale: "es_ES",
    images: [
      {
        url: openGraphImageUrl,
        secureUrl: openGraphImageUrl,
        width: 1200,
        height: 630,
        alt: "Gridly — Finanzas personales sin complicaciones",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Gridly",
    description: "Finanzas personales mes a mes y evolución multi-año desde la web, el asistente IA, Telegram o MCP.",
    images: [openGraphImageUrl],
  },
};

export default async function RootLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{locale: string}>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html 
      lang={locale}
      prefix="og: https://ogp.me/ns#"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh bg-background text-foreground">
        <NextIntlClientProvider messages={messages}>
          <AssistantProvider enabled={isAiAssistantEnabled()}>
            <PinchZoomDisabler />
            {children}
          </AssistantProvider>
        </NextIntlClientProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `document.addEventListener('touchstart', function() {}, {passive: true});`,
          }}
        />
      </body>
    </html>
  );
}
