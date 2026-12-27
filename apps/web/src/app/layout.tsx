import type { Metadata, Viewport } from "next";
import { hanken } from "@/lib/fonts";
import "./globals.css";
import { Providers } from "@/components/providers";

const description = "Six AI specialists investigate your decision, argue it out and give you a verdict. Then you explore what happens next.";

// Where the site is hosted, for link previews. Vercel fills in its own address.
const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "ORACLE: put your decision on trial", template: "%s | ORACLE" },
  description,
  applicationName: "ORACLE",
  openGraph: { title: "ORACLE: put your decision on trial", description, siteName: "ORACLE", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#080808", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${hanken.variable} bg-background font-sans text-foreground`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
