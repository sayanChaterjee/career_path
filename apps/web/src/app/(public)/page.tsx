import type { Metadata } from "next";
import { isSignedIn } from "@/components/layout/shell";
import { Aliases } from "@/components/landing/aliases";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { How } from "@/components/landing/how";
import { Results } from "@/components/landing/results";
import { ClosingCta } from "@/components/landing/site-chrome";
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
      <Aliases />
      <How />
      <Results />
      <Features />
      <ClosingCta start={start} />
    </main>
  );
}
