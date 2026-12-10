import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/auth/sign-in";
import { Spotlight } from "@/components/fx/background";
import { TextReveal } from "@/components/fx/reveal";
import { LogoMark } from "@/components/layout/logo";
import { Page } from "@/components/layout/shell";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sign in · CareerPath" };

export default function SignInPage() {
  return (
    <Page width="max-w-md">
      <div className="relative pt-8 text-center sm:pt-16">
        <Spotlight />
        <LogoMark className="mx-auto size-12 animate-fade-up drop-shadow-[0_0_24px_rgb(139_124_255/0.5)]" />
        <TextReveal
          text="Sign in to CareerPath"
          className="mt-6 text-3xl font-semibold tracking-tight"
          delay={0.1}
        />
        <p className="mt-3 animate-fade-up text-sm leading-relaxed text-muted [animation-delay:0.35s]">
          Find the skills your resume proves, the gap to the role you want and a plan to close it.
        </p>
      </div>
      <div className="mt-10 animate-fade-up [animation-delay:0.5s]">
        <Card>
          <Suspense>
            <SignIn />
          </Suspense>
        </Card>
      </div>
    </Page>
  );
}
