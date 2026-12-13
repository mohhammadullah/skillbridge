import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/auth-provider";
import "./globals.css";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://skillbridge-eight-umber.vercel.app").replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "SkillBridge — Hire trusted freelancers in Bangladesh",
    template: "%s | SkillBridge",
  },
  description: "Book vetted freelancers and local services across Bangladesh: web development, design, repairs, appointments and more — with verified reviews and secure payments.",
  applicationName: "SkillBridge",
  openGraph: {
    type: "website",
    siteName: "SkillBridge",
    title: "SkillBridge — Hire trusted freelancers in Bangladesh",
    description: "Book vetted freelancers and local services across Bangladesh, with verified reviews and secure payments.",
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: "SkillBridge — Hire trusted freelancers in Bangladesh",
    description: "Book vetted freelancers and local services across Bangladesh, with verified reviews and secure payments.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>): ReactNode {
  return (
    <html lang="en">
      <body className="bg-background text-foreground min-h-screen antialiased">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white">
          Skip to main content
        </a>
        <AuthProvider>
          <div id="main-content">{children}</div>
        </AuthProvider>
      </body>
    </html>
  );
}
