import type { Metadata } from "next";
import { Suspense } from "react";
import { SignIn } from "@/components/sign-in";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in · CareerPath" };

export default function SignInPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-20">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in to CareerPath</h1>
      <p className="mt-2 text-sm text-zinc-500">
        Find the skills your resume proves, the gap to the role you want and a plan to close it.
      </p>
      <Card className="mt-8">
        <Suspense>
          <SignIn />
        </Suspense>
      </Card>
    </main>
  );
}
