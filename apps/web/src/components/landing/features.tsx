import { InView } from "@/components/fx/in-view";
import { WIDTH } from "@/components/layout/shell";
import { step } from "@/components/ui/mark";
import { Sheet } from "@/components/ui/sheet";
import { cx } from "@/lib/cx";

export function Features() {
  return (
    <section id="features" className={cx(WIDTH, "scroll-mt-16 pt-[5.5rem] sm:pt-32")}>
      <InView className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Sheet
          role="img"
          aria-label="A resume with the email, phone number and link blacked out"
          className="px-6 py-7 font-doc text-lg leading-8 sm:px-12 sm:py-11 sm:text-xl sm:leading-10"
        >
          <p className="flex flex-wrap gap-x-4">
            <Redacted i={0}>asha.v@mail.example</Redacted>
            <Redacted i={3}>98000 00210</Redacted>
          </p>
          <p>
            <Redacted i={6}>github.com/asha-v</Redacted>
          </p>
          <p className="mt-4 leading-relaxed">
            Built Spring Boot services on PostgreSQL and shipped them to AWS with Docker and GitHub
            Actions.
          </p>
        </Sheet>
        <div className="max-sm:text-center">
          <h2 className="text-[1.9rem] leading-[1.12] tracking-[-0.02em] sm:text-[2.5rem]">
            Your contact details never reach a model
          </h2>
          <p className="mt-4 text-muted">
            Your name, emails, phone numbers and links are removed before any model reads your
            resume. Only you can see your resumes and plans, and deleting your account deletes them.
          </p>
        </div>
      </InView>
      <div className="mt-[4.5rem] grid gap-x-16 gap-y-12 max-sm:text-center sm:mt-24 lg:grid-cols-2">
        <div>
          <h3 className="text-2xl leading-tight">
            Routes between roles, with the reason for each step
          </h3>
          <p className="mt-3 max-w-[34rem] text-muted max-sm:mx-auto">
            Moves come from public occupation data, O*NET and ESCO, and a few added by hand. Each
            one shows its source and how much of the next role you already cover.
          </p>
        </div>
        <div>
          <h3 className="text-2xl leading-tight">A plan even when the model fails</h3>
          <p className="mt-3 max-w-[34rem] text-muted max-sm:mx-auto">
            If the planning agent’s plan fails its checks, a simpler draft is tried. If that fails
            too, a rule-based planner writes one from your most important missing skills.
          </p>
        </div>
      </div>
    </section>
  );
}

function Redacted({ children, i }: { children: string; i: number }) {
  return (
    <span className="relative inline-block leading-snug text-subtle">
      {children}
      <span
        className="in-grow absolute inset-y-0 -right-[3px] -left-[3px] rounded-xs bg-fg"
        style={step(i)}
      />
    </span>
  );
}
