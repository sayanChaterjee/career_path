import type { Metadata } from "next";
import { Suspense } from "react";
import { ResumeView } from "@/components/resume-view";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Your profile · CareerPath" };

export default function ResumePage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
      <Suspense fallback={<Loading label="Loading your resume" />}>
        <ResumeView />
      </Suspense>
    </main>
  );
}
