import type { Metadata, Viewport } from "next";
import { Geist_Mono, Play } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import { currentTheme } from "@/components/layout/shell";
import { Providers } from "./providers";
import "./globals.css";

const play = Play({ variable: "--font-play", subsets: ["latin"], weight: ["400", "700"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CareerPath",
  description:
    "Resume to proven skills, the gap to your next role, the routes people take and a plan to get there",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfb" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  const theme = await currentTheme();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      className={`${play.variable} ${geistMono.variable} h-full antialiased ${theme === "system" ? "" : theme}`}
    >
      <body className="grain flex min-h-full flex-col bg-ink text-fg">
        <noscript>
          <style nonce={nonce}>
            {"[data-reveal]{opacity:1!important;transform:none!important;filter:none!important}"}
          </style>
        </noscript>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
