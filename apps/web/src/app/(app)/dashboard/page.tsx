import { FadeIn, TextReveal } from "@/components/fx/reveal";
import { ResumeList } from "@/components/home/resume-list";
import { UploadForm } from "@/components/home/upload-form";
import { Page } from "@/components/layout/shell";
import { Kicker } from "@/components/ui/feedback";

export default function Home() {
  return (
    <Page width="max-w-3xl">
      <section className="pt-4 sm:pt-8">
        <FadeIn>
          <Kicker>Skills, gaps, routes and a plan</Kicker>
        </FadeIn>
        <TextReveal
          text="Where can your skills take you next?"
          className="mt-5 text-4xl leading-[1.05] font-semibold tracking-[-0.035em] text-balance sm:text-5xl"
          delay={0.05}
        />
        <FadeIn delay={0.3}>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
            Upload a resume to see the skills you can prove, the gap to the role you want, the
            routes people take to get there, and a weekly plan to close it.
          </p>
        </FadeIn>
      </section>

      <FadeIn delay={0.4} className="mt-10 space-y-4">
        <UploadForm />
        <ResumeList />
      </FadeIn>
    </Page>
  );
}
