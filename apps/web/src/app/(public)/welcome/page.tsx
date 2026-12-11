import type { Metadata } from "next";
import { Demos } from "@/components/landing/demos";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { ClosingCta } from "@/components/landing/site-chrome";
import { Stats } from "@/components/landing/stats";

export const metadata: Metadata = {
  title: "CareerPath: your skills, your gap and a plan to close it",
};

export default function Landing() {
  return (
    <main className="flex-1">
      <Hero />
      <Demos />
      <Stats />
      <Features />
      <ClosingCta />
    </main>
  );
}
