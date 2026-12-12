import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/auth/sign-in";
import { FadeIn, TextReveal } from "@/components/fx/reveal";
import { LogoMark } from "@/components/layout/logo";
import { Page } from "@/components/layout/shell";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sign in · CareerPath" };

export default function SignInPage() {
  return (
    <Page width="max-w-md">
      <div className="pt-8 text-center sm:pt-16">
        <FadeIn>
          <LogoMark className="mx-auto size-12" />
        </FadeIn>
        <TextReveal
          text="Sign in to CareerPath"
          className="mt-6 text-3xl font-semibold tracking-[-0.03em]"
          delay={0.1}
        />
        <FadeIn delay={0.3}>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Find the skills your resume proves, the gap to the role you want and a plan to close it.
          </p>
        </FadeIn>
      </div>
      <FadeIn delay={0.4} className="mt-10">
        <Card>
          <Suspense>
            <SignIn siteKey={process.env.TURNSTILE_SITE_KEY || null} />
          </Suspense>
        </Card>
      </FadeIn>
    </Page>
  );
}
