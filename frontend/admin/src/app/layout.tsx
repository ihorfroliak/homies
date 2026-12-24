import type { Metadata } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import type { ReactNode } from "react";

import "../../../design-system/tokens.css";
import "./globals.css";

const publicSans = localFont({ src: "../../../web/src/app/fonts/PublicSans.ttf", variable: "--font-public-sans", weight: "100 900", display: "swap" });
const bricolage = localFont({ src: "../../../web/src/app/fonts/BricolageGrotesque.ttf", variable: "--font-bricolage", weight: "200 800", display: "swap" });

export const metadata: Metadata = { title: { default: "Panel zespołu | Homies", template: "%s | Panel zespołu Homies" }, robots: { index: false, follow: false }, formatDetection: { telephone: false, email: false, address: false } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection(); // the CSP nonce is per request
  return <html lang="pl" data-theme="light" className={`${publicSans.variable} ${bricolage.variable}`}><body>{children}</body></html>;
}
