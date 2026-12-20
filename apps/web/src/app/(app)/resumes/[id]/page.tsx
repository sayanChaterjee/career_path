import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/layout/shell";
import { ResumeView } from "@/components/resume/resume-view";
import { Loading } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Your profile · CareerPath" };

export default function ResumePage() {
  return (
    <Page>
      <Suspense fallback={<Loading lines={4} />}>
        <ResumeView />
      </Suspense>
    </Page>
  );
}
