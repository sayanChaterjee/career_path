import type { Metadata } from "next";
import { ResumeList } from "@/components/home/resume-list";
import { UploadForm } from "@/components/home/upload-form";
import { Page } from "@/components/layout/shell";

export const metadata: Metadata = { title: "Your resumes · CareerPath" };

export default function Home() {
  return (
    <Page>
      <h1 className="now-rise max-w-[16ch] pt-4 text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:pt-10 sm:text-5xl">
        Where can your skills take you next?
      </h1>
      <div className="mt-8 grid items-start gap-x-[4.5rem] gap-y-12 sm:mt-12 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <UploadForm />
        <ResumeList />
      </div>
    </Page>
  );
}
