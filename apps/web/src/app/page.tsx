import { Spotlight } from "@/components/fx/background";
import { FadeIn, TextReveal } from "@/components/fx/reveal";
import { Features } from "@/components/home/features";
import { ResumeList } from "@/components/home/resume-list";
import { UploadForm } from "@/components/home/upload-form";
import { Page } from "@/components/layout/shell";
import { Kicker } from "@/components/ui/feedback";

export default function Home() {
  return (
    <Page width="max-w-5xl">
      <section className="relative pt-6 text-center sm:pt-12">
        <Spotlight />
        <div className="animate-fade-up">
          <Kicker>Skills, gaps, routes and a plan</Kicker>
        </div>
        <TextReveal
          text="Where can your skills take you next?"
          className="mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl"
          delay={0.1}
        />
        <p className="mx-auto mt-5 max-w-xl animate-fade-up text-base leading-relaxed text-muted [animation-delay:0.5s] sm:text-lg">
          Upload your resume. CareerPath finds the skills you can prove, the gap to the role you
          want, the routes people take to get there, and a weekly plan to close it.
        </p>
      </section>

      <FadeIn delay={0.6} className="mx-auto mt-12 max-w-3xl space-y-4">
        <UploadForm />
        <ResumeList />
      </FadeIn>

      <Features />
    </Page>
  );
}
