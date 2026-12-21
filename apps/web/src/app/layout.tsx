import type { Metadata, Viewport } from "next";
import { Figtree, Source_Serif_4 } from "next/font/google";
import { connection } from "next/server";
import { currentTheme } from "@/components/layout/shell";
import { Suspense } from "react";
import { NavProgress } from "@/components/fx/nav-progress";
import { ServerGate } from "@/components/layout/server-gate";
import { Providers } from "./providers";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CareerPath",
  description:
    "Resume to proven skills, the gap to your next role, the routes people take and a plan to get there",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#121415" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  const theme = await currentTheme();
  return (
    <html
      lang="en"
      className={`${figtree.variable} ${sourceSerif.variable} h-full antialiased ${theme === "system" ? "" : theme}`}
    >
      <body className="flex min-h-full flex-col bg-ink text-fg">
        <Suspense>
          <NavProgress />
        </Suspense>
        <Providers>{children}</Providers>
        <ServerGate />
      </body>
    </html>
  );
}
