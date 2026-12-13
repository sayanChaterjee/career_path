import type { Metadata } from "next";
import { isSignedIn } from "@/components/layout/shell";
import { Demos } from "@/components/landing/demos";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { SkillMarquee } from "@/components/landing/marquee";
import { ClosingCta } from "@/components/landing/site-chrome";
import { Stats } from "@/components/landing/stats";
import { WarmUp } from "@/components/landing/warm-up";

export const metadata: Metadata = {
  title: "CareerPath: your skills, your gap and a plan to close it",
};

export default async function Landing() {
  const start = (await isSignedIn()) ? "/dashboard" : "/signin";
  return (
    <main className="flex-1">
      <WarmUp />
      <Hero start={start} />
      <SkillMarquee />
      <Demos />
      <Stats />
      <Features />
      <ClosingCta start={start} />
    </main>
  );
}
