import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/auth/sign-in";
import { InView } from "@/components/fx/in-view";
import { Page } from "@/components/layout/shell";
import { Mark } from "@/components/ui/mark";
import { Field } from "@/components/ui/sheet";

export const metadata: Metadata = { title: "Sign in · CareerPath" };

export default function SignInPage() {
  return (
    <Page>
      <div className="grid items-center gap-x-20 gap-y-12 pt-4 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
          <h1 className="now-rise text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl">
            Sign in to CareerPath
          </h1>
          <p className="mt-4 max-w-[28rem] text-muted">
            Use any Google account. You will get the skills your resume proves, the gap to the role
            you want and a plan to close it.
          </p>
          <div className="mt-8 max-w-[28rem]">
            <Suspense>
              <SignIn siteKey={process.env.TURNSTILE_SITE_KEY || null} />
            </Suspense>
          </div>
        </div>
        <Field className="px-4 py-6 sm:px-14 sm:py-16">
          <InView className="sheet-shadow rounded-sm bg-raised px-5 py-6 font-doc text-xl leading-relaxed sm:p-10 sm:text-2xl">
            Moved a <Mark>React</Mark> dashboard to <Mark i={2}>TypeScript</Mark> and{" "}
            <Mark i={4}>cut its bundle by 40%</Mark> with code splitting.
          </InView>
        </Field>
      </div>
    </Page>
  );
}
