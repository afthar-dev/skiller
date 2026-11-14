import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { env } from "@/lib/env";
import { getNonce } from "@/lib/security/nonce";
import { Providers } from "./providers";
import "./globals.css";

const cabinet = localFont({
  src: "./fonts/CabinetGrotesk-Variable.woff2",
  variable: "--font-cabinet",
  weight: "100 900",
  display: "swap",
});

const satoshi = localFont({
  src: "./fonts/Satoshi-Variable.woff2",
  variable: "--font-satoshi",
  weight: "300 900",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: { default: "Skiller", template: "%s | Skiller" },
  description: "Learn skills, sell what you know and build a professional profile, all in one place.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Reading the nonce renders every page per request, which the nonce-based policy needs: a prerendered page has no nonce on its scripts.
  const nonce = await getNonce();
  return (
    <html lang="en" suppressHydrationWarning className={`${cabinet.variable} ${satoshi.variable} h-full`}>
      <head>{nonce && <meta name="csp-nonce" content={nonce} />}</head>
      <body className="min-h-full flex flex-col">
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
